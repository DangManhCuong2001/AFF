# Vipee — Tài liệu toàn bộ project

> Cập nhật theo mã nguồn ngày 03/11/2026. Tài liệu này mô tả trạng thái hiện tại của repository, bao gồm phần đã chạy ổn định, phần thử nghiệm và phần còn thiếu. Khi tài liệu khác mâu thuẫn với code, code và test là nguồn xác thực cuối cùng.

## 1. Mục tiêu sản phẩm

Vipee là studio tạo video bán hàng dọc 9:16 cho TikTok từ ảnh và thông tin sản phẩm. Ứng dụng hỗ trợ:

- nhập sản phẩm thủ công hoặc thử import từ TikTok Shop;
- đọc ảnh, trích xuất bằng chứng nhìn thấy và lập nội dung có nguồn;
- tạo storyboard, hook, lời đọc, CTA và thời lượng;
- tạo ảnh bối cảnh hoặc ảnh người mẫu thời trang bằng AI;
- tạo giọng đọc tiếng Việt;
- xem trước và render MP4 bằng Remotion, có FFmpeg dự phòng;
- tùy chọn thay một số cảnh ảnh bằng clip Google Vids;
- tải MP4 hoặc gửi video sang TikTok bằng Content Posting API.

Hai nhóm sản phẩm đang được bật trong giao diện:

| Nhóm | Trạng thái | Luồng chính |
| --- | --- | --- |
| Home & Utility | Đang hoạt động | Ảnh sản phẩm → phân tích → storyboard → ảnh/bối cảnh → tùy chọn clip Vids một ảnh → render |
| Fashion & Accessories | Đang phát triển | Ảnh người bán → ảnh outfit Lina → kiểm duyệt → kế hoạch 2 clip Vids nhiều ingredient |
| Beauty, Perfume, Tech | Chưa bật | Chỉ có placeholder/README định hướng |

## 2. Nguyên tắc bảo vệ quan trọng

### 2.1. Không làm thay đổi luồng đồ gia dụng khi phát triển Fashion

Đây là invariant bắt buộc của project:

- Home tiếp tục dùng Google Vids engine `create-ui` với đúng **một ảnh tham chiếu**.
- Fashion dùng engine riêng `fashion-ingredients` với đúng **ba ảnh ingredient**.
- Worker/extension cũ không có capability Fashion không được nhận job Fashion.
- Việc thêm nhiều ảnh cho Fashion không được nới validation một ảnh của Home.
- Planner, API, cache và UI Fashion phải được đặt trong namespace riêng; không tái sử dụng endpoint tạo bối cảnh Home để tạo outfit.
- Mọi sửa đổi bridge dùng chung phải chạy lại cả test Home lẫn test Fashion.

### 2.2. Bằng chứng sản phẩm là nguồn sự thật

- Chỉ dữ liệu người dùng, catalog đã xác thực và chi tiết nhìn thấy rõ mới được dùng làm claim.
- Ảnh không chứng minh được chất liệu, kích thước, độ bền, hiệu suất, bundle hoặc ưu đãi nếu các thông tin đó không có nguồn.
- Ảnh người bán quyết định hình học, số lượng, màu sắc và góc nhìn được phép tạo.
- Khi thiếu bằng chứng, hệ thống phải chặn hoặc dùng phương án đơn giản hơn, không tự bịa mặt khuất hay tính năng.

### 2.3. Không tự tiêu hao quota video

- Chuẩn bị ảnh, lập prompt và kiểm tra kết nối không được bấm Generate.
- Mỗi job chỉ được gửi Generate một lần.
- Lỗi không rõ trạng thái không tự retry; người dùng phải kiểm tra lịch sử Google Vids.
- Clip đầu phải được xem và duyệt trước khi tạo tiếp batch Home.

## 3. Công nghệ

| Lớp | Công nghệ |
| --- | --- |
| Web | Next.js 16.3.8, React 19.2.8, TypeScript 5 |
| Validation | Zod 4 |
| Styling | Tailwind CSS 4, CSS toàn cục |
| Preview/render | Remotion 4.0.533, FFmpeg |
| Xử lý ảnh | Sharp |
| Phân tích và viết | Google Gemini |
| Tạo ảnh | Cloudflare Workers AI, FLUX.2 Klein 4B |
| TTS | Google Translate TTS, ElevenLabs, Vibi/CapCut |
| Video AI thử nghiệm | Google Vids qua local bridge và Chrome extension |
| Phân phối | TikTok Content Posting API |
| Package manager | pnpm 11.20.0 |
| Runtime container | Node.js 22 |

