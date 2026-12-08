# Vipee Studio — Tài Liệu Kiến Trúc & Ngữ Cảnh Toàn Bộ Dự Án (AI-Ready Handover)

> **Mục đích tài liệu**: Giúp mọi AI Agent (Claude Code, Codex, Cursor, Antigravity) hoặc kỹ sư mới đọc 1 lần là nắm trọn kiến trúc, luồng dữ liệu, API, cơ sở dữ liệu, quy tắc ràng buộc và cách vận hành/kiểm thử toàn bộ dự án **Vipee Studio** (`https://www.vipee.io.vn`).

---

## 1. Tổng Quan Sản Phẩm & Tech Stack

**Vipee Studio** là nền tảng tạo video review TikTok Affiliate (9:16, 1080×1920) tự động theo hướng **Product-First (lấy sản phẩm làm trung tâm)**: từ link sản phẩm TikTok Shop hoặc nhập tay → phân tích ảnh thật bằng AI → sinh kịch bản có dẫn chứng → tạo giọng đọc CapCut tiếng Việt → tạo clip AI 15 giây có tay tương tác thật với sản phẩm → dựng & xuất video MP4 9:16 → lưu cloud (Supabase PostgreSQL + Storage) → đăng trực tiếp lên TikTok qua API chính thức.

### Stack công nghệ
- **Frontend & Backend**: Next.js 16.3.8 (App Router, Turbopack), React 19, TypeScript 5, Tailwind CSS v4, Lucide Icons, Zod v4.
- **Video Engine**: Remotion 4 (`@remotion/player`, `@remotion/web-renderer` WebCodecs trên trình duyệt, `@remotion/renderer` fallback server), `ffmpeg-static` + `sharp`.
- **AI & Media Services**:
  - **Google Gemini API** (`gemini-flash-lite-latest` + fallback `gemini-flash-latest`): đọc ảnh thật (Multimodal Vision), lập kịch bản, sinh kế hoạch chuyển động.
  - **Cloudflare Workers AI + Cloudflare Worker Proxy**: tạo ảnh bối cảnh sản phẩm (Free Tier) & proxy vượt bot-check khi quét link TikTok Shop.
  - **Vibi TTS API (CapCut / ElevenLabs)** & **Google TTS / ElevenLabs**: tạo giọng thuyết minh tiếng Việt theo từng cảnh (chạy song song 6 luồng).
  - **Google Vids Local Bridge + Chrome Extension** (`tools/google-vids-bridge/`): tự động hóa tạo clip AI 15 giây có tay tương tác đa nhịp trên Google Vids.
- **Database & Storage**: **Supabase** (PostgreSQL qua PostgREST API + **Supabase Storage** bucket `vipee-videos` qua Signed Upload URL), có fallback lưu cục bộ `.data/vipee-ops.json` + `localStorage` khi chưa cấu hình Supabase.
- **Tích hợp mạng xã hội**: **TikTok Developer API** chính thức (OAuth 2.0 Login Kit + Content Posting API: Direct Post & Upload-to-Inbox).
- **Hosting & CI**: Vercel (`https://www.vipee.io.vn`) + GitHub (`main` auto-deploy).

---

## 2. Kiến Trúc Tổng Thể & Luồng End-to-End

```mermaid
flowchart LR
  A["1. Nhập sản phẩm\n(Link TikTok Shop / Catalog / Thủ công)"] --> B["2. Gemini Vision & Adaptive Planner\n(Phân tích ảnh thật, 4-6 cảnh, chống bịa)"]
  B --> C["Cloudflare Workers AI\n(Ảnh bối cảnh mở/kết)"]
  B --> D["3. Vibi CapCut TTS\n(Song song 6 cảnh, đo thời lượng thật)"]
  D --> E["4. Google Vids AI Video 15s\n(Local Bridge + Extension, 4 nhịp tương tác)"]
  C --> F["5. Remotion 9:16 Studio\n(WebCodecs Render MP4 + BGM tùy chọn)"]
  E --> F
  F --> G["6. Supabase Storage & PostgreSQL\n(Signed URL upload MP4 + Log vận hành)"]
  F --> H["7. TikTok Content Posting API\n(Direct Post / Inbox + is_aigc)"]
```

