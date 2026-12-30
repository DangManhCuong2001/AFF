"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  Film,
  Languages,
  Loader2,
  Mic,
  Package,
  RefreshCw,
  Scissors,
  Send,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type { Product } from "@/types/domain";
import { showToast } from "@/components/ToastHost";

type DouyinChannelVideo = {
  awemeId: string;
  desc: string;
  createTime: number;
  durationSec: number;
  coverUrl: string;
  playUrl: string;
  shareUrl: string;
  diggCount: number;
  authorName: string;
  remixed?: boolean;
  remixedAt?: string;
  remixedContentId?: string | null;
  remixedVideoUrl?: string | null;
};

type SavedDouyinChannel = {
  secUserId: string;
  channelUrl: string;
  authorName: string;
  hasMore: boolean;
  nextCursor: string;
  updatedAt: string;
  videos: DouyinChannelVideo[];
};

function RemixStudioInner() {
  const [studioMode, setStudioMode] = useState<
    "localize" | "mashup" | "douyin"
  >("localize");
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [loadingProducts, setLoadingProducts] = useState(true);

  // Douyin Channel Scanner (TikHub) + Saved Channels
  const [tikhubKey, setTikhubKey] = useState("");
  const [douyinChannelUrl, setDouyinChannelUrl] = useState("");
  const [savedChannels, setSavedChannels] = useState<SavedDouyinChannel[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<string>("");
  const [douyinScanning, setDouyinScanning] = useState(false);
  const [douyinRemixingId, setDouyinRemixingId] = useState<string | null>(null);
  const [douyinInfo, setDouyinInfo] = useState<string>("");
  const [douyinPreview, setDouyinPreview] = useState<{
    awemeId: string;
    title: string;
    localUrl: string;
    contentId: string | null;
  } | null>(null);

  // 1-Click Localize CN -> VN state
  const [localizeFile, setLocalizeFile] = useState<File | null>(null);
  const [localizeProductId, setLocalizeProductId] = useState<string>("");
  const [localizeVoice, setLocalizeVoice] = useState<
    "google" | "capcut" | "elevenlabs"
  >("capcut");
  const [localizeMaxDur, setLocalizeMaxDur] = useState<number>(0);
  const [localizeBgm, setLocalizeBgm] = useState<string>("auto");
  const [bgmTracks, setBgmTracks] = useState<string[]>([]);
  const [locColorGrade, setLocColorGrade] = useState<boolean>(true);
  const [locZoomSpeed, setLocZoomSpeed] = useState<boolean>(true);
  const [locMirror, setLocMirror] = useState<boolean>(false);
  const [locReviewFrame, setLocReviewFrame] = useState<boolean>(true);
  const [locBrandLogo, setLocBrandLogo] = useState<boolean>(true);
  const [locSmartRecut, setLocSmartRecut] = useState<boolean>(true);
  const [locAutoAiClip, setLocAutoAiClip] = useState<boolean>(true);
  const [extractedFrames, setExtractedFrames] = useState<string[]>([]);
  const [localizeCustomScript, setLocalizeCustomScript] = useState("");
  const [localizeResultMeta, setLocalizeResultMeta] = useState<{
    title: string;
    narration: string;
    blurBands: number;
    duration: number;
  } | null>(null);

  // Plan (Chinese search keywords + Vietnamese script)
  const [zhKeywords, setZhKeywords] = useState<string[]>([]);
  const [hookTitle, setHookTitle] = useState("");
  const [voiceScript, setVoiceScript] = useState("");
  const [planning, setPlanning] = useState(false);

  // Source MP4 files (1..4 clips)
  const [sourceFiles, setSourceFiles] = useState<File[]>([]);

  // Anti-reup Remix Recipe
  const [targetDurationSec, setTargetDurationSec] = useState<number>(15);
  const [cropTop, setCropTop] = useState<number>(8);
  const [cropBottom, setCropBottom] = useState<number>(12);
  const [zoomPercent, setZoomPercent] = useState<number>(108);
  const [speed, setSpeed] = useState<number>(1.06);
  const [interleave, setInterleave] = useState<boolean>(true);
  const [colorTweak, setColorTweak] = useState<boolean>(true);
  const [mirror, setMirror] = useState<boolean>(false);

  // Voice settings
  const [enableVoice, setEnableVoice] = useState<boolean>(true);
  const [voiceProvider, setVoiceProvider] = useState<
    "capcut" | "elevenlabs" | "google"
  >("capcut");
  const [previewingVoice, setPreviewingVoice] = useState(false);
  const [voiceAudioUrl, setVoiceAudioUrl] = useState<string | null>(null);

  // Output & Publish state
  const [rendering, setRendering] = useState(false);
  const [outputVideoUrl, setOutputVideoUrl] = useState<string | null>(null);
  const [savedContentId, setSavedContentId] = useState<string | null>(null);
  const [publishingFb, setPublishingFb] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{
    type: "info" | "success" | "error";
    text: string;
  } | null>(null);

  // Local Mac Video Worker auto-detection when running on Vercel (vipee.io.vn)
  const configuredWorkerUrl = (
    process.env.NEXT_PUBLIC_VIDEO_WORKER_URL || ""
  )
    .trim()
    .replace(/\/+$/, "");
  const [isRemoteHost, setIsRemoteHost] = useState(false);
  const [localWorkerOnline, setLocalWorkerOnline] = useState(false);

  useEffect(() => {
    try {
      const savedKey = localStorage.getItem("vipee_tikhub_api_key") || "";
      if (savedKey) setTikhubKey(savedKey);
      const savedUrl = localStorage.getItem("vipee_douyin_channel_url") || "";
      if (savedUrl) setDouyinChannelUrl(savedUrl);
    } catch {
      // ignore storage errors
    }
    fetch("/api/douyin/channels")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.channels)) {
          setSavedChannels(d.channels);
          if (d.channels.length > 0) {
            setSelectedChannelId((prev) => prev || d.channels[0].secUserId);
          }
        }
      })
      .catch(() => {});
    const host = window.location.hostname;
    const remote = host !== "localhost" && host !== "127.0.0.1";
    setIsRemoteHost(remote);
    if (remote) {
      fetch("http://127.0.0.1:3000/api/video/localize", {
        signal: AbortSignal.timeout(2500),
      })
        .then((r) => {
          if (r.ok) {
            setLocalWorkerOnline(true);
            return fetch("http://127.0.0.1:3000/api/video/bgm", {
              signal: AbortSignal.timeout(2500),
            });
          }
          setLocalWorkerOnline(false);
          if (configuredWorkerUrl) {
            return fetch(`${configuredWorkerUrl}/api/video/bgm`, {
              signal: AbortSignal.timeout(4000),
            });
          }
          return null;
        })
        .then((r) => (r && r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.tracks)) setBgmTracks(d.tracks);
        })
        .catch(() => {
          setLocalWorkerOnline(false);
          if (configuredWorkerUrl) {
            fetch(`${configuredWorkerUrl}/api/video/bgm`, {
              signal: AbortSignal.timeout(4000),
            })
              .then((r) => (r.ok ? r.json() : null))
              .then((d) => {
                if (Array.isArray(d?.tracks)) setBgmTracks(d.tracks);
              })
              .catch(() => {});
          }
        });
    } else {
      fetch("/api/video/bgm")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (Array.isArray(d?.tracks)) setBgmTracks(d.tracks);
        })
        .catch(() => {});
    }
  }, [configuredWorkerUrl]);

  function getVideoWorkerBase(): string {
    if (!isRemoteHost) return "";
    if (localWorkerOnline) return "http://127.0.0.1:3000";
    if (configuredWorkerUrl) return configuredWorkerUrl;
    return "";
  }

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/products");
        const data = await res.json();
        const list: Product[] = data.products || [];
        setProducts(list);
        if (list.length > 0) {
          setSelectedProductId(list[0].id);
        }
      } finally {
        setLoadingProducts(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (selectedProductId) {
      void loadPlan(selectedProductId, targetDurationSec);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProductId]);

  const selectedProduct =
    products.find((p) => p.id === selectedProductId) || null;

  async function loadPlan(productId: string, sec: number) {
    setPlanning(true);
    try {
      const res = await fetch("/api/video/remix/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productId, durationSec: sec }),
      });
      const data = await res.json();
      if (res.ok) {
        setZhKeywords(Array.isArray(data.zhKeywords) ? data.zhKeywords : []);
        if (data.voiceScript) setVoiceScript(data.voiceScript);
        if (data.hookTitle) setHookTitle(data.hookTitle);
      }
    } finally {
      setPlanning(false);
    }
  }

  function handleAddFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const incoming = Array.from(e.target.files || []);
    if (incoming.length === 0) return;
    setSourceFiles((prev) => [...prev, ...incoming].slice(0, 4));
    e.target.value = "";
  }

  function handleRemoveFile(idx: number) {
    setSourceFiles((prev) => prev.filter((_, i) => i !== idx));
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
        setStatusMsg({
          type: "error",
          text: err.error || "Không tạo được giọng đọc.",
        });
      } else {
        const blob = await res.blob();
        setVoiceAudioUrl(URL.createObjectURL(blob));
      }
    } finally {
      setPreviewingVoice(false);
    }
  }

  async function handleRemixVideo() {
    if (sourceFiles.length === 0) {
      setStatusMsg({
        type: "error",
        text: "Hãy tải lên ít nhất 1 video MP4 gốc từ Douyin / 1688 / Xiaohongshu trước!",
      });
      return;
    }

    setRendering(true);
    setOutputVideoUrl(null);
    setSavedContentId(null);
    setStatusMsg({
      type: "info",
      text: `Đang xào ${sourceFiles.length} clip bằng FFmpeg 6.0 (cắt viền, đổi nhịp, tắt tiếng gốc${enableVoice ? ", ghép giọng tiếng Việt" : ""})...`,
    });

    try {
      const fd = new FormData();
      for (const f of sourceFiles) {
        fd.append("files", f);
      }
      fd.append("cropTop", String(cropTop));
      fd.append("cropBottom", String(cropBottom));
      fd.append("zoomPercent", String(zoomPercent));
      fd.append("speed", String(speed));
      fd.append("interleave", String(interleave));
      fd.append("colorTweak", String(colorTweak));
      fd.append("mirror", String(mirror));
      fd.append("targetDurationSec", String(targetDurationSec));
      fd.append("enableVoice", String(enableVoice));
      fd.append("voiceProvider", voiceProvider);
      fd.append("voiceScript", voiceScript.trim());

      const res = await fetch(`${getVideoWorkerBase()}/api/video/remix`, {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Lỗi xào video (HTTP ${res.status})`);
      }

      const rawVoice = res.headers.get("X-Voice-Status") || "";
      let voiceStatus = rawVoice;
      try {
        voiceStatus = decodeURIComponent(rawVoice);
      } catch {
        // keep raw
      }
      const remixDur = Number(
        res.headers.get("X-Remix-Duration") || targetDurationSec,
      );
      const segmentsCount = Number(res.headers.get("X-Remix-Segments") || 1);

      const mp4Blob = await res.blob();
      const localUrl = URL.createObjectURL(mp4Blob);
      setOutputVideoUrl(localUrl);

      // Upload to Supabase Storage + save to Content Library (works with or without product)
      let publicVideoUrl: string | null = null;
      setStatusMsg({
        type: "info",
        text: "Xào video xong! Đang lưu MP4 lên Supabase Storage & Kho nội dung...",
      });
      const signRes = await fetch("/api/video/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProductId || "remix",
          ext: "mp4",
        }),
      });
      if (signRes.ok) {
        const signData = await signRes.json();
        const upRes = await fetch(signData.signedUrl, {
          method: "PUT",
          headers: { "Content-Type": "video/mp4" },
          body: mp4Blob,
        });
        if (upRes.ok) publicVideoUrl = signData.publicUrl;
      }

      const saveRes = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_video",
          productId: selectedProductId || null,
          title: hookTitle.trim() || selectedProduct?.name || "Video sản phẩm",
          body: voiceScript.trim() || hookTitle.trim() || "Video Remix 9:16",
          videoUrl: publicVideoUrl,
          durationSec: remixDur,
        }),
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (saveRes.ok && saveData.content?.id) {
        setSavedContentId(saveData.content.id);
      }

      const voiceNote = voiceStatus.startsWith("merged-")
        ? ` + đã ghép giọng (${voiceStatus.replace("merged-", "")})`
        : enableVoice
          ? ` ⚠️ (${voiceStatus})`
          : "";

      setStatusMsg({
        type: "success",
        text: `Hoàn tất Video Remix ${remixDur}s (${segmentsCount} cảnh cắt ghép · 9:16 sạch chữ/logo${voiceNote})! Đã lưu vào Kho nội dung sẵn sàng đăng TikTok & FB Reels.`,
      });
    } catch (err) {
      setStatusMsg({
        type: "error",
        text: err instanceof Error ? err.message : "Lỗi xào video.",
      });
    } finally {
      setRendering(false);
    }
  }

  async function createAiClipFromSource(
    sourceFile: File,
    workerBase: string,
  ): Promise<File> {
    setExtractedFrames([]);
    setStatusMsg({
      type: "info",
      text: "Bước 1/3: Đang tự trích 3 ảnh sản phẩm sạch từ video gốc & viết prompt Veo 3...",
    });

    const extFd = new FormData();
    extFd.append("file", sourceFile);
    const extRes = await fetch(`${workerBase}/api/video/extract-frames`, {
      method: "POST",
      body: extFd,
    });
    const extData = await extRes.json().catch(() => ({}));
    if (
      !extRes.ok ||
      !Array.isArray(extData.frames) ||
      extData.frames.length === 0
    ) {
      throw new Error(
        extData.error || "Không trích được 3 ảnh sản phẩm từ video gốc.",
      );
    }

    setExtractedFrames(extData.frames);
    setStatusMsg({
      type: "info",
      text: `Bước 2/3: Đã trích 3 ảnh sản phẩm. Đang gọi Google Vids (Veo 3) tự tạo Clip AI 8s (~1–2 phút)...`,
    });

    const subRes = await fetch(`${workerBase}/api/vids/bridge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "generate",
        prompt: extData.prompt,
        images: extData.frames,
        durationSec: 8,
      }),
    });
    const subData = await subRes.json().catch(() => ({}));
    if (!subRes.ok || !subData.job?.id) {
      const rawErr = String(subData.error || "");
      const friendly =
        rawErr === "WORKER_NOT_READY"
          ? "Chrome chưa mở tab Google Vids! Hãy mở 1 tab docs.google.com/videos trên Chrome (có cài Extension Bridge) rồi bấm chạy lại — hoặc bỏ tích mục Tự tạo Clip AI để chạy nhanh không cần AI."
          : rawErr || "Google Vids Bridge chưa sẵn sàng.";
      throw new Error(friendly);
    }

    const jobId = subData.job.id as string;
    let done = false;
    for (let attempt = 0; attempt < 90; attempt++) {
      await new Promise((r) => setTimeout(r, 3000));
      const stRes = await fetch(`${workerBase}/api/vids/bridge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "poll", jobId }),
      });
      const stData = await stRes.json().catch(() => ({}));
      const job = stData.job;
      if (job?.status === "complete" || job?.status === "completed") {
        done = true;
        break;
      }
      if (job?.status === "failed") {
        throw new Error(job.error || "Google Vids tạo video AI thất bại.");
      }
    }
    if (!done) {
      throw new Error(
        "Google Vids xử lý quá thời gian chờ. Hãy kiểm tra tab Google Vids trên Chrome.",
      );
    }

    const dlRes = await fetch(`${workerBase}/api/vids/bridge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "finalize-clip",
        jobId,
        cropBottom: 16,
        enableVoice: false,
      }),
    });
    if (!dlRes.ok) {
      throw new Error("Không tải được file MP4 AI từ Google Vids Bridge.");
    }
    const aiBlob = await dlRes.blob();
    return new File([aiBlob], `ai-vids-${Date.now()}.mp4`, {
      type: "video/mp4",
    });
  }

  async function handleLocalizeOneClick() {
    if (!localizeFile) {
      setStatusMsg({
        type: "error",
        text: "Hãy chọn 1 file video Trung Quốc (MP4/MOV) trước nhé!",
      });
      return;
    }

    setRendering(true);
    setOutputVideoUrl(null);
    setSavedContentId(null);
    setLocalizeResultMeta(null);

    try {
      const workerBase = getVideoWorkerBase();

      // Automatically extract 3 product frames & generate 8s AI clip via Google Vids when enabled!
      let generatedAiFile: File | null = null;
      if (locAutoAiClip) {
        generatedAiFile = await createAiClipFromSource(
          localizeFile,
          workerBase,
        );
      }

      setStatusMsg({
        type: "info",
        text: generatedAiFile
          ? "Bước 3/3: Đã xong Clip AI 8s! Đang ghép xen kẽ Clip AI + Video gốc, che chữ Trung, đè phụ đề & lồng giọng tiếng Việt..."
          : "Gemini đang nghe tiếng Trung & soi khung hình tìm chữ Trung → dịch tiếng Việt → làm mờ chữ Trung → đè phụ đề & lồng giọng tiếng Việt (~20–35s)...",
      });

      const fd = new FormData();
      fd.append("file", localizeFile);
      fd.append("voiceProvider", localizeVoice);
      fd.append("bgm", localizeBgm);
      fd.append("colorGrade", String(locColorGrade));
      fd.append("zoomSpeed", String(locZoomSpeed));
      fd.append("mirror", String(locMirror));
      fd.append("reviewFrame", String(locReviewFrame));
      fd.append("brandLogo", String(locBrandLogo));
      fd.append("smartRecut", String(locSmartRecut));
      if (generatedAiFile) {
        fd.append("aiClip", generatedAiFile);
      }
      if (localizeMaxDur > 0)
        fd.append("maxDurationSec", String(localizeMaxDur));
      if (localizeCustomScript.trim()) {
        fd.append("customNarration", localizeCustomScript.trim());
      }

      const res = await fetch(`${workerBase}/api/video/localize`, {
        method: "POST",
        body: fd,
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Lỗi Việt hóa video (HTTP ${res.status})`);
      }

      const decodeHdr = (key: string) => {
        const raw = res.headers.get(key) || "";
        try {
          return decodeURIComponent(raw);
        } catch {
          return raw;
        }
      };

      const title = decodeHdr("X-Localize-Title") || `Video Việt hóa`;
      const narration = decodeHdr("X-Localize-Narration");
      const voiceStatus = decodeHdr("X-Voice-Status");
      const blurBands = Number(res.headers.get("X-Localize-Blur-Bands") || 0);
      const duration = Number(res.headers.get("X-Localize-Duration") || 15);

      setLocalizeResultMeta({ title, narration, blurBands, duration });

      const mp4Blob = await res.blob();
      const localUrl = URL.createObjectURL(mp4Blob);
      setOutputVideoUrl(localUrl);

      // Save to Supabase Storage & Content Library (works both with or without a linked product!)
      let publicVideoUrl: string | null = null;
      const signRes = await fetch("/api/video/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: localizeProductId || "localized",
          ext: "mp4",
        }),
      });
      if (signRes.ok) {
        const signData = await signRes.json();
        const upRes = await fetch(signData.signedUrl, {
          method: "PUT",
          headers: { "Content-Type": "video/mp4" },
          body: mp4Blob,
        });
        if (upRes.ok) publicVideoUrl = signData.publicUrl;
      }

      const saveRes = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_video",
          productId: localizeProductId || null,
          title,
          body: narration || localizeCustomScript.trim() || title,
          videoUrl: publicVideoUrl,
          durationSec: duration,
        }),
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (saveRes.ok && saveData.content?.id) {
        setSavedContentId(saveData.content.id);
      }

      const doneText = saveRes.ok
        ? `Hoàn tất & đã lưu vào Kho Video (${duration}s)! Đã ${generatedAiFile ? "ghép xen kẽ Clip AI 8s + " : ""}tắt tiếng Trung, che mờ ${blurBands} vùng chữ Trung, đè phụ đề & ghép giọng (${voiceStatus.replace("merged-", "")}).`
        : `Đã tạo xong video nhưng chưa lưu được vào Kho (${saveData.error || `HTTP ${saveRes.status}`}). Bạn vẫn có thể tải MP4 về máy!`;
      setStatusMsg({
        type: saveRes.ok ? "success" : "error",
        text: doneText,
      });
      showToast({
        type: saveRes.ok ? "success" : "error",
        text: doneText,
        durationMs: 7000,
      });
    } catch (err) {
      const errText =
        err instanceof Error ? err.message : "Lỗi Việt hóa video.";
      setStatusMsg({ type: "error", text: errText });
      showToast({ type: "error", text: errText, durationMs: 8000 });
    } finally {
      setRendering(false);
    }
  }

  const activeDouyinChannel =
    savedChannels.find((c) => c.secUserId === selectedChannelId) || null;

  async function refreshSavedChannels(selectSecUserId?: string) {
    try {
      const res = await fetch("/api/douyin/channels");
      if (!res.ok) return;
      const d = await res.json();
      if (Array.isArray(d?.channels)) {
        setSavedChannels(d.channels);
        if (selectSecUserId) {
          setSelectedChannelId(selectSecUserId);
        } else if (d.channels.length > 0) {
          setSelectedChannelId((prev) =>
            d.channels.some((c: SavedDouyinChannel) => c.secUserId === prev)
              ? prev
              : d.channels[0].secUserId,
          );
        }
      }
    } catch {
      // ignore
    }
  }

  async function handleScanDouyinChannel(append = false) {
    const targetUrl =
      append && activeDouyinChannel
        ? activeDouyinChannel.channelUrl
        : douyinChannelUrl.trim();
    if (!targetUrl) {
      showToast({ type: "error", text: "Hãy dán link kênh Douyin trước." });
      return;
    }
    try {
      if (tikhubKey.trim()) {
        localStorage.setItem("vipee_tikhub_api_key", tikhubKey.trim());
      }
      if (!append) {
        localStorage.setItem("vipee_douyin_channel_url", targetUrl);
      }
    } catch {
      // ignore
    }
    setDouyinScanning(true);
    setDouyinInfo(
      append
        ? "Đang tải thêm 20 video tiếp theo..."
        : "Đang quét kênh Douyin qua TikHub...",
    );
    try {
      const cursorToUse =
        append && activeDouyinChannel ? activeDouyinChannel.nextCursor : "0";
      const res = await fetch("/api/douyin/channel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          channelUrl: targetUrl,
          cursor: cursorToUse,
          count: 20,
          apiKey: tikhubKey.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Lỗi quét kênh (HTTP ${res.status})`);
      }
      const incoming: DouyinChannelVideo[] = Array.isArray(data.videos)
        ? data.videos
        : [];
      await refreshSavedChannels(
        data.secUserId || activeDouyinChannel?.secUserId,
      );
      setDouyinInfo(
        `Đã quét & lưu ${incoming.length} video${data.cached ? " (từ bộ nhớ đệm — 0 tốn request)" : ""}. Nhấn vào kênh bên dưới để xem và bấm Xào từng video.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Lỗi quét kênh Douyin.";
      setDouyinInfo(msg);
      showToast({ type: "error", text: msg, durationMs: 7000 });
    } finally {
      setDouyinScanning(false);
    }
  }

  async function handleDeleteSavedChannel(secUserId: string) {
    try {
      await fetch(
        `/api/douyin/channels?secUserId=${encodeURIComponent(secUserId)}`,
        {
          method: "DELETE",
        },
      );
      setSavedChannels((prev) => {
        const next = prev.filter((c) => c.secUserId !== secUserId);
        if (selectedChannelId === secUserId) {
          setSelectedChannelId(next[0]?.secUserId || "");
        }
        return next;
      });
    } catch {
      // ignore
    }
  }

  async function handleQuickRemixDouyinVideo(
    channel: SavedDouyinChannel,
    video: DouyinChannelVideo,
  ) {
    if (douyinRemixingId) return;
    setDouyinRemixingId(video.awemeId);
    setDouyinInfo(
      `Đang tải video #${video.awemeId} và tự động xào Việt hóa cơ bản (chỉ gắn logo Đồ Hay Mỗi Ngày xóa nền)...`,
    );
    try {
      const secParam = channel.secUserId
        ? `&secUserId=${encodeURIComponent(channel.secUserId)}`
        : "";
      const dlUrl = `/api/douyin/download?url=${encodeURIComponent(video.playUrl)}&awemeId=${encodeURIComponent(video.awemeId)}${secParam}&name=${encodeURIComponent(`douyin-${video.awemeId}.mp4`)}`;
      const dlRes = await fetch(dlUrl);
      if (dlRes.headers.get("X-Douyin-Channel-Refreshed") === "1") {
        void refreshSavedChannels(channel.secUserId);
      }
      if (!dlRes.ok) {
        const errD = await dlRes.json().catch(() => ({}));
        throw new Error(
          errD.error || `Không tải được video (HTTP ${dlRes.status})`,
        );
      }
      const rawBlob = await dlRes.blob();
      const file = new File([rawBlob], `douyin-${video.awemeId}.mp4`, {
        type: "video/mp4",
      });

      // Basic mode ONLY: Vietnamese dub + subtitles + transparent Đồ Hay Mỗi Ngày logo (no colorGrade/zoom/mirror/studio frame/AI clip)
      // Auto-trim by natural content boundary under 58s when source video is > 60s!
      const fd = new FormData();
      fd.append("file", file);
      fd.append("voiceProvider", "capcut");
      fd.append("maxDurationSec", "0");
      fd.append("autoTrimUnderSec", "58");
      fd.append("bgm", "auto");
      fd.append("colorGrade", "false");
      fd.append("zoomSpeed", "false");
      fd.append("mirror", "false");
      fd.append("reviewFrame", "false");
      fd.append("brandLogo", "true");
      fd.append("smartRecut", "false");

      const locRes = await fetch(`${getVideoWorkerBase()}/api/video/localize`, {
        method: "POST",
        body: fd,
      });
      if (!locRes.ok) {
        const errD = await locRes.json().catch(() => ({}));
        throw new Error(
          errD.error || `Lỗi xào Việt hóa (HTTP ${locRes.status})`,
        );
      }

      const decodeHdr = (name: string) => {
        try {
          return decodeURIComponent(locRes.headers.get(name) || "");
        } catch {
          return locRes.headers.get(name) || "";
        }
      };
      const title =
        decodeHdr("X-Localize-Title") || `Video Việt hóa #${video.awemeId}`;
      const narration = decodeHdr("X-Localize-Narration");
      const duration = Number(
        locRes.headers.get("X-Localize-Duration") || video.durationSec || 15,
      );

      const mp4Blob = await locRes.blob();
      const localUrl = URL.createObjectURL(mp4Blob);

      // Save to Supabase Storage & Content Library
      let publicVideoUrl: string | null = null;
      try {
        const signRes = await fetch("/api/video/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId: "localized", ext: "mp4" }),
        });
        if (signRes.ok) {
          const signData = await signRes.json();
          const upRes = await fetch(signData.signedUrl, {
            method: "PUT",
            headers: { "Content-Type": "video/mp4" },
            body: mp4Blob,
          });
          if (upRes.ok) publicVideoUrl = signData.publicUrl;
        }
      } catch {
        // non-fatal
      }

      let contentId: string | null = null;
      try {
        const saveRes = await fetch("/api/content", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "create_video",
            productId: null,
            title,
            body: narration || title,
            videoUrl: publicVideoUrl,
            durationSec: duration,
          }),
        });
        const saveData = await saveRes.json().catch(() => ({}));
        if (saveRes.ok && saveData.content?.id) {
          contentId = saveData.content.id;
        }
      } catch {
        // non-fatal
      }

      // Mark video as remixed persistently in saved channel store
      const patchRes = await fetch("/api/douyin/channels", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          secUserId: channel.secUserId,
          awemeId: video.awemeId,
          contentId,
          videoUrl: publicVideoUrl,
        }),
      });
      if (patchRes.ok) {
        const patchData = await patchRes.json().catch(() => ({}));
        if (patchData.channel) {
          setSavedChannels((prev) =>
            prev.map((c) =>
              c.secUserId === channel.secUserId ? patchData.channel : c,
            ),
          );
        }
      }

      setDouyinPreview({
        awemeId: video.awemeId,
        title,
        localUrl,
        contentId,
      });
      setDouyinInfo(
        `✓ Đã xào xong video #${video.awemeId} (${duration}s — chỉ gắn logo Đồ Hay Mỗi Ngày xóa nền) và đánh dấu "Đã xào"!`,
      );
      showToast({
        type: "success",
        text: `Xào xong video #${video.awemeId} & đã lưu vào Kho Video!`,
        durationMs: 6000,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Lỗi xào video Douyin.";
      setDouyinInfo(msg);
      showToast({ type: "error", text: msg, durationMs: 7000 });
    } finally {
      setDouyinRemixingId(null);
    }
  }

  async function handlePublishToFacebook() {
    if (!savedContentId) return;
    setPublishingFb(true);
    try {
      const res = await fetch(`/api/content/${savedContentId}/publish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ targetPlatform: "facebook" }),
      });
      const data = await res.json();
      if (res.ok && data.result?.ok) {
        setStatusMsg({
          type: "success",
          text:
            data.result.log || "Đã đăng Video lên Fanpage Facebook thành công!",
        });
      } else {
        setStatusMsg({
          type: "error",
          text:
            data.result?.log || data.error || "Không đăng được lên Facebook.",
        });
      }
    } finally {
      setPublishingFb(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight bg-gradient-to-r from-white via-pink-100 to-pink-400 bg-clip-text text-transparent flex items-center gap-2.5">
            <Scissors className="w-6 h-6 text-pink-400" />
            Xào Video Trung Quốc (Remix Studio)
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            Lấy video quay thật từ 1688 / Douyin / Xiaohongshu → tự cắt viền
            sạch chữ Trung, đảo nhịp cảnh, đổi dấu vân tay hình ảnh & ghép giọng
            review tiếng Việt để gắn giỏ hàng TikTok & FB Reels.
          </p>
        </div>

        <Link
          href="/library"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/[0.05] hover:bg-white/10 border border-white/10 text-xs text-zinc-200 font-medium"
        >
          <Film className="w-3.5 h-3.5 text-pink-400" />
          Mở Kho Video
        </Link>
      </div>

      {/* Remote Vercel Local Worker status banner */}
      {isRemoteHost && (
        <div
          className={`rounded-xl px-4 py-2.5 text-xs border flex flex-wrap items-center justify-between gap-2 ${
            localWorkerOnline
              ? "bg-emerald-500/12 border-emerald-500/35 text-emerald-200"
              : "bg-amber-500/12 border-amber-500/35 text-amber-200"
          }`}
        >
          <span>
            {localWorkerOnline
              ? "✓ Đã kết nối Mac Local Video Worker (127.0.0.1:3000) — xử lý FFmpeg + Apple Vision OCR không giới hạn dung lượng 4.5MB!"
              : "Đang chạy trên Vercel: Hãy mở Local Worker trên Mac (npm run dev / next dev) để xử lý video MP4 >4.5MB + Apple Vision OCR chuẩn pixel!"}
          </span>
        </div>
      )}

      {/* Mode Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-3">
        <button
          type="button"
          onClick={() => setStudioMode("localize")}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            studioMode === "localize"
              ? "btn-pink-glow text-white"
              : "bg-white/[0.04] text-zinc-400 hover:text-white border border-white/10"
          }`}
        >
          <Languages className="w-4 h-4" />
          Việt hóa Video TQ (1-Click)
        </button>
        <button
          type="button"
          onClick={() => setStudioMode("mashup")}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            studioMode === "mashup"
              ? "btn-pink-glow text-white"
              : "bg-white/[0.04] text-zinc-400 hover:text-white border border-white/10"
          }`}
        >
          <Scissors className="w-4 h-4" />
          Xào ghép nhiều clip (Mashup)
        </button>
        <button
          type="button"
          onClick={() => setStudioMode("douyin")}
          className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            studioMode === "douyin"
              ? "btn-pink-glow text-white"
              : "bg-white/[0.04] text-zinc-400 hover:text-white border border-white/10"
          }`}
        >
          <Download className="w-4 h-4" />
          Quét kênh Douyin (TikHub)
        </button>
      </div>

      {studioMode === "douyin" ? (
        <div className="space-y-5">
          {/* Scan bar */}
          <div className="glass-card-pink rounded-2xl p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Download className="w-4 h-4 text-pink-400" />
                Quét & lưu kênh Douyin (TikHub)
              </h2>
              <p className="text-xs text-zinc-400 mt-1">
                Kênh đã quét sẽ tự lưu ở danh sách bên dưới. Nhấn vào từng kênh
                để xem danh sách link video và bấm{" "}
                <strong className="text-pink-300">Xào</strong> (chế độ Việt hóa
                cơ bản — tự động cắt gọn theo đúng điểm kết thúc nội dung dưới
                60s nếu video gốc dài, chỉ gắn logo{" "}
                <strong className="text-white">Đồ Hay Mỗi Ngày xóa nền</strong>
                ).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-4">
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  TikHub API Key (để trống nếu đã đặt trong .env)
                </label>
                <input
                  type="password"
                  value={tikhubKey}
                  onChange={(e) => setTikhubKey(e.target.value)}
                  placeholder="Bearer Token TikHub..."
                  className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-pink-500/60 focus:outline-none"
                />
              </div>
              <div className="md:col-span-6">
                <label className="block text-[11px] font-medium text-zinc-400 mb-1">
                  Link kênh Douyin (hoặc sec_user_id)
                </label>
                <input
                  type="text"
                  value={douyinChannelUrl}
                  onChange={(e) => setDouyinChannelUrl(e.target.value)}
                  placeholder="https://www.douyin.com/user/MS4wLjAB..."
                  className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-pink-500/60 focus:outline-none"
                />
              </div>
              <div className="md:col-span-2 flex items-end">
                <button
                  type="button"
                  onClick={() => void handleScanDouyinChannel(false)}
                  disabled={douyinScanning}
                  className="w-full btn-pink-glow rounded-xl px-4 py-2.5 text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {douyinScanning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Quét kênh
                </button>
              </div>
            </div>

            {douyinInfo && (
              <div className="text-xs text-zinc-200 bg-white/[0.05] border border-white/10 rounded-xl px-3.5 py-2.5">
                {douyinInfo}
              </div>
            )}
          </div>

          {/* Saved channels list */}
          <div className="glass-card rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white">
                Danh sách kênh đã quét ({savedChannels.length})
              </h3>
              <span className="text-[11px] text-zinc-400">
                Nhấn vào 1 kênh để xem các video đã quét
              </span>
            </div>

            {savedChannels.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 p-6 text-center text-xs text-zinc-400">
                Chưa có kênh nào được lưu. Dán link kênh Douyin ở trên rồi bấm
                Quét kênh.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {savedChannels.map((ch) => {
                  const isSelected = ch.secUserId === selectedChannelId;
                  const remixedCount = ch.videos.filter(
                    (v) => v.remixed,
                  ).length;
                  return (
                    <div
                      key={ch.secUserId}
                      onClick={() => setSelectedChannelId(ch.secUserId)}
                      className={`cursor-pointer rounded-xl border p-3.5 transition-all flex items-start justify-between gap-2 ${
                        isSelected
                          ? "bg-pink-500/15 border-pink-500/60"
                          : "bg-black/40 border-white/10 hover:border-white/25"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">
                          {ch.authorName}
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-1 flex items-center gap-2">
                          <span>{ch.videos.length} video</span>
                          <span>•</span>
                          <span className="text-emerald-400 font-medium">
                            Đã xào {remixedCount}/{ch.videos.length}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        title="Xóa kênh khỏi danh sách"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDeleteSavedChannel(ch.secUserId);
                        }}
                        className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Instant preview of just-remixed video */}
          {douyinPreview && (
            <div className="glass-card-pink rounded-2xl p-5 flex flex-col sm:flex-row items-center gap-5">
              <video
                src={douyinPreview.localUrl}
                controls
                className="w-44 aspect-[9/16] rounded-xl bg-black border border-white/15 shrink-0"
              />
              <div className="space-y-3 flex-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã xào xong & đánh dấu &quot;Đã xào&quot;
                </div>
                <div className="text-sm font-bold text-white">
                  {douyinPreview.title}
                </div>
                <p className="text-xs text-zinc-400">
                  Chế độ Việt hóa cơ bản: tắt tiếng Trung, làm mờ chữ Trung,
                  lồng giọng + phụ đề tiếng Việt, chỉ gắn logo Đồ Hay Mỗi Ngày
                  (xóa nền).
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={douyinPreview.localUrl}
                    download={`viet-hoa-${douyinPreview.awemeId}.mp4`}
                    className="btn-pink-glow rounded-xl px-4 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Tải MP4 về máy
                  </a>
                  <Link
                    href="/library"
                    className="rounded-xl bg-white/[0.08] hover:bg-white/15 border border-white/15 px-4 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <Film className="w-3.5 h-3.5 text-pink-400" />
                    Mở trong Kho Video
                  </Link>
                </div>
              </div>
            </div>
          )}

          {/* Selected channel's videos */}
          {activeDouyinChannel && (
            <div className="glass-card rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-white">
                    Video của kênh: {activeDouyinChannel.authorName} (
                    {activeDouyinChannel.videos.length})
                  </h3>
                  <a
                    href={activeDouyinChannel.channelUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[11px] text-pink-400 hover:underline inline-flex items-center gap-1 mt-0.5"
                  >
                    {activeDouyinChannel.channelUrl.slice(0, 72)}...
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                {activeDouyinChannel.hasMore && (
                  <button
                    type="button"
                    disabled={douyinScanning}
                    onClick={() => void handleScanDouyinChannel(true)}
                    className="rounded-xl bg-white/[0.06] hover:bg-white/12 border border-white/15 px-3.5 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {douyinScanning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Tải thêm 20 video (1 request)
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {activeDouyinChannel.videos.map((vid) => {
                  const busy = douyinRemixingId === vid.awemeId;
                  const anyBusy = Boolean(douyinRemixingId);
                  return (
                    <div
                      key={vid.awemeId}
                      className={`rounded-xl border bg-black/45 overflow-hidden flex flex-col ${
                        vid.remixed
                          ? "border-emerald-500/45"
                          : "border-white/10"
                      }`}
                    >
                      <div className="relative aspect-[9/16] bg-zinc-900 overflow-hidden">
                        {vid.coverUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={`/api/douyin/download?url=${encodeURIComponent(vid.coverUrl)}`}
                            alt={vid.desc}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-600">
                            <Film className="w-7 h-7" />
                          </div>
                        )}
                        {vid.remixed && (
                          <div className="absolute top-1.5 right-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/90 text-[10px] font-bold text-white shadow">
                            <CheckCircle2 className="w-3 h-3" />
                            Đã xào
                          </div>
                        )}
                        <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between text-[10px] font-semibold text-white">
                          <span className="px-1.5 py-0.5 rounded bg-black/70">
                            {vid.durationSec}s
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-black/70">
                            ♥ {vid.diggCount.toLocaleString("vi-VN")}
                          </span>
                        </div>
                      </div>
                      <div className="p-2.5 flex-1 flex flex-col justify-between gap-2">
                        <div className="space-y-1">
                          <p className="text-[11px] text-zinc-200 line-clamp-2 leading-snug">
                            {vid.desc}
                          </p>
                          <a
                            href={vid.shareUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] text-zinc-400 hover:text-pink-300 inline-flex items-center gap-1 truncate max-w-full"
                          >
                            <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            douyin.com/video/{vid.awemeId}
                          </a>
                        </div>
                        <div className="space-y-1.5">
                          <button
                            type="button"
                            disabled={anyBusy}
                            onClick={() =>
                              void handleQuickRemixDouyinVideo(
                                activeDouyinChannel,
                                vid,
                              )
                            }
                            className={`w-full rounded-lg px-2.5 py-2 text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 transition-all ${
                              vid.remixed
                                ? "bg-emerald-500/20 hover:bg-emerald-500/35 border border-emerald-500/45 text-emerald-200"
                                : "btn-pink-glow text-white"
                            }`}
                          >
                            {busy ? (
                              <>
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                Đang xào...
                              </>
                            ) : vid.remixed ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Đã xào (Xào lại)
                              </>
                            ) : (
                              <>
                                <Sparkles className="w-3.5 h-3.5" />
                                Xào
                              </>
                            )}
                          </button>
                          <a
                            href={`/api/douyin/download?url=${encodeURIComponent(vid.playUrl)}&awemeId=${encodeURIComponent(vid.awemeId)}${activeDouyinChannel?.secUserId ? `&secUserId=${encodeURIComponent(activeDouyinChannel.secUserId)}` : ""}&name=${encodeURIComponent(`douyin-${vid.awemeId}.mp4`)}&download=1`}
                            className="block w-full rounded-lg bg-white/[0.05] hover:bg-white/12 border border-white/10 px-2 py-1 text-[10px] text-zinc-300 font-medium text-center"
                          >
                            Tải MP4 gốc
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Main 2-Column Studio */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Controls (7 cols) */}
          <div className="lg:col-span-7 space-y-5">
            {studioMode === "localize" ? (
              <div className="glass-card-pink rounded-2xl p-6 space-y-5">
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <Languages className="w-4 h-4 text-pink-400" />
                    Đưa 1 video Trung Quốc vào → Nhận ngay video 100% tiếng Việt
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Hệ thống tự tắt tiếng gốc TQ, nghe & dịch sang lời review
                    tiếng Việt, tự soi vị trí chữ Trung để làm mờ, đè phụ đề
                    tiếng Việt sắc nét và lồng giọng đọc khớp thời lượng.
                  </p>
                </div>

                {/* Upload 1 Chinese MP4 */}
                <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-pink-500/40 bg-black/45 hover:bg-pink-500/[0.07] p-7 cursor-pointer transition-colors">
                  <Upload className="w-7 h-7 text-pink-400" />
                  <div className="text-xs text-white font-semibold">
                    {localizeFile
                      ? `Đã chọn: ${localizeFile.name} (${(localizeFile.size / (1024 * 1024)).toFixed(1)} MB)`
                      : "Bấm để chọn 1 file video Trung Quốc (MP4 / MOV)"}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Hỗ trợ video Douyin, Bilibili, 1688, Xiaohongshu...
                  </div>
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setLocalizeFile(f);
                      setLocalizeCustomScript("");
                    }}
                    className="hidden"
                  />
                </label>

                {/* Quick options */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Giọng đọc tiếng Việt
                    </label>
                    <select
                      value={localizeVoice}
                      onChange={(e) =>
                        setLocalizeVoice(
                          e.target.value as "google" | "capcut" | "elevenlabs",
                        )
                      }
                      className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                    >
                      <option value="capcut">CapCut (Vibi · tự nhiên)</option>
                      <option value="elevenlabs">ElevenLabs (Vibi)</option>
                      <option value="google">Google VN (nhanh ~2s)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Độ dài xuất video
                    </label>
                    <select
                      value={localizeMaxDur}
                      onChange={(e) =>
                        setLocalizeMaxDur(Number(e.target.value))
                      }
                      className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                    >
                      <option value={0}>Giữ nguyên độ dài gốc</option>
                      <option value={15}>Cắt gọn 15 giây đầu</option>
                      <option value={25}>Cắt gọn 25 giây đầu</option>
                      <option value={35}>Cắt gọn 35 giây đầu</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Nhạc nền (public/bgm/)
                    </label>
                    <select
                      value={localizeBgm}
                      onChange={(e) => setLocalizeBgm(e.target.value)}
                      className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                    >
                      <option value="auto">
                        {bgmTracks.length > 0
                          ? `Tự động ngẫu nhiên (${bgmTracks.length} bài)`
                          : "Tự động (bỏ MP3 vào public/bgm)"}
                      </option>
                      <option value="none">Không chèn nhạc nền</option>
                      {bgmTracks.map((t) => (
                        <option key={t} value={t}>
                          🎵 {t}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Gắn vào sản phẩm (tùy chọn)
                    </label>
                    <select
                      value={localizeProductId}
                      onChange={(e) => setLocalizeProductId(e.target.value)}
                      className="w-full rounded-xl bg-zinc-950 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                    >
                      <option value="">Không gắn sản phẩm</option>
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Visual Differentiation / Anti-Reup Toggles */}
                <div className="rounded-xl bg-white/[0.03] border border-white/10 p-3.5 space-y-2.5">
                  <div className="text-[11px] font-semibold text-pink-200">
                    Biến hóa khác video gốc (Chống trùng & Tăng nhận diện kênh)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[
                      {
                        checked: locAutoAiClip,
                        set: setLocAutoAiClip,
                        label:
                          "✨ Tự tạo & ghép xen kẽ Clip AI 8s từ 3 ảnh video gốc (Google Vids)",
                      },
                      {
                        checked: locSmartRecut,
                        set: setLocSmartRecut,
                        label: "Cắt dựng lại (Đảo cảnh Hook + Zoom cận/toàn)",
                      },
                      {
                        checked: locColorGrade,
                        set: setLocColorGrade,
                        label: "Chỉnh màu tươi & sắc nét",
                      },
                      {
                        checked: locZoomSpeed,
                        set: setLocZoomSpeed,
                        label: "Zoom 108% + tốc độ 1.05x",
                      },
                      {
                        checked: locBrandLogo,
                        set: setLocBrandLogo,
                        label: "Gắn logo Đồ Hay Mỗi Ngày",
                      },
                      {
                        checked: locReviewFrame,
                        set: setLocReviewFrame,
                        label:
                          "Khung Studio Độc Quyền Đồ Hay Mỗi Ngày (Chống trùng)",
                      },
                      {
                        checked: locMirror,
                        set: setLocMirror,
                        label: "Lật ngang (tắt nếu SP có chữ)",
                      },
                    ].map((opt) => (
                      <label
                        key={opt.label}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] border transition-all select-none ${
                          opt.checked
                            ? "bg-pink-500/15 border-pink-400/40 text-pink-100"
                            : "bg-black/40 border-white/10 text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={opt.checked}
                          onChange={(e) => opt.set(e.target.checked)}
                          className="accent-pink-500 rounded"
                        />
                        <span>{opt.label}</span>
                      </label>
                    ))}
                  </div>
                  {extractedFrames.length > 0 && (
                    <div className="flex items-center gap-2 pt-1.5 border-t border-white/10">
                      <span className="text-[11px] text-fuchsia-200">
                        3 ảnh SP tự trích cho Google Vids AI:
                      </span>
                      {extractedFrames.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt={`Frame ${i + 1}`}
                          className="w-10 h-14 object-cover rounded-md border border-fuchsia-400/40"
                        />
                      ))}
                    </div>
                  )}
                </div>

                {/* Optional editable narration (auto-filled after first run if user wants to tweak & re-export) */}
                <div className="space-y-1.5">
                  <label className="block text-[11px] text-zinc-400">
                    Lời đọc tiếng Việt (để trống = Gemini tự nghe & dịch hoàn
                    toàn tự động; hoặc sửa lại rồi chạy lại)
                  </label>
                  <textarea
                    rows={3}
                    value={localizeCustomScript}
                    onChange={(e) => setLocalizeCustomScript(e.target.value)}
                    placeholder="Để trống để AI tự động dịch lời tiếng Trung trong video sang tiếng Việt..."
                    className="w-full rounded-xl bg-black/55 border border-white/10 p-3 text-xs text-zinc-100 leading-relaxed focus:outline-none focus:border-pink-500"
                  />
                </div>

                {localizeResultMeta && (
                  <div className="rounded-xl bg-black/45 border border-emerald-500/30 p-3.5 text-xs space-y-1">
                    <div className="font-semibold text-emerald-300">
                      Kết quả phân tích: {localizeResultMeta.title}
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Độ dài: {localizeResultMeta.duration}s · Đã tự phát hiện &
                      che mờ{" "}
                      <strong className="text-white">
                        {localizeResultMeta.blurBands}
                      </strong>{" "}
                      vùng chữ Trung.
                    </div>
                  </div>
                )}

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    disabled={rendering || !localizeFile}
                    onClick={handleLocalizeOneClick}
                    className="inline-flex items-center gap-2 px-6 py-3 rounded-xl btn-pink-glow text-white text-sm font-semibold disabled:opacity-45"
                  >
                    {rendering ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Languages className="w-4 h-4" />
                    )}
                    {rendering
                      ? "Đang tự động Việt hóa video..."
                      : "Việt hóa Video tự động (1-Click)"}
                  </button>
                </div>
              </div>
            ) : (
              <>
                {/* Step 1: Product & Quick Chinese Video Source Search */}
                <div className="glass-card-pink rounded-2xl p-5 space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-pink-200 inline-flex items-center gap-1.5 uppercase tracking-wider">
                      <Package className="w-3.5 h-3.5" />
                      1. Chọn sản phẩm & Tìm video nguồn TQ
                    </span>
                    {selectedProductId && (
                      <button
                        type="button"
                        disabled={planning}
                        onClick={() =>
                          void loadPlan(selectedProductId, targetDurationSec)
                        }
                        className="inline-flex items-center gap-1 text-[11px] text-pink-300 hover:text-pink-200 disabled:opacity-50"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${planning ? "animate-spin" : ""}`}
                        />
                        Tạo lại kịch bản
                      </button>
                    )}
                  </div>

                  {loadingProducts ? (
                    <div className="h-10 rounded-xl bg-black/40 animate-pulse" />
                  ) : (
                    <select
                      value={selectedProductId}
                      onChange={(e) => setSelectedProductId(e.target.value)}
                      className="w-full rounded-xl bg-black/60 border border-white/15 px-3.5 py-2.5 text-sm text-white focus:outline-none focus:border-pink-500"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  )}

                  {/* Auto-translated Chinese keywords with 1-click Douyin / 1688 / Xiaohongshu buttons */}
                  {zhKeywords.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <div className="text-[11px] text-zinc-400">
                        Từ khóa tiếng Trung gợi ý (bấm mở tìm video nguồn ngay):
                      </div>
                      <div className="space-y-1.5">
                        {zhKeywords.map((kw, i) => (
                          <div
                            key={i}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/45 border border-white/10 px-3 py-2"
                          >
                            <span className="text-xs font-medium text-white">
                              {kw}
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a
                                href={`https://www.youtube.com/results?search_query=${encodeURIComponent(kw)}&sp=EgIYAQ%253D%253D`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[10px] text-emerald-200 font-medium"
                                title="Không cần đăng nhập · lọc sẵn video ngắn"
                              >
                                YouTube <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                              <a
                                href={`https://search.bilibili.com/all?keyword=${encodeURIComponent(kw)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-500/35 text-[10px] text-sky-200 font-medium"
                                title="Video Trung Quốc · Không cần đăng nhập"
                              >
                                Bilibili{" "}
                                <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                              <a
                                href={`https://www.douyin.com/search/${encodeURIComponent(kw)}?type=video`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-[10px] text-pink-200 font-medium"
                              >
                                Douyin <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                              <a
                                href={`https://s.1688.com/selloffer/offer_search.htm?keywords=${encodeURIComponent(kw)}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/35 text-[10px] text-amber-200 font-medium"
                              >
                                1688 <ExternalLink className="w-2.5 h-2.5" />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 2: Upload 1-4 source MP4 files */}
                <div className="glass-card rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white uppercase tracking-wider">
                      2. Tải lên 1–4 video gốc (MP4 / MOV)
                    </span>
                    <span className="text-[11px] text-zinc-400">
                      Khuyên dùng 2–3 clip khác nhau để cắt ghép xen kẽ qua
                      duyệt TikTok ngon nhất
                    </span>
                  </div>

                  <label className="flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-pink-500/35 bg-black/40 hover:bg-pink-500/[0.06] p-6 cursor-pointer transition-colors">
                    <Upload className="w-6 h-6 text-pink-400" />
                    <div className="text-xs text-zinc-200 font-medium">
                      Bấm để chọn video từ máy (tối đa 4 file MP4/MOV)
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      Đã chọn {sourceFiles.length}/4 clip
                    </div>
                    <input
                      type="file"
                      multiple
                      accept="video/mp4,video/quicktime,video/webm"
                      onChange={handleAddFiles}
                      className="hidden"
                    />
                  </label>

                  {sourceFiles.length > 0 && (
                    <div className="space-y-1.5">
                      {sourceFiles.map((f, idx) => (
                        <div
                          key={`${f.name}-${idx}`}
                          className="flex items-center justify-between gap-2 rounded-xl bg-black/50 border border-white/10 px-3.5 py-2 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 rounded-full bg-pink-500/20 text-pink-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                              {idx + 1}
                            </span>
                            <span className="text-zinc-200 truncate">
                              {f.name}
                            </span>
                            <span className="text-[11px] text-zinc-500 shrink-0">
                              ({(f.size / (1024 * 1024)).toFixed(1)} MB)
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveFile(idx)}
                            className="p-1 text-zinc-500 hover:text-rose-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Step 3: Anti-Reup Recipe */}
                <div className="glass-card rounded-2xl p-5 space-y-4">
                  <span className="text-xs font-semibold text-white uppercase tracking-wider flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-pink-400" />
                    3. Công thức xào chống trùng lặp (Anti-Reup)
                  </span>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Độ dài (giây)
                      </label>
                      <select
                        value={targetDurationSec}
                        onChange={(e) => {
                          const next = Number(e.target.value);
                          setTargetDurationSec(next);
                          if (selectedProductId)
                            void loadPlan(selectedProductId, next);
                        }}
                        className="w-full rounded-lg bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-pink-500"
                      >
                        <option value={12}>12 giây</option>
                        <option value={15}>15 giây</option>
                        <option value={20}>20 giây</option>
                        <option value={25}>25 giây</option>
                        <option value={30}>30 giây</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Cắt viền trên (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={25}
                        value={cropTop}
                        onChange={(e) =>
                          setCropTop(Number(e.target.value) || 0)
                        }
                        className="w-full rounded-lg bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-pink-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Cắt viền đáy (%)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={30}
                        value={cropBottom}
                        onChange={(e) =>
                          setCropBottom(Number(e.target.value) || 0)
                        }
                        className="w-full rounded-lg bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-pink-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Tốc độ (x)
                      </label>
                      <select
                        value={speed}
                        onChange={(e) => setSpeed(Number(e.target.value))}
                        className="w-full rounded-lg bg-zinc-950 border border-white/15 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-pink-500"
                      >
                        <option value={1.0}>1.00x (Gốc)</option>
                        <option value={1.06}>1.06x (Đổi nhịp nhẹ)</option>
                        <option value={1.12}>1.12x (Nhanh cuốn)</option>
                        <option value={1.18}>1.18x (Tua nhanh)</option>
                      </select>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-300 pt-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={interleave}
                        onChange={(e) => setInterleave(e.target.checked)}
                        className="accent-pink-500"
                      />
                      Cắt ghép xen kẽ 2.8s (khi ≥2 clip)
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={colorTweak}
                        onChange={(e) => setColorTweak(e.target.checked)}
                        className="accent-pink-500"
                      />
                      Đổi nhẹ màu & độ nét
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={mirror}
                        onChange={(e) => setMirror(e.target.checked)}
                        className="accent-pink-500"
                      />
                      Lật gương ngang
                    </label>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="text-zinc-400">Zoom:</span>
                      <input
                        type="number"
                        min={100}
                        max={125}
                        value={zoomPercent}
                        onChange={(e) =>
                          setZoomPercent(Number(e.target.value) || 100)
                        }
                        className="w-16 rounded-lg bg-zinc-950 border border-white/15 px-2 py-1 text-xs text-white text-center"
                      />
                      <span className="text-zinc-500">%</span>
                    </div>
                  </div>
                </div>

                {/* Step 4: Vietnamese Narration */}
                <div className="glass-card rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-white cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enableVoice}
                        onChange={(e) => setEnableVoice(e.target.checked)}
                        className="accent-pink-500"
                      />
                      <Mic className="w-3.5 h-3.5 text-pink-400" />
                      4. Xóa tiếng gốc TQ & Ghép giọng review tiếng Việt
                    </label>

                    <div className="flex items-center gap-2">
                      <select
                        value={voiceProvider}
                        onChange={(e) =>
                          setVoiceProvider(
                            e.target.value as
                              | "capcut"
                              | "elevenlabs"
                              | "google",
                          )
                        }
                        disabled={!enableVoice}
                        className="rounded-lg bg-zinc-950 border border-white/15 px-2 py-1 text-[11px] text-zinc-200 focus:outline-none focus:border-pink-500"
                      >
                        <option value="capcut">CapCut (Vibi · tự nhiên)</option>
                        <option value="elevenlabs">ElevenLabs (Vibi)</option>
                        <option value="google">
                          Google VN (siêu nhanh ~2s)
                        </option>
                      </select>
                      <button
                        type="button"
                        disabled={
                          previewingVoice || !voiceScript.trim() || !enableVoice
                        }
                        onClick={handlePreviewVoice}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/35 text-pink-200 text-[11px] font-medium disabled:opacity-45"
                      >
                        {previewingVoice ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Mic className="w-3 h-3" />
                        )}
                        Nghe thử
                      </button>
                    </div>
                  </div>

                  <input
                    value={hookTitle}
                    onChange={(e) => setHookTitle(e.target.value)}
                    placeholder="Tiêu đề video khi lưu Kho nội dung..."
                    className="w-full rounded-xl bg-black/50 border border-white/10 px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
                  />

                  <textarea
                    rows={4}
                    value={voiceScript}
                    onChange={(e) => setVoiceScript(e.target.value)}
                    disabled={!enableVoice}
                    placeholder="Lời thuyết minh tiếng Việt sẽ tự căn tốc độ khớp trọn vẹn độ dài video..."
                    className="w-full rounded-xl bg-black/50 border border-white/10 p-3 text-xs text-zinc-100 leading-relaxed focus:outline-none focus:border-pink-500 disabled:opacity-45"
                  />

                  {voiceAudioUrl && (
                    <audio
                      src={voiceAudioUrl}
                      controls
                      className="w-full h-8"
                    />
                  )}

                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      disabled={rendering || sourceFiles.length === 0}
                      onClick={handleRemixVideo}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl btn-pink-glow text-white text-sm font-semibold disabled:opacity-45"
                    >
                      {rendering ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Scissors className="w-4 h-4" />
                      )}
                      {rendering
                        ? "Đang xào video & ghép giọng..."
                        : `Xào Video ${targetDurationSec}s & Lưu Kho`}
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Right: Sticky 9:16 Preview & Publish (5 cols) */}
          <div className="lg:col-span-5 glass-card rounded-2xl p-5 space-y-4 lg:sticky lg:top-6">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white uppercase tracking-wider">
                Thành phẩm 9:16 (TikTok / FB Reels)
              </span>
              <span className="text-[11px] text-zinc-400">
                720×1280 · 30fps
              </span>
            </div>

            <div className="aspect-[9/16] max-h-[500px] mx-auto w-full max-w-[290px] rounded-2xl overflow-hidden bg-black/70 border border-white/10 flex items-center justify-center">
              {outputVideoUrl ? (
                <video
                  src={outputVideoUrl}
                  controls
                  autoPlay
                  playsInline
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="text-center p-6 space-y-2">
                  <Film className="w-10 h-10 text-zinc-700 mx-auto" />
                  <p className="text-xs text-zinc-500">
                    Tải 1–3 clip MP4 từ Douyin/1688 bên trái rồi bấm{" "}
                    <strong className="text-pink-300">Xào Video</strong> — thành
                    phẩm sạch logo + giọng tiếng Việt sẽ hiện ngay tại đây!
                  </p>
                </div>
              )}
            </div>

            {statusMsg && (
              <div
                className={`rounded-xl px-3.5 py-3 text-xs border flex items-start gap-2 ${
                  statusMsg.type === "success"
                    ? "bg-emerald-500/15 border-emerald-500/35 text-emerald-200"
                    : statusMsg.type === "error"
                      ? "bg-rose-500/15 border-rose-500/35 text-rose-200"
                      : "bg-pink-500/15 border-pink-500/35 text-pink-100"
                }`}
              >
                {statusMsg.type === "success" ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                ) : statusMsg.type === "error" ? (
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <Loader2 className="w-4 h-4 animate-spin text-pink-400 shrink-0 mt-0.5" />
                )}
                <span>{statusMsg.text}</span>
              </div>
            )}

            {outputVideoUrl && (
              <div className="flex flex-wrap gap-2 pt-1">
                <a
                  href={outputVideoUrl}
                  download={`marketall-remix-${Date.now()}.mp4`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/15 border border-white/15 text-xs text-white font-semibold"
                >
                  <Download className="w-3.5 h-3.5 text-pink-400" />
                  Tải MP4 về máy
                </a>

                {savedContentId && (
                  <button
                    type="button"
                    disabled={publishingFb}
                    onClick={handlePublishToFacebook}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl btn-pink-glow text-white text-xs font-semibold disabled:opacity-45"
                  >
                    {publishingFb ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    Đăng Fanpage FB
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function RemixPage() {
  return (
    <Suspense
      fallback={
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 animate-pulse">
          <div className="lg:col-span-7 h-96 glass-card rounded-2xl" />
          <div className="lg:col-span-5 h-96 glass-card rounded-2xl" />
        </div>
      }
    >
      <RemixStudioInner />
    </Suspense>
  );
}