## 4. Kiến trúc tổng thể

```mermaid
flowchart TD
  U[Người dùng /create] --> I[Nhập sản phẩm và ảnh]
  I --> A[API phân tích sản phẩm]
  A --> V[Gemini đọc ảnh]
  A --> P[Adaptive planner và copy validator]
  V --> P
  P --> S[Storyboard + ContentPlan]
  S --> C[Ảnh bối cảnh tùy chọn]
  S --> T[Giọng đọc tiếng Việt]
  S --> G[Google Vids tùy chọn]
  C --> R[Remotion preview/render]
  T --> R
  G --> R
  R --> M[MP4 1080x1920]
  M --> D[Tải về]
  M --> K[TikTok publish/upload]

  I --> F[Fashion outfit API]
  F --> Q[Quality review]
  Q --> FP[Planner 2 clip x 8 giây]
  FP --> FG[Bridge fashion-ingredients]
```

Các ranh giới chính:

1. `src/app/` chứa giao diện Next.js và API routes.
2. `src/engines/` chứa contract, planner và logic theo ngành hàng.
3. `src/lib/ai/` chứa adapter Gemini/Cloudflare và cache AI.
4. `src/lib/audio/` và `src/engines/speech/` xử lý TTS.
5. `src/remotion/` và `src/lib/video/` dựng, ghép và xuất video.
6. `tools/google-vids-bridge/` là dịch vụ local + Chrome extension, không phải API Google Vids chính thức.
7. `tests/` chứa test planner, provider, TikTok và bridge.

## 5. Cấu trúc thư mục

```text
aff-app/
├── public/
│   ├── lina-v2-character-pack/   # Character pack Fashion
│   ├── backgrounds/              # Background tĩnh
│   ├── fonts/, music/, sfx/      # Asset render
│   └── renders/                  # MP4 local, bị gitignore
├── scripts/
│   ├── test-planning.cjs         # Runner node:test cho TypeScript
│   ├── render-remotion-cli.ts
│   └── render-remotion-worker.cjs
├── src/
│   ├── app/                      # Pages và route handlers
│   ├── components/               # UI, preview, Vids review
│   ├── engines/                  # Core, planning, Home, Fashion...
│   ├── lib/                      # AI, audio, video, TikTok
│   ├── remotion/                 # Composition 9:16
│   └── assets/                   # Asset dùng phía server/render
├── tests/
├── tools/
│   └── google-vids-bridge/       # Bridge local + extension MV3
├── .data/                        # Cache local, bị gitignore
├── output/                       # Demo/QA local, bị gitignore
├── Dockerfile
├── Jenkinsfile
└── package.json
```

## 6. Luồng giao diện `/create`

Trang chính nằm tại `src/app/create/page.tsx` và có ba bước tuyến tính.

### Bước 1 — Nhập sản phẩm

Người dùng có thể:

- nhập thủ công tên, giá tham khảo, mô tả, vấn đề, tính năng, lợi ích, cách dùng và đối tượng;
- tải nhiều ảnh sản phẩm;
- dán URL TikTok Shop qua `POST /api/products/import-url`;
- chọn Home hoặc Fashion;
- chọn thời lượng tự động hoặc thời lượng thủ công;
- nhập Gemini API key vào local storage nếu server chưa cấu hình.

Giá chỉ là dữ liệu tham khảo và có thể bị loại khỏi video nếu không đủ điều kiện nội dung.

### Bước 2 — Phân tích và kế hoạch

Client chuẩn bị ảnh rồi gọi `POST /api/engines/analyze`.

Kết quả gồm:

- `analysis`: kiểu sản phẩm, lợi ích, đối tượng và giới hạn claim;
- `strategy`: concept, format, hook, tone và CTA;
- `storyboard`: danh sách cảnh và thời lượng;
- `creativePlan`: hướng kể chuyện;
- `contentPlan`: fact, evidence, ảnh, crop, nguồn copy và cảnh báo;
- caption và hashtag đề xuất.

Người dùng có thể đổi hook hoặc góc nội dung. Đổi góc sẽ lập lại storyboard; đổi hook không cần tạo lại ảnh bối cảnh.

