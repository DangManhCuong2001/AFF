'use client'

import React, {useEffect, useRef, useState, useSyncExternalStore} from 'react'
import Image from 'next/image'
import type {ProductInput} from '@/engines/core/types'
import {loadProductImageBlob} from '@/lib/ai/prepare-images'
import type {SceneVideoClips, VideoVisualMode, VidsShot} from '@/lib/video/vids-plan'
import {vidsReferenceSignature} from '@/lib/video/vids-plan'
import {waitForVidsWorker} from '@/lib/video/vids-worker'
import {cropVidsReference, frameVidsReferencePortrait, vidsReferenceFrameAspect, type ReferenceCrop} from '@/lib/video/vids-reference'
import {VidsReferenceEditor} from './VidsReferenceEditor'
import {VIDS_MOTION_VERSION, type VidsPhysicalPath} from '@/lib/video/vids-physical-path'
import {VIDS_PRESENTATION_CROP_PERCENT} from '@/lib/video/vids-framing'
import {expandPromptForLongDuration} from '@/lib/video/veo-long-duration'
import {trackApiCall} from '@/lib/ops/client'

interface Clip {
  key: string
  status: 'pending' | 'running' | 'complete' | 'failed'
  src?: string
  durationSec?: number
  code?: string
  detail?: string
  originalKey?: string
  trimBottomPercent?: number
  origin?: 'vids-create'
}
interface Motion {
  version: number
  ready: boolean
  prompt: string
  path: VidsPhysicalPath
  action: {id: string; label: string; reason?: string}
  validationIssues?: string[]
}
interface Item {
  image?: string
  originalImage?: string
  originalBlob?: Blob
  motion?: Motion
  planSignature?: string
  referenceKind?: 'framed' | 'crop' | 'upload'
  referenceFrameAspect?: number
  frameAspect?: number
  clip?: Clip
  fullClip?: Clip
  useClip?: boolean
  error?: string
}

interface Props {
  mode: VideoVisualMode
  onModeChange: (mode: VideoVisualMode) => void
  clipLimit: 1 | 3
  onClipLimitChange: (limit: 1 | 3) => void
  product: ProductInput
  shots: VidsShot[]
  signature: string
  onClipsChange: (value: {signature: string; clips: SceneVideoClips}) => void
  onBusyChange?: (state: {busy: boolean; elapsedSec: number; stageText: string; percent: number}) => void
  disabled?: boolean
}

const TOKEN_STORAGE_KEY = 'aff_vids_bridge_token'
const LOCAL_BRIDGE = 'http://127.0.0.1:4317'

const messages: Record<string, string> = {
  LOCAL_EXPERIMENT_ONLY: 'Chế độ Google Vids cần chạy bridge trên máy (http://127.0.0.1:4317).',
  LOCAL_BRIDGE_UNAVAILABLE: 'Không kết nối được Bridge local. Hãy chạy bridge trên máy rồi bấm "Kiểm tra kết nối".',
  LOCAL_PAIRING_REQUIRED: 'Vui lòng dán mã kết nối 64 ký tự từ trang http://127.0.0.1:4317.',
  LOCAL_PAIRING_REJECTED: 'Mã kết nối đã thay đổi. Hãy copy lại mã mới từ http://127.0.0.1:4317.',
  WORKER_NOT_READY: 'Extension chưa sẵn sàng. Hãy mở tab Google Vids + tab Extension và đảm bảo trạng thái "Sẵn sàng".',
  NATIVE_EXTENSION_UPDATE_REQUIRED: 'Hãy tải lại extension Google Vids mới nhất và kết nối lại.',
  LOCAL_JOB_LIMIT: 'Bridge đã đạt giới hạn lượt tạo trong phiên này. Hãy khởi động lại bridge để làm mới lượt.',
  JOB_ALREADY_ACTIVE: 'Đang có 1 clip khác đang tạo trên Google Vids. Chờ clip đó xong nhé.',
  PREVIOUS_JOB_NOT_IN_BRIDGE: 'Tác vụ thuộc phiên bridge cũ. Bạn có thể bấm tạo lại hoặc nạp file MP4 có sẵn.',
  SUBMISSION_UNCERTAIN_CHECK_VIDS: 'Google Vids có thể đã nhận lệnh. Hãy kiểm tra tab Google Vids trước khi bấm lại.',
  GENERATION_FAILED_CHECK_VIDS: 'Google Vids báo lỗi tạo clip. Bạn có thể thử lại hoặc chọn ảnh sản phẩm khác.',
  INVALID_IMAGE: 'Ảnh cần là PNG, JPEG hoặc WebP hợp lệ, tối đa 5 MB.',
  MOTION_PLAN_QUOTA: 'Gemini tạm hết hạn mức lập chuyển động. Vẫn có thể tạo bằng prompt mặc định.',
  GEMINI_NOT_CONFIGURED: 'Chưa cấu hình GEMINI_API_KEY trên server.',
}

