"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  RefreshCw,
  Shirt,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Video,
  Wand2,
} from "lucide-react";
import { showToast } from "@/components/ToastHost";
import {
  DEFAULT_FASHION_CROP,
  FASHION_CROP_OPTIONS,
  fashionBottomMargin,
} from "@/lib/video/fashion-framing";

type SavedKol = {
  id: string;
  name: string;
  dataUrl: string;
  fullBodyDataUrl?: string;
};

type ProductOption = {
  id: string;
  name: string;
  description?: string;
  imageUrl?: string;
  images?: string[];
};

type StylePresetId =
  | "haul-room"
  | "cafe-sunlight"
  | "street-ootd"
  | "mirror-minimal";

const STYLE_PRESETS: Array<{ id: StylePresetId; label: string; desc: string }> =
  [
    {
      id: "haul-room",
      label: "Try-On Haul phòng sáng",
      desc: "Chuẩn nhịp video mẫu Douyin: cận cổ/vải + toàn thân OOTD",
    },
    {
      id: "cafe-sunlight",
      label: "Quán cà phê nắng Hàn",
      desc: "Ánh sáng cửa sổ ấm áp, sang trọng, hợp váy & sơ mi",
    },
    {
      id: "street-ootd",
      label: "Phố đi bộ OOTD",
      desc: "Năng động, bước nhẹ khoe dáng & độ rủ vải ngoài trời",
    },
    {
      id: "mirror-minimal",
      label: "Góc gương tối giản",
      desc: "Phong cách phối đồ trước gương sáng sạch kiểu Hàn",
    },
  ];

const KOL_STORAGE_KEY = "vipee_fashion_kols_v1";
const SELECTED_KOL_KEY = "vipee_fashion_selected_kol_v1";
const ROOM_STORAGE_KEY = "vipee_fashion_rooms_v1";
const SELECTED_ROOM_KEY = "vipee_fashion_selected_room_v1";

async function fileToCompressedDataUrl(
  file: File,
  maxDim = 1024,
): Promise<string> {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unsupported");
    ctx.drawImage(bitmap, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.88);
  } finally {
    bitmap.close();
  }
}

function inpaintBoxBilinear(
  ctx: CanvasRenderingContext2D,
  bx: number,
  by: number,
  bw: number,
  bh: number,
) {
  const x0 = Math.max(1, Math.floor(bx));
  const y0 = Math.max(1, Math.floor(by));
  const x1 = Math.min(ctx.canvas.width - 2, Math.ceil(bx + bw));
  const y1 = Math.min(ctx.canvas.height - 2, Math.ceil(by + bh));
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 2 || h <= 2) return;
  const imgData = ctx.getImageData(x0 - 1, y0 - 1, w + 2, h + 2);
  const d = imgData.data;
  const stride = w + 2;
  const px = (x: number, y: number, c: number) => d[(y * stride + x) * 4 + c];
  for (let y = 1; y <= h; y++) {
    const ty = y / (h + 1);
    for (let x = 1; x <= w; x++) {
      const tx = x / (w + 1);
      const idx = (y * stride + x) * 4;
      for (let c = 0; c < 3; c++) {
        const horiz = px(0, y, c) * (1 - tx) + px(w + 1, y, c) * tx;
        const vert = px(x, 0, c) * (1 - ty) + px(x, h + 1, c) * ty;
        d[idx + c] = Math.round((horiz + vert) * 0.5);
      }
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, x0 - 1, y0 - 1);
}

async function stripTryOnBottomWatermark(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        // Keep 100% full framing (zero crop / zero zoom) at up to 1080x1920,
        // and smoothly delogo only the small Gemini sparkle in the bottom-right corner.
        const outW = Math.min(w, 1080);
        const outH = Math.round((outW * h) / w);
        const canvas = document.createElement("canvas");
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(dataUrl);
        ctx.drawImage(img, 0, 0, outW, outH);
        inpaintBoxBilinear(ctx, outW * 0.795, outH * 0.884, outW * 0.082, outH * 0.048);
        resolve(canvas.toDataURL("image/jpeg", 0.95));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function urlToDataUrl(url: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const res = await fetch(url, { signal });
    if (!res.ok) return null;
    const blob = await res.blob();
    const file = new File([blob], "product.jpg", {
      type: blob.type || "image/jpeg",
    });
    return await fileToCompressedDataUrl(file, 1024);
  } catch {
    return null;
  }
}

async function loadCatalogImage(url: string, signal?: AbortSignal): Promise<string | null> {
  const direct = await urlToDataUrl(url, signal);
  if (direct || signal?.aborted) return direct;
  try {
    const imageUrl = new URL(url);
    if (
      imageUrl.protocol === "https:" &&
      /(^|\.)(tiktokcdn[\w-]*\.com|tiktokv\.com|susercontent\.com)$/i.test(imageUrl.hostname)
    ) {
      return urlToDataUrl(`/api/assets/proxy-image?url=${encodeURIComponent(url)}`, signal);
    }
  } catch {}
  return null;
}

const CONFIGURED_VIDEO_WORKER_URL = (
  process.env.NEXT_PUBLIC_VIDEO_WORKER_URL || ""
)
  .trim()
  .replace(/\/+$/, "");