Nếu bật bối cảnh AI, app gọi `POST /api/assets/context`. Ảnh bối cảnh được tạo một lần theo sản phẩm và có thể tái sử dụng cho cảnh mở/kết.

### Bước 3 — Video Studio

Người dùng có thể:

- giữ chế độ ảnh mặc định;
- bật Google Vids thử nghiệm;
- xem infographic deck;
- tạo giọng đọc;
- xem trước Remotion 9:16;
- render MP4;
- tải MP4;
- kết nối và gửi sang TikTok.

Overlay mô phỏng giao diện TikTok và vùng an toàn chỉ dùng để xem, không được ghi vào MP4.

## 7. Pipeline phân tích và lập nội dung

### 7.1. Chuẩn hóa đầu vào

Contract chính nằm trong `src/engines/core/contracts.ts`:

- `ProductInput`: dữ liệu form và asset;
- `NormalizedProduct`: dữ liệu đã làm sạch và claim được phép;
- `ProductAnalysis`: kết quả phân tích;
- `CreativePlan`, `SpeechPlan`, `VisualBeat` và scene contracts.

Route phân tích nhận tối đa 30 asset và tối đa 12 ảnh phân tích, mỗi data URL dưới khoảng 900 KB.

### 7.2. Đọc ảnh trước, viết sau

`src/lib/ai/product-video-analysis.ts` điều phối hai giai đoạn:

1. Gemini Flash Lite đọc từng ảnh, trả vai trò ảnh, chất lượng, product bounds, detail bounds và khả năng tương tác.
2. Planner/copy writer chỉ được tham chiếu fact và chi tiết đã qua validation.

Nếu thiếu Gemini key hoặc không có ảnh hợp lệ, hệ thống dùng planner deterministic thay vì chặn toàn bộ luồng.

### 7.3. Adaptive planner

`src/engines/planning/AdaptiveVideoPlanner.ts` và các module kế hoạch chịu trách nhiệm:

- trích xuất fact sản phẩm;
- xếp hạng hook;
- chọn góc `design`, `features` hoặc `fit`;
- chọn ảnh/crop cho từng cảnh;
- tránh lặp fact;
- cân thời lượng theo lượng nội dung;
- sinh phương án dự phòng khi AI trả dữ liệu sai.

Copy validator kiểm tra số, đơn vị, phủ định, vật liệu, claim không có nguồn, fake urgency và merchant policy.

### 7.4. Engine registry

Project có `EngineRegistry` và interface `ProductVideoEngine`, nhưng luồng production hiện tại trả về `adaptive-video-planner` trực tiếp từ API phân tích. `HomeUtilityEngine` tồn tại như engine theo ngành hàng; Fashion chưa đăng ký một `FashionEngine` hoàn chỉnh vào registry.

## 8. Luồng Home & Utility

### 8.1. Nội dung và bố cục

Home ưu tiên demo công dụng, hình học tương tác và tình huống sử dụng. Các format định nghĩa trong `src/engines/home/formats.ts` gồm demo/problem-solution/showcase tùy loại sản phẩm và bằng chứng.

Scene plan dùng ảnh thật, crop thật và layout Remotion; không bắt buộc có video AI.

### 8.2. Ảnh bối cảnh

`POST /api/assets/context`:

- nhận tên, category và một ảnh tham chiếu;
- tạo ảnh bằng Cloudflare model `@cf/black-forest-labs/flux-2-klein-4b`;
- hoặc lưu ảnh bối cảnh người dùng tải lên;
- cache theo account, model, prompt và ảnh nguồn trong `.data/context-images`;
- không tự chuyển sang provider trả phí khác khi lỗi.

### 8.3. Google Vids Home

Home có hai visual mode:

- `images`: mặc định, không gọi bridge;
- `vids-experiment`: tạo tối đa 1 hoặc 3 clip từ các ảnh nguồn khác nhau.

Planner chọn ảnh có tương tác được chứng minh, tạo một prompt chuyển động ngắn và không đưa lời bán hàng vào prompt. Mỗi job Home gửi:

```json
{
  "kind": "generate",
  "engine": "create-ui",
  "image": "data:image/...",
  "prompt": "...",
  "confirmGeneration": true
}
```

Contract này luôn là **một ảnh**. Sau khi clip về, người dùng phải đối chiếu sản phẩm, chuyển động, tiếp xúc và khung hình. Chỉ clip đã duyệt mới được đưa vào preview/render.

## 9. Luồng Fashion & Accessories

