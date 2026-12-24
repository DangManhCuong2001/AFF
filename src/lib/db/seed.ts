import type {
  AdCampaign,
  AdRule,
  ChannelConnection,
  Product,
  SandboxDatabase,
} from "@/types/domain";

export const DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001";

export function createSampleProducts(
  workspaceId = DEFAULT_WORKSPACE_ID
): Omit<Product, "id" | "createdAt">[] {
  return [
    {
      workspaceId,
      name: "Bình Giữ Nhiệt Inox 316 Minimal 750ml",
      category: "Gia dụng tiện ích",
      price: 249000,
      compareAtPrice: 350000,
      description:
        "Bình giữ nhiệt lõi inox 316 cao cấp an toàn sức khỏe, giữ lạnh đến 24h và giữ nóng 12h. Thiết kế nắp bật 1 tay, ống hút silicone kèm quai xách tiện mang đi làm, tập gym.",
      usp: [
        "Inox 316 chống gỉ sét, không ám mùi cà phê/trà",
        "Giữ đá cả ngày 24h, không đổ mồ hôi vỏ bình",
        "Tặng kèm 2 ống hút + cọ rửa + sticker trang trí",
        "Bảo hành 1 đổi 1 trong 30 ngày nếu đọng sương",
      ],
      faq: [
        {
          q: "Có mấy màu?",
          a: "Hiện shop có 4 màu: Trắng Kem, Đen Nhám, Xanh Matcha và Hồng Pastel.",
        },
        {
          q: "Phí ship bao nhiêu?",
          a: "Phí ship đồng giá 25k toàn quốc, mua từ 2 bình (hoặc đơn từ 300k) được FREESHIP ạ.",
        },
        {
          q: "Bao lâu nhận được hàng?",
          a: "Nội thành HN/HCM giao 1-2 ngày, các tỉnh khác 2-4 ngày, được kiểm hàng trước khi thanh toán.",
        },
      ],
      shippingPolicy:
        "Ship đồng giá 25k toàn quốc, Freeship đơn từ 300k. Nhận hàng kiểm tra thoải mái rồi mới thanh toán.",
      affiliateUrl: "",
      stockQty: 120,
      isActive: true,
    },
    {
      workspaceId,
      name: "Áo Polo Nam Vải CoolMax Thoáng Khí",
      category: "Thời trang",
      price: 289000,
      compareAtPrice: 420000,
      description:
        "Áo polo dệt mắt chim công nghệ CoolMax thấm hút mồ hôi nhanh gấp 2 lần cotton thường, không nhăn sau khi giặt máy, đứng form lịch sự đi làm lẫn đi chơi.",
      usp: [
        "Vải CoolMax mát lạnh, mặc cả ngày không bí nóng",
        "Bo cổ dệt dày dặn, không bai nhão sau 50 lần giặt",
        "Đủ size từ M đến 3XL (50kg - 95kg)",
      ],
      faq: [
        {
          q: "Chọn size như thế nào?",
          a: "Size M (50-60kg), L (60-70kg), XL (70-80kg), 2XL (80-88kg), 3XL (88-95kg). Anh cho em xin chiều cao cân nặng em tư vấn chuẩn form nhé!",
        },
        {
          q: "Không vừa có đổi size được không?",
          a: "Shop hỗ trợ đổi size tận nhà trong 7 ngày hoàn toàn dễ dàng ạ.",
        },
      ],
      shippingPolicy:
        "Freeship khi mua từ 2 áo (combo 2 áo chỉ 549k). Giao hàng 2-3 ngày toàn quốc.",
      affiliateUrl: "",
      stockQty: 85,
      isActive: true,
    },
  ];
}

export function createInitialSandboxDatabase(): SandboxDatabase {
  const now = new Date().toISOString();

  const products: Product[] = createSampleProducts().map((p, idx) => ({
    ...p,
    id: `prod-sample-${idx + 1}`,
    createdAt: now,
  }));

  const channels: ChannelConnection[] = [
    {
      id: "chan-facebook",
      workspaceId: DEFAULT_WORKSPACE_ID,
      platform: "facebook",
      mode: "sandbox",
      accountName: "FB Page Test (Sandbox)",
      credentials: {
        pageId: process.env.FACEBOOK_PAGE_ID || "",
        accessToken: process.env.FACEBOOK_PAGE_ACCESS_TOKEN || "",
        adAccountId: process.env.FACEBOOK_AD_ACCOUNT_ID || "",
        verifyToken:
          process.env.FACEBOOK_WEBHOOK_VERIFY_TOKEN || "automkt_verify_token",
      },
      isActive: true,
      updatedAt: now,
    },
  ];

  const adCampaigns: AdCampaign[] = [
    {
      id: "camp-fb-1",
      workspaceId: DEFAULT_WORKSPACE_ID,
      platform: "facebook",
      externalCampaignId: "fb_camp_1001",
      name: "[FB Mess] Bình Giữ Nhiệt 316 - Test Video Review",
      status: "active",
      dailyBudget: 500000,
      spend: 185000,
      impressions: 9400,
      clicks: 112,
      leads: 0,
      updatedAt: now,
    },
    {
      id: "camp-fb-2",
      workspaceId: DEFAULT_WORKSPACE_ID,
      platform: "facebook",
      externalCampaignId: "fb_camp_1002",
      name: "[FB Mess] Áo Polo CoolMax - Combo 2 Áo",
      status: "active",
      dailyBudget: 500000,
      spend: 240000,
      impressions: 14200,
      clicks: 320,
      leads: 18,
      updatedAt: now,
    },
  ];

  const adRules: AdRule[] = [
    {
      id: "rule-fb-1",
      workspaceId: DEFAULT_WORKSPACE_ID,
      platform: "facebook",
      name: "Cắt lỗ: Chi > 150k mà 0 tin nhắn → Tắt Campaign",
      metric: "spend",
      operator: ">",
      threshold: 150000,
      requireZeroLeads: true,
      action: "pause_campaign",
      isActive: true,
      createdAt: now,
    },
    {
      id: "rule-fb-2",
      workspaceId: DEFAULT_WORKSPACE_ID,
      platform: "facebook",
      name: "Scale thắng: Giá Mess (CPL) < 20k → Tăng ngân sách 20%",
      metric: "cpl",
      operator: "<",
      threshold: 20000,
      requireZeroLeads: false,
      action: "increase_budget_20",
      isActive: true,
      createdAt: now,
    },
  ];

  return {
    workspace: {
      id: DEFAULT_WORKSPACE_ID,
      name: "Marketall Workspace",
      aiProvider: "auto",
      telegramChatId: "",
    },
    products,
    channels,
    contents: [],
    conversations: [
      {
        id: "conv-fb-demo-1",
        workspaceId: DEFAULT_WORKSPACE_ID,
        platform: "facebook",
        externalUserId: "fb_sim_user_01",
        customerName: "Minh Anh (FB Simulator)",
        aiEnabled: true,
        status: "open",
        createdAt: now,
        updatedAt: now,
      },
    ],
    messages: [
      {
        id: "msg-welcome-1",
        conversationId: "conv-fb-demo-1",
        sender: "ai",
        content:
          "Xin chào! Đây là phiên giả lập Facebook Messenger. Bạn có thể đóng vai khách hàng hỏi giá, hỏi ship, hoặc nhắn SĐT + địa chỉ để test AI tự động tư vấn và lên đơn nháp nhé!",
        metadata: { provider: "system" },
        createdAt: now,
      },
    ],
    orders: [],
    adCampaigns,
    adRules,
    adRuleLogs: [],
  };
}