---

## 3. Bản Đồ Trang & Giao Diện (`src/app/`)

| Route | File | Chức năng chính |
|---|---|---|
| `/` | `src/app/page.tsx` | Trang chủ giới thiệu sản phẩm (giữ ổn định tiếng Anh phục vụ duyệt TikTok Developer). |
| `/create` | `src/app/create/page.tsx` | **Studio tạo video 3 bước**: (1) Nhập sản phẩm/link → (2) Kịch bản, chọn Hook, sửa lời thoại trực tiếp & giọng CapCut → (3) Bố cục 2 cột sticky: Khung xem trước 9:16 bên trái + Tạo Video AI 15s / Xuất MP4 (+ bật/tắt Nhạc nền) / Đăng TikTok bên phải. |
| `/products` | `src/app/products/page.tsx` | **Thư viện Sản phẩm (Product Catalog)**: Hiển thị danh mục sản phẩm từ Supabase, thêm sản phẩm mới (bằng link TikTok Shop hoặc thủ công), tìm kiếm, xóa sản phẩm, xem số phiên/số MP4/đã đăng, bấm tạo video mới trực tiếp từ sản phẩm. |
| `/products/detail` | `src/app/products/detail/page.tsx` | **Workspace Chi Tiết Sản Phẩm** (`?id=<uuid>` hoặc `?key=<key>`): Sửa thông tin sản phẩm (`PATCH`), xem tóm tắt nội dung & kịch bản gần nhất, lịch sử toàn bộ phiên video đã tạo, link xem/tải MP4, trạng thái vận hành. |
| `/dashboard` | `src/app/dashboard/page.tsx` | **Dashboard Vận Hành**: 4 KPI thật (*Tổng dự án, Tỉ lệ API thành công, Độ trễ TB, Chi phí 0đ Free Tier*), bảng lịch sử dự án (tìm kiếm, lọc trạng thái, modal xem lại video MP4 + kịch bản + sao chép caption), bảng hiệu năng theo dịch vụ, nhật ký API, và nút **Xuất Excel (`.xls` SpreadsheetML)**. |
| `/integrations` | `src/app/integrations/page.tsx` | Trang trạng thái tích hợp TikTok & API. |
| `/privacy`, `/terms`, `/data-deletion` | `src/app/{privacy,terms,data-deletion}/page.tsx` | Các trang pháp lý bắt buộc cho TikTok App Review. |

### Thành phần điều hướng dùng chung
- `src/components/layout/StudioHeader.tsx` + `src/components/layout/StudioNavTabs.tsx`: Header đồng bộ trên `/create`, `/products`, `/products/detail`, `/dashboard` với 3 tab **Tạo video | Sản phẩm | Dashboard** (hiển thị rõ trên cả mobile hẹp).

---

## 4. Chi Tiết Hoạt Động Của 8 Phân Hệ Cốt Lõi

### 4.1. Quét Link TikTok Shop & Chuẩn Hóa Dữ Liệu (`src/lib/tiktok-shop/import.ts`)
- Hỗ trợ link rút gọn (`vt.tiktok.com`, `vm.tiktok.com`), link đầy đủ (`www.tiktok.com/view/product/...`, `shop.tiktok.com`), link bọc từ Zalo.
- Trích xuất metadata từ tham số `og_info` JSON + gọi Cloudflare Worker proxy (`TIKTOK_SCRAPE_PROXY_URL`) để lấy tên, mô tả, và bộ ảnh Ultra HD (nâng cấp độ phân giải qua `upgradeTikTokImageUrl`).
- **Quy tắc chống lỗi giá**: `extractPriceFromText` loại bỏ hoàn toàn chuỗi URL trước khi chạy regex giá (tránh dính token ngẫu nhiên kiểu `_d=df0gal7kgiclc9` → `7k` = `7000đ`), và dùng ranh giới Unicode-safe thay cho `\b` sau chữ `đ`/`₫`.
- Khi mở `/create?url=...&productId=...` từ `/products`, Studio tự động clear sản phẩm cũ, nạp sản phẩm từ catalog và tự kích hoạt quét ảnh từ link TikTok Shop đã lưu.