### 9.1. Lina v2.1 Character Pack

Pack nằm tại `public/lina-v2-character-pack/`:

- face front, three-quarter và profile;
- body front, three-quarter trái, side trái và back;
- hand natural;
- character spec, manifest, bible và prompt policies.

Nguồn sự thật theo thứ tự:

1. ảnh người bán quyết định sản phẩm;
2. face anchor quyết định nhận diện Lina;
3. body anchor chỉ quyết định pose/framing;
4. hand anchor chỉ quyết định hình học tay.

Pack chưa hỗ trợ đầy đủ góc bên phải, palm, grip, seated, ear hoặc wrist. Không được tự tổng hợp các góc này rồi coi là đã có bằng chứng.

### 9.2. Lập ảnh outfit

`src/engines/fashion/lina-v2.ts` kiểm tra:

- loại sản phẩm: apparel, bag, jewelry, watch, eyewear, shoes hoặc hair accessory;
- shot được yêu cầu;
- seller view tương ứng;
- riêng shoes phải có bằng chứng `pair` trước khi hiển thị hai chiếc.

`POST /api/fashion/outfit` dùng Cloudflare FLUX.2 Klein 4B với:

- ảnh sản phẩm người bán;
- identity anchor đúng góc;
- pose anchor phù hợp.

Provider được yêu cầu tạo khung 1080×1920; ảnh trả về được xoay, chuẩn hóa trong giới hạn khung đó và nén JPEG dưới khoảng 450 KB. Background studio trung tính được tạo ngay trong ảnh. Fashion không cần ảnh background riêng và không dùng endpoint bối cảnh Home.

Kết quả trả `planSignature` SHA-256 để ràng buộc ảnh với kế hoạch.

### 9.3. Quality gate

`POST /api/fashion/outfit/review` so sánh:

- ảnh sản phẩm người bán;
- identity Lina;
- outfit candidate.

Báo cáo kiểm tra identity, product fidelity, anatomy/contact và view. Quy tắc fail-closed:

- drift, mismatch, anatomy invalid hoặc view unsupported → `reject`;
- low confidence, unclear hoặc còn issue → `review`;
- chỉ `pass` mới được tạo kế hoạch video.

Review được cache trong `.data/fashion-outfit-reviews` và gộp request đồng thời.

### 9.4. Kế hoạch video Fashion

`src/engines/fashion/lina-v2-video.ts` tạo:

- clip `hero`: full-body front, 8 giây;
- clip `detail`: half-body front, face detail hoặc hand detail, 8 giây;
- tổng thời lượng: 16 giây;
- không có đoạn ảnh tĩnh bắt buộc.

Mỗi clip có đúng ba ingredient:

1. `approved_outfit`: bố cục/outfit chính đã duyệt;
2. `seller_product`: nguồn fidelity sản phẩm;
3. `lina_identity`: nguồn nhận diện đúng góc.

Pose anchor không được gửi lại sang Vids vì pose đã được hấp thụ vào outfit; gửi thêm có thể tạo xung đột bố cục.

Fashion job dùng payload:

```json
{
  "kind": "generate",
  "engine": "fashion-ingredients",
  "images": ["outfit", "seller-product", "lina-identity"],
  "prompt": "...",
  "confirmGeneration": true
}
```

### 9.5. Trạng thái Fashion hiện tại

Đã có:

- character pack và manifest;
- typed planner ảnh và motion;
- API tạo outfit;
- API review outfit;
- planner hai clip 8 giây;
- bridge engine ba ingredient;
- test provider, review, planner và bridge.

Chưa có:

- UI Fashion hoàn chỉnh để tạo hai outfit và hiển thị review;
- server attestation chống client tự gửi `pass` giả;
- API orchestration gửi tuần tự hai Fashion job;
- ghép hai clip Fashion thành output cuối trong studio;
- `FashionEngine` hoàn chỉnh đăng ký vào registry.

Vì vậy không được mở nút Generate Fashion end-to-end trước khi hoàn thiện chuỗi xác thực phía server.

## 10. Google Vids local bridge

### 10.1. Thành phần

- `tools/google-vids-bridge/server.mjs`: HTTP server local tại `127.0.0.1:4317`.
- `tools/google-vids-bridge/extension/`: Chrome Manifest V3 extension phiên bản 0.4.0.
- `controller.js`: heartbeat, lease job và điều phối tab.
- `create-ui.js`: thao tác giao diện Create, upload ingredient, nhập prompt và Generate.
- `protocol.js`: kiểm tra cấu trúc request trước khi cho phép request rời tab.
- dashboard local: pairing và trạng thái job.