const explain = (code: string) => messages[code] || `Chưa hoàn tất (${code}). Hãy kiểm tra tab Google Vids và thử lại.`
const subscribe = () => () => {}
const localSnapshot = () => ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)

const mediaDuration = (src: string) =>
  new Promise<number>((resolve, reject) => {
    const video = document.createElement('video')
    video.preload = 'metadata'
    video.onloadedmetadata = () => resolve(video.duration)
    video.onerror = () => reject(new Error('Không đọc được thời lượng clip Google Vids.'))
    video.src = src
  })

async function localBridgeRequest(value: Record<string, unknown>, token: string) {
  const headers = {Authorization: `Bearer ${token}`}
  if (value.action === 'prepare') return {clip: null}
  if (value.action === 'status' || value.action === 'poll') {
    const response = await fetch(`${LOCAL_BRIDGE}/status`, {headers, cache: 'no-store'})
    const state = await response.json()
    if (!response.ok) throw new Error(explain(state.error || 'LOCAL_BRIDGE_UNAVAILABLE'))
    if (value.action === 'status') return state
    const job = Array.isArray(state.jobs)
      ? state.jobs.find((entry: {id?: string}) => entry.id === value.key)
      : undefined
    if (!job) throw new Error(explain('PREVIOUS_JOB_NOT_IN_BRIDGE'))
    if (job.status !== 'complete') return {clip: {key: job.id, status: job.status, code: job.code, detail: job.detail}}
    const download = await fetch(`${LOCAL_BRIDGE}/clips/${job.id}.mp4`, {headers, cache: 'no-store'})
    if (!download.ok) throw new Error(explain('CLIP_DOWNLOAD_FAILED'))
    const src = URL.createObjectURL(await download.blob())
    return {clip: {key: job.id, status: 'complete', src, durationSec: await mediaDuration(src)}}
  }
  if (value.action === 'generate') {
    const targetDuration = typeof value.durationSec === 'number' ? value.durationSec : 15
    const bridgePrompt = expandPromptForLongDuration(String(value.prompt || ''), targetDuration)
    const response = await fetch(`${LOCAL_BRIDGE}/jobs`, {
      method: 'POST',
      headers: {...headers, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        kind: 'generate',
        engine: 'create-ui',
        image: value.image,
        prompt: bridgePrompt,
        durationSec: targetDuration,
        confirmGeneration: true,
      }),
    })
    const job = await response.json()
    if (!response.ok) throw new Error(explain(job.error || 'LOCAL_SUBMISSION_FAILED'))
    return {clip: {key: job.id, status: job.status, code: job.code, detail: job.detail}}
  }
  throw new Error(explain('INVALID_ACTION'))
}