### 4.2. Phân Tích Sản Phẩm & Chống Bịa Thông Số (`src/lib/ai/`, `src/engines/planning/`)
- `src/lib/ai/gemini-retry.ts` (`fetchGeminiWithRetry`): Tự động retry HTTP `500`/`503` 1 lần trên `gemini-flash-lite-latest`, sau đó fallback sang `gemini-flash-latest`. Dừng ngay lập tức với `429`/`401`/`403`/`400` để không đốt quota.
- `src/engines/planning/AdaptiveVideoPlanner.ts` + `src/lib/ai/validate-commerce-copy.ts`:
  - Nguyên tắc **Real Product First & Grounded Copy**: Mọi câu thoại, con số, chất liệu phải có nguồn từ ảnh sản phẩm hoặc thông tin người dùng nhập.
  - Cấm gán sale ảo, cấm tạo khan hiếm giả tạo (`OfferEngine`).
  - Hỗ trợ thời lượng `auto` (Gemini tự đề xuất theo độ dày dữ liệu) hoặc mốc thủ công (`15s`, `22s`, `30s`).
  - Hỗ trợ **Đổi góc kể chuyện** và chọn **3 phương án Hook**.

### 4.3. Tạo Ảnh Bối Cảnh Bằng AI (`src/lib/ai/context-image.ts`, `/api/assets/context`)
- Luôn bật ngầm (`const useAIContext = true`, ẩn checkbox khỏi UI Bước 1).
- Gửi ảnh sản phẩm chính sang **Cloudflare Workers AI** (Free Tier) dưới dạng `multipart/form-data`, nén ảnh, có cache deduplication (`context-cache.ts`) để không tốn quota lặp lại khi đổi góc kể chuyện.

### 4.4. Giọng Đọc CapCut Song Song & Audio-First Sync (`src/engines/speech/VipeeSpeechDirector.ts`, `src/lib/audio/vibi.ts`)
- Mặc định chọn **`vibi-capcut`** (*Giọng CapCut tiếng Việt*), phong cách `Natural Friend` (*🌿 Bạn bè tự nhiên*).
- Chạy **song song tối đa 6 phân cảnh** (`concurrency = 6`, `timeoutMs = 22_000`, `pollIntervalMs = 700`, 1 fast retry/cảnh) → giảm thời gian tổng hợp từ ~68s xuống **12–16s** (không bị timeout Vercel).
- Trả về file MP3 ghép liền kèm header `X-Segment-Timings` chứa **thời lượng âm thanh thực tế từng cảnh** → cập nhật lại thời lượng từng cảnh (`applySceneAudioTimings`) để hình ảnh khớp 100% với giọng nói.
- Ở Bước 2, người dùng có thể bấm **Sửa thoại** ngay trên từng cảnh → lưu xong tự đồng bộ lại giọng đọc.

### 4.5. Video AI 15 Giây Đa Nhịp Qua Google Vids (`tools/google-vids-bridge/`, `src/components/video/VidsExperimentPanel.tsx`)
- Mặc định Bước 3 chọn chế độ `vids-experiment` (**✨ Video AI chuyển động**).
- Trước khi tạo clip AI, khung 9:16 bên trái hiển thị **màn hình chờ thông minh** (nền mờ từ ảnh sản phẩm + trạng thái sẵn sàng/tiến trình), **không** tự phát ảnh tĩnh gây ồn.
- `src/lib/video/veo-long-duration.ts` (`expandPromptForLongDuration`): Chuyển prompt 8 giây thành kịch bản **15 giây 4 nhịp tương tác tay liên tục** (`0–3.8s`, `3.8–8.3s`, `8.3–12.6s`, `12.6–15s`) ngay lúc gửi sang Bridge (giữ nguyên prompt gốc cho bước kiểm duyệt boundary phía server).
- **Local Bridge** (`tools/google-vids-bridge/server.mjs` chạy tại `http://127.0.0.1:4317`):
  - Xác thực Bearer Token 64 ký tự (tự lưu `localStorage`, tự thu gọn khung setup sau khi kết nối).
  - Giới hạn an toàn **3 tác vụ / phiên chạy** (khởi động lại bằng `pnpm vids:bridge` để làm mới 3/3 lượt).
  - Extension Chrome (`extension/create-ui.js`): Tự mở panel Create nếu bị thu gọn, kéo thanh thời lượng sang `15s`, tải ảnh tham chiếu, gửi prompt, chờ hoàn tất (~65–75s khi tab Google Vids ở foreground) và trả về MP4.
  - Sau khi hoàn tất, clip tự động gắn vào video preview và bật trình phát 9:16.