Extension chỉ xin `scripting`, `storage` và quyền host cần thiết; không xin quyền cookies. Google authentication ở trong tab Vids.

### 10.2. An toàn và capability

- Bridge chỉ bind loopback `127.0.0.1`.
- Pairing token dài, dùng Authorization Bearer cho API local.
- Kiểm tra Host/Origin để hạn chế caller.
- `create-ui` yêu cầu `nativeProtocol`.
- `fashion-ingredients` yêu cầu `fashionIngredientsProtocol`.
- Home inspector từ chối template có nhiều ảnh.
- Fashion inspector yêu cầu đúng số handle đã upload.
- Prompt và mọi image handle phải khớp trước khi Generate.
- Status/job response không trả lại ảnh base64.
- Video hoàn tất phải là portrait gần 9:16.
- Mặc định tối đa ba tác vụ trong một lần chạy bridge.

### 10.3. Cài extension

1. Chạy `pnpm vids:bridge` hoặc `pnpm video:local`.
2. Mở `chrome://extensions` và bật Developer mode.
3. Load unpacked thư mục `tools/google-vids-bridge/extension`.
4. Nếu đã cài, bấm Reload để manifest hiện **0.4.0**.
5. Mở `http://127.0.0.1:4317`, lấy pairing token.
6. Mở một tab Google Vids đã đăng nhập.
7. Mở extension, nhập token và chọn đúng tab.
8. Giữ bridge, extension và tab Vids mở trong suốt quá trình.

Không reload extension khi một job Home đang Generate vì job đang chạy có thể bị gián đoạn.

### 10.4. Giới hạn kỹ thuật

Bridge thao tác giao diện và request nội bộ của Google Vids; đây không phải public API ổn định. Google đổi DOM, schema hoặc endpoint có thể làm bridge dừng fail-closed. Không tự sửa guard để “cho chạy tiếp” khi chưa hiểu schema mới.

## 11. Voice và audio

Các provider hợp lệ:

| Giá trị | Provider | Ghi chú |
| --- | --- | --- |
| `google` | Google Translate TTS | Mặc định, không phải Google Cloud TTS |
| `elevenlabs` | ElevenLabs | Dùng model `eleven_flash_v2_5` |
| `vibi` | Vibi | Upstream có thể là ElevenLabs hoặc MiniMax |
| `vibi-capcut` | Vibi CapCut | Voice ID riêng |

`VipeeSpeechDirector`:

- chia lời theo scene/segment;
- điều chỉnh pace, energy và pause;
- tổng hợp từng đoạn;
- chuẩn hóa khoảng lặng;
- nối audio và trả timing thực tế;
- không tự đổi provider nếu provider được chọn bị lỗi.

`POST /api/audio/storyboard-voice` tạo voice toàn storyboard. `GET /api/audio/tts` dùng cho preview ngắn.

## 12. Preview và render

### 12.1. Remotion

Composition `TikTokCommerceVideo`:

- 1080×1920;
- 30 fps khi render;
- duration mặc định 450 frame nhưng được tính lại từ props;
- nhạc mặc định `/music/lofi-beat.mp3` với volume 0.12.

Scene renderer hỗ trợ hero, detail, split, editorial, offer, CTA và các presentation động. Preview và server render nhận cùng storyboard/scene plan.

### 12.2. Render server

`POST /api/video/render` nhận multipart:

- storyboard;
- ảnh hoặc image URLs;
- voice audio;
- scene video clips tùy chọn;
- metadata framing;
- product/category/price.

Ưu tiên Remotion. Nếu Remotion lỗi và scene không phụ thuộc context image, route có thể dùng FFmpeg generator dự phòng. File được viết vào thư mục tạm và mirror best-effort sang `public/renders` khi môi trường cho phép.

`GET /api/video/stream?file=...` stream file từ temp hoặc `public/renders` với kiểm tra tên file và Range request.

## 13. TikTok integration

Project hỗ trợ OAuth và hai posting mode:

- `publish`: đăng trực tiếp, cần scope `video.publish`;
- `upload`: gửi vào TikTok Inbox để người dùng hoàn tất, cần scope `video.upload`.

Các phần chính:

