import type { ContentFormat, PlatformId } from "@/types/domain";
import { FacebookAdapter } from "./facebook";
import { TikTokAdapter } from "./tiktok";
import { GenericPlatformAdapter } from "./generic-sandbox";
import type { ChannelAdapter } from "./types";

const registry = new Map<PlatformId, ChannelAdapter>();

registry.set("facebook", new FacebookAdapter());
registry.set("tiktok", new TikTokAdapter());
registry.set(
  "threads",
  new GenericPlatformAdapter({
    platform: "threads",
    displayName: "Threads",
    liveApiHint: "Meta Threads Publishing API",
  }),
);
registry.set(
  "shopee",
  new GenericPlatformAdapter({
    platform: "shopee",
    displayName: "Shopee",
    liveApiHint: "Shopee Open Platform API",
  }),
);

export const PLATFORM_FORMATS: Record<
  PlatformId,
  { value: ContentFormat; label: string; desc: string }[]
> = {
  facebook: [
    {
      value: "fb_sales_post",
      label: "Bài bán hàng trực tiếp",
      desc: "Nêu rõ ưu đãi, USP, chính sách ship và CTA inbox/comment.",
    },
    {
      value: "fb_storytelling",
      label: "Bài kể chuyện / Review thật",
      desc: "Dẫn dắt từ trải nghiệm thực tế, tạo niềm tin tự nhiên.",
    },
    {
      value: "fb_seeding",
      label: "Bài Seeding kéo tương tác",
      desc: "Ngắn gọn, đặt câu hỏi mở để kéo comment chấm (.).",
    },
  ],
  threads: [
    {
      value: "threads_hook",
      label: "Thread ngắn bắt chuyện",
      desc: "Tối đa 300–450 ký tự, văn phong tự nhiên như người dùng thật chia sẻ deal.",
    },
    {
      value: "threads_story",
      label: "Thread trải nghiệm / góc nhìn",
      desc: "Chia sẻ nỗi đau → giải pháp tinh tế, khéo léo gắn link ở comment.",
    },
  ],
  tiktok: [
    {
      value: "tiktok_script",
      label: "Kịch bản Video 30–45s",
      desc: "Chia sẵn Hook 3s đầu → Nội dung quay → CTA gắn giỏ hàng.",
    },
    {
      value: "tiktok_caption",
      label: "Caption + Hashtag TikTok",
      desc: "Caption ngắn bắt trend kèm bộ hashtag tối ưu đề xuất.",
    },
  ],
  shopee: [
    {
      value: "shopee_listing",
      label: "Mô tả sản phẩm chuẩn SEO",
      desc: "Cấu trúc rõ thông số, USP, cam kết bảo hành & từ khóa tìm kiếm Shopee.",
    },
    {
      value: "shopee_feed",
      label: "Bài đăng Shopee Feed / Live",
      desc: "Ngắn gọn tập trung voucher, freeship và kêu gọi bấm giỏ hàng.",
    },
  ],
};

export const PLANNED_PLATFORMS: {
  id: PlatformId;
  name: string;
  status: "active" | "planned";
  note: string;
}[] = [
  {
    id: "facebook",
    name: "Facebook (Page, Messenger, Ads)",
    status: "active",
    note: "Hỗ trợ cả Sandbox & Meta Graph API v21.0 thật.",
  },
  {
    id: "threads",
    name: "Threads",
    status: "active",
    note: "Đang chạy Sandbox — sẵn sàng gắn Threads Publishing API thật.",
  },
  {
    id: "tiktok",
    name: "TikTok / TikTok Shop",
    status: "active",
    note: "Hỗ trợ cả Sandbox & TikTok OAuth + Content Posting API thật (từ Vipee).",
  },
  {
    id: "shopee",
    name: "Shopee",
    status: "active",
    note: "Đang chạy Sandbox — sinh mô tả chuẩn SEO/Feed & sẵn sàng gắn Shopee API.",
  },
];

export function getChannelAdapter(platform: PlatformId): ChannelAdapter {
  const adapter = registry.get(platform);
  if (!adapter) {
    throw new Error(`Adapter cho nền tảng "${platform}" chưa được đăng ký.`);
  }
  return adapter;
}