### 4.6. Render Video MP4 9:16 (`src/lib/video/client-renderer.ts`, `src/remotion/`)
- Ưu tiên **Remotion Client WebCodecs Renderer** (`@remotion/web-renderer`) chạy trực tiếp trên trình duyệt (~20–30s, 1080×1920, khớp 100% với live preview, tối ưu kích thước file), có fallback sang `/api/video/render` phía server nếu trình duyệt không hỗ trợ WebCodecs.
- Hỗ trợ bật/tắt **Nhạc nền (`enableBgm`)** ngay cạnh nút `Xuất Video MP4` (tắt đi để xuất giọng CapCut sạch).
- Render xong tự động chuyển khung 9:16 sang phát **`Video MP4 đã xuất`** và hiện nút **`Tải video MP4 về máy`**.

### 4.7. Lưu Trữ Cloud (Supabase PostgreSQL + Signed URL Storage) (`src/lib/ops/`)
- `src/lib/ops/types.ts`: Khai báo types & `SERVICE_META` (browser-safe, tuyệt đối **không** import `node:fs` để tránh lỗi Turbopack client bundle).
- `src/lib/ops/store.ts`: Server-only store, tự chuẩn hóa `SUPABASE_URL` (cắt đuôi `/rest/v1/` nếu có).
- **Upload MP4 bằng Signed URL**: Trình duyệt gọi `/api/ops/videos/sign` lấy Signed Upload URL → đẩy trực tiếp file MP4 lên **Supabase Storage** bucket `vipee-videos` (tránh giới hạn 4.5 MB của Vercel Serverless) → gọi `/api/ops/videos/complete` cập nhật `video_url` trên bảng `video_projects` (dùng `mergeStatus` để không bao giờ hạ trạng thái `published` về `rendered`).
- **Tự động ghi nhận telemetry** (`src/lib/ops/client.ts`): Ghi nhận mọi mốc (`analyzed`, `voiced`, `ai_video_ready`, `rendered`, `published`) và độ trễ/trạng thái từng API call (`tiktok-import`, `gemini-analyze`, `vibi-capcut`, `google-vids`, `remotion-render`, `tiktok-publish`).

### 4.8. Tích Hợp TikTok OAuth & Content Posting API (`src/lib/tiktok/`, `src/app/api/tiktok/`)
- Hỗ trợ 2 chế độ: **Đăng trực tiếp (`publish`, scope `video.publish`)** và **Chuyển vào Inbox (`upload`, scope `video.upload`)**.
- Chống gửi trùng phiên upload (giữ `uploadSessionRef` nếu mạng lỗi giữa chừng), tự động bật `is_aigc` khi video dùng clip AI, và polling trạng thái xử lý bất đồng bộ qua `/api/tiktok/publish-status`.

---

## 5. Danh Sách Toàn Bộ API Routes (`src/app/api/`)

