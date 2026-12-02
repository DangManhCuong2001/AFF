'use client'

import React, {useState} from 'react'
import dynamic from 'next/dynamic'
import type {FashionProductKind, LinaShot, SellerView} from '@/engines/fashion/lina-v2'
import type {FashionVideoPlan} from '@/engines/fashion/lina-v2-video'
import type {FashionOutfitReview} from '@/engines/fashion/fashion-outfit-review'
import type {
  FashionAffiliateScript,
  FashionAffiliateConcept,
  FashionAffiliateScene,
} from '@/engines/fashion/fashion-planner'
import {FashionCommerceVideo} from '@/remotion/FashionCommerceVideo'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const RemotionPlayer = dynamic<any>(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  () => import('@remotion/player').then((mod) => mod.Player as any),
  { ssr: false },
)

const LOCAL_BRIDGE = 'http://127.0.0.1:4317'

interface BridgeJobPayload {
  clipId: string
  kind: 'generate'
  engine: 'fashion-ingredients'
  images: string[]
  prompt: string
  confirmGeneration: boolean
  durationSec: number
}

const PRODUCT_KINDS: Array<{id: FashionProductKind; label: string; icon: string; defaultDetail: LinaShot}> = [
  {id: 'apparel', label: 'Quần áo / Váy đầm', icon: '👗', defaultDetail: 'half_body_front'},
  {id: 'bag', label: 'Túi xách / Balo', icon: '👜', defaultDetail: 'hand_detail'},
  {id: 'shoes', label: 'Giày dép / Guốc', icon: '👠', defaultDetail: 'half_body_front'},
  {id: 'jewelry', label: 'Trang sức / Dây chuyền', icon: '💍', defaultDetail: 'face_detail'},
  {id: 'watch', label: 'Đồng hồ', icon: '⌚', defaultDetail: 'hand_detail'},
  {id: 'eyewear', label: 'Kính mắt', icon: '🕶️', defaultDetail: 'face_detail'},
  {id: 'hair_accessory', label: 'Phụ kiện tóc', icon: '🎀', defaultDetail: 'face_detail'},
]

const CONCEPTS: Array<{id: FashionAffiliateConcept; label: string; desc: string}> = [
  {id: 'fit-hack', label: 'Hack dáng / Che khuyết điểm', desc: 'Nhấn mạnh tôn dáng, thon gọn, tự tin'},
  {id: 'ootd-lookbook', label: 'Gợi ý phối đồ OOTD', desc: 'Mix & match đi làm, đi chơi, lookbook trend'},
  {id: 'fabric-quality', label: 'Chất vải & Độ hoàn thiện', desc: 'Cận cảnh chất liệu cao cấp, đường may tỉ mỉ'},
  {id: 'must-have', label: 'Item nhất định phải có', desc: 'Món đồ quốc dân, giá hời, săn voucher'},
]

const SELLER_VIEWS_OPTIONS: Array<{id: SellerView; label: string; desc: string}> = [
  {id: 'front', label: 'Mặt trước (Front)', desc: 'Bắt buộc cho full-body và half-body'},
  {id: 'three_quarter', label: 'Nghiêng 3/4', desc: 'Góc nhìn nghiêng của sản phẩm'},
  {id: 'side', label: 'Mặt bên (Side)', desc: 'Góc nhìn ngang cạnh'},
  {id: 'back', label: 'Mặt sau (Back)', desc: 'Mặt lưng sản phẩm'},
  {id: 'detail', label: 'Cận cảnh (Detail)', desc: 'Chi tiết chất liệu hoặc khóa/họa tiết'},
  {id: 'pair', label: 'Cả đôi (Pair)', desc: 'Bắt buộc với giày dép nếu muốn tạo cả 2 chiếc'},
]

interface OutfitCandidateState {
  imageUrl: string
  planSignature: string
  shot: LinaShot
  review: FashionOutfitReview | null
  attestation: string | null
  isGenerating: boolean
  isReviewing: boolean
  error: string | null
}

function detectProductKind(title: string): FashionProductKind {
  const lower = title.toLowerCase()
  if (/túi|balo|ví|clutch|tote/u.test(lower)) return 'bag'
  if (/giày|dép|sandal|guốc|boot|sneaker|cao gót/u.test(lower)) return 'shoes'
  if (/dây chuyền|vòng tay|nhẫn|khuyên tai|hoa tai|bông tai|trang sức/u.test(lower)) return 'jewelry'
  if (/đồng hồ|watch/u.test(lower)) return 'watch'
  if (/kính|gọng kính|tròng kính/u.test(lower)) return 'eyewear'
  if (/kẹp tóc|băng đô|cột tóc|scrunchie|nơ|phụ kiện tóc/u.test(lower)) return 'hair_accessory'
  return 'apparel'
}

