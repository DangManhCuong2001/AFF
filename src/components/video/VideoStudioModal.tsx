"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Mic,
  Plug,
  RefreshCw,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { Product } from "@/types/domain";

interface Props {
  product: Product;
  onClose: () => void;
  onSaved: () => void;
}

const TOKEN_STORAGE_KEY = "aff_vids_bridge_token";

const ERROR_MESSAGES: Record<string, string> = {
  LOCAL_BRIDGE_UNAVAILABLE:
    "Không kết nối được Bridge local (http://127.0.0.1:4317). Hãy chạy lệnh `pnpm vids:bridge` rồi bấm Kiểm tra kết nối.",
  LOCAL_PAIRING_REQUIRED:
    "Vui lòng dán mã kết nối 64 ký tự từ trang http://127.0.0.1:4317.",
  LOCAL_PAIRING_REJECTED:
    "Mã kết nối không đúng hoặc đã đổi phiên mới. Hãy copy lại mã từ http://127.0.0.1:4317.",
  WORKER_NOT_READY:
    "Chrome Extension Google Vids chưa sẵn sàng. Hãy mở tab Google Vids + Extension và đảm bảo trạng thái Sẵn sàng.",
  LOCAL_JOB_LIMIT:
    "Bridge đã hết lượt tạo trong phiên này (tối đa 3 lượt/phiên). Hãy khởi động lại `pnpm vids:bridge`.",
  JOB_ALREADY_ACTIVE:
    "Đang có 1 clip khác chạy trên Google Vids. Vui lòng đợi clip đó hoàn tất.",
  GENERATION_FAILED_CHECK_VIDS:
    "Google Vids báo lỗi khi tạo clip. Kiểm tra tab Google Vids hoặc thử ảnh sản phẩm khác.",
};

function explainError(code: string): string {
  return ERROR_MESSAGES[code] || `Lỗi: ${code}`;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Không đọc được file ảnh."));
    reader.readAsDataURL(blob);
  });
}