### Sản phẩm & Quản trị vận hành (Catalog + Ops)
- `GET /api/products` — Danh sách sản phẩm hợp nhất từ bảng `products` và `video_projects` (không tải thừa `api_usage_logs`).
- `POST /api/products` — Thêm/upsert sản phẩm vào catalog (hỗ trợ link TikTok Shop hoặc nhập tay).
- `PATCH /api/products` — Cập nhật sản phẩm (validate UUID, domain TikTok Shop, chặn đổi nhầm sang ID sản phẩm khác).
- `DELETE /api/products?id=<uuid>` — Xóa sản phẩm khỏi catalog (giữ nguyên lịch sử `video_projects` nhờ `on delete set null`).
- `GET /api/products/detail?id=<uuid>&key=<key>` — Chi tiết 1 sản phẩm và danh sách toàn bộ phiên video thuộc sản phẩm đó.
- `POST /api/products/import-url` — Quét link TikTok Shop trả về tên, giá, mô tả, bộ ảnh HD.
- `GET /api/ops/dashboard` — Trả về `storageMode`, 4 KPI tổng hợp, danh sách dự án, breakdown dịch vụ và nhật ký API gần nhất.
- `POST /api/ops/projects` & `DELETE /api/ops/projects?id=<id>` — Lưu/xóa dự án video (cho phép URL TikTok dài tối đa 3000 ký tự).
- `POST /api/ops/logs` — Ghi nhật ký gọi API (`service`, `status`, `durationMs`, `errorMessage`).
- `POST /api/ops/videos/sign`, `POST /api/ops/videos/complete`, `POST /api/ops/videos` — Cấp Signed URL upload MP4 lên Supabase Storage và gắn `video_url` vào dự án.

### AI, Audio & Video
- `POST /api/engines/analyze` — Phân tích sản phẩm + lập kế hoạch phân cảnh bằng Gemini Vision.
- `POST /api/assets/context` — Tạo/cache ảnh bối cảnh bằng Cloudflare Workers AI.
- `POST /api/assets/analysis-image` — Proxy tải ảnh an toàn chống CORS/SSRF khi đọc ảnh sản phẩm.
- `POST /api/audio/storyboard-voice` — Tổng hợp giọng đọc toàn bộ phân cảnh + trả `X-Segment-Timings`.
- `GET /api/audio/tts` — Nghe thử giọng đọc 1 câu mẫu.
- `POST /api/experiments/vids` — Lập motion plan (`plan-motion`), review chất lượng, và điều phối Google Vids trên local.
- `POST /api/video/render` & `GET /api/video/stream` — Fallback render MP4 phía server.

### TikTok OAuth & Posting
- `GET /api/tiktok/auth`, `GET /api/tiktok/callback`, `GET|DELETE /api/tiktok/status` — OAuth 2.0 Login Kit.
- `POST /api/tiktok/publish`, `GET /api/tiktok/publish-status`, `GET /api/tiktok/creator-info` — Content Posting API.

*(Ngoài ra còn module Fashion đang để `Coming soon` trên UI: `/api/fashion/*`, `src/engines/fashion/*`, `src/components/fashion/FashionStudio.tsx` — giữ nguyên code nền, tạm khóa tab ở `/create`).*

---

## 6. Cơ Sở Dữ Liệu PostgreSQL (`supabase/schema.sql`) & Storage

3 bảng chuẩn quan hệ + 2 SQL Views (chạy 1 lần trong Supabase SQL Editor):
1. **`public.products`**: `id (uuid PK)`, `shop_product_id (unique)`, `name`, `category`, `price_vnd`, `product_url`, `thumbnail_url`, `created_at`, `updated_at`.
2. **`public.video_projects`**: `id (text PK)`, `product_id (uuid FK → products.id ON DELETE SET NULL)`, `product_name`, `category`, `price_vnd`, `product_url`, `thumbnail_url`, `status (CHECK analyzed|voiced|ai_video_ready|rendered|published|failed)`, `voice_provider`, `visual_mode`, `duration_sec`, `scene_count`, `caption`, `hashtags (jsonb)`, `storyboard_scenes (jsonb)`, `tiktok_publish_id`, `tiktok_mode`, `video_url`, `estimated_cost_vnd`, `created_at`, `updated_at`.
3. **`public.api_usage_logs`**: `id (uuid PK)`, `project_id (text FK → video_projects.id ON DELETE CASCADE)`, `service (CHECK ...)`, `status (success|error)`, `duration_ms`, `estimated_cost_vnd`, `error_message`, `meta (jsonb)`, `created_at`.
4. **Views**: `public.v_service_cost_breakdown`, `public.v_daily_operations`.
5. **Supabase Storage**: Public bucket `vipee-videos` (giới hạn 50 MB/file, chỉ nhận `video/mp4`).