async function request(value: Record<string, unknown>, token: string, useDirectBridge = false) {
  if (useDirectBridge && !['plan-motion', 'review'].includes(String(value.action))) {
    return localBridgeRequest(value, token)
  }
  const response = await fetch('/api/experiments/vids', {
    method: 'POST',
    headers: {'Content-Type': 'application/json', 'X-Vids-Pairing': token},
    body: JSON.stringify(value),
  })
  const result = await response.json()
  if (!response.ok) throw new Error(explain(result.error || 'EXPERIMENT_FAILED'))
  return result
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('Không đọc được ảnh sản phẩm.'))
    reader.readAsDataURL(blob)
  })

export function VidsExperimentPanel({
  mode,
  onModeChange,
  product,
  shots,
  signature,
  onClipsChange,
  onBusyChange,
  disabled,
}: Props) {
  const [token, setToken] = useState('')
  const [items, setItems] = useState<Record<string, Item>>({})
  const [itemsSignature, setItemsSignature] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [elapsedSec, setElapsedSec] = useState(0)
  const [checkingConnection, setCheckingConnection] = useState(false)
  const [workerState, setWorkerState] = useState<'unknown' | 'ready' | 'offline'>('unknown')
  const [remainingLocalJobs, setRemainingLocalJobs] = useState<number>()
  const [showBridgeSetup, setShowBridgeSetup] = useState(false)
  const [notice, setNotice] = useState('')

  const isLocal = useSyncExternalStore(subscribe, localSnapshot, () => false)
  const mounted = useRef(true)
  const stop = useRef(false)
  const itemsRef = useRef(items)
  const signatureRef = useRef(signature)

  // Always use direct bridge on production, and on localhost when motion plan didn't pass strict gate
  const call = (value: Record<string, unknown>, pairing = '', forceDirectBridge = false) =>
    request(value, pairing, !isLocal || forceDirectBridge)

  useEffect(() => {
    signatureRef.current = signature
    itemsRef.current = items
  }, [signature, items])

  useEffect(() => {
    mounted.current = true
    try {
      const saved = localStorage.getItem(TOKEN_STORAGE_KEY)
      if (saved && /^[a-f0-9]{64}$/.test(saved.trim())) {
        setToken(saved.trim())
      }
    } catch {
      // ignore storage errors
    }
    return () => {
      mounted.current = false
      stop.current = true
    }
  }, [])

  // Auto-check connection when a valid 64-char token is present in vids-experiment mode
  useEffect(() => {
    if (mode !== 'vids-experiment') return
    const cleanToken = token.trim()
    if (!/^[a-f0-9]{64}$/.test(cleanToken)) {
      setWorkerState('unknown')
      return
    }
    try {
      localStorage.setItem(TOKEN_STORAGE_KEY, cleanToken)
    } catch {
      // ignore
    }
    let active = true
    void (async () => {
      try {
        const state = await call({action: 'status'}, cleanToken)
        if (!active || !mounted.current) return
        setRemainingLocalJobs(state.remainingJobs)
        setWorkerState(state.worker?.connected && state.worker?.ready ? 'ready' : 'offline')
      } catch {
        if (active && mounted.current) setWorkerState('offline')
      }
    })()
    return () => {
      active = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, mode, isLocal])

  // Notify parent whenever a completed clip is ready and enabled
  useEffect(() => {
    const clips: SceneVideoClips = {}
    for (const shot of itemsSignature === signature ? shots : []) {
      const item = items[shot.sceneId]
      if (item?.useClip !== false && item?.clip?.status === 'complete' && item.clip.src && item.clip.durationSec) {
        clips[shot.sceneId] = {
          src: item.clip.src,
          durationSec: item.clip.durationSec,
          ...(item.frameAspect ? {frameAspect: item.frameAspect} : {}),
        }
      }
    }
    onClipsChange({signature, clips})
  }, [items, itemsSignature, signature, shots, onClipsChange])

  // Prepare reference image & motion prompt for the shot(s)
  useEffect(() => {
    if (mode !== 'vids-experiment') return
    let current = true
    void Promise.resolve().then(async () => {
      if (!current) return
      setPreparing(true)
      const entries = await Promise.all(
        shots.map(async (shot) => {
          try {
            const asset = product.assets.find((a) => a.id === shot.assetId)
            if (!asset) throw new Error('Không tìm thấy ảnh sản phẩm cho cảnh này.')
            const previous = itemsRef.current[shot.sceneId]
            const sourceSignature = vidsReferenceSignature(product, shot)
            const sameSource = previous?.planSignature === sourceSignature
            const reusableReference = !!(sameSource && previous.image && previous.referenceFrameAspect)
            const originalBlob = (sameSource && previous.originalBlob) || (await loadProductImageBlob(asset))
            const originalImage = (sameSource && previous.originalImage) || (await dataUrl(originalBlob))
            const referenceBlob = reusableReference ? undefined : await frameVidsReferencePortrait(originalBlob)
            const image = reusableReference ? previous.image! : await dataUrl(referenceBlob!)
            const referenceFrameAspect = reusableReference
              ? previous.referenceFrameAspect!
              : await vidsReferenceFrameAspect(referenceBlob!)

            let motion: Motion | undefined =
              sameSource && previous.motion?.version === VIDS_MOTION_VERSION ? previous.motion : undefined
            try {
              motion ||= (await call({action: 'plan-motion', image, productName: product.name})).motion
            } catch {
              // Fallback cleanly to shot.prompt so user can still generate AI video
            }

            let clip: Clip | undefined = sameSource ? previous.clip : undefined
            let fullClip: Clip | undefined = sameSource ? previous.fullClip : undefined
            if (!clip && isLocal) {
              try {
                const result = await call({action: 'prepare', image, prompt: motion?.prompt || shot.prompt})
                if (result.clip?.status === 'complete' && result.clip.origin === 'vids-create') {
                  fullClip = result.clip
                  clip = (
                    await call({
                      action: 'clean-frame',
                      key: fullClip!.key,
                      bottomPercent: VIDS_PRESENTATION_CROP_PERCENT,
                    })
                  ).clip
                } else if (result.clip) {
                  clip = result.clip
                }
              } catch {
                // ignore cache lookup failure
              }
            }

            return [
              shot.sceneId,
              {
                image,
                originalBlob,
                originalImage,
                motion,
                planSignature: sourceSignature,
                referenceKind: reusableReference ? previous.referenceKind : 'framed',
                referenceFrameAspect,
                frameAspect: reusableReference ? previous.frameAspect : undefined,
                clip,
                fullClip,
                useClip: true,
              },
            ] as const
          } catch (error) {
            return [shot.sceneId, {error: error instanceof Error ? error.message : 'Chưa đọc được ảnh.'}] as const
          }
        }),
      )
      if (current) {
        setItems(Object.fromEntries(entries))
        setItemsSignature(signature)
        setPreparing(false)
      }
    })
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, mode, isLocal])

  const update = (id: string, item: Partial<Item>) => {
    if (mounted.current && signatureRef.current === signature) {
      setItems((previous) => ({...previous, [id]: {...previous[id], ...item}}))
    }
  }

  const checkConnection = async () => {
    if (checkingConnection) return
    const cleanToken = token.trim()
    if (!/^[a-f0-9]{64}$/.test(cleanToken)) {
      setNotice('Vui lòng mở http://127.0.0.1:4317, copy mã 64 ký tự và dán vào ô trên.')
      setWorkerState('offline')
      return
    }
    setCheckingConnection(true)
    setNotice('')
    try {
      const state = await call({action: 'status'}, cleanToken)
      setRemainingLocalJobs(state.remainingJobs)
      if (state.connected === false) {
        setWorkerState('offline')
        setNotice(explain(state.error || 'LOCAL_BRIDGE_UNAVAILABLE'))
      } else if (!state.worker?.connected) {
        setWorkerState('offline')
        setNotice('Bridge đang chạy nhưng Extension chưa kết nối. Mở Extension Google Vids và bấm Kết nối.')
      } else if (!state.worker?.ready) {
        setWorkerState('offline')
        setNotice('Extension đã kết nối nhưng tab Google Vids chưa sẵn sàng. Hãy mở bảng Create video trong tab Google Vids.')
      } else if (state.remainingJobs === 0) {
        setWorkerState('offline')
        setNotice('Bridge đã dùng hết lượt tạo trong phiên này. Hãy khởi động lại bridge để tạo tiếp.')
      } else {
        setWorkerState('ready')
        setNotice(`Đã kết nối sẵn sàng (còn ${state.remainingJobs} lượt tạo trong phiên bridge này).`)
      }
    } catch (error) {
      setWorkerState('offline')
      setNotice(error instanceof Error ? error.message : 'Chưa kết nối được bridge local.')
    } finally {
      if (mounted.current) setCheckingConnection(false)
    }
  }

  const applyReference = async (shot: VidsShot, crop?: ReferenceCrop, file?: File) => {
    const item = itemsRef.current[shot.sceneId]
    if (busy || preparing || disabled || !item?.originalBlob || item.clip?.status === 'pending') return
    setBusy(true)
    try {
      if (file && (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
        throw new Error(messages.INVALID_IMAGE)
      }
      const selectedBlob = file || (crop ? await cropVidsReference(item.originalBlob, crop) : item.originalBlob)
      const referenceBlob = await frameVidsReferencePortrait(selectedBlob)
      const image = await dataUrl(referenceBlob)
      const referenceFrameAspect = await vidsReferenceFrameAspect(referenceBlob)
      let motion: Motion | undefined
      try {
        motion = (await call({action: 'plan-motion', image, productName: product.name})).motion
      } catch {
        // allow fallback prompt
      }
      update(shot.sceneId, {
        image,
        motion,
        referenceKind: file ? 'upload' : crop ? 'crop' : 'framed',
        referenceFrameAspect,
        frameAspect: undefined,
        clip: undefined,
        fullClip: undefined,
        useClip: true,
        error: undefined,
      })
      setNotice('Đã cập nhật ảnh tham chiếu. Bấm "Tạo video AI" để tạo clip.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Chưa cập nhật được ảnh.')
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  const generate = async () => {
    if (busy || preparing) return
    const cleanToken = token.trim()
    if (!/^[a-f0-9]{64}$/.test(cleanToken)) {
      setNotice('Hãy dán mã kết nối 64 ký tự từ http://127.0.0.1:4317 trước khi tạo video AI.')
      return
    }
    setBusy(true)
    stop.current = false
    setElapsedSec(0)
    const startedAt = Date.now()
    const timer = setInterval(() => {
      if (mounted.current) setElapsedSec(Math.floor((Date.now() - startedAt) / 1000))
    }, 1000)

    try {
      for (const shot of shots) {
        if (!mounted.current || signatureRef.current !== signature || stop.current) break
        const item = itemsRef.current[shot.sceneId]
        if (item?.clip?.status === 'complete') continue
        if (!item?.image) throw new Error(item?.error || 'Ảnh tham chiếu chưa sẵn sàng.')

        setNotice('Đang kiểm tra kết nối máy chủ tạo video AI...')
        try {
          await waitForVidsWorker(() => call({action: 'status'}, cleanToken))
        } catch (error) {
          setWorkerState('offline')
          throw new Error(explain(error instanceof Error ? error.message : 'WORKER_NOT_READY'))
        }
        if (!mounted.current || signatureRef.current !== signature || stop.current) break
        setWorkerState('ready')

        const promptToUse = item.motion?.prompt || shot.prompt
        // On localhost, if motion plan didn't pass strict physical-path gate, dispatch cleanly via direct bridge so user is never blocked
        const useDirect = !isLocal || !item.motion?.ready
        setNotice('Đang tạo clip AI 15 giây (thường mất 1–2 phút)...')

        let clip: Clip =
          item.clip?.status === 'pending' || item.clip?.status === 'running'
            ? item.clip
            : (
                await call(
                  {
                    action: 'generate',
                    image: item.image,
                    prompt: promptToUse,
                    durationSec: 15,
                    productName: product.name,
                    motionVersion: item.motion?.version,
                    confirmGeneration: true,
                  },
                  cleanToken,
                  useDirect,
                )
              ).clip

        update(shot.sceneId, {clip})

        let polls = 0
        while (clip.status === 'pending' || clip.status === 'running') {
          if (!mounted.current || signatureRef.current !== signature) return
          if (++polls > 200) throw new Error('Chờ quá lâu. Hãy kiểm tra tab Google Vids để xem clip đã xong chưa.')
          await new Promise((resolve) => setTimeout(resolve, 2500))
          clip = (await call({action: 'poll', key: clip.key}, cleanToken, useDirect)).clip
          if (!clip) throw new Error('Không tìm thấy tác vụ trên bridge. Hãy thử lại.')
          update(shot.sceneId, {clip})
        }

        if (clip.status !== 'complete') {
          const baseMsg = explain(clip.code || 'GENERATION_FAILED_CHECK_VIDS')
          const techInfo = [clip.code || clip.status, clip.detail && clip.detail !== clip.code ? clip.detail : '']
            .filter(Boolean)
            .join(' — ')
          throw new Error(techInfo ? `${baseMsg} (${techInfo})` : baseMsg)
        }

        if (isLocal && !useDirect && clip.origin === 'vids-create' && !clip.originalKey) {
          try {
            const fullClip = clip
            clip = (
              await call({
                action: 'clean-frame',
                key: clip.key,
                bottomPercent: VIDS_PRESENTATION_CROP_PERCENT,
              })
            ).clip
            update(shot.sceneId, {clip, fullClip, useClip: true})
          } catch {
            update(shot.sceneId, {clip, useClip: true})
          }
        } else {
          update(shot.sceneId, {clip, useClip: true})
        }

        trackApiCall({
          service: 'google-vids',
          status: 'success',
          durationMs: Date.now() - startedAt,
        })
        setNotice('Tạo video AI thành công! Clip đã tự động gắn vào video preview — bạn có thể bấm Xuất Video MP4 ngay.')
      }
    } catch (error) {
      if (mounted.current) {
        const errMsg = error instanceof Error ? error.message : 'Chưa tạo được video AI.'
        setNotice(errMsg)
        trackApiCall({
          service: 'google-vids',
          status: 'error',
          durationMs: Date.now() - startedAt,
          errorMessage: errMsg,
        })
      }
    } finally {
      clearInterval(timer)
      if (mounted.current) setBusy(false)
    }
  }

  const importClip = async (shot: VidsShot, file?: File) => {
    if (!file || busy || !items[shot.sceneId]?.image) return
    setBusy(true)
    try {
      if (file.type !== 'video/mp4' || file.size > 32 * 1024 * 1024) {
        throw new Error('File MP4 phải nhỏ hơn 32 MB.')
      }
      const src = URL.createObjectURL(file)
      update(shot.sceneId, {
        clip: {key: crypto.randomUUID(), status: 'complete', src, durationSec: await mediaDuration(src)},
        fullClip: undefined,
        useClip: true,
        error: undefined,
      })
      setNotice('Đã nạp clip MP4 từ máy và gắn sẵn vào video.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không đọc được file MP4.')
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  const hasValidToken = /^[a-f0-9]{64}$/.test(token.trim())
  const firstShot = shots[0]
  const firstItem = firstShot ? items[firstShot.sceneId] : undefined
  const isComplete = firstItem?.clip?.status === 'complete' && !!firstItem?.clip?.src
  const generationPercent = Math.min(95, Math.max(8, Math.round((elapsedSec / 75) * 95)))
  const generationStageText =
    elapsedSec < 10
      ? 'Đang gửi ảnh sản phẩm & khởi tạo cảnh AI...'
      : elapsedSec < 52
        ? 'AI đang dựng chuyển động 4 nhịp (15 giây)...'
        : 'Đang hoàn thiện & tải clip 15 giây về studio...'

  useEffect(() => {
    onBusyChange?.({
      busy,
      elapsedSec,
      stageText: generationStageText,
      percent: generationPercent,
    })
  }, [busy, elapsedSec, generationStageText, generationPercent, onBusyChange])

  return (
    <section className="rounded-2xl border border-neutral-800 bg-neutral-950/60 p-4 space-y-4">
      {/* Mode Switcher */}
      <fieldset disabled={disabled} className="flex flex-wrap gap-3 text-sm">
        <legend className="font-semibold text-white mb-2">Nguồn hình cho video</legend>
        {(
          [
            ['images', 'Từ ảnh sản phẩm'],
            ['vids-experiment', '✨ Video AI chuyển động'],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 cursor-pointer transition ${
              mode === value
                ? 'border-emerald-500 bg-emerald-500/15 text-emerald-200 font-semibold'
                : 'border-neutral-800 bg-neutral-900/60 text-neutral-300 hover:border-neutral-700'
            }`}
          >
            <input
              type="radio"
              name="video-visual-mode"
              value={value}
              checked={mode === value}
              onChange={() => {
                if (value === 'images') stop.current = true
                onModeChange(value)
              }}
            />
            {label}
          </label>
        ))}
      </fieldset>

      {mode === 'vids-experiment' && (
        <div className="space-y-3">
          {/* Compact status header; hide token box automatically once connected */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white">
              Tạo clip AI mở đầu (15 giây)
            </span>
            <div className="flex items-center gap-2">
              <span
                className={`text-[11px] font-medium px-2 py-0.5 rounded-full ${
                  workerState === 'ready'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-amber-500/20 text-amber-300'
                }`}
              >
                {workerState === 'ready'
                  ? `● Sẵn sàng${remainingLocalJobs !== undefined ? ` (${remainingLocalJobs} lượt)` : ''}`
                  : '● Chưa kết nối'}
              </span>
              <button
                type="button"
                onClick={() => setShowBridgeSetup((prev) => !prev)}
                className="text-[11px] text-neutral-400 hover:text-white underline"
              >
                {showBridgeSetup ? 'Ẩn cài đặt' : 'Cài đặt'}
              </button>
            </div>
          </div>

          {(workerState !== 'ready' || showBridgeSetup) && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-neutral-800 bg-neutral-900/60 p-2.5">
              <input
                type="password"
                autoComplete="off"
                value={token}
                onChange={(event) => {
                  setToken(event.target.value)
                  setRemainingLocalJobs(undefined)
                }}
                placeholder="Dán mã kết nối 64 ký tự từ Bridge (tự lưu 1 lần duy nhất)"
                className="flex-1 min-w-[200px] rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-1.5 text-xs text-white placeholder:text-neutral-500"
              />
              <button
                type="button"
                onClick={checkConnection}
                disabled={checkingConnection}
                className="rounded-lg border border-neutral-700 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700 disabled:opacity-40"
              >
                {checkingConnection ? 'Đang kiểm tra…' : 'Kết nối'}
              </button>
              <a
                href="http://127.0.0.1:4317"
                target="_blank"
                rel="noreferrer"
                className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
              >
                Lấy mã ↗
              </a>
            </div>
          )}

          {/* Ultra-simple view: Reference Image + 1 Generate Button */}
          {firstShot && (
            <div className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-4 space-y-3">
              {preparing && (
                <p className="text-xs text-neutral-400">Đang chuẩn bị ảnh sản phẩm…</p>
              )}

              {firstItem?.image && (
                <div className={`grid gap-3 ${isComplete ? 'sm:grid-cols-2' : ''}`}>
                  <Image
                    src={firstItem.image}
                    alt="Ảnh sản phẩm tạo video AI"
                    unoptimized
                    width={360}
                    height={480}
                    className="w-full h-52 object-contain rounded-xl bg-neutral-950 border border-neutral-800"
                  />
                  {isComplete && firstItem.clip?.src && (
                    <video
                      src={firstItem.clip.src}
                      muted
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-52 rounded-xl bg-black border border-emerald-500/40 object-contain"
                    />
                  )}
                </div>
              )}

              <div className="space-y-3">
                {!isComplete ? (
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={generate}
                      disabled={busy || preparing || disabled || !firstItem?.image || !hasValidToken}
                      className="w-full rounded-xl bg-gradient-to-r from-rose-600 to-pink-600 hover:from-rose-500 hover:to-pink-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-rose-900/25 transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                    >
                      {busy ? `Đang tạo video AI… (${elapsedSec}s)` : '✨ Tạo video AI (15 giây)'}
                    </button>
                    {busy && (
                      <div className="space-y-1.5 pt-1">
                        <div className="flex items-center justify-between text-[11px] text-neutral-300">
                          <span>{generationStageText}</span>
                          <span className="font-mono text-rose-300">{generationPercent}%</span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-neutral-950 border border-neutral-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-rose-500 via-pink-500 to-amber-400 transition-all duration-700"
                            style={{width: `${generationPercent}%`}}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3 w-full justify-between">
                    <label className="flex items-center gap-2 text-xs text-emerald-300 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={firstItem.useClip !== false}
                        onChange={(e) => update(firstShot.sceneId, {useClip: e.target.checked})}
                      />
                      Đã gắn clip AI ({firstItem.clip?.durationSec?.toFixed(1)}s) vào video
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        update(firstShot.sceneId, {clip: undefined, fullClip: undefined})
                        setNotice('')
                      }}
                      disabled={busy || disabled}
                      className="rounded-lg border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 px-3 py-1.5 text-xs text-neutral-200 cursor-pointer"
                    >
                      Tạo lại clip khác
                    </button>
                  </div>
                )}
              </div>

              {notice && (
                <p
                  role="status"
                  className={`text-xs leading-relaxed ${
                    notice.includes('thành công') || notice.includes('sẵn sàng')
                      ? 'text-emerald-300'
                      : 'text-amber-200'
                  }`}
                >
                  {notice}
                </p>
              )}

              <details className="text-[11px] text-neutral-500 pt-1">
                <summary className="cursor-pointer hover:text-neutral-300 select-none">
                  Đổi ảnh / nạp file MP4 có sẵn
                </summary>
                <div className="mt-2.5 space-y-2.5">
                  {firstItem?.originalImage && (
                    <VidsReferenceEditor
                      original={firstItem.originalImage}
                      suggested={firstShot.referenceCrop}
                      disabled={!!(busy || preparing || disabled || firstItem.clip?.status === 'pending')}
                      onApply={(crop, file) => {
                        void applyReference(firstShot, crop, file)
                      }}
                    />
                  )}
                  <label className="block text-xs text-neutral-400">
                    Nạp trực tiếp file MP4 (tối đa 32 MB):
                    <input
                      type="file"
                      accept="video/mp4"
                      disabled={busy || preparing || disabled || !firstItem?.image}
                      onChange={(event) => {
                        void importClip(firstShot, event.target.files?.[0])
                        event.target.value = ''
                      }}
                      className="mt-1 block w-full text-[11px]"
                    />
                  </label>
                </div>
              </details>
            </div>
          )}

          {!shots.length && (
            <p className="text-xs text-amber-200">
              Chưa có ảnh sản phẩm. Hãy hoàn tất bước phân tích sản phẩm trước.
            </p>
          )}
        </div>
      )}
    </section>
  )
}