export function VideoStudioModal({ product, onClose, onSaved }: Props) {
  // Bridge state (auto-paired via server — no manual token input needed)
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [bridgeStatus, setBridgeStatus] = useState<{
    connected: boolean;
    workerReady: boolean;
    remainingJobs: number;
    error?: string;
  }>({ connected: false, workerReady: false, remainingJobs: 0 });

  // Reference images state (supports 1 image OR 3 images in Google Vids!)
  const productImages = product.images || [];
  const [selectedImages, setSelectedImages] = useState<string[]>(
    productImages[0] ? [productImages[0]] : []
  );
  const [uploadedImages, setUploadedImages] = useState<string[]>([]);

  // Motion prompt & Vietnamese Voiceover state
  const [durationSec, setDurationSec] = useState<8 | 16>(16);
  const [storyMode, setStoryMode] = useState<"realistic_cut" | "single_stage">(
    "single_stage"
  );
  const [cropBottom, setCropBottom] = useState<0 | 8 | 12 | 16 | 20>(12);
  const [prompt, setPrompt] = useState("");
  const [secondPrompt, setSecondPrompt] = useState("");
  const [voiceScript, setVoiceScript] = useState("");
  const [enableVoice, setEnableVoice] = useState(true);
  const [enableSubtitles, setEnableSubtitles] = useState(true);
  const [noHands, setNoHands] = useState(true);
  const [bgmChoice, setBgmChoice] = useState("auto");
  const [bgmTracks, setBgmTracks] = useState<string[]>([]);
  const [voiceProvider, setVoiceProvider] = useState<
    "capcut" | "elevenlabs" | "google"
  >("capcut");
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [voiceAudioUrl, setVoiceAudioUrl] = useState<string | null>(null);
  const [promptProvider, setPromptProvider] = useState("");
  const [loadingPrompt, setLoadingPrompt] = useState(true);

  // Generation & Polling state
  const [generating, setGenerating] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [stageMsg, setStageMsg] = useState<{
    type: "info" | "success" | "error";
    text: string;
  } | null>(null);
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [lastCompletedJobId, setLastCompletedJobId] = useState<string | null>(
    null
  );
  const [savedContentId, setSavedContentId] = useState<string | null>(null);
  const [publishingFb, setPublishingFb] = useState(false);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortPollRef = useRef(false);

  // Auto-check Bridge status & load BGM tracks on open
  useEffect(() => {
    void checkBridge();
    fetch("/api/video/bgm")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.tracks)) setBgmTracks(d.tracks);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Load initial motion prompt
  useEffect(() => {
    void loadMotionPrompt(durationSec);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id]);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, []);

  async function loadMotionPrompt(
    sec: 8 | 16,
    mode: "realistic_cut" | "single_stage" = storyMode,
    noHandsFlag: boolean = noHands
  ) {
    setLoadingPrompt(true);
    try {
      const res = await fetch("/api/vids/bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "plan-motion",
          productId: product.id,
          durationSec: sec,
          storyMode: mode,
          noHands: noHandsFlag,
          imageUrls: selectedImages.filter((u) => !u.startsWith("data:")),
          imageDataUrls: selectedImages.filter((u) => u.startsWith("data:")),
        }),
      });
      const data = await res.json();
      if (res.ok && data.basePrompt) {
        setPrompt(data.basePrompt);
        if (data.secondPrompt) setSecondPrompt(data.secondPrompt);
        if (data.voiceScript) setVoiceScript(data.voiceScript);
        setPromptProvider(data.provider || "gemini");
      }
    } finally {
      setLoadingPrompt(false);
    }
  }

  async function handlePreviewVoice() {
    if (!voiceScript.trim()) return;
    setPreviewingVoice(true);
    try {
      const res = await fetch("/api/video/voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: voiceProvider,
          scenes: [{ id: "full", voiceText: voiceScript.trim() }],
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        setStageMsg({
          type: "error",
          text: err.error || "Không tạo được giọng đọc CapCut.",
        });
      } else {
        const blob = await res.blob();
        setVoiceAudioUrl(URL.createObjectURL(blob));
      }
    } finally {
      setPreviewingVoice(false);
    }
  }

  async function checkBridge() {
    setCheckingBridge(true);
    try {
      const res = await fetch("/api/vids/bridge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "status" }),
      });
      const data = await res.json();
      if (res.ok && data.connected) {
        const ready = Boolean(data.worker?.connected && data.worker?.ready);
        setBridgeStatus({
          connected: true,
          workerReady: ready,
          remainingJobs: data.remainingJobs ?? 0,
          error: ready ? undefined : explainError("WORKER_NOT_READY"),
        });
      } else {
        setBridgeStatus({
          connected: false,
          workerReady: false,
          remainingJobs: 0,
          error: explainError(data.error || "LOCAL_BRIDGE_UNAVAILABLE"),
        });
      }
    } finally {
      setCheckingBridge(false);
    }
  }

  function toggleSelectImage(img: string) {
    setSelectedImages((prev) => {
      if (prev.includes(img)) {
        return prev.filter((x) => x !== img);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), img];
      }
      return [...prev, img];
    });
  }

  async function handleUploadLocalImage(
    e: React.ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(e.target.files || []).slice(0, 3);
    if (files.length === 0) return;
    const dUrls = await Promise.all(files.map((f) => blobToDataUrl(f)));
    setUploadedImages((prev) => [...dUrls, ...prev]);
    setSelectedImages((prev) => {
      const merged = [...dUrls, ...prev].filter(
        (v, idx, arr) => arr.indexOf(v) === idx
      );
      return merged.slice(0, 3);
    });
  }

  async function resolveReferenceDataUrls(): Promise<string[]> {
    if (selectedImages.length === 0) {
      throw new Error("Vui lòng chọn 1 ảnh (hoặc 3 ảnh) sản phẩm tham chiếu.");
    }
    if (selectedImages.length === 2) {
      throw new Error(
        "Google Vids hiện hỗ trợ 1 ảnh hoặc 3 ảnh tham chiếu. Hãy chọn thêm 1 ảnh nữa thành 3 ảnh, hoặc bỏ bớt còn 1 ảnh nhé!"
      );
    }
    return Promise.all(
      selectedImages.map(async (img) => {
        if (img.startsWith("data:image/")) return img;
        const res = await fetch(
          `/api/assets/proxy-image?url=${encodeURIComponent(img)}`
        );
        if (!res.ok) {
          throw new Error(
            "Không tải được ảnh sản phẩm qua proxy. Hãy thử tải ảnh trực tiếp từ máy."
          );
        }
        return blobToDataUrl(await res.blob());
      })
    );
  }

  async function handleGenerateViaBridge() {
    setGenerating(true);
    abortPollRef.current = false;
    setElapsedSec(0);
    setVideoPreviewUrl(null);
    setStageMsg({
      type: "info",
      text: "Đang chuẩn bị ảnh tham chiếu & gửi lệnh sang Google Vids Bridge...",
    });

    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = setInterval(() => {
      setElapsedSec((s) => s + 1);
    }, 1000);

    try {
      const imageDataUrls = await resolveReferenceDataUrls();

      // Kick off Vietnamese voiceover IN PARALLEL with Google Vids so total wait is cut in half!
      const voicePromise: Promise<string | null> =
        enableVoice && voiceScript.trim()
          ? fetch("/api/video/voice", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                provider: voiceProvider,
                scenes: [{ id: "full", voiceText: voiceScript.trim() }],
              }),
            })
              .then(async (r) => {
                if (!r.ok) return null;
                const blob = await r.blob();
                setVoiceAudioUrl(URL.createObjectURL(blob));
                return blobToDataUrl(blob);
              })
              .catch(() => null)
          : Promise.resolve(null);

      // Helper to submit & poll one 8s Google Vids clip
      const runSingleClip = async (
        clipPrompt: string,
        clipIndex: number,
        totalClips: number
      ): Promise<string> => {
        const genRes = await fetch("/api/vids/bridge", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "generate",
            ...(imageDataUrls.length === 3
              ? { images: imageDataUrls }
              : { image: imageDataUrls[0] }),
            prompt: clipPrompt,
            durationSec: 8,
          }),
        });
        const genData = await genRes.json();
        if (!genRes.ok || !genData.job?.id) {
          throw new Error(
            explainError(genData.error || "LOCAL_SUBMISSION_FAILED")
          );
        }

        const jid: string = genData.job.id;
        setStageMsg({
          type: "info",
          text: `Đang tạo Clip ${clipIndex}/${totalClips} (8s) trên Google Vids (Job ${jid.slice(0, 8)})${clipIndex === 1 && enableVoice && voiceScript.trim() ? " & tạo song song giọng đọc" : ""}. Giữ tab Google Vids mở (~65–85s/clip)...`,
        });

        let finished = false;
        const startedPollAt = Date.now();
        const deadline = startedPollAt + 240_000;
        while (!finished && !abortPollRef.current && Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, 3000));
          if (abortPollRef.current) break;
          const pollRes = await fetch("/api/vids/bridge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "poll", jobId: jid }),
          });
          const pollData = await pollRes.json();
          if (!pollRes.ok) {
            throw new Error(explainError(pollData.error || "POLL_FAILED"));
          }
          const status = pollData.job?.status;
          const detail = pollData.job?.detail ? ` (${pollData.job.detail})` : "";
          if (status === "failed") {
            throw new Error(
              explainError(pollData.job?.code || "GENERATION_FAILED_CHECK_VIDS")
            );
          }
          if (status === "complete") {
            finished = true;
            if (typeof pollData.remainingJobs === "number") {
              setBridgeStatus((prev) => ({
                ...prev,
                remainingJobs: pollData.remainingJobs,
              }));
            }
          } else if (status === "pending" && Date.now() - startedPollAt > 15_000) {
            setStageMsg({
              type: "info",
              text: `Clip ${clipIndex}/${totalClips}: PENDING — Mở tab Google Vids lên phía trước và kiểm tra Extension đang kết nối!${detail}`,
            });
          } else {
            setStageMsg({
              type: "info",
              text: `Clip ${clipIndex}/${totalClips} — Google Vids: ${String(status || "running").toUpperCase()}${detail} (~65–90s)...`,
            });
          }
        }

        if (abortPollRef.current) throw new Error("Đã dừng theo yêu cầu.");
        if (!finished) {
          throw new Error(
            `Quá thời gian chờ Clip ${clipIndex}/${totalClips} (4 phút). Hãy kiểm tra tab Google Vids.`
          );
        }
        return jid;
      };

      const totalClips = durationSec === 16 ? 2 : 1;
      const completedJobIds: string[] = [];
      const job1 = await runSingleClip(prompt, 1, totalClips);
      completedJobIds.push(job1);

      if (totalClips === 2) {
        // Wait briefly for Google Vids Bridge heartbeat to flip worker.ready back to true after Clip 1
        setStageMsg({
          type: "info",
          text: "Clip 1/2 đã xong! Đang chờ Google Vids Bridge sẵn sàng để gửi tiếp Clip 2/2...",
        });
        for (let w = 0; w < 15; w++) {
          await new Promise((r) => setTimeout(r, 2000));
          const stRes = await fetch("/api/vids/bridge", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "status" }),
          });
          const stData = await stRes.json().catch(() => ({}));
          if (stData.worker?.connected && stData.worker?.ready) break;
        }
        const clip2Prompt =
          secondPrompt.trim() ||
          `${prompt} Show a second natural home lifestyle angle near a bright window and wooden table, highlighting the product details clearly.`;
        const job2 = await runSingleClip(clip2Prompt, 2, 2);
        completedJobIds.push(job2);
      }

      // Wait for parallel CapCut voiceover (if enabled) then concat + crop + BGM + Douyin subtitles + voiceover in one ffmpeg pass
      setLastCompletedJobId(completedJobIds[completedJobIds.length - 1]);
      let preGeneratedVoiceBase64: string | null = null;
      if (enableVoice && voiceScript.trim()) {
        setStageMsg({
          type: "info",
          text: "Google Vids đã dựng xong! Đang ghép 2 clip + nhạc nền + phụ đề + giọng đọc tiếng Việt...",
        });
        preGeneratedVoiceBase64 = await voicePromise;
      }
      await finalizeAndSaveJob(completedJobIds, preGeneratedVoiceBase64);
    } catch (err) {
      setStageMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Lỗi tạo video qua Bridge.",
      });
    } finally {
      if (timerRef.current) clearInterval(timerRef.current);
      setGenerating(false);
    }
  }

  async function finalizeAndSaveJob(
    jobIdOrIds: string | string[],
    preGeneratedVoiceBase64?: string | null
  ) {
    const jobIds = Array.isArray(jobIdOrIds) ? jobIdOrIds : [jobIdOrIds];
    setStageMsg({
      type: "info",
      text: `Đang ghép ${jobIds.length} clip, cắt ${cropBottom}% viền đáy${bgmChoice !== "none" ? ", trộn nhạc nền" : ""}${enableSubtitles ? ", phụ đề Douyin" : ""}${enableVoice && voiceScript.trim() ? " & giọng đọc tiếng Việt" : ""}...`,
    });
    const mp4Res = await fetch("/api/vids/bridge", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "finalize-clip",
        jobIds,
        cropBottom,
        bgm: bgmChoice,
        enableSubtitles,
        enableVoice,
        voiceProvider,
        voiceScript: voiceScript.trim(),
        ...(preGeneratedVoiceBase64
          ? { voiceAudioBase64: preGeneratedVoiceBase64 }
          : {}),
      }),
    });
    if (!mp4Res.ok) {
      const errData = await mp4Res.json().catch(() => ({}));
      throw new Error(
        errData.error || `Không tải hoặc ghép được file MP4 từ Bridge (HTTP ${mp4Res.status}).`
      );
    }
    const rawVoiceHeader = mp4Res.headers.get("X-Voice-Status") || "";
    const rawFfmpegHeader = mp4Res.headers.get("X-Ffmpeg-Status") || "";
    let voiceStatus = rawVoiceHeader;
    let ffmpegStatus = rawFfmpegHeader;
    try {
      voiceStatus = decodeURIComponent(rawVoiceHeader);
    } catch {
      // keep raw
    }
    try {
      ffmpegStatus = decodeURIComponent(rawFfmpegHeader);
    } catch {
      // keep raw
    }
    const ffmpegFailed = Boolean(ffmpegStatus && ffmpegStatus !== "ok");
    const voiceMerged = !ffmpegFailed && voiceStatus.startsWith("merged-");
    const voiceLabel =
      !voiceMerged
        ? ""
        : voiceStatus === "merged-google-fallback"
          ? " + đã ghép giọng Google VN (tự chuyển vì Vibi quá chậm)"
          : voiceStatus === "merged-google"
            ? " + đã ghép giọng Google VN"
            : voiceStatus === "merged-elevenlabs"
              ? " + đã ghép giọng ElevenLabs"
              : " + đã ghép giọng CapCut";
    const voiceWarning = ffmpegFailed
      ? ` ⚠️ Lỗi ghép ffmpeg: ${ffmpegStatus}`
      : enableVoice && voiceScript.trim() && !voiceMerged
        ? ` ⚠️ Lưu ý: Chưa ghép được giọng đọc (${voiceStatus || "không rõ lý do"}).`
        : "";
    const mp4Blob = await mp4Res.blob();
    const localUrl = URL.createObjectURL(mp4Blob);
    setVideoPreviewUrl(localUrl);

    // 4. Upload MP4 to Supabase Storage (marketall-videos)
    let publicVideoUrl: string | null = null;
    setStageMsg({
      type: "info",
      text: "Đang tải MP4 lên Supabase Storage (marketall-videos)...",
    });
    const signRes = await fetch("/api/video/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ productId: product.id, ext: "mp4" }),
    });
    if (signRes.ok) {
      const signData = await signRes.json();
      const upRes = await fetch(signData.signedUrl, {
        method: "PUT",
        headers: { "Content-Type": "video/mp4" },
        body: mp4Blob,
      });
      if (upRes.ok) {
        publicVideoUrl = signData.publicUrl;
      }
    }

    // 5. Save Video item into Product's Content Vault (ready to publish to FB Reels, TikTok, Threads, Shopee!)
    const saveRes = await fetch("/api/content", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "create_video",
        productId: product.id,
        title: product.name,
        body: voiceScript.trim() || product.name,
        videoUrl: publicVideoUrl,
        durationSec,
      }),
    });
    const saveData = await saveRes.json().catch(() => ({}));
    if (saveData.content?.id) {
      setSavedContentId(saveData.content.id);
    }

    setStageMsg({
      type: voiceWarning ? "error" : "success",
      text: publicVideoUrl
        ? `Hoàn tất Video AI ${durationSec}s${cropBottom > 0 ? ` (đã cắt ${cropBottom}% viền)` : ""}${voiceLabel}!${voiceWarning} Sẵn sàng đăng FB Reels, TikTok, Threads hoặc Shopee.`
        : `Tạo Video AI ${durationSec}s thành công${voiceLabel}!${voiceWarning} Bạn có thể tải MP4 về máy.`,
    });
    onSaved();
  }

  const activePreviewImg = selectedImages[0] || uploadedImages[0] || productImages[0] || "";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
      onClick={() => !generating && onClose()}
    >
      <div
        className="w-full max-w-5xl glass-card-pink rounded-2xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl btn-pink-glow flex items-center justify-center text-white">
              <Film className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Vipee Video AI Studio (Google Vids Bridge) — {product.name}
              </h2>
              <p className="text-[11px] text-zinc-400">
                Dùng đúng luồng Google Vids Local Bridge (127.0.0.1:4317) tạo Video AI {durationSec}s thật → lưu Kho nội dung → đăng mọi nền tảng.
              </p>
            </div>
          </div>
          <button
            onClick={() => !generating && onClose()}
            className="p-2 rounded-xl bg-white/[0.05] hover:bg-white/10 text-zinc-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 overflow-y-auto">
          {/* Left: 9:16 Smart Preview & MP4 Player */}
          <div className="lg:col-span-5 flex flex-col items-center gap-3">
            <div className="relative w-[260px] h-[462px] rounded-2xl overflow-hidden bg-black border border-pink-500/35 shadow-xl flex items-center justify-center">
              {videoPreviewUrl ? (
                <video
                  src={videoPreviewUrl}
                  controls
                  autoPlay
                  loop
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  {activePreviewImg && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={activePreviewImg}
                      alt={product.name}
                      className="absolute inset-0 w-full h-full object-cover opacity-35 blur-sm scale-105"
                    />
                  )}
                  <div className="relative z-10 p-6 text-center space-y-2.5">
                    {generating ? (
                      <>
                        <Loader2 className="w-9 h-9 animate-spin text-pink-400 mx-auto" />
                        <div className="text-sm font-bold text-white">
                          Google Vids đang tạo Video AI...
                        </div>
                        <div className="text-xs font-mono text-pink-300">
                          Đã chạy {elapsedSec}s (~65–75s)
                        </div>
                      </>
                    ) : (
                      <>
                        <Film className="w-8 h-8 text-pink-400 mx-auto" />
                        <div className="text-xs font-semibold text-white">
                          Sẵn sàng tạo Video AI {durationSec}s
                        </div>
                        <p className="text-[11px] text-zinc-300">
                          Kết nối Google Vids Bridge bên phải rồi bấm Tạo Video AI để nhận file MP4 thật.
                        </p>
                      </>
                    )}
                  </div>
                </>
              )}
            </div>

            {videoPreviewUrl && (
              <a
                href={videoPreviewUrl}
                download={`marketall-vids-${product.id}.mp4`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/15 text-xs text-white font-medium"
              >
                <Download className="w-3.5 h-3.5 text-pink-400" />
                Tải file MP4 về máy
              </a>
            )}
          </div>

          {/* Right: Bridge Setup + Image + Prompt + Generate */}
          <div className="lg:col-span-7 space-y-4">
            {/* Bridge Status Bar (Auto-paired — no token input needed) */}
            <div className="rounded-xl bg-black/50 border border-white/10 px-4 py-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-white">
                  <Plug className="w-4 h-4 text-pink-400" />
                  <span>Google Vids Local Bridge</span>
                  <a
                    href="http://127.0.0.1:4317"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[11px] font-normal text-zinc-400 hover:text-pink-300 underline"
                  >
                    127.0.0.1:4317
                  </a>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full border ${
                      bridgeStatus.connected && bridgeStatus.workerReady
                        ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/35"
                        : "bg-zinc-900 text-zinc-400 border-white/15"
                    }`}
                  >
                    {bridgeStatus.connected && bridgeStatus.workerReady
                      ? `Sẵn sàng (${bridgeStatus.remainingJobs} lượt)`
                      : bridgeStatus.connected
                        ? "Chờ Extension Google Vids"
                        : "Chưa kết nối"}
                  </span>
                  <button
                    type="button"
                    onClick={() => checkBridge()}
                    disabled={checkingBridge}
                    className="inline-flex items-center gap-1 text-[11px] text-pink-300 hover:text-pink-200 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${checkingBridge ? "animate-spin" : ""}`}
                    />
                    Làm mới
                  </button>
                </div>
              </div>

              {bridgeStatus.error && (
                <div className="text-[11px] text-rose-300 flex items-start gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{bridgeStatus.error}</span>
                </div>
              )}
            </div>

            {/* Step 1: Reference Images (1 image OR 3 images for Google Vids) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-zinc-200">
                    1. Chọn ảnh tham chiếu (1 ảnh hoặc 3 ảnh góc khác nhau)
                  </span>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full border font-medium ${
                      selectedImages.length === 1 || selectedImages.length === 3
                        ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-300"
                        : "bg-amber-500/15 border-amber-500/35 text-amber-300"
                    }`}
                  >
                    Đã chọn {selectedImages.length}/3
                  </span>
                </div>
                <label className="inline-flex items-center gap-1 text-[11px] text-pink-300 hover:text-pink-200 cursor-pointer">
                  <Upload className="w-3 h-3" /> Tải ảnh từ máy
                  <input
                    type="file"
                    multiple
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadLocalImage}
                    className="hidden"
                  />
                </label>
              </div>
              {selectedImages.length === 2 && (
                <div className="text-[11px] text-amber-300">
                  Google Vids hỗ trợ <strong>1 ảnh</strong> hoặc <strong>3 ảnh</strong> — hãy chọn thêm 1 ảnh nữa thành 3 ảnh (ví dụ: góc ngoài + bên trong + chi tiết), hoặc bỏ bớt còn 1 ảnh!
                </div>
              )}
              <div className="flex gap-2 overflow-x-auto pb-1">
                {[...uploadedImages, ...productImages].map((img, idx) => {
                  const orderIdx = selectedImages.indexOf(img);
                  const isSelected = orderIdx !== -1;
                  return (
                    <button
                      key={`${idx}-${img.slice(0, 32)}`}
                      type="button"
                      onClick={() => toggleSelectImage(img)}
                      className={`relative w-16 h-16 rounded-xl overflow-hidden border-2 shrink-0 transition-all ${
                        isSelected
                          ? "border-pink-500 scale-105 shadow-[0_0_12px_rgba(236,72,153,0.45)]"
                          : "border-white/10 opacity-70 hover:opacity-100"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={img}
                        alt={`Ảnh ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      {isSelected && (
                        <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-pink-500 text-white text-[10px] font-bold flex items-center justify-center shadow">
                          {orderIdx + 1}
                        </span>
                      )}
                    </button>
                  );
                })}
                {productImages.length === 0 && uploadedImages.length === 0 && (
                  <div className="text-xs text-zinc-500 py-3">
                    Sản phẩm chưa có ảnh — bấm <strong>Tải ảnh từ máy</strong> ở góc phải.
                  </div>
                )}
              </div>
            </div>

            {/* Step 2: Motion Prompt & Duration */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-zinc-200">
                  2. Prompt chuyển động AI ({promptProvider})
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={storyMode}
                    onChange={(e) => {
                      const next = e.target.value as
                        | "realistic_cut"
                        | "single_stage";
                      setStoryMode(next);
                      void loadMotionPrompt(durationSec, next);
                    }}
                    className="rounded-lg bg-black/60 border border-white/10 px-2 py-0.5 text-[11px] text-pink-200 focus:outline-none"
                  >
                    <option value="single_stage" className="bg-zinc-900">
                      1 hành động chuẩn · Khóa nền (Ít lỗi nhất)
                    </option>
                    <option value="realistic_cut" className="bg-zinc-900">
                      Demo liên tục · Khóa nền
                    </option>
                  </select>
                  <div className="inline-flex items-center gap-1 rounded-lg bg-black/60 border border-white/10 px-2 py-0.5 text-[11px]">
                    <span className="text-zinc-400">Cắt viền đáy:</span>
                    <select
                      value={cropBottom}
                      onChange={(e) =>
                        setCropBottom(
                          Number(e.target.value) as 0 | 8 | 12 | 16 | 20
                        )
                      }
                      className="bg-transparent text-pink-300 font-semibold focus:outline-none"
                    >
                      <option value={0} className="bg-zinc-900">0% (Gốc)</option>
                      <option value={8} className="bg-zinc-900">8%</option>
                      <option value={12} className="bg-zinc-900">12% (Khuyên dùng)</option>
                      <option value={16} className="bg-zinc-900">16%</option>
                      <option value={20} className="bg-zinc-900">20%</option>
                    </select>
                  </div>
                  <div className="inline-flex rounded-lg bg-black/60 border border-white/10 p-0.5 text-[11px]">
                    {([8, 16] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => {
                          setDurationSec(sec);
                          void loadMotionPrompt(sec);
                        }}
                        className={`px-2.5 py-0.5 rounded-md font-medium ${
                          durationSec === sec
                            ? "bg-pink-600 text-white"
                            : "text-zinc-400 hover:text-white"
                        }`}
                      >
                        {sec === 16 ? "16s (2×8s Douyin)" : "8s"}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => loadMotionPrompt(durationSec)}
                    disabled={loadingPrompt}
                    className="inline-flex items-center gap-1 text-[11px] text-pink-300 hover:text-pink-200"
                  >
                    <RefreshCw
                      className={`w-3 h-3 ${loadingPrompt ? "animate-spin" : ""}`}
                    />
                    Tạo lại
                  </button>
                </div>
              </div>
              <textarea
                rows={3}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Prompt chuyển động gửi sang Google Vids..."
                className="w-full rounded-xl bg-black/55 border border-white/10 p-3 text-xs text-zinc-200 leading-relaxed focus:outline-none focus:border-pink-500"
              />
            </div>

            {/* Step 2b: Vietnamese CapCut Voiceover + BGM + Douyin Subtitles */}
            <div className="rounded-xl bg-black/45 border border-white/10 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-white/10">
                <div className="flex items-center gap-2 text-xs">
                  <span className="text-zinc-300 font-semibold">🎵 Nhạc nền:</span>
                  <select
                    value={bgmChoice}
                    onChange={(e) => setBgmChoice(e.target.value)}
                    className="rounded-lg bg-zinc-900 border border-white/10 px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-pink-500"
                  >
                    <option value="auto">
                      {bgmTracks.length > 0
                        ? `Tự động ngẫu nhiên (${bgmTracks.length} bài)`
                        : "Tự động (public/bgm/)"}
                    </option>
                    <option value="none">Không nhạc nền</option>
                    {bgmTracks.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={noHands}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setNoHands(next);
                      void loadMotionPrompt(durationSec, storyMode, next);
                    }}
                    className="accent-pink-500"
                  />
                  Không lộ tay (tránh lỗi 6 ngón)
                </label>

                <label className="inline-flex items-center gap-1.5 text-[11px] text-zinc-300">
                  <input
                    type="checkbox"
                    checked={enableSubtitles}
                    onChange={(e) => setEnableSubtitles(e.target.checked)}
                    className="accent-pink-500"
                  />
                  Phụ đề tiếng Việt kiểu Douyin
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={enableVoice}
                    onChange={(e) => setEnableVoice(e.target.checked)}
                    className="accent-pink-500"
                  />
                  <Mic className="w-3.5 h-3.5 text-pink-400" />
                  3. Ghép giọng đọc tiếng Việt
                </label>

                <div className="flex items-center gap-2">
                  <select
                    value={voiceProvider}
                    onChange={(e) =>
                      setVoiceProvider(
                        e.target.value as "capcut" | "elevenlabs" | "google"
                      )
                    }
                    disabled={!enableVoice}
                    className="rounded-lg bg-zinc-900 border border-white/10 px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-pink-500 disabled:opacity-45"
                  >
                    <option value="capcut">CapCut (Vibi · tự nhiên)</option>
                    <option value="elevenlabs">ElevenLabs (Vibi)</option>
                    <option value="google">Google VN (siêu nhanh ~2s)</option>
                  </select>

                  <button
                    type="button"
                    onClick={handlePreviewVoice}
                    disabled={previewingVoice || !voiceScript.trim()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-pink-200 text-[11px] font-medium disabled:opacity-50"
                  >
                    {previewingVoice ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Mic className="w-3 h-3" />
                    )}
                    {previewingVoice ? "Đang tạo..." : "Nghe thử giọng"}
                  </button>
                </div>
              </div>

              <textarea
                rows={2}
                value={voiceScript}
                onChange={(e) => setVoiceScript(e.target.value)}
                disabled={!enableVoice}
                placeholder="Lời thuyết minh tiếng Việt sẽ tự ghép vào video MP4..."
                className="w-full rounded-lg bg-zinc-950 border border-white/10 p-2.5 text-xs text-zinc-200 leading-relaxed disabled:opacity-45 focus:outline-none focus:border-pink-500"
              />

              {voiceAudioUrl && (
                <audio src={voiceAudioUrl} controls className="w-full h-8" />
              )}
            </div>

            {stageMsg && (
              <div
                className={`rounded-xl px-4 py-3 text-xs border flex items-start gap-2 ${
                  stageMsg.type === "success"
                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-200"
                    : stageMsg.type === "error"
                      ? "bg-rose-500/15 border-rose-500/35 text-rose-200"
                      : "bg-pink-500/15 border-pink-500/35 text-pink-100"
                }`}
              >
                {stageMsg.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : stageMsg.type === "error" ? (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <Loader2 className="w-4 h-4 animate-spin text-pink-400 shrink-0 mt-0.5" />
                )}
                <span>{stageMsg.text}</span>
              </div>
            )}

            {/* Step 3: Action Buttons (3 clear states: Idle | Generating | Done) */}
            {videoPreviewUrl && !generating ? (
              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setVideoPreviewUrl(null);
                    setSavedContentId(null);
                    setStageMsg(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs text-zinc-300 font-medium"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Tạo video khác
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {savedContentId && (
                    <button
                      type="button"
                      disabled={publishingFb}
                      onClick={async () => {
                        setPublishingFb(true);
                        try {
                          const res = await fetch(
                            `/api/content/${savedContentId}/publish`,
                            {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                action: "publish",
                                targetPlatform: "facebook",
                              }),
                            }
                          );
                          const data = await res.json();
                          const ok = Boolean(
                            res.ok && data.result?.ok !== false
                          );
                          setStageMsg({
                            type: ok ? "success" : "error",
                            text:
                              data.result?.log ||
                              data.error ||
                              "Đã xử lý đăng Facebook.",
                          });
                          if (ok) onSaved();
                        } finally {
                          setPublishingFb(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {publishingFb ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5" />
                      )}
                      {publishingFb ? "Đang đăng FB..." : "Đăng lên FB ngay"}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-lg shadow-emerald-600/25"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    Xong — Xem trong Kho nội dung
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {lastCompletedJobId && !generating && (
                  <button
                    type="button"
                    onClick={async () => {
                      setGenerating(true);
                      try {
                        await finalizeAndSaveJob(lastCompletedJobId);
                      } catch (err) {
                        setStageMsg({
                          type: "error",
                          text:
                            err instanceof Error
                              ? err.message
                              : "Lỗi ghép lại MP4.",
                        });
                      } finally {
                        setGenerating(false);
                      }
                    }}
                    className="px-4 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shrink-0"
                  >
                    Tải & ghép lại clip vừa tạo (0 tốn lượt)
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleGenerateViaBridge}
                  disabled={generating || !prompt.trim() || !activePreviewImg}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl btn-pink-glow text-white text-sm font-semibold disabled:opacity-50"
                >
                  {generating ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {generating
                    ? `Đang tạo Video AI ${durationSec}s qua Google Vids (${elapsedSec}s)...`
                    : `Tạo Video AI ${durationSec}s qua Google Vids Bridge`}
                </button>
                {generating && (
                  <button
                    type="button"
                    onClick={() => {
                      abortPollRef.current = true;
                    }}
                    className="px-4 py-3 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 border border-white/15 hover:border-rose-500/40 text-xs text-zinc-200 font-medium shrink-0"
                  >
                    Hủy chờ
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