---

## 7. Biến Môi Trường (`.env.local` & Vercel)

Xem mẫu đầy đủ tại `.env.example`. Các nhóm biến chính:
- **Gemini**: `GEMINI_API_KEY`
- **Vibi / ElevenLabs TTS**: `VIBI_API_KEY`, `VIBI_DEFAULT_VOICE_ID`, `VIBI_CAPCUT_VOICE_ID`, `VIBI_UPSTREAM_PROVIDER`, `VIBI_MODEL_ID`, `ELEVENLABS_API_KEY`, `ELEVENLABS_DEFAULT_VOICE_ID`
- **Cloudflare**: `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_API_TOKEN`, `TIKTOK_SCRAPE_PROXY_URL`
- **Supabase**: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` *(chỉ dùng ở server, không lộ ra client)*
- **TikTok**: `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REDIRECT_URI`
- **App**: `APP_URL`, `AFF_PRODUCTION_ORIGINS`

---

## 8. Quy Tắc Bắt Buộc Cho AI Agents Khi Chỉnh Sửa Dự Án Này

1. **Tách biệt Client vs Server modules**: Tuyệt đối không import `src/lib/ops/store.ts` (có `node:fs/promises`) vào bất kỳ file `'use client'` nào — luôn dùng `src/lib/ops/types.ts` và `src/lib/ops/client.ts`.
2. **Không phá ranh giới kiểm duyệt prompt AI**: `motion.prompt` gửi lên server phải giữ nguyên; chỉ mở rộng sang 15 giây 4 nhịp (`expandPromptForLongDuration`) ngay tại điểm gửi sang Bridge.
3. **Chống vòng lặp render React**: Khi truyền callback như `onClipsChange` vào `VidsExperimentPanel`, luôn truyền setter ổn định (`setVidsClips`) hoặc `useCallback` — không truyền inline arrow function mới mỗi lần render.
4. **Giữ nguyên trang chủ `/`**: Trừ khi được yêu cầu rõ ràng, giữ nguyên nội dung tiếng Anh và các trang `/privacy`, `/terms`, `/data-deletion` phục vụ duyệt TikTok App.
5. **Chi phí hiện tại là 0đ Free Tier**: Không hardcode giá ước tính ảo trong `SERVICE_META` nếu dịch vụ đang chạy Free Tier.
6. **Luôn chạy kiểm thử trước khi push**: Tối thiểu `pnpm typecheck`, `pnpm test:demo`, `pnpm test:planning`, và `pnpm build`.

---

## 9. Bộ Lệnh Chạy & Kiểm Thử

```bash
# Phát triển local
pnpm dev                  # Chạy Next.js tại http://localhost:3000
pnpm vids:bridge          # Chạy Google Vids Local Bridge tại http://127.0.0.1:4317 (3 lượt/phiên)

# Kiểm tra chất lượng & Build
pnpm typecheck            # Kiểm tra TypeScript (tsc --noEmit)
pnpm build                # Build production Next.js (Turbopack)

# Bộ kiểm thử tự động (196+ testcases)
pnpm test:demo            # 5 testcases: giá TikTok, gom nhóm catalog, KPI dashboard, prompt 15s
pnpm test:planning        # 125 testcases: Gemini Vision, grounded copy, Cloudflare AI, audio sync
pnpm test:tiktok          # 19 testcases: TikTok OAuth, Direct Post/Inbox, upload resume
pnpm test:vids-bridge     # 36 testcases: Bridge auth, lease, native Create UI, quota safety
pnpm test:fashion         # 26 testcases: Fashion engine (Coming soon)
pnpm test:smoke-prod      # 11 kiểm thử trực tiếp vào https://www.vipee.io.vn (Pages + Supabase CRUD + Import)
```