- `/api/tiktok/auth`: tạo OAuth URL và state;
- `/api/tiktok/callback`: đổi code, kiểm tra state/CSRF;
- `/api/tiktok/status`: trạng thái kết nối và disconnect;
- `/api/tiktok/creator-info`: quyền và thông tin creator;
- `/api/tiktok/publish`: init post/upload và truyền file/chunk;
- `/api/tiktok/publish-status`: poll trạng thái;
- `/api/tiktok/debug-logs`: log chẩn đoán local.

Video tối đa 4 GB theo validation hiện tại. File lớn được chia chunk; trên Vercel có giới hạn proxy riêng được trả về cho client.

Token local được lưu dưới `.data`; trên Vercel dùng `/tmp`, vì vậy không phải persistence bền vững qua mọi instance/deployment.

## 14. Danh mục API

| Method | Route | Chức năng |
| --- | --- | --- |
| POST | `/api/engines/analyze` | Phân tích sản phẩm và lập kế hoạch |
| POST | `/api/creative/plan` | Lập creative/speech plan |
| POST | `/api/products/import-url` | Import TikTok Shop URL |
| POST | `/api/assets/analysis-image` | Tải ảnh remote allowlisted cho phân tích |
| POST | `/api/assets/context` | Tạo/lưu ảnh bối cảnh Home |
| POST | `/api/fashion/outfit` | Tạo ảnh outfit Lina |
| POST | `/api/fashion/outfit/review` | Review outfit Fashion |
| GET | `/api/audio/tts` | Preview TTS |
| POST | `/api/audio/storyboard-voice` | Voice toàn storyboard |
| GET/POST | `/api/experiments/vids` | Cache, plan, review và bridge Vids Home |
| POST | `/api/video/render` | Render MP4 |
| GET | `/api/video/stream` | Stream MP4 local/temp |
| GET | `/api/tiktok/auth` | Bắt đầu OAuth |
| GET | `/api/tiktok/callback` | OAuth callback |
| GET/DELETE | `/api/tiktok/status` | Trạng thái/ngắt kết nối |
| GET | `/api/tiktok/creator-info` | Creator info |
| POST | `/api/tiktok/publish` | Direct post hoặc Inbox upload |
| GET | `/api/tiktok/publish-status` | Theo dõi xử lý TikTok |

## 15. Cache và file sinh ra

| Đường dẫn | Nội dung | Git |
| --- | --- | --- |
| `.data/context-images` | Ảnh bối cảnh Cloudflare | Ignore |
| `.data/fashion-outfits` | Outfit Fashion | Ignore |
| `.data/fashion-outfit-reviews` | Báo cáo quality gate | Ignore |
| `.data/vids-motion` | Motion plan Vids | Ignore |
| `.data/vids-reviews` | Review fidelity clip | Ignore |
| `.data/vids-experiment` | Metadata và MP4 Vids dùng trong app | Ignore |
| `.data/tiktok*` | Token TikTok local | Ignore |
| `output/google-vids-bridge` | MP4 bridge tải về | Ignore |
| `public/renders` | Render local mirror | Ignore |
| OS temp directories | audio, bundle, render trung gian | Ngoài repo |

Cache local không phải database production. Restart, redeploy hoặc thay instance có thể làm mất dữ liệu trong memory hoặc `/tmp`.

## 16. Biến môi trường

Sao chép `.env.example` thành `.env.local` và chỉ điền key cần dùng.

### Bắt buộc theo tính năng

```dotenv
# Gemini
GEMINI_API_KEY=

# Cloudflare Workers AI
CLOUDFLARE_ACCOUNT_ID=
CLOUDFLARE_API_TOKEN=

# ElevenLabs nếu dùng
ELEVENLABS_API_KEY=
ELEVENLABS_DEFAULT_VOICE_ID=

# Vibi nếu dùng
VIBI_API_KEY=
VIBI_DEFAULT_VOICE_ID=
VIBI_CAPCUT_VOICE_ID=
VIBI_UPSTREAM_PROVIDER=elevenlabs
VIBI_MODEL_ID=eleven_v4

# TikTok
TIKTOK_CLIENT_KEY=
TIKTOK_CLIENT_SECRET=
TIKTOK_REDIRECT_URI=http://localhost:3000/api/tiktok/callback

# App/local bridge
APP_URL=http://localhost:3000
AFF_PRODUCTION_ORIGINS=https://your-domain.example
```