export function FashionStudio() {
  // 0. TikTok Shop Import URL State
  const [tiktokUrl, setTiktokUrl] = useState('')
  const [importingUrl, setImportingUrl] = useState(false)
  const [importNotice, setImportNotice] = useState<string | null>(null)

  // 1. Product Input
  const [productName, setProductName] = useState('')
  const [productPrice, setProductPrice] = useState('199.000')
  const [productKind, setProductKind] = useState<FashionProductKind>('apparel')
  const [sellerViews, setSellerViews] = useState<SellerView[]>(['front'])
  const [verifiedDetails, setVerifiedDetails] = useState('Chất liệu mềm mại, đường may sắc nét, chuẩn dáng')
  const [sellerImage, setSellerImage] = useState<string | null>(null)

  // 2. Affiliate Script (Kịch bản 16 giây từ đầu)
  const [selectedConcept, setSelectedConcept] = useState<FashionAffiliateConcept>('fit-hack')
  const [script, setScript] = useState<FashionAffiliateScript | null>(null)
  const [isGeneratingScript, setIsGeneratingScript] = useState(false)

  // 3. Outfit Stills
  const [heroOutfit, setHeroOutfit] = useState<OutfitCandidateState>({
    imageUrl: '',
    planSignature: '',
    shot: 'full_body_front',
    review: null,
    attestation: null,
    isGenerating: false,
    isReviewing: false,
    error: null,
  })

  const [detailShot, setDetailShot] = useState<LinaShot>('half_body_front')
  const [detailOutfit, setDetailOutfit] = useState<OutfitCandidateState>({
    imageUrl: '',
    planSignature: '',
    shot: 'half_body_front',
    review: null,
    attestation: null,
    isGenerating: false,
    isReviewing: false,
    error: null,
  })

  // 4. Video Planning & Bridge
  const [isPlanningVideo, setIsPlanningVideo] = useState(false)
  const [videoPlan, setVideoPlan] = useState<FashionVideoPlan | null>(null)
  const [bridgeJobs, setBridgeJobs] = useState<BridgeJobPayload[] | null>(null)
  const [planError, setPlanError] = useState<string | null>(null)

  // Bridge Interaction
  const [bridgeToken, setBridgeToken] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('vipee_vids_bridge_token') || ''
    }
    return ''
  })
  const [bridgeStatus, setBridgeStatus] = useState<'unknown' | 'ready' | 'offline'>('unknown')
  const [runningJobIndex, setRunningJobIndex] = useState<number | null>(null)
  const [completedClips, setCompletedClips] = useState<Array<{clipId: string; videoUrl: string; blob?: Blob}>>([])
  const [bridgeLog, setBridgeLog] = useState<string>('')

  // 5. Final Video Stitching
  const [isStitching, setIsStitching] = useState(false)
  const [stitchedVideoUrl, setStitchedVideoUrl] = useState<string | null>(null)

  // Update default detail shot when productKind changes
  const handleProductKindChange = (kind: FashionProductKind) => {
    setProductKind(kind)
    const def = PRODUCT_KINDS.find(p => p.id === kind)?.defaultDetail || 'half_body_front'
    setDetailShot(def)
    setDetailOutfit(prev => ({...prev, shot: def, review: null, attestation: null, imageUrl: ''}))
    setVideoPlan(null)
    setBridgeJobs(null)
    setScript(null)
  }

  // Handle seller views toggle
  const toggleView = (view: SellerView) => {
    setSellerViews(prev => {
      if (prev.includes(view)) {
        return prev.filter(v => v !== view)
      }
      return [...prev, view]
    })
  }

  // Upload seller image
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      alert('Vui lòng chọn file hình ảnh (JPEG, PNG, WebP).')
      return
    }
    const reader = new FileReader()
    reader.onload = (event) => {
      const dataUrl = event.target?.result as string
      setSellerImage(dataUrl)
      setHeroOutfit(prev => ({...prev, imageUrl: '', review: null, attestation: null}))
      setDetailOutfit(prev => ({...prev, imageUrl: '', review: null, attestation: null}))
      setVideoPlan(null)
    }
    reader.readAsDataURL(file)
  }

  // Handle TikTok Shop URL Import
  const handleImportUrl = async () => {
    if (!tiktokUrl.trim()) return
    setImportingUrl(true)
    setImportNotice(null)

    try {
      const res = await fetch('/api/products/import-url', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({url: tiktokUrl.trim()}),
      })
      const data = await res.json()

      if (data.success && data.product) {
        const title =
          data.product.name && !data.product.name.toLowerCase().includes('security check')
            ? data.product.name
            : ''
        if (title) setProductName(title)

        let formattedPrice = productPrice
        if (data.product.price) {
          formattedPrice = new Intl.NumberFormat('vi-VN').format(data.product.price)
          setProductPrice(formattedPrice)
        }

        const detectedKind = detectProductKind(title)
        handleProductKindChange(detectedKind)

        // Find primary image or first image
        const assets = data.product.assets || []
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const primaryAsset = assets.find((a: any) => a.isPrimary) || assets[0]
        if (primaryAsset) {
          if (primaryAsset.dataUrl) {
            setSellerImage(primaryAsset.dataUrl)
          } else if (primaryAsset.url) {
            try {
              const imgRes = await fetch('/api/assets/analysis-image', {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({url: primaryAsset.url}),
              })
              if (imgRes.ok) {
                const blob = await imgRes.blob()
                const reader = new FileReader()
                reader.onload = (e) => {
                  if (e.target?.result) setSellerImage(e.target.result as string)
                }
                reader.readAsDataURL(blob)
              }
            } catch {
              // fallback
            }
          }
        }

        setImportNotice('✓ Đã tự động cào tên, giá và ảnh từ TikTok Shop!')

        // Auto trigger script generation
        if (title) {
          fetch('/api/fashion/script', {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              productName: title,
              productKind: detectedKind,
              price: formattedPrice,
              verifiedVisibleDetails: verifiedDetails.split(',').map((s) => s.trim()).filter(Boolean),
              concept: selectedConcept,
            }),
          })
            .then((r) => r.json())
            .then((sData) => {
              if (sData.script) setScript(sData.script)
            })
            .catch(() => {})
        }
      } else {
        setImportNotice(`Lỗi: ${data.message || 'Không thể lấy dữ liệu sản phẩm.'}`)
      }
    } catch (err) {
      setImportNotice(`Lỗi import: ${err instanceof Error ? err.message : 'Lỗi kết nối'}`)
    } finally {
      setImportingUrl(false)
    }
  }

  // Generate Affiliate Script (16 seconds)
  const handleGenerateScript = async () => {
    if (!productName.trim()) {
      alert('Vui lòng nhập tên sản phẩm trước khi lập kịch bản.')
      return
    }
    setIsGeneratingScript(true)
    try {
      const res = await fetch('/api/fashion/script', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          productName,
          productKind,
          price: productPrice,
          verifiedVisibleDetails: verifiedDetails.split(',').map(s => s.trim()).filter(Boolean),
          concept: selectedConcept,
        }),
      })
      const data = await res.json()
      if (res.ok && data.script) {
        setScript(data.script)
      } else {
        alert(`Không thể tạo kịch bản: ${data.error || 'Lỗi không xác định'}`)
      }
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi kết nối')
    } finally {
      setIsGeneratingScript(false)
    }
  }

  // Generate and Review an Outfit Still
  const generateAndReviewOutfit = async (isHero: boolean) => {
    if (!sellerImage) {
      alert('Vui lòng tải lên ảnh sản phẩm của người bán trước.')
      return
    }

    const shot = isHero ? 'full_body_front' : detailShot
    const setOutfit = isHero ? setHeroOutfit : setDetailOutfit

    setOutfit(prev => ({...prev, isGenerating: true, error: null}))

    try {
      // 1. Call Outfit Generation API
      const genRes = await fetch('/api/fashion/outfit', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          productKind,
          shot,
          sellerViews,
          verifiedVisibleDetails: verifiedDetails.split(',').map(s => s.trim()).filter(Boolean),
          productReference: {
            assetId: `seller-${shot}`,
            dataUrl: sellerImage,
          },
        }),
      })

      const genData = await genRes.json()
      if (!genRes.ok || genData.status !== 'generated') {
        const issues = genData.issues?.join(', ') || genData.message || 'Lỗi khi tạo ảnh'
        setOutfit(prev => ({...prev, isGenerating: false, error: `Tạo ảnh không thành công: ${issues}`}))
        return
      }

      setOutfit(prev => ({
        ...prev,
        imageUrl: genData.imageUrl,
        planSignature: genData.planSignature,
        shot,
        isGenerating: false,
        isReviewing: true,
      }))

      // 2. Call Outfit Review Quality Gate API
      const reviewRes = await fetch('/api/fashion/outfit/review', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          productKind,
          shot,
          sellerViews,
          verifiedVisibleDetails: verifiedDetails.split(',').map(s => s.trim()).filter(Boolean),
          sellerReference: sellerImage,
          outfitCandidate: genData.imageUrl,
          planSignature: genData.planSignature,
        }),
      })

      const reviewData = await reviewRes.json()
      if (!reviewRes.ok || !reviewData.report) {
        setOutfit(prev => ({
          ...prev,
          isReviewing: false,
          error: `Lỗi kiểm duyệt: ${reviewData.error || 'Review thất bại'}`,
        }))
        return
      }

      setOutfit(prev => ({
        ...prev,
        review: reviewData.report,
        attestation: reviewData.attestation || null,
        isReviewing: false,
      }))
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lỗi hệ thống'
      setOutfit(prev => ({...prev, isGenerating: false, isReviewing: false, error: msg}))
    }
  }

  // Plan 16-second Video
  const handlePlanVideo = async () => {
    if (!sellerImage || !heroOutfit.attestation || !detailOutfit.attestation) {
      alert('Cả 2 ảnh outfit (Hero và Detail) phải có chứng thực PASS từ server trước khi tạo video.')
      return
    }

    setIsPlanningVideo(true)
    setPlanError(null)

    try {
      const res = await fetch('/api/fashion/video/plan', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          productKind,
          sellerViews,
          sellerProductImage: sellerImage,
          hero: {
            imageUrl: heroOutfit.imageUrl,
            shot: heroOutfit.shot,
            planSignature: heroOutfit.planSignature,
            review: heroOutfit.review,
            attestation: heroOutfit.attestation,
          },
          detail: {
            imageUrl: detailOutfit.imageUrl,
            shot: detailOutfit.shot,
            planSignature: detailOutfit.planSignature,
            review: detailOutfit.review,
            attestation: detailOutfit.attestation,
          },
          verifiedVisibleDetails: verifiedDetails.split(',').map(s => s.trim()).filter(Boolean),
        }),
      })

      const data = await res.json()
      if (!res.ok || data.status !== 'ready') {
        const issues = data.issues?.join(', ') || data.message || data.error || 'Không thể lập kế hoạch'
        setPlanError(`Lỗi lập kế hoạch: ${issues}`)
        setIsPlanningVideo(false)
        return
      }

      setVideoPlan(data.plan)
      setBridgeJobs(data.bridgeJobs)
      setIsPlanningVideo(false)
    } catch (err) {
      setPlanError(err instanceof Error ? err.message : 'Lỗi lập kế hoạch video')
      setIsPlanningVideo(false)
    }
  }

  // Check local Google Vids Bridge connection
  const checkBridge = async () => {
    try {
      setBridgeLog('Đang kết nối tới bridge 127.0.0.1:4317...')
      const res = await fetch(`${LOCAL_BRIDGE}/status`, {
        headers: bridgeToken ? {Authorization: `Bearer ${bridgeToken}`} : {},
      })
      if (res.ok || res.status === 401) {
        setBridgeStatus('ready')
        setBridgeLog('✓ Bridge đang chạy. Đảm bảo bạn đã nhập token pairing và extension đã sẵn sàng.')
      } else {
        setBridgeStatus('offline')
        setBridgeLog(`Không thể kết nối (HTTP ${res.status}).`)
      }
    } catch {
      setBridgeStatus('offline')
      setBridgeLog('Không tìm thấy local bridge. Hãy chạy "pnpm vids:bridge" trong terminal.')
    }
  }

  // Dispatch single job to Google Vids Bridge
  const dispatchJobToBridge = async (jobIndex: number) => {
    if (!bridgeJobs || !bridgeJobs[jobIndex]) return
    const jobPayload = bridgeJobs[jobIndex]

    setRunningJobIndex(jobIndex)
    setBridgeLog(`Đang gửi Clip ${jobIndex + 1} (${jobPayload.clipId}) sang Google Vids...`)

    try {
      const response = await fetch(`${LOCAL_BRIDGE}/jobs`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(bridgeToken ? {Authorization: `Bearer ${bridgeToken}`} : {}),
        },
        body: JSON.stringify(jobPayload),
      })

      const jobData = await response.json()
      if (!response.ok) {
        throw new Error(jobData.error || `Bridge từ chối tác vụ (HTTP ${response.status})`)
      }

      const jobId = jobData.id
      setBridgeLog(`Clip ${jobIndex + 1} đã được tiếp nhận (Job ID: ${jobId.slice(0, 8)}). Đang đợi extension và Vids tạo video...`)

      // Poll job status
      const pollInterval = setInterval(async () => {
        try {
          const statusRes = await fetch(`${LOCAL_BRIDGE}/jobs/${jobId}`, {
            headers: bridgeToken ? {Authorization: `Bearer ${bridgeToken}`} : {},
          })
          const statusData = await statusRes.json()

          if (statusData.status === 'complete') {
            clearInterval(pollInterval)
            setBridgeLog(`✓ Clip ${jobIndex + 1} đã tạo xong! Đang tải file MP4...`)

            // Download MP4
            const dlRes = await fetch(`${LOCAL_BRIDGE}/jobs/${jobId}/result`, {
              headers: bridgeToken ? {Authorization: `Bearer ${bridgeToken}`} : {},
            })
            if (!dlRes.ok) throw new Error('Không thể tải file kết quả từ bridge.')
            const blob = await dlRes.blob()
            const videoUrl = URL.createObjectURL(blob)

            setCompletedClips(prev => [
              ...prev.filter(c => c.clipId !== jobPayload.clipId),
              {clipId: jobPayload.clipId, videoUrl, blob},
            ])
            setRunningJobIndex(null)
            setBridgeLog(`✓ Đã nhận Clip ${jobIndex + 1} thành công. Hãy kiểm tra clip trước khi chuyển sang bước ghép hoàn chỉnh.`)
          } else if (statusData.status === 'failed') {
            clearInterval(pollInterval)
            setRunningJobIndex(null)
            setBridgeLog(`Clip ${jobIndex + 1} thất bại: ${statusData.error || 'Lỗi không xác định'}`)
          } else {
            setBridgeLog(`Clip ${jobIndex + 1} đang xử lý trong Google Vids (${statusData.status}). Vui lòng giữ tab Vids mở...`)
          }
        } catch (pollErr) {
          clearInterval(pollInterval)
          setRunningJobIndex(null)
          setBridgeLog(`Lỗi kiểm tra tiến độ: ${pollErr instanceof Error ? pollErr.message : 'Mất kết nối'}`)
        }
      }, 4000)
    } catch (err) {
      setRunningJobIndex(null)
      setBridgeLog(`Lỗi gửi job: ${err instanceof Error ? err.message : 'Không gửi được'}`)
    }
  }

  // Stitch 2 Clips into 1 Final 16s MP4 via Server API
  const handleStitchVideo = async () => {
    const heroClip = completedClips.find(c => c.clipId === 'hero')
    const detailClip = completedClips.find(c => c.clipId === 'detail')

    if (!heroClip?.blob || !detailClip?.blob) {
      alert('Cần có đủ 2 clip MP4 đã tạo từ Google Vids để ghép thành video hoàn chỉnh.')
      return
    }

    setIsStitching(true)
    try {
      const formData = new FormData()
      formData.append('heroClip', heroClip.blob, 'hero.mp4')
      formData.append('detailClip', detailClip.blob, 'detail.mp4')
      formData.append('bgmVolume', '0.15')

      const res = await fetch('/api/fashion/video/render', {
        method: 'POST',
        body: formData,
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.message || 'Không thể ghép video')
      }

      const stitchedBlob = await res.blob()
      const url = URL.createObjectURL(stitchedBlob)
      setStitchedVideoUrl(url)
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Lỗi ghép video')
    } finally {
      setIsStitching(false)
    }
  }

  // Render Quality Review Report Card
  const renderReviewCard = (outfit: OutfitCandidateState, title: string) => {
    const {review, isReviewing, isGenerating, attestation, error} = outfit

    return (
      <div className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="font-semibold text-sm text-neutral-200">{title}</span>
          {review && (
            <span
              className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider ${
                review.verdict === 'pass'
                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                  : review.verdict === 'review'
                  ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                  : 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
              }`}
            >
              {review.verdict}
            </span>
          )}
        </div>

        {outfit.imageUrl && (
          <div className="relative aspect-[9/16] max-h-72 w-full rounded-lg overflow-hidden border border-neutral-800 bg-black flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={outfit.imageUrl} alt={title} className="object-contain h-full w-full" />
          </div>
        )}

        {isGenerating && (
          <div className="p-3 rounded-lg bg-neutral-800/40 text-xs text-neutral-300 flex items-center gap-2">
            <span className="animate-spin text-rose-400">🌀</span> Đang sinh ảnh outfit studio (Cloudflare FLUX.2)...
          </div>
        )}

        {isReviewing && (
          <div className="p-3 rounded-lg bg-neutral-800/40 text-xs text-neutral-300 flex items-center gap-2">
            <span className="animate-spin text-amber-400">🔍</span> Quality Gate đang kiểm định sản phẩm &amp; nhận diện Lina...
          </div>
        )}

        {error && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-800/60 text-xs text-rose-300">
            {error}
          </div>
        )}

        {review && (
          <div className="space-y-2 pt-2 border-t border-neutral-800/80 text-xs">
            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="bg-neutral-800/50 p-1.5 rounded flex justify-between">
                <span className="text-neutral-400">Lina Face:</span>
                <span className={review.identity === 'match' ? 'text-emerald-400' : 'text-amber-400'}>{review.identity}</span>
              </div>
              <div className="bg-neutral-800/50 p-1.5 rounded flex justify-between">
                <span className="text-neutral-400">Sản phẩm:</span>
                <span className={review.product === 'match' ? 'text-emerald-400' : 'text-rose-400'}>{review.product}</span>
              </div>
              <div className="bg-neutral-800/50 p-1.5 rounded flex justify-between">
                <span className="text-neutral-400">Dáng/Giải phẫu:</span>
                <span className={review.anatomy === 'valid' ? 'text-emerald-400' : 'text-rose-400'}>{review.anatomy}</span>
              </div>
              <div className="bg-neutral-800/50 p-1.5 rounded flex justify-between">
                <span className="text-neutral-400">Góc nhìn:</span>
                <span className={review.view === 'supported' ? 'text-emerald-400' : 'text-amber-400'}>{review.view}</span>
              </div>
            </div>

            {attestation && (
              <div className="text-[11px] text-emerald-400 flex items-center gap-1 font-mono pt-1">
                <span>✓</span> Đã chứng thực bảo mật từ server (SHA-256 bound)
              </div>
            )}

            {review.issues && review.issues.length > 0 && (
              <div className="pt-2 text-[11px] space-y-1">
                <span className="text-amber-300 font-semibold">Cần lưu ý:</span>
                {review.issues.map((iss, i) => (
                  <p key={i} className="text-neutral-400 pl-2 border-l border-amber-500/30">
                    • [{iss.kind}] {iss.detail}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  const heroClip = completedClips.find(c => c.clipId === 'hero')
  const detailClip = completedClips.find(c => c.clipId === 'detail')
  const bothClipsReady = Boolean(heroClip && detailClip)

  return (
    <div className="space-y-8 animate-fadeIn max-w-5xl mx-auto pb-16">
      {/* Header Banner */}
      <div className="rounded-2xl border border-rose-500/20 bg-gradient-to-r from-rose-950/30 via-neutral-900 to-neutral-950 p-6 space-y-2">
        <div className="flex items-center gap-2">
          <span className="text-2xl">👗</span>
          <h2 className="text-xl font-bold text-white">Studio Video TikTok Affiliate Thời Trang — Lina v2.1 Engine</h2>
          <span className="text-xs uppercase px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 font-mono">
            Script-First 16 Giây
          </span>
        </div>
        <p className="text-xs text-neutral-400 leading-relaxed max-w-3xl">
          Quy trình chuẩn affiliate: <strong>Lập kịch bản 16s từ đầu</strong> (Hook giật tít + Lời thoại + CTA giỏ hàng TikTok) $\rightarrow$ Sinh ảnh outfit Lina $\rightarrow$ Tạo 2 clip AI qua Google Vids $\rightarrow$ Ghép thành 1 video 16s hoàn chỉnh chuyển đổi cao.
        </p>
      </div>

      {/* Step 1: Product & Angles Input */}
      <div className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-6 space-y-6">
        <h3 className="text-base font-semibold text-neutral-200 flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-rose-600/30 text-rose-400 flex items-center justify-center text-xs">1</span>
          Thông tin sản phẩm &amp; Bằng chứng thị giác
        </h3>

        {/* TikTok Shop URL Auto-Import Box */}
        <div className="p-4 rounded-xl border border-rose-500/30 bg-rose-950/20 space-y-3">
          <label className="block text-xs font-bold text-rose-300">
            🔗 Dán link sản phẩm TikTok Shop (Tự động cào ảnh, tên, giá &amp; viết kịch bản)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={tiktokUrl}
              onChange={e => setTiktokUrl(e.target.value)}
              placeholder="Dán link sản phẩm TikTok Shop (https://vt.tiktok.com/... hoặc link shop)"
              className="flex-1 bg-neutral-950 border border-neutral-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-neutral-500 focus:outline-none focus:border-rose-500"
            />
            <button
              type="button"
              onClick={handleImportUrl}
              disabled={importingUrl || !tiktokUrl.trim()}
              className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-bold text-white transition cursor-pointer flex items-center gap-1.5 shrink-0"
            >
              {importingUrl ? 'Đang cào dữ liệu...' : '⚡ Import tự động'}
            </button>
          </div>
          {importNotice && (
            <p className="text-[11px] text-emerald-400 font-medium">
              {importNotice}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">Tên sản phẩm thời trang</label>
              <input
                type="text"
                value={productName}
                onChange={e => setProductName(e.target.value)}
                placeholder="Ví dụ: Váy hoa nhí dáng xòe cổ V tay lỡ"
                className="w-full rounded-xl border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-xs text-white placeholder-neutral-600 focus:border-rose-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1.5">Giá bán (đ)</label>
                <input
                  type="text"
                  value={productPrice}
                  onChange={e => setProductPrice(e.target.value)}
                  placeholder="199.000"
                  className="w-full rounded-xl border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-xs text-white placeholder-neutral-600 focus:border-rose-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-300 mb-1.5">Góc kể chuyện (Concept)</label>
                <select
                  value={selectedConcept}
                  onChange={e => setSelectedConcept(e.target.value as FashionAffiliateConcept)}
                  className="w-full rounded-xl border border-neutral-800 bg-neutral-950 px-3 py-2.5 text-xs text-neutral-200 focus:outline-none focus:border-rose-500"
                >
                  {CONCEPTS.map(c => (
                    <option key={c.id} value={c.id}>{c.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">Phân loại phụ kiện / trang phục</label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {PRODUCT_KINDS.map(kind => (
                  <button
                    key={kind.id}
                    type="button"
                    onClick={() => handleProductKindChange(kind.id)}
                    className={`p-2.5 rounded-xl border text-left flex items-center gap-2 text-xs transition ${
                      productKind === kind.id
                        ? 'border-rose-500/80 bg-rose-950/40 text-white font-medium ring-1 ring-rose-500/40'
                        : 'border-neutral-800 bg-neutral-950/50 text-neutral-400 hover:text-white hover:border-neutral-700'
                    }`}
                  >
                    <span>{kind.icon}</span>
                    <span className="truncate">{kind.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">Chi tiết nhìn thấy được (Cách nhau bằng dấu phẩy)</label>
              <input
                type="text"
                value={verifiedDetails}
                onChange={e => setVerifiedDetails(e.target.value)}
                placeholder="Màu sắc, họa tiết, cổ áo, tay áo..."
                className="w-full rounded-xl border border-neutral-800 bg-neutral-950 px-3.5 py-2.5 text-xs text-white placeholder-neutral-600 focus:border-rose-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">Góc nhìn có trong ảnh người bán (Seller Views)</label>
              <div className="grid grid-cols-2 gap-2">
                {SELLER_VIEWS_OPTIONS.map(view => {
                  const isChecked = sellerViews.includes(view.id)
                  return (
                    <button
                      key={view.id}
                      type="button"
                      onClick={() => toggleView(view.id)}
                      className={`p-2.5 rounded-xl border text-left text-xs transition ${
                        isChecked
                          ? 'border-rose-500/70 bg-rose-950/30 text-rose-200'
                          : 'border-neutral-800 bg-neutral-950/40 text-neutral-400 hover:border-neutral-700'
                      }`}
                    >
                      <div className="font-semibold flex items-center justify-between">
                        <span>{view.label}</span>
                        {isChecked && <span>✓</span>}
                      </div>
                      <div className="text-[10px] text-neutral-500 mt-0.5">{view.desc}</div>
                    </button>
                  )
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-300 mb-1.5">Ảnh sản phẩm gốc từ người bán</label>
              <div className="flex items-center gap-4">
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageUpload}
                  className="block text-xs text-neutral-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-rose-500/20 file:text-rose-300 hover:file:bg-rose-500/30 cursor-pointer"
                />
                {sellerImage && (
                  <div className="w-14 h-14 rounded-lg overflow-hidden border border-neutral-700 shrink-0 bg-black">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={sellerImage} alt="Seller preview" className="w-full h-full object-cover" />
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Step 2: Affiliate Script Planning (Kịch bản 16 giây từ đầu) */}
      <div className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h3 className="text-base font-semibold text-neutral-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-rose-600/30 text-rose-400 flex items-center justify-center text-xs">2</span>
            Kịch bản TikTok Affiliate 16 giây (Lập từ đầu)
          </h3>
          <button
            type="button"
            onClick={handleGenerateScript}
            disabled={isGeneratingScript || !productName.trim()}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 disabled:opacity-40 text-xs font-bold text-white shadow transition cursor-pointer"
          >
            {isGeneratingScript ? 'Đang viết kịch bản...' : script ? 'Viết lại kịch bản AI' : '✨ Tạo kịch bản Affiliate AI'}
          </button>
        </div>

        {script ? (
          <div className="space-y-4 pt-2">
            {/* Hook Headline */}
            <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-950/20 space-y-1.5">
              <label className="block text-[11px] font-bold text-rose-300 uppercase tracking-wider">
                🎯 Hook Headline (Giật tít chữ to 3 giây đầu video)
              </label>
              <input
                type="text"
                value={script.hookHeadline}
                onChange={e => setScript({...script, hookHeadline: e.target.value})}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-rose-500"
              />
            </div>

            {/* 2 Scenes Script Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Scene 1 Card */}
              <div className="p-4 rounded-xl border border-neutral-800 bg-neutral-950/70 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-200">Cảnh 1: Hero &amp; Hook (0s - 8s)</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-neutral-400">8 giây</span>
                </div>
                <div>
                  <label className="block text-[10px] text-neutral-400 mb-1">Lời thoại thuyết minh / Phụ đề Cảnh 1</label>
                  <textarea
                    rows={3}
                    value={script.scenes[0].spokenNarration}
                    onChange={e => {
                      const scenes: [FashionAffiliateScene, FashionAffiliateScene] = [
                        {...script.scenes[0], spokenNarration: e.target.value},
                        {...script.scenes[1]},
                      ]
                      setScript({...script, scenes})
                    }}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg p-2.5 text-xs text-neutral-200 focus:outline-none focus:border-rose-500 leading-relaxed"
                  />
                </div>
                <div className="text-[11px] text-neutral-400 bg-neutral-900/60 p-2 rounded border border-neutral-800/80">
                  <span className="text-rose-400 font-medium">Chỉ đạo chuyển động: </span>
                  {script.scenes[0].motionDirection}
                </div>
              </div>

              {/* Scene 2 Card */}
              <div className="p-4 rounded-xl border border-neutral-800 bg-neutral-950/70 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-neutral-200">Cảnh 2: Chất liệu &amp; Chốt đơn (8s - 16s)</span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-neutral-800 text-neutral-400">8 giây</span>
                </div>
                <div>
                  <label className="block text-[10px] text-neutral-400 mb-1">Lời thoại thuyết minh / Phụ đề Cảnh 2</label>
                  <textarea
                    rows={3}
                    value={script.scenes[1].spokenNarration}
                    onChange={e => {
                      const scenes: [FashionAffiliateScene, FashionAffiliateScene] = [
                        {...script.scenes[0]},
                        {...script.scenes[1], spokenNarration: e.target.value},
                      ]
                      setScript({...script, scenes})
                    }}
                    className="w-full bg-neutral-900 border border-neutral-800 rounded-lg p-2.5 text-xs text-neutral-200 focus:outline-none focus:border-rose-500 leading-relaxed"
                  />
                </div>
                <div className="text-[11px] text-neutral-400 bg-neutral-900/60 p-2 rounded border border-neutral-800/80">
                  <span className="text-amber-400 font-medium">Chỉ đạo chuyển động: </span>
                  {script.scenes[1].motionDirection}
                </div>
              </div>
            </div>

            {/* CTA Giỏ hàng */}
            <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-950/20 space-y-1.5">
              <label className="block text-[11px] font-bold text-amber-300 uppercase tracking-wider">
                🛒 CTA Kêu gọi mua hàng giỏ hàng TikTok (Hiển thị 7s - 16s)
              </label>
              <input
                type="text"
                value={script.ctaText}
                onChange={e => setScript({...script, ctaText: e.target.value})}
                className="w-full bg-neutral-950 border border-neutral-800 rounded-lg px-3 py-2 text-xs font-semibold text-white focus:outline-none focus:border-amber-500"
              />
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-xl border border-dashed border-neutral-800 text-center space-y-2">
            <p className="text-xs text-neutral-400">
              Nhập tên sản phẩm rồi bấm <strong>Tạo kịch bản Affiliate AI</strong> để hệ thống xây dựng kịch bản 16 giây chuẩn TikTok trước khi tạo ảnh và video.
            </p>
          </div>
        )}
      </div>

      {/* Step 3: Hero & Detail Outfit Generation */}
      <div className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-6 space-y-6">
        <h3 className="text-base font-semibold text-neutral-200 flex items-center gap-2">
          <span className="w-6 h-6 rounded-full bg-rose-600/30 text-rose-400 flex items-center justify-center text-xs">3</span>
          Tạo ảnh Outfit Studio &amp; Kiểm duyệt chất lượng (Quality Gate)
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Hero Outfit Column */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-white">Hero Outfit (Toàn thân)</h4>
                <p className="text-[11px] text-neutral-400">Phục vụ Cảnh 1 kịch bản</p>
              </div>
              <button
                type="button"
                disabled={!sellerImage || heroOutfit.isGenerating || heroOutfit.isReviewing}
                onClick={() => generateAndReviewOutfit(true)}
                className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white transition cursor-pointer"
              >
                {heroOutfit.imageUrl ? 'Tạo lại Hero' : 'Sinh & Duyệt Hero'}
              </button>
            </div>

            {renderReviewCard(heroOutfit, 'Hero Outfit Still')}
          </div>

          {/* Detail Outfit Column */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-white">Detail Outfit (Cận cảnh)</h4>
                <p className="text-[11px] text-neutral-400">Phục vụ Cảnh 2 kịch bản</p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  value={detailShot}
                  onChange={e => setDetailShot(e.target.value as LinaShot)}
                  disabled={detailOutfit.isGenerating || detailOutfit.isReviewing}
                  className="rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-1.5 text-xs text-neutral-300"
                >
                  <option value="half_body_front">Nửa thân trên (Half body)</option>
                  <option value="face_detail">Cận mặt (Face detail)</option>
                  <option value="hand_detail">Cận tay (Hand detail)</option>
                </select>
                <button
                  type="button"
                  disabled={!sellerImage || detailOutfit.isGenerating || detailOutfit.isReviewing}
                  onClick={() => generateAndReviewOutfit(false)}
                  className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white transition cursor-pointer"
                >
                  {detailOutfit.imageUrl ? 'Tạo lại Detail' : 'Sinh & Duyệt Detail'}
                </button>
              </div>
            </div>

            {renderReviewCard(detailOutfit, 'Detail Outfit Still')}
          </div>
        </div>

        {/* Proceed to Video Plan */}
        <div className="pt-4 border-t border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="text-xs text-neutral-400">
            {heroOutfit.attestation && detailOutfit.attestation ? (
              <span className="text-emerald-400 font-medium">
                ✓ Cả 2 góc ảnh đã đạt chuẩn Quality Gate và có chữ ký bảo mật từ server.
              </span>
            ) : (
              <span>* Cần sinh và đạt chứng thực PASS cho cả 2 ảnh trước khi lập kế hoạch video.</span>
            )}
          </div>

          <button
            type="button"
            disabled={!heroOutfit.attestation || !detailOutfit.attestation || isPlanningVideo}
            onClick={handlePlanVideo}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-600 hover:from-rose-500 hover:to-amber-500 disabled:opacity-30 text-xs font-bold text-white shadow-lg transition cursor-pointer"
          >
            {isPlanningVideo ? 'Đang lập kế hoạch...' : 'Lập kế hoạch video 16s (Hero + Detail)'}
          </button>
        </div>

        {planError && (
          <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-800 text-xs text-rose-300">
            {planError}
          </div>
        )}
      </div>

      {/* Step 4: Google Vids Bridge Orchestration */}
      {videoPlan && bridgeJobs && (
        <div className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-6 space-y-6">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <h3 className="text-base font-semibold text-neutral-200 flex items-center gap-2">
              <span className="w-6 h-6 rounded-full bg-rose-600/30 text-rose-400 flex items-center justify-center text-xs">4</span>
              Google Vids Bridge Orchestration (Fashion Ingredients 3 ảnh)
            </h3>
            <span className="text-xs font-mono px-3 py-1 rounded-full bg-neutral-800 text-amber-300 border border-neutral-700">
              Tổng thời lượng: 16 giây (2 clips × 8s)
            </span>
          </div>

          {/* Bridge Connection Config */}
          <div className="rounded-xl border border-neutral-800 bg-neutral-950 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <input
                type="password"
                value={bridgeToken}
                onChange={e => {
                  setBridgeToken(e.target.value)
                  localStorage.setItem('vipee_vids_bridge_token', e.target.value)
                }}
                placeholder="Nhập mã Token pairing từ http://127.0.0.1:4317"
                className="flex-1 min-w-[280px] rounded-lg border border-neutral-800 bg-neutral-900 px-3 py-2 text-white placeholder-neutral-600 focus:outline-none focus:border-rose-500"
              />
              <button
                type="button"
                onClick={checkBridge}
                className="px-3.5 py-2 rounded-lg border border-neutral-700 bg-neutral-800 hover:bg-neutral-700 text-white font-medium cursor-pointer"
              >
                Kiểm tra Bridge
              </button>
              {bridgeStatus === 'ready' && (
                <span className="text-[11px] font-medium text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2.5 py-1 rounded-lg">
                  ● Bridge Online
                </span>
              )}
              {bridgeStatus === 'offline' && (
                <span className="text-[11px] font-medium text-rose-400 bg-rose-500/10 border border-rose-500/30 px-2.5 py-1 rounded-lg">
                  ○ Bridge Offline
                </span>
              )}
              <a
                href="http://127.0.0.1:4317"
                target="_blank"
                rel="noreferrer"
                className="text-rose-400 hover:underline py-2"
              >
                Mở Bridge Tab ↗
              </a>
            </div>

            {bridgeLog && (
              <div className="p-2.5 rounded-lg bg-neutral-900 border border-neutral-800 text-[11px] font-mono text-neutral-300">
                {bridgeLog}
              </div>
            )}
          </div>

          {/* Sequential Clips List */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {bridgeJobs.map((job, idx) => {
              const isRunning = runningJobIndex === idx
              const completed = completedClips.find(c => c.clipId === job.clipId)

              return (
                <div key={idx} className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sm text-neutral-200">
                      Clip {idx + 1}: {job.clipId.toUpperCase()} (8 giây)
                    </span>
                    {completed ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                        Đã tạo xong ✓
                      </span>
                    ) : isRunning ? (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 animate-pulse">
                        Đang tạo...
                      </span>
                    ) : (
                      <span className="text-xs text-neutral-500 font-mono">Sẵn sàng</span>
                    )}
                  </div>

                  <p className="text-[11px] text-neutral-400 line-clamp-3 bg-neutral-950 p-2 rounded border border-neutral-800">
                    <span className="text-neutral-500 font-semibold">Prompt: </span>
                    {job.prompt}
                  </p>

                  <div className="text-[11px] text-neutral-400">
                    <span className="text-neutral-500 font-semibold">3 Ingredients: </span>
                    Approved Outfit + Seller Product + Lina Identity
                  </div>

                  {completed ? (
                    <div className="space-y-2">
                      <div className="relative aspect-[9/16] max-h-64 rounded-lg overflow-hidden border border-neutral-800 bg-black">
                        <video controls src={completed.videoUrl} className="w-full h-full object-contain" />
                      </div>
                      <a
                        href={completed.videoUrl}
                        download={`fashion-clip-${job.clipId}.mp4`}
                        className="block text-center py-1.5 px-3 rounded-lg bg-neutral-800 hover:bg-neutral-700 text-xs text-white"
                      >
                        Tải Clip {idx + 1} (MP4) ⬇
                      </a>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={runningJobIndex !== null}
                      onClick={() => dispatchJobToBridge(idx)}
                      className="w-full py-2.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-xs font-semibold text-white transition cursor-pointer"
                    >
                      {isRunning ? 'Đang chạy qua Bridge...' : `Gửi Clip ${idx + 1} sang Google Vids`}
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Step 5: Final Video Stitching & Remotion Affiliate Preview Player */}
      <div className="rounded-2xl border border-neutral-800 bg-neutral-900/40 p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-4">
          <h3 className="text-base font-semibold text-neutral-200 flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-emerald-600/30 text-emerald-400 flex items-center justify-center text-xs">5</span>
            Tổng hợp Video Affiliate 16s Hoàn Chỉnh (Ghép Clip + Nhạc + Giỏ Hàng)
          </h3>
          {bothClipsReady && (
            <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-medium">
              Đủ 2 clip — Sẵn sàng xuất bản
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-start">
          {/* Remotion 9:16 Video Player Preview */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-neutral-300">Xem trước Video TikTok Affiliate (9:16)</span>
              <span className="text-[11px] text-neutral-500">1080×1920 @ 30fps</span>
            </div>

            <div className="relative aspect-[9/16] w-full max-h-[580px] rounded-2xl overflow-hidden border border-neutral-800 bg-black flex items-center justify-center shadow-2xl">
              <RemotionPlayer
                component={FashionCommerceVideo}
                durationInFrames={480}
                compositionWidth={1080}
                compositionHeight={1920}
                fps={30}
                style={{ width: '100%', height: '100%' }}
                controls
                autoPlay={false}
                loop
                inputProps={{
                  heroClipUrl: heroClip?.videoUrl,
                  detailClipUrl: detailClip?.videoUrl,
                  heroImageUrl: heroOutfit.imageUrl,
                  detailImageUrl: detailOutfit.imageUrl,
                  hookHeadline: script?.hookHeadline || 'Bí kíp hack dáng cho nàng',
                  scene1Narration: script?.scenes[0]?.spokenNarration || 'Thiết kế chuẩn phom tôn dáng cực kỳ, che khuyết điểm khéo léo.',
                  scene2Narration: script?.scenes[1]?.spokenNarration || 'Chất vải mềm mát 2 lớp, đang có ưu đãi voucher cực hời.',
                  productName: productName || 'Sản phẩm thời trang nữ',
                  price: productPrice,
                  ctaText: script?.ctaText || 'Bấm giỏ hàng góc trái nhận deal hời 🛍️',
                  bgmAudioUrl: '/music/lofi-beat.mp3',
                  bgmVolume: 0.15,
                }}
              />
            </div>
          </div>

          {/* Export Controls & Final Stitched File */}
          <div className="space-y-5">
            <div className="p-4 rounded-xl border border-neutral-800 bg-neutral-950/60 space-y-3 text-xs">
              <h4 className="font-semibold text-white">Yếu tố cấu thành video 16s:</h4>
              <ul className="space-y-1.5 text-neutral-400">
                <li className="flex items-center gap-2">
                  <span className={heroClip ? 'text-emerald-400' : 'text-neutral-600'}>●</span>
                  <span><strong>Clip 1 (0-8s):</strong> {heroClip ? 'Đã tạo clip Hero' : 'Đang dùng ảnh tĩnh chờ tạo clip'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className={detailClip ? 'text-emerald-400' : 'text-neutral-600'}>●</span>
                  <span><strong>Clip 2 (8-16s):</strong> {detailClip ? 'Đã tạo clip Detail' : 'Đang dùng ảnh tĩnh chờ tạo clip'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-emerald-400">●</span>
                  <span><strong>Hook Headline:</strong> {script?.hookHeadline || 'Mặc định'}</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-emerald-400">●</span>
                  <span><strong>Nhạc nền BGM:</strong> Lofi Beat Chill Trend (Âm lượng 15%)</span>
                </li>
                <li className="flex items-center gap-2">
                  <span className="text-amber-400">●</span>
                  <span><strong>TikTok Affiliate:</strong> Thẻ giỏ hàng màu vàng trỏ góc trái</span>
                </li>
              </ul>
            </div>

            <button
              type="button"
              disabled={!bothClipsReady || isStitching}
              onClick={handleStitchVideo}
              className="w-full py-3.5 px-6 rounded-xl bg-gradient-to-r from-emerald-600 via-rose-600 to-amber-600 hover:from-emerald-500 hover:to-amber-500 disabled:opacity-30 text-xs font-bold text-white shadow-xl transition cursor-pointer flex items-center justify-center gap-2"
            >
              {isStitching ? (
                <>
                  <span className="animate-spin">🌀</span> Đang ghép 2 clip &amp; đồng bộ âm thanh...
                </>
              ) : (
                <>
                  <span>✨</span> Ghép &amp; Xuất File MP4 16 Giây Hoàn Chỉnh
                </>
              )}
            </button>

            {!bothClipsReady && (
              <p className="text-[11px] text-neutral-500 italic">
                * Tạo đủ 2 clip ở Bước 4 để kích hoạt tính năng xuất file MP4 hoàn chỉnh.
              </p>
            )}

            {stitchedVideoUrl && (
              <div className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-950/20 space-y-3">
                <div className="text-xs font-bold text-emerald-400 flex items-center gap-1.5">
                  <span>✓</span> Đã ghép thành công video MP4 16 giây!
                </div>
                <video controls src={stitchedVideoUrl} className="w-full rounded-lg aspect-[9/16] max-h-72 object-contain bg-black" />
                <a
                  href={stitchedVideoUrl}
                  download="tiktok-fashion-affiliate-16s.mp4"
                  className="block text-center py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition shadow"
                >
                  Tải Video TikTok Hoàn Chỉnh (MP4) ⬇
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