export default function FashionStudioPage() {
  // Bridge & Mac local worker status (so https://www.vipee.io.vn can drive local Mac Bridge + FFmpeg)
  const [bridgeReady, setBridgeReady] = useState(false);
  const [bridgeVersion, setBridgeVersion] = useState<string | null>(null);
  const [remainingJobs, setRemainingJobs] = useState<number>(0);
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [isRemoteHost, setIsRemoteHost] = useState(false);
  const [workerBase, setWorkerBase] = useState<string>("");
  const workerBaseRef = useRef<string>("");

  // Fixed KOL portraits
  const [kols, setKols] = useState<SavedKol[]>([]);
  const [selectedKolId, setSelectedKolId] = useState<string>("");
  const [newKolName, setNewKolName] = useState("Mẫu KOL Chính");

  // Fixed Real Room Background portraits
  const [rooms, setRooms] = useState<SavedKol[]>([]);
  const [selectedRoomId, setSelectedRoomId] = useState<string>("");
  const [useRealRoomBg, setUseRealRoomBg] = useState(true);

  // Optional pre-composed Try-On Start Frame (for 98% locked face via Flow Frames-to-Video!)
  const [tryOnStartFrame, setTryOnStartFrame] = useState<string | null>(null);

  // Product / Outfit selection
  const [products, setProducts] = useState<ProductOption[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [tiktokShopUrl, setTiktokShopUrl] = useState("");
  const [importingUrl, setImportingUrl] = useState(false);
  const [productName, setProductName] = useState("");
  const [outfitImages, setOutfitImages] = useState<string[]>([]);
  const [selectedOutfitIndex, setSelectedOutfitIndex] = useState<number>(0);
  const [loadingProductImg, setLoadingProductImg] = useState(false);
  const productImageRequest = useRef<AbortController | null>(null);

  // Video settings
  const [stylePreset, setStylePreset] = useState<StylePresetId>("haul-room");
  const [durationSec, setDurationSec] = useState<8 | 16>(16);
  const [cropBottom, setCropBottom] = useState<number>(DEFAULT_FASHION_CROP);
  const generatedFrameCrop = useRef<number | null>(null);
  const [bgmTracks, setBgmTracks] = useState<string[]>([]);
  const [bgmChoice, setBgmChoice] = useState("");
  const [enableSubtitles, setEnableSubtitles] = useState(false);

  // Plan prompts & script
  const [clip1Prompt, setClip1Prompt] = useState("");
  const [clip2Prompt, setClip2Prompt] = useState("");
  const [voiceScript, setVoiceScript] = useState("");
  const [planning, setPlanning] = useState(false);

  // Run state
  const [running, setRunning] = useState(false);
  const [stepText, setStepText] = useState("");
  const [errorText, setErrorText] = useState("");
  const [videoPreviewUrl, setVideoPreviewUrl] = useState<string | null>(null);
  const [savedContentId, setSavedContentId] = useState<string | null>(null);

  const selectedKol =
    kols.find((k) => k.id === selectedKolId) || kols[0] || null;
  const selectedRoom =
    rooms.find((r) => r.id === selectedRoomId) || rooms[0] || null;

  const getVideoWorkerBase = useCallback((): string => {
    return workerBaseRef.current;
  }, []);

  const loadBgmTracks = useCallback(async (base: string) => {
    try {
      const r = await fetch(`${base}/api/video/bgm?library=fashion`, {
        signal: AbortSignal.timeout(3000),
      });
      if (!r.ok) return;
      const d = await r.json();
      const list = Array.isArray(d.tracks) ? d.tracks : [];
      setBgmTracks(list);
    } catch {}
  }, []);

  const checkBridge = useCallback(async () => {
    setCheckingBridge(true);
    try {
      const host =
        typeof window !== "undefined" ? window.location.hostname : "localhost";
      const remote = host !== "localhost" && host !== "127.0.0.1";
      setIsRemoteHost(remote);

      const candidates: string[] = remote
        ? [
            "http://127.0.0.1:3000",
            ...(CONFIGURED_VIDEO_WORKER_URL
              ? [CONFIGURED_VIDEO_WORKER_URL]
              : []),
          ]
        : [""];

      let resolvedBase = remote ? workerBaseRef.current : "";
      let data: {
        connected?: boolean;
        worker?: { connected?: boolean; ready?: boolean; version?: string };
        remainingJobs?: number;
      } = {};
      let foundWorker = false;

      for (const base of candidates) {
        try {
          const res = await fetch(`${base}/api/vids/bridge`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "status" }),
            signal: AbortSignal.timeout(base ? 3000 : 8000),
          });
          if (!res.ok) continue;
          const json = await res.json().catch(() => ({}));
          resolvedBase = base;
          data = json;
          foundWorker = true;
          break;
        } catch {
          // Try next worker candidate
        }
      }

      if (foundWorker) {
        workerBaseRef.current = resolvedBase;
        setWorkerBase(resolvedBase);
        void loadBgmTracks(resolvedBase);
      } else if (remote) {
        workerBaseRef.current = "";
        setWorkerBase("");
      }

      const ready = Boolean(
        foundWorker &&
          data.connected &&
          data.worker?.connected &&
          data.worker?.ready,
      );
      setBridgeReady(ready);
      setBridgeVersion(data.worker?.version || null);
      setRemainingJobs(Number(data.remainingJobs ?? 0));
      return ready;
    } catch {
      setBridgeReady(false);
      return false;
    } finally {
      setCheckingBridge(false);
    }
  }, [loadBgmTracks]);

  const loadProducts = useCallback(async () => {
    try {
      const r = await fetch("/api/products");
      const d = await r.json();
      const list = Array.isArray(d.products) ? d.products : [];
      setProducts(list);
    } catch {}
  }, []);

  useEffect(() => {
    // Load saved KOLs from localStorage, and auto-seed the built-in default KOL portrait
    let loaded: SavedKol[] = [];
    try {
      const raw = localStorage.getItem(KOL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedKol[];
        if (Array.isArray(parsed)) loaded = parsed;
      }
    } catch {}

    const savedSel =
      typeof localStorage !== "undefined"
        ? localStorage.getItem(SELECTED_KOL_KEY)
        : null;

    if (loaded.length > 0) {
      setKols(loaded);
      setSelectedKolId(
        savedSel && loaded.some((k) => k.id === savedSel)
          ? savedSel
          : loaded[0].id,
      );
    }

    if (!loaded.some((k) => k.id === "kol-lina-v2")) {
      void Promise.all([
        urlToDataUrl("/fashion-kols/lina-v2/face-front-neutral.jpg"),
        urlToDataUrl("/fashion-kols/lina-v2/body-front.jpg"),
      ]).then(([faceUrl, bodyUrl]) => {
        if (!faceUrl) return;
        const linaKol: SavedKol = {
          id: "kol-lina-v2",
          name: "Lina v2.0 (Chính)",
          dataUrl: faceUrl,
          fullBodyDataUrl: bodyUrl || undefined,
        };
        setKols((prev) => {
          if (prev.some((k) => k.id === linaKol.id)) return prev;
          const next = [linaKol, ...prev];
          try {
            localStorage.setItem(KOL_STORAGE_KEY, JSON.stringify(next));
            localStorage.setItem(SELECTED_KOL_KEY, linaKol.id);
          } catch {}
          return next;
        });
        setSelectedKolId(linaKol.id);
      });
    }

    if (!loaded.some((k) => k.id === "kol-default-vn")) {
      void urlToDataUrl("/fashion-kol-default.jpg").then((dataUrl) => {
        if (!dataUrl) return;
        const defaultKol: SavedKol = {
          id: "kol-default-vn",
          name: "Mẫu Nữ 2 (Mái thưa)",
          dataUrl,
        };
        setKols((prev) => {
          if (prev.some((k) => k.id === defaultKol.id)) return prev;
          const next = [...prev, defaultKol];
          try {
            localStorage.setItem(KOL_STORAGE_KEY, JSON.stringify(next));
          } catch {}
          return next;
        });
        setSelectedKolId((prevSel) => prevSel || defaultKol.id);
      });
    }

    // Load saved Real Room Backgrounds and auto-seed user's clean bedroom photo
    let loadedRooms: SavedKol[] = [];
    try {
      const rawR = localStorage.getItem(ROOM_STORAGE_KEY);
      if (rawR) {
        const parsedR = JSON.parse(rawR) as SavedKol[];
        if (Array.isArray(parsedR)) {
          // Remove legacy messy default room so only the clean bedroom remains
          loadedRooms = parsedR.filter((r) => r.id !== "room-default-vn");
          if (loadedRooms.length !== parsedR.length) {
            localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify(loadedRooms));
          }
        }
      }
    } catch {}
    const savedRoomSel =
      typeof localStorage !== "undefined"
        ? localStorage.getItem(SELECTED_ROOM_KEY)
        : null;
    if (loadedRooms.length > 0) {
      setRooms(loadedRooms);
      setSelectedRoomId(
        savedRoomSel && loadedRooms.some((r) => r.id === savedRoomSel)
          ? savedRoomSel
          : loadedRooms[0].id,
      );
    }
    if (!loadedRooms.some((r) => r.id === "room-clean-v2")) {
      void urlToDataUrl("/fashion-kols/room-default.jpg?v=2").then((dataUrl) => {
        if (!dataUrl) return;
        const defRoom: SavedKol = {
          id: "room-clean-v2",
          name: "Phòng thật sạch mặc định",
          dataUrl,
        };
        setRooms((prev) => {
          const cleaned = prev.filter(
            (r) => r.id !== "room-default-vn" && r.id !== defRoom.id,
          );
          const next = [defRoom, ...cleaned];
          try {
            localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify(next));
            localStorage.setItem(SELECTED_ROOM_KEY, defRoom.id);
          } catch {}
          return next;
        });
        setSelectedRoomId(defRoom.id);
      });
    }

    void checkBridge();
    void loadProducts();
  }, [checkBridge, loadProducts]);

  const handleImportTikTokLink = async () => {
    const raw = tiktokShopUrl.trim();
    if (!raw) {
      showToast({
        text: "Hãy dán link sản phẩm TikTok Shop trước nhé!",
        type: "error",
      });
      return;
    }
    setImportingUrl(true);
    try {
      const res = await fetch("/api/products/import-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: raw }),
      });
      const data = await res.json();
      if (!res.ok)
        throw new Error(data.error || "Không đọc được link TikTok Shop.");

      const prod = data.product || {};
      if (prod.name) setProductName(String(prod.name));

      const rawImgUrls: string[] = [];
      if (typeof prod.imageUrl === "string" && prod.imageUrl)
        rawImgUrls.push(prod.imageUrl);
      if (Array.isArray(prod.assets)) {
        for (const a of prod.assets) {
          if (
            a?.url &&
            typeof a.url === "string" &&
            !rawImgUrls.includes(a.url)
          ) {
            rawImgUrls.push(a.url);
          }
        }
      }

      if (rawImgUrls.length > 0) {
        setLoadingProductImg(true);
        try {
          const results = await Promise.all(
            rawImgUrls.slice(0, 12).map((u) => loadCatalogImage(u)),
          );
          const converted = results.filter((d): d is string => Boolean(d));
          if (converted.length > 0) {
            setOutfitImages(converted);
            setSelectedOutfitIndex(0);
            setTryOnStartFrame(null);
          }
        } finally {
          setLoadingProductImg(false);
        }
      }

      // Also save into Products vault if we got a name so it links cleanly with the affiliate URL
      if (prod.name && !selectedProductId) {
        try {
          const createRes = await fetch("/api/products", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: prod.name,
              description: prod.description || prod.name,
              price: prod.price || 0,
              affiliateUrl: prod.affiliateLink || raw,
              productUrl: raw,
              source: "tiktokshop",
              images: rawImgUrls,
              category: "Thời trang",
            }),
          });
          if (createRes.ok) {
            const created = await createRes.json();
            if (created.product?.id) {
              setSelectedProductId(created.product.id);
              void loadProducts();
            }
          }
        } catch {}
      }

      if (data.requiresManualFallback && !prod.name) {
        showToast({
          text: "TikTok Shop bật chống bot — bạn mở link đó trên Chrome rồi bấm Extension '+ Lưu sản phẩm vào Vipee', sau đó bấm tải lại danh sách nhé!",
          type: "info",
        });
      } else {
        showToast({
          text: prod.name
            ? `Đã lấy sản phẩm "${prod.name}" từ TikTok Shop!`
            : "Đã lưu link TikTok Shop! Bạn chọn thêm ảnh sản phẩm bên dưới nhé.",
          type: "success",
        });
      }
    } catch (err) {
      showToast({
        text:
          err instanceof Error
            ? err.message
            : "Lỗi lấy sản phẩm từ link TikTok Shop",
        type: "error",
      });
    } finally {
      setImportingUrl(false);
    }
  };

  const persistKols = (next: SavedKol[], nextSelectedId: string) => {
    setKols(next);
    setSelectedKolId(nextSelectedId);
    try {
      localStorage.setItem(KOL_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(SELECTED_KOL_KEY, nextSelectedId);
    } catch {
      showToast({
        text: "Bộ nhớ trình duyệt gần đầy, hãy xóa bớt ảnh KOL cũ.",
        type: "error",
      });
    }
  };

  const handleUploadKol = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 960);
      const id = `kol-${Date.now()}`;
      const label = newKolName.trim() || `Mẫu KOL ${kols.length + 1}`;
      const next = [...kols, { id, name: label, dataUrl }];
      persistKols(next, id);
      setNewKolName(`Mẫu KOL ${next.length + 1}`);
      showToast({
        text: `Đã lưu cố định "${label}" cho các video thời trang!`,
        type: "success",
      });
    } catch {
      showToast({ text: "Không đọc được ảnh mẫu KOL.", type: "error" });
    }
  };

  const handleDeleteKol = (id: string) => {
    const next = kols.filter((k) => k.id !== id);
    const nextSel = next[0]?.id || "";
    persistKols(next, nextSel);
    showToast({ text: "Đã xóa mẫu KOL.", type: "info" });
  };

  const handleDeleteRoom = (id: string) => {
    const next = rooms.filter((r) => r.id !== id);
    const nextSel = next[0]?.id || "";
    setRooms(next);
    setSelectedRoomId(nextSel);
    try {
      localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify(next));
      localStorage.setItem(SELECTED_ROOM_KEY, nextSel);
    } catch {}
    showToast({ text: "Đã xóa ảnh nền phòng.", type: "info" });
  };

  const handleSelectProduct = async (pid: string) => {
    productImageRequest.current?.abort();
    const request = new AbortController();
    productImageRequest.current = request;
    setSelectedProductId(pid);
    const prod = products.find((p) => p.id === pid);
    setProductName(prod?.name || "");
    setOutfitImages([]);
    setSelectedOutfitIndex(0);
    setTryOnStartFrame(null);
    setClip1Prompt("");
    setClip2Prompt("");
    setVoiceScript("");
    setErrorText("");
    setLoadingProductImg(false);
    if (!prod) return;
    const urls = [
      ...(prod.imageUrl ? [prod.imageUrl] : []),
      ...(Array.isArray(prod.images) ? prod.images : []),
    ]
      .filter((u, i, a) => Boolean(u) && a.indexOf(u) === i)
      .slice(0, 12);

    if (urls.length > 0) {
      setLoadingProductImg(true);
      try {
        const results = await Promise.all(urls.map((u) => loadCatalogImage(u, request.signal)));
        if (request.signal.aborted) return;
        const converted = results.filter((d): d is string => Boolean(d));
        setOutfitImages(converted);
      } finally {
        if (!request.signal.aborted) setLoadingProductImg(false);
      }
    }
  };

  const handleUploadRoom = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1024);
      const id = `room-${Date.now()}`;
      const label = `Phòng thật ${rooms.length + 1}`;
      const next = [...rooms, { id, name: label, dataUrl }];
      setRooms(next);
      setSelectedRoomId(id);
      try {
        localStorage.setItem(ROOM_STORAGE_KEY, JSON.stringify(next));
        localStorage.setItem(SELECTED_ROOM_KEY, id);
      } catch {}
      showToast({ text: `Đã lưu ảnh nền "${label}"!`, type: "success" });
    } catch {
      showToast({ text: "Không đọc được ảnh nền phòng.", type: "error" });
    }
  };

  const handleUploadTryOnFrame = async (
    e: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const dataUrl = await fileToCompressedDataUrl(file, 1080);
      generatedFrameCrop.current = null;
      setTryOnStartFrame(dataUrl);
      showToast({
        text: "Đã gắn ảnh Lina mặc sẵn đồ — Flow sẽ chạy chế độ Frames to Video (khóa mặt 98%)!",
        type: "success",
      });
    } catch {
      showToast({ text: "Không đọc được ảnh Start Frame.", type: "error" });
    }
  };

  const handleUploadOutfit = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 8);
    e.target.value = "";
    if (!files.length) return;
    try {
      const next: string[] = [];
      for (const f of files) {
        next.push(await fileToCompressedDataUrl(f, 1024));
      }
      setOutfitImages((prev) => {
        const merged = [...prev, ...next].slice(0, 12);
        setSelectedOutfitIndex(prev.length < merged.length ? prev.length : 0);
        return merged;
      });
    } catch {
      showToast({ text: "Không đọc được ảnh trang phục.", type: "error" });
    }
  };

  const generatePlan = async (): Promise<{
    prompt: string;
    secondPrompt: string;
    voiceScript: string;
  } | null> => {
    if (!tryOnStartFrame && !selectedKol) {
      showToast({
        text: "Hãy tải lên 1 ảnh gương mặt KOL cố định trước nhé!",
        type: "error",
      });
      return null;
    }
    if (!tryOnStartFrame && !outfitImages.length) {
      showToast({
        text: "Hãy chọn sản phẩm hoặc tải ít nhất 1 ảnh trang phục.",
        type: "error",
      });
      return null;
    }
    setPlanning(true);
    setErrorText("");
    try {
      const res = await fetch(`${getVideoWorkerBase()}/api/vids/bridge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "fashion-plan",
          productName: productName.trim() || "Bộ trang phục thời trang",
          stylePreset,
          durationSec,
          framesMode: Boolean(tryOnStartFrame),
          cropBottom,
          outfitImages: outfitImages[selectedOutfitIndex] ? [outfitImages[selectedOutfitIndex]] : [],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Không tạo được kịch bản.");
      setClip1Prompt(data.prompt || "");
      setClip2Prompt(data.secondPrompt || "");
      setVoiceScript(data.voiceScript || "");
      showToast({
        text: "Đã soạn xong kịch bản + Prompt thời trang!",
        type: "success",
      });
      return {
        prompt: data.prompt || "",
        secondPrompt: data.secondPrompt || "",
        voiceScript: data.voiceScript || "",
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Lỗi soạn kịch bản";
      setErrorText(msg);
      showToast({ text: msg, type: "error" });
      return null;
    } finally {
      setPlanning(false);
    }
  };

  const submitAndPollClip = async (
    prompt: string,
    images: string[],
    label: string,
    flowMode: "image" | "frames",
  ): Promise<string> => {
    setStepText(`${label}: Đang gửi sang Google Flow / Vids...`);
    let genData: { job?: { id?: string }; error?: string } = {};
    let genOk = false;
    for (let attempt = 0; attempt < 10; attempt++) {
      const genRes = await fetch(`${getVideoWorkerBase()}/api/vids/bridge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "generate",
          prompt,
          images,
          image: images[0],
          durationSec: 8,
          flowMode,
        }),
      });
      genData = await genRes.json().catch(() => ({}));
      if (genRes.ok && genData.job?.id) {
        genOk = true;
        break;
      }
      if (
        /WORKER_NOT_READY|BUSY/i.test(String(genData.error || "")) &&
        attempt < 9
      ) {
        setStepText(`${label}: Đang đợi Google Flow sẵn sàng nhịp kế tiếp...`);
        await new Promise((r) => setTimeout(r, 2500));
        continue;
      }
      break;
    }
    if (!genOk || !genData.job?.id) {
      throw new Error(genData.error || `Không gửi được ${label}`);
    }
    const jobId = genData.job.id as string;
    const deadline = Date.now() + 9 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 3000));
      setStepText(
        flowMode === "image"
          ? `${label}: Google Flow đang ghép ảnh Lina mặc đồ trong phòng thật (~15s)...`
          : `${label}: Google Flow / Vids đang render AI...`,
      );
      const pollRes = await fetch(`${getVideoWorkerBase()}/api/vids/bridge`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "poll", jobId }),
      });
      const pollData = await pollRes.json();
      const job = pollData.job;
      if (job?.status === "complete") return jobId;
      if (job?.status === "failed") {
        throw new Error(job.detail || job.code || `${label} bị lỗi`);
      }
    }
    throw new Error(`${label} quá thời gian chờ.`);
  };

  const handleCreateVideo = async () => {
    if (running || planning || loadingProductImg || importingUrl) return;
    if (bgmChoice && !bgmTracks.includes(bgmChoice)) {
      showToast({ text: "Hãy chọn lại bản nhạc nền.", type: "error" });
      return;
    }
    if (!tryOnStartFrame && !selectedKol) {
      showToast({
        text: "Hãy tải lên 1 ảnh gương mặt KOL cố định trước!",
        type: "error",
      });
      return;
    }
    if (!tryOnStartFrame && !outfitImages.length) {
      showToast({
        text: selectedProductId
          ? "Không tải được ảnh của sản phẩm này. Hãy chọn sản phẩm có ảnh trong Kho sản phẩm."
          : "Hãy chọn sản phẩm hoặc tải ảnh trang phục.",
        type: "error",
      });
      return;
    }
    setRunning(true);
    setErrorText("");
    setSavedContentId(null);
    setVideoPreviewUrl(null);

    try {
      if (!(await checkBridge())) {
        throw new Error("Google Flow chưa sẵn sàng. Hãy kết nối trong Extension Controller.");
      }
      // Compose the outfit before sending a single start frame per clip.
      let activeStartFrame = generatedFrameCrop.current === null ||
        generatedFrameCrop.current === cropBottom
        ? tryOnStartFrame
        : null;
      const primaryOutfitImg =
        outfitImages[selectedOutfitIndex] || outfitImages[0] || "";
      if (!activeStartFrame && selectedKol && primaryOutfitImg) {
        const roomImg =
          useRealRoomBg && selectedRoom ? [selectedRoom.dataUrl] : [];
        const imgIngredients = [
          selectedKol.dataUrl,
          primaryOutfitImg,
          ...roomImg,
        ]
          .filter(Boolean)
          .slice(0, 3);

        const tryOnPrompt =
          `Photorealistic 9:16 vertical full-body everyday smartphone photo of the exact 26-year-old adult Vietnamese woman from Image 1 (exact face, eyes, wavy center-parted dark-brown hair, slim 165cm body) wearing the exact outfit "${productName.trim() || "the outfit"}" from Image 2` +
          (roomImg.length
            ? `, standing naturally inside the exact real room from Image 3 (keep curtains, floor, fan, coat rack, white ceiling LED lighting 100% identical, candid unedited iPhone look, zero golden HDR glow)`
            : `, standing naturally in an ordinary bright apartment living room with neutral white ceiling light (candid unedited iPhone look, zero golden HDR glow)`) +
          `. Use Image 2 as the only reference for the garment's cut, color, pattern, trim and closures. Treat any labels, price stickers or text outside the garment as background. Keep fabric unoccluded, including the front collar and sleeves. Frame from head to toe with both feet visible and no added text or graphics. ${fashionBottomMargin(cropBottom)}`;

        setStepText(
          "Bước 1/4: Đang ghép ảnh Full-Res Lina mặc đồ trong phòng thật (Gemini Image API)...",
        );
        let directTryOnUrl: string | null = null;
        try {
          const directRes = await fetch("/api/fashion/tryon", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              prompt: tryOnPrompt,
              images: imgIngredients,
            }),
          });
          const directData = await directRes.json().catch(() => ({}));
          if (directRes.ok && directData.dataUrl) {
            directTryOnUrl = directData.dataUrl;
          }
        } catch {
          // Fallback to Google Flow Image below
        }

        if (directTryOnUrl) {
          activeStartFrame = directTryOnUrl;
          generatedFrameCrop.current = cropBottom;
          setTryOnStartFrame(activeStartFrame);
        } else {
          const imgJobId = await submitAndPollClip(
            tryOnPrompt,
            imgIngredients,
            "Bước 1/4 (Tự ghép ảnh Lina mặc đồ trong phòng thật)",
            "image",
          );

          setStepText(
            "Đang chuẩn bị ảnh thử đồ cho hai góc quay...",
          );
          const fetchImgRes = await fetch(`${getVideoWorkerBase()}/api/vids/bridge`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "fetch-image", jobId: imgJobId }),
          });
          const fetchImgData = await fetchImgRes.json();
          if (!fetchImgRes.ok || !fetchImgData.dataUrl) {
            throw new Error(
              fetchImgData.error || "Không tải được ảnh ghép từ Google Flow.",
            );
          }
          activeStartFrame = await stripTryOnBottomWatermark(fetchImgData.dataUrl);
          generatedFrameCrop.current = cropBottom;
          setTryOnStartFrame(activeStartFrame);
          await new Promise((r) => setTimeout(r, 1500));
        }
      }

      // Plan both shots from the selected garment unless the user supplied prompts.
      let p1 = clip1Prompt.trim();
      let p2 = clip2Prompt.trim();
      let script = voiceScript.trim();

      if (!p1 || (durationSec === 16 && !p2)) {
        const planRes = await fetch(`${getVideoWorkerBase()}/api/vids/bridge`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "fashion-plan",
            productName: productName.trim() || "Bộ trang phục thời trang",
            stylePreset,
            durationSec,
            framesMode: true,
            cropBottom,
            outfitImages: primaryOutfitImg ? [primaryOutfitImg] : [],
          }),
        });
        const planned = await planRes.json();
        if (planRes.ok) {
          if (!p1) {
            p1 = planned.prompt || "";
          }
          if (!p2) {
            p2 = planned.secondPrompt || "";
          }
          if (!script) {
            script = planned.voiceScript || "";
          }
        } else {
          throw new Error(planned.error || "Không soạn được cảnh giới thiệu trang phục.");
        }
      }

      // Use the composed outfit as the single reference for both video shots.
      if (!activeStartFrame) throw new Error("Chưa có ảnh thử đồ để tạo video.");
      const frameImages = [activeStartFrame];

      const jobIds: string[] = [];
      const j1 = await submitAndPollClip(
        p1,
        frameImages,
        durationSec === 16
          ? "Bước 2/4 (Clip 1 — Dáng trang phục toàn thân)"
          : "Bước 2/3 (Clip OOTD 8s)",
        "frames",
      );
      jobIds.push(j1);

      if (durationSec === 16) {
        setStepText(
          "Đã xong Clip 1! Đang tạo Clip 2 cùng góc máy cố định (mẫu bước lại gần khoe chi tiết vải)...",
        );
        await new Promise((r) => setTimeout(r, 1500));
        const j2 = await submitAndPollClip(
          p2,
          [activeStartFrame],
          "Bước 3/4 (Clip 2 — Mẫu tiến lại gần khoe chi tiết trang phục)",
          "frames",
        );
        jobIds.push(j2);
      }

      const finalize = () => {
        setStepText("Đang kiểm tra hai cảnh và xuất video Full HD...");
        return fetch(`${getVideoWorkerBase()}/api/vids/bridge`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "finalize-clip",
            jobIds,
            cropBottom,
            voiceScript: script || productName.trim(),
            audioMode: bgmChoice ? "fashion-music-only" : "fashion-silent",
            enableSubtitles,
            bgm: bgmChoice,
          }),
        });
      };
      let finRes = await finalize();
      if (finRes.status === 422 && durationSec === 16) {
        const quality = await finRes.clone().json().catch(() => ({}));
        if (quality.code === "FASHION_REPEAT_SCENE") {
          jobIds[1] = await submitAndPollClip(
            `${p2} Make sure she immediately walks several steps closer toward the locked tripod camera in the first 2 seconds so her upper body and garment texture clearly fill the frame, then touches and smooths the fabric up close. ZERO camera zoom or camera shake.`,
            [activeStartFrame],
            "Hai cảnh bị lặp. Đang tạo lại riêng Clip 2 một lần",
            "frames",
          );
          finRes = await finalize();
        }
      }
      if (!finRes.ok) {
        const errD = await finRes.json().catch(() => ({}));
        throw new Error(errD.error || "Lỗi ghép video Full HD.");
      }

      const mp4Blob = await finRes.blob();
      const localUrl = URL.createObjectURL(mp4Blob);
      setVideoPreviewUrl(localUrl);

      // Upload to Supabase Storage & save into Content Library
      setStepText("Đang lưu video vào Kho nội dung Vipee...");
      let publicVideoUrl: string | null = null;
      const signRes = await fetch("/api/video/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProductId || "fashion-standalone",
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
      if (!publicVideoUrl) {
        throw new Error("Video đã tạo xong và có thể tải MP4. Không tải được file lên Kho nội dung.");
      }

      const cleanProductTitle = productName.trim() || "Lên đồ xinh mỗi ngày 🎀";
      const naturalCaption = script || cleanProductTitle;
      const saveRes = await fetch("/api/content", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create_video",
          productId: selectedProductId || null,
          title: cleanProductTitle,
          body: naturalCaption,
          hashtags: ["#ChiMacGi", "#OOTD", "#thoitrangnu"],
          videoUrl: publicVideoUrl,
          durationSec,
        }),
      });
      const saveData = await saveRes.json().catch(() => ({}));
      if (!saveRes.ok || !saveData.content?.id) {
        throw new Error("Video đã tạo xong và có thể tải MP4. Không lưu được bài vào Kho nội dung.");
      }
      setSavedContentId(saveData.content.id);

      setStepText(
        "Hoàn tất! Video Thời trang Full HD đã lưu vào Kho nội dung.",
      );
      showToast({
        text: "Đã tạo & lưu xong video Thời trang AI Full HD!",
        type: "success",
      });
      void checkBridge();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Tạo video thất bại";
      setErrorText(msg);
      showToast({ text: msg, type: "error" });
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-pink-500 to-violet-600 text-white shadow-lg shadow-pink-500/20">
              <Shirt className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-white">
                Thời trang AI · KOL Cố Định
              </h1>
              <p className="text-sm text-zinc-400">
                Giữ cố định 1 gương mặt mẫu cho cả kênh · Tự lên đồ &amp; quay
                OOTD Full HD 1080p qua Google Flow / Vids
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <div
            className={`flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium ${
              bridgeReady
                ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                : "border-amber-500/30 bg-amber-500/10 text-amber-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                bridgeReady ? "bg-emerald-400 animate-pulse" : "bg-amber-400"
              }`}
            />
            {bridgeReady
              ? `Bridge sẵn sàng${bridgeVersion ? ` (v${bridgeVersion})` : ""}${isRemoteHost && workerBase ? " · Mac Worker" : ""} · Còn ${remainingJobs} lượt`
              : isRemoteHost && !workerBase
                ? "Chưa nối Mac Worker (bật npm run dev + Bridge 4317 trên Mac)"
                : "Bridge chưa kết nối (mở Extension → Flow/Vids)"}
          </div>
          <button
            type="button"
            onClick={() => void checkBridge()}
            disabled={checkingBridge}
            className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${checkingBridge ? "animate-spin" : ""}`}
            />
            Kiểm tra
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left column: Setup */}
        <div className="space-y-5 lg:col-span-7">
          {/* Step 1: Fixed KOL Face */}
          <section className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-pink-400" />
                <h2 className="text-sm font-semibold text-white">
                  1. Gương mặt Mẫu / KOL cố định (lưu dùng cho mọi video sau)
                </h2>
              </div>
              <span className="rounded-full bg-pink-500/15 px-2.5 py-0.5 text-[11px] font-medium text-pink-300">
                {kols.length} mẫu đã lưu
              </span>
            </div>

            {kols.length > 0 && (
              <div className="mb-4 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {kols.map((kol) => {
                  const active = selectedKol?.id === kol.id;
                  return (
                    <div
                      key={kol.id}
                      onClick={() => {
                        setSelectedKolId(kol.id);
                        try {
                          localStorage.setItem(SELECTED_KOL_KEY, kol.id);
                        } catch {}
                      }}
                      className={`group relative cursor-pointer overflow-hidden rounded-xl border-2 transition ${
                        active
                          ? "border-pink-500 ring-2 ring-pink-500/30"
                          : "border-white/10 hover:border-white/30"
                      }`}
                    >
                      <img
                        src={kol.dataUrl}
                        alt={kol.name}
                        className="aspect-[3/4] w-full object-cover"
                      />
                      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/50 to-transparent p-2">
                        <p className="truncate text-xs font-medium text-white">
                          {kol.name}
                        </p>
                      </div>
                      {active && (
                        <div className="absolute left-1.5 top-1.5 rounded-full bg-pink-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Đang chọn
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteKol(kol.id);
                        }}
                        className="absolute right-1.5 top-1.5 rounded-full bg-black/70 p-1 text-zinc-300 opacity-0 transition hover:bg-red-600 hover:text-white group-hover:opacity-100"
                        title="Xóa mẫu này"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="text"
                value={newKolName}
                onChange={(e) => setNewKolName(e.target.value)}
                placeholder="Tên mẫu (vd: Mẫu Nữ Chính)"
                className="min-w-[180px] flex-1 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-pink-500 focus:outline-none"
              />
              <label className="flex cursor-pointer items-center gap-2 rounded-xl bg-pink-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-pink-500">
                <Upload className="h-3.5 w-3.5" />
                Tải ảnh gương mặt KOL cố định
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleUploadKol}
                  className="hidden"
                />
              </label>
            </div>
            <p className="mt-2 text-[11px] text-zinc-500">
              Mẹo: Chọn 1 ảnh rõ mặt, ánh sáng tự nhiên (mặc áo trơn đơn giản
              càng dễ ghép mọi loại trang phục). Ảnh được lưu sẵn trong máy để
              dùng lại xuyên suốt cả kênh.
            </p>

            {/* Real Room Background (Fixed) + Optional Pre-composed Try-On Start Frame */}
            <div className="mt-4 grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-black/30 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <label className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-zinc-200">
                    <input
                      type="checkbox"
                      checked={useRealRoomBg}
                      onChange={(e) => setUseRealRoomBg(e.target.checked)}
                      className="accent-pink-500"
                    />
                    Nền phòng thật cố định
                  </label>
                  <label className="cursor-pointer text-[11px] font-medium text-pink-400 hover:text-pink-300">
                    + Thêm phòng
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadRoom}
                      className="hidden"
                    />
                  </label>
                </div>
                {rooms.length > 0 && (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {rooms.map((rm) => {
                      const active =
                        selectedRoom?.id === rm.id && useRealRoomBg;
                      return (
                        <div
                          key={rm.id}
                          onClick={() => {
                            setSelectedRoomId(rm.id);
                            setUseRealRoomBg(true);
                            try {
                              localStorage.setItem(SELECTED_ROOM_KEY, rm.id);
                            } catch {}
                          }}
                          className={`group relative h-16 w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 ${
                            active
                              ? "border-pink-500"
                              : "border-white/15 opacity-70 hover:opacity-100"
                          }`}
                          title={rm.name}
                        >
                          <img
                            src={rm.dataUrl}
                            alt={rm.name}
                            className="h-full w-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteRoom(rm.id);
                            }}
                            className="absolute right-0.5 top-0.5 rounded-full bg-black/75 p-0.5 text-zinc-200 opacity-0 transition hover:bg-red-600 hover:text-white group-hover:opacity-100"
                            title="Xóa ảnh nền này"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="mt-1 text-[10px] text-zinc-500">
                  Dùng nền phòng chụp thật giúp video hết cảm giác AI bóng mượt.
                </p>
              </div>

              <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.04] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-emerald-300">
                    Start Frame khóa mặt 98% (Tự động 1-Click)
                  </span>
                  {tryOnStartFrame && (
                    <button
                      type="button"
                      onClick={() => setTryOnStartFrame(null)}
                      className="text-[11px] text-red-400 hover:text-red-300"
                    >
                      Xóa
                    </button>
                  )}
                </div>
                {tryOnStartFrame ? (
                  <div className="flex items-center gap-2.5">
                    <img
                      src={tryOnStartFrame}
                      alt="Try-on Start Frame"
                      className="h-16 w-12 rounded-lg border border-emerald-500/40 object-cover"
                    />
                    <p className="text-[11px] text-emerald-200/90">
                      Đã có ảnh Lina mặc đồ trong phòng thật — Google Flow sẽ
                      khóa mặt 98% cho cả Clip 1 &amp; Clip 2!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-[11px] text-emerald-200/80">
                      Để trống = khi bấm <strong>Tạo Video</strong>, hệ thống tự
                      động gọi Google Flow Image ghép{" "}
                      <em>[Lina + Đồ + Phòng thật]</em> rồi tự chuyển thành
                      video 16s!
                    </p>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-zinc-400 hover:text-emerald-300">
                      <Upload className="h-3 w-3" />
                      Hoặc tải sẵn ảnh đã ghép (tùy chọn)
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleUploadTryOnFrame}
                        className="hidden"
                      />
                    </label>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Step 2: Fashion Product & Outfit Photos */}
          <section className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5">
            <div className="mb-3 flex items-center gap-2">
              <Shirt className="h-4 w-4 text-violet-400" />
              <h2 className="text-sm font-semibold text-white">
                2. Trang phục / Sản phẩm muốn lên đồ
              </h2>
            </div>

            <div className="space-y-3">
              {/* Direct TikTok Shop URL import */}
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/[0.06] p-3">
                <label className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-violet-200">
                  <Link2 className="h-3.5 w-3.5 text-violet-400" />
                  Dán link sản phẩm TikTok Shop để lấy tên + ảnh tự động
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={tiktokShopUrl}
                    onChange={(e) => setTiktokShopUrl(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleImportTikTokLink();
                      }
                    }}
                    placeholder="https://vt.tiktok.com/... hoặc link sản phẩm TikTok Shop"
                    className="flex-1 rounded-xl border border-white/10 bg-black/50 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => void handleImportTikTokLink()}
                    disabled={importingUrl}
                    className="flex shrink-0 items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
                  >
                    {importingUrl ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    Lấy sản phẩm
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <label className="text-xs text-zinc-400">
                      Chọn từ Kho sản phẩm
                    </label>
                    <button
                      type="button"
                      onClick={() => void loadProducts()}
                      className="text-[11px] text-violet-400 hover:text-violet-300"
                    >
                      ↻ Tải lại
                    </button>
                  </div>
                  <select
                    value={selectedProductId}
                    disabled={running || planning || importingUrl}
                    onChange={(e) => void handleSelectProduct(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
                  >
                    <option value="">— Tải ảnh trang phục thủ công —</option>
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs text-zinc-400">
                    Tên trang phục / sản phẩm
                  </label>
                  <input
                    type="text"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="VD: Áo sơ mi cổ tàu dài tay vải đũi kem"
                    className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-xs text-zinc-400">
                    Ảnh trang phục ({outfitImages.length} ảnh — bấm chọn đúng
                    màu/góc muốn mẫu mặc)
                  </span>
                  {loadingProductImg && (
                    <span className="flex items-center gap-1 text-[11px] text-violet-300">
                      <Loader2 className="h-3 w-3 animate-spin" /> Đang tải ảnh
                      SP...
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  {outfitImages.map((src, idx) => {
                    const isPicked = idx === selectedOutfitIndex;
                    return (
                      <div
                        key={idx}
                        onClick={() => {
                          setSelectedOutfitIndex(idx);
                          setTryOnStartFrame(null);
                        }}
                        className={`group relative h-24 w-20 cursor-pointer overflow-hidden rounded-xl border-2 transition ${
                          isPicked
                            ? "border-violet-400 ring-2 ring-violet-500/40"
                            : "border-white/15 opacity-75 hover:opacity-100"
                        }`}
                        title="Bấm để chọn ảnh này cho mẫu mặc"
                      >
                        <img
                          src={src}
                          alt={`Outfit ${idx + 1}`}
                          className="h-full w-full object-cover"
                        />
                        {isPicked && (
                          <span className="absolute bottom-1 left-1 rounded bg-violet-600/95 px-1.5 py-0.5 text-[9px] font-semibold text-white shadow">
                            Đang chọn
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOutfitImages((prev) => {
                              const next = prev.filter((_, i) => i !== idx);
                              if (selectedOutfitIndex >= next.length) {
                                setSelectedOutfitIndex(
                                  Math.max(0, next.length - 1),
                                );
                              }
                              return next;
                            });
                          }}
                          className="absolute right-1 top-1 rounded-full bg-black/75 p-1 text-white opacity-0 transition hover:bg-red-600 group-hover:opacity-100"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}
                  {outfitImages.length < 12 && (
                    <label className="flex h-24 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/20 bg-white/[0.03] text-[11px] text-zinc-400 transition hover:border-violet-400 hover:text-violet-300">
                      <ImagePlus className="h-5 w-5" />
                      <span>Thêm ảnh</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleUploadOutfit}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Step 3: Output Settings (only show AI background presets when Real Room is disabled) */}
          <section className="rounded-2xl border border-white/10 bg-zinc-900/60 p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-amber-400" />
              <h2 className="text-sm font-semibold text-white">
                {useRealRoomBg && selectedRoom
                  ? "3. Hậu kỳ Full HD & Nhạc nền"
                  : "3. Bối cảnh quay AI & Hậu kỳ Full HD"}
              </h2>
            </div>

            {!(useRealRoomBg && selectedRoom) && (
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {STYLE_PRESETS.map((preset) => {
                  const active = stylePreset === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setStylePreset(preset.id)}
                      className={`rounded-xl border p-3 text-left transition ${
                        active
                          ? "border-violet-500 bg-violet-500/15 text-white"
                          : "border-white/10 bg-black/30 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      <p className="text-xs font-semibold">{preset.label}</p>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {preset.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Độ dài video
                </label>
                <select
                  value={durationSec}
                  onChange={(e) =>
                    setDurationSec(Number(e.target.value) === 8 ? 8 : 16)
                  }
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                >
                  <option value={16}>16s (2×8s · Toàn thân + Cận)</option>
                  <option value={8}>8s (1 clip đơn)</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Cắt khung hình ở mép dưới
                </label>
                <select
                  value={cropBottom}
                  onChange={(e) => setCropBottom(Number(e.target.value))}
                  disabled={running || planning}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                >
                  {FASHION_CROP_OPTIONS.map((crop) => (
                    <option key={crop} value={crop}>
                      {crop ? `Cắt ${crop}%` : "Không cắt (Tự xóa logo ✦ — nét nhất)"}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Mặc định giữ 100% khung hình gốc để không bị phóng to làm mờ, chỉ xóa gọn chấm ✦ ở góc dưới phải.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs text-zinc-400">
                  Nhạc nền thương mại
                </label>
                <select
                  value={bgmChoice}
                  onChange={(e) => setBgmChoice(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-xs text-white"
                >
                  <option value="">Chọn nhạc TikTok lúc đăng</option>
                  {bgmTracks.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-zinc-400">
                  Chọn bài khi đăng từ Kho nội dung, hoặc ghép file nhạc bạn có quyền sử dụng.
                </p>
              </div>
              <div className="flex flex-col justify-end gap-1.5 pb-1">
                <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                  <input
                    type="checkbox"
                    checked={enableSubtitles}
                    onChange={(e) => setEnableSubtitles(e.target.checked)}
                    className="accent-violet-500"
                  />
                  Chữ giới thiệu sản phẩm
                </label>
              </div>
            </div>

            {/* Prompts and on-screen product copy */}
            <div className="space-y-2.5 border-t border-white/10 pt-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">
                  Chữ trên video và prompt quay AI
                </span>
                <button
                  type="button"
                  onClick={() => void generatePlan()}
                  disabled={planning || running}
                  className="flex items-center gap-1.5 rounded-lg border border-violet-500/40 bg-violet-500/15 px-3 py-1.5 text-xs font-medium text-violet-200 hover:bg-violet-500/25 disabled:opacity-50"
                >
                  {planning ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wand2 className="h-3.5 w-3.5" />
                  )}
                  Soạn kịch bản AI
                </button>
              </div>

              <textarea
                rows={2}
                value={voiceScript}
                onChange={(e) => setVoiceScript(e.target.value)}
                placeholder="Ví dụ: Cổ ren viền trắng · Nơ buộc phía trước"
                className="w-full rounded-xl border border-white/10 bg-black/40 p-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
              />

              {clip1Prompt && (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div>
                    <span className="mb-1 block text-[11px] text-zinc-400">
                      Prompt Clip 1 (Toàn thân)
                    </span>
                    <textarea
                      rows={3}
                      value={clip1Prompt}
                      onChange={(e) => setClip1Prompt(e.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-black/40 p-2 text-[11px] text-zinc-200 focus:border-violet-500 focus:outline-none"
                    />
                  </div>
                  {durationSec === 16 && (
                    <div>
                      <span className="mb-1 block text-[11px] text-zinc-400">
                        Prompt Clip 2 (Cận chi tiết)
                      </span>
                      <textarea
                        rows={3}
                        value={clip2Prompt}
                        onChange={(e) => setClip2Prompt(e.target.value)}
                        className="w-full rounded-xl border border-white/10 bg-black/40 p-2 text-[11px] text-zinc-200 focus:border-violet-500 focus:outline-none"
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => void handleCreateVideo()}
              disabled={running || planning || loadingProductImg || importingUrl}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-pink-600/20 transition hover:from-pink-500 hover:to-violet-500 disabled:opacity-50"
            >
              {running || loadingProductImg ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {running ? "Đang tạo video..." : "Đang tải ảnh sản phẩm..."}
                </>
              ) : (
                <>
                  <Video className="h-4 w-4" />
                  Tạo Video Thời Trang {durationSec}s (Full HD 1080p)
                </>
              )}
            </button>
          </section>
        </div>

        {/* Right column: Preview & Progress */}
        <div className="lg:col-span-5">
          <div className="sticky top-20 rounded-2xl border border-white/10 bg-zinc-900/60 p-5">
            <h2 className="mb-3 text-sm font-semibold text-white">
              Xem trước &amp; Trạng thái
            </h2>

            {videoPreviewUrl ? (
              <div className="space-y-3">
                <div className="mx-auto max-w-[280px] overflow-hidden rounded-2xl border border-white/15 bg-black shadow-xl">
                  <video
                    src={videoPreviewUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="aspect-[9/16] w-full object-cover"
                  />
                </div>
                <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {savedContentId
                      ? "Đã xuất Full HD 1080p và lưu vào Kho nội dung!"
                      : "Đã xuất xong video Full HD 1080p!"}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href={videoPreviewUrl}
                    download={`fashion-ai-${Date.now()}.mp4`}
                    className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 text-xs font-medium text-white hover:bg-white/10"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Tải MP4
                  </a>
                  <Link
                    href="/library"
                    className="flex items-center justify-center gap-1.5 rounded-xl bg-violet-600 px-3 py-2.5 text-xs font-medium text-white hover:bg-violet-500"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Mở Kho nội dung
                  </Link>
                </div>
              </div>
            ) : (
              <div className="flex aspect-[9/16] max-h-[480px] w-full flex-col items-center justify-center rounded-2xl border border-dashed border-white/15 bg-black/40 p-6 text-center">
                {running ? (
                  <div className="space-y-3">
                    <Loader2 className="mx-auto h-9 w-9 animate-spin text-pink-400" />
                    <p className="text-sm font-medium text-white">
                      Đang xử lý video...
                    </p>
                    <p className="text-xs text-zinc-400">{stepText}</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-pink-500/15 text-pink-400">
                      <Shirt className="h-6 w-6" />
                    </div>
                    <p className="text-sm font-medium text-zinc-200">
                      Chưa có video xem trước
                    </p>
                    <p className="max-w-[240px] text-xs text-zinc-500">
                      Chọn sản phẩm rồi bấm Tạo video để xem bản dựng tại đây.
                    </p>
                  </div>
                )}
              </div>
            )}

            {errorText && (
              <div className="mt-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
                {errorText}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