TikTok Shop Partner key trong `.env.example` hiện dành cho phase tương lai. Import URL hiện dựa trên scraper/proxy, không phải tích hợp Shop Partner hoàn chỉnh.

Không thêm tiền tố `NEXT_PUBLIC_` cho secret server. Gemini key người dùng nhập trong studio được lưu local storage phía browser và gửi theo request phân tích; không nên dùng trên máy dùng chung.

## 17. Chạy project

Yêu cầu:

- Node.js 22;
- pnpm 11;
- Chrome/Chromium nếu dùng Google Vids extension;
- FFmpeg dependency được cài qua package.

### Cài và chạy app

```bash
pnpm install
pnpm dev
```

Mở `http://localhost:3000/create`.

### Chạy app và Vids bridge cùng lúc

```bash
pnpm video:local
```

Hoặc hai terminal:

```bash
pnpm dev
pnpm vids:bridge
```

## 18. Kiểm thử

Các lệnh chuẩn:

```bash
pnpm typecheck
pnpm lint
pnpm test:planning
pnpm test:vids
pnpm test:vids-bridge
pnpm test:vids-native
pnpm test:tiktok
```

Trạng thái xác minh gần nhất sau khi thêm Fashion ingredients:

- planning/Home regression: **124/124 pass**;
- Google Vids bridge: **36/36 pass**;
- Fashion scoped tests: **14/14 pass**;
- TypeScript, ESLint và `git diff --check`: pass.

Test bridge server cần quyền mở cổng loopback. Native browser test dùng request giả/chặn, không nên tiêu quota Google.

Nhóm test quan trọng:

- `adaptive-planner`, `product-facts`, `sales-writing`: evidence/copy;
- `product-video-analysis`, `visual-evidence`: Gemini vision;
- `speech-timing`, `vibi-tts`, `elevenlabs-voice-selection`: audio;
- `vids-experiment`, `vids-action-quality`: Home Vids;
- `google-vids-bridge/*`: protocol, server, extension/native UI;
- `lina-v2-character-pack`, `fashion-*`: Fashion pack, API, review và planner;
- `tiktok-posting`: posting mode, chunk và status.

## 19. Build và deployment

### Next.js

```bash
pnpm build
pnpm start
```

`next.config.ts` externalize `ffmpeg-static` và trace font/music cho API render.

### Docker

Dockerfile dùng multi-stage Node 22 Bookworm Slim:

1. cài pnpm bằng Corepack;
2. `pnpm install --frozen-lockfile`;
3. `pnpm build`;
4. chạy `next start` bằng user `node` trên cổng 3000.

### Jenkins

Pipeline hiện chạy checkout, kiểm tra Node/pnpm, install, typecheck và build. Jenkins chưa chạy lint hoặc test suite; nên bổ sung trước khi coi CI là quality gate đầy đủ.

### Serverless caveat

- Render video và TTS có thể nặng hơn giới hạn thời gian/bộ nhớ serverless.
- `public/renders` có thể read-only; code chỉ mirror best-effort.
- `/tmp` và in-memory cache không bền.
- Google Vids bridge phải chạy trên máy người dùng; không deploy bridge như một dịch vụ public có Google auth.

## 20. Bảo mật và quyền riêng tư

- Các route quan trọng dùng Zod hoặc validation thủ công và giới hạn kích thước.
- Remote image chỉ chấp nhận HTTPS từ CDN sản phẩm allowlisted, không credentials/custom port/redirect tùy ý.
- Fashion review kiểm tra same-origin.
- Bridge bind loopback, dùng pairing token và không xin Cookie permission.
- Request/status bridge không được log hoặc trả raw Google auth/token.
- File cache nhạy cảm được ghi mode `0600` tại các vị trí hỗ trợ.
- OAuth TikTok dùng state cookie để chống CSRF.
- Không commit `.env.local`, `.data`, `output` hoặc `public/renders`.

Các điểm cần cải thiện:

- token TikTok cần persistent encrypted storage cho production nhiều instance;
- Gemini key nhập trong UI hiện ở local storage;
- Fashion cần server-side review attestation trước khi mở Generate;
- debug logs TikTok không nên bật/rộng quyền ở production nếu không cần.

## 21. Trạng thái và nợ kỹ thuật

### Đang hoạt động

- Home three-step studio;
- evidence-bound analysis và adaptive storyboard;
- context image Cloudflare;
- nhiều TTS provider;
- Remotion preview/render và FFmpeg fallback;
- TikTok OAuth + publish/upload;
- Google Vids Home thử nghiệm một ảnh;
- Fashion image/review/planner/bridge primitives.

### Chưa hoàn chỉnh

- Fashion UI và orchestration end-to-end;
- Fashion final composition/export;
- Beauty, Perfume, Tech engines;
- database/persistent job queue;
- analytics/A-B test và conversion attribution;
- TikTok Shop Partner product binding/cart integration;
- forced alignment phụ đề theo từng từ;
- public/stable video generation API.

### Chuỗi phiên bản còn lệch chữ hiển thị

Manifest extension là 0.4.0, nhưng một số chuỗi hướng dẫn cũ trong `tools/local-video-stack.mjs` và `VidsExperimentPanel.tsx` vẫn nhắc 0.3.1. Đây là text stale, không thay đổi capability runtime; nên cập nhật đồng bộ ở lần sửa UI kế tiếp.

## 22. Lộ trình đề xuất

Ưu tiên tiếp theo cho Fashion:

1. tạo state machine UI cho hero outfit và detail outfit;
2. lưu review attestation phía server, ràng buộc candidate hash + plan signature;
3. chỉ mở Generate khi cả hai review đều `pass`;
4. chuyển ba ingredient của từng clip thành data URL phía server;
5. gửi tuần tự hai job `fashion-ingredients`;
6. cho người dùng review từng clip và không tự retry;
7. ghép hai clip thành video 16 giây;
8. thêm voice/caption/CTA nếu product design yêu cầu;
9. chạy lại toàn bộ Home regression và bridge test.

Ưu tiên hạ tầng:

1. thêm lint/test vào Jenkins;
2. thay file cache/token bằng storage bền và mã hóa khi production;
3. thêm cleanup policy cho cache/video;
4. tách UI `/create` lớn thành feature modules;
5. thêm observability có redaction cho AI, render và posting job.

## 23. Quy tắc khi sửa code

1. Đọc `AGENTS.md` và tài liệu Next.js nằm trong `node_modules/next/dist/docs/` trước khi sửa API/convention Next.js.
2. Không thay đổi contract Home để phục vụ Fashion.
3. Không dùng ảnh AI/review AI làm bằng chứng claim mới.
4. Không tự retry video generation khi trạng thái submission chưa chắc chắn.
5. Không commit secret, token, MP4 demo hoặc cache.
6. Thay đổi planner phải có test evidence, negative facts và sparse inputs.
7. Thay đổi bridge phải test capability isolation giữa `create-ui` và `fashion-ingredients`.
8. Thay đổi render phải so sánh preview và output MP4.
9. Thay đổi TikTok phải test cả `publish` và `upload` mode.
10. Trước khi bàn giao tối thiểu chạy typecheck, lint và suite liên quan; sửa phần dùng chung phải chạy full regression.

## 24. File bắt đầu đọc theo tác vụ

| Tác vụ | File nên đọc trước |
| --- | --- |
| Studio UI | `src/app/create/page.tsx` |
| Product contracts | `src/engines/core/contracts.ts` |
| Phân tích | `src/lib/ai/product-video-analysis.ts` |
| Planner | `src/engines/planning/AdaptiveVideoPlanner.ts` |
| Gemini | `src/lib/ai/gemini.ts` |
| Home formats | `src/engines/home/formats.ts` |
| Fashion image planner | `src/engines/fashion/lina-v2.ts` |
| Fashion video planner | `src/engines/fashion/lina-v2-video.ts` |
| Fashion review | `src/lib/ai/fashion-outfit-review.ts` |
| Voice | `src/engines/speech/VipeeSpeechDirector.ts` |
| Remotion composition | `src/remotion/Root.tsx`, `src/remotion/TikTokCommerceVideo.tsx` |
| Render API | `src/app/api/video/render/route.ts` |
| Home Vids UI | `src/components/video/VidsExperimentPanel.tsx` |
| Vids bridge | `tools/google-vids-bridge/server.mjs` |
| Extension | `tools/google-vids-bridge/extension/` |
| TikTok | `src/lib/tiktok/`, `src/app/api/tiktok/` |

---

Tài liệu này nên được cập nhật trong cùng pull request khi thay đổi workflow, API contract, provider, model, extension capability, biến môi trường hoặc trạng thái triển khai của một engine.
