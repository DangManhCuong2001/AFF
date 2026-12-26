export type PlatformId = "facebook" | "threads" | "tiktok" | "shopee";

export type ChannelMode = "sandbox" | "live";

export type AIProviderType = "auto" | "gemini" | "openai" | "mock";

export interface ProductFAQ {
  q: string;
  a: string;
}

export type ProductSource =
  | "tiktokshop"
  | "shopee"
  | "facebook"
  | "website"
  | "manual";

export interface Product {
  id: string;
  workspaceId: string;
  name: string;
  category: string;
  source?: ProductSource;
  price: number;
  compareAtPrice?: number | null;
  description: string;
  usp: string[];
  faq: ProductFAQ[];
  shippingPolicy: string;
  productUrl?: string | null;
  images?: string[];
  affiliateUrl?: string | null;
  stockQty: number;
  isActive: boolean;
  createdAt: string;
}

export interface FacebookGroup {
  id: string;
  name: string;
  url: string;
  category?: string;
  privacy?: "public" | "private";
}

export interface FacebookPageAccount {
  pageId: string;
  name: string;
  accessToken: string;
  addedAt?: string;
}

export interface ChannelConnection {
  id: string;
  workspaceId: string;
  platform: PlatformId;
  mode: ChannelMode;
  accountName: string;
  credentials: {
    pageId?: string;
    accessToken?: string;
    adAccountId?: string;
    verifyToken?: string;
    groups?: FacebookGroup[];
    pages?: FacebookPageAccount[];
  };
  isActive: boolean;
  updatedAt: string;
}

export type ContentStatus =
  | "draft"
  | "approved"
  | "scheduled"
  | "published"
  | "failed";

export type ContentFormat =
  | "fb_sales_post"
  | "fb_storytelling"
  | "fb_seeding"
  | "threads_hook"
  | "threads_story"
  | "tiktok_script"
  | "tiktok_caption"
  | "shopee_listing"
  | "shopee_feed";

export interface PlatformPublishRecord {
  platform: PlatformId;
  pageId?: string;
  pageName?: string;
  groupId?: string;
  groupName?: string;
  externalPostId?: string;
  publishedAt: string;
  log: string;
}

export interface VideoAffiliateLink {
  id: string;
  platform: "tiktokshop" | "shopee" | "other";
  label?: string;
  url: string;
}

export interface ContentItem {
  id: string;
  workspaceId: string;
  productId?: string | null;
  platform: PlatformId;
  format: ContentFormat;
  mediaType?: "text" | "video";
  videoUrl?: string | null;
  thumbnailUrl?: string | null;
  durationSec?: number | null;
  publishedPlatforms?: PlatformPublishRecord[];
  affiliateLinks?: VideoAffiliateLink[];
  title: string;
  body: string;
  hashtags: string[];
  cta: string;
  status: ContentStatus;
  scheduledAt?: string | null;
  publishedAt?: string | null;
  externalPostId?: string | null;
  publishLog?: string | null;
  createdAt: string;
}

export interface Conversation {
  id: string;
  workspaceId: string;
  platform: PlatformId;
  externalUserId: string;
  customerName: string;
  aiEnabled: boolean;
  status: "open" | "ordered" | "closed";
  updatedAt: string;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  sender: "customer" | "ai" | "human";
  content: string;
  metadata?: {
    provider?: string;
    intent?: string;
    extractedOrder?: {
      phone?: string;
      address?: string;
      productName?: string;
      qty?: number;
    };
  };
  createdAt: string;
}

export interface OrderItem {
  productId?: string;
  productName: string;
  qty: number;
  unitPrice: number;
}

export interface Order {
  id: string;
  workspaceId: string;
  conversationId?: string | null;
  platform: PlatformId;
  customerName: string;
  phone: string;
  address: string;
  items: OrderItem[];
  totalAmount: number;
  status: "draft" | "confirmed" | "cancelled";
  note?: string | null;
  createdAt: string;
}

export interface AdCampaign {
  id: string;
  workspaceId: string;
  platform: PlatformId;
  externalCampaignId?: string | null;
  name: string;
  status: "active" | "paused";
  dailyBudget: number;
  spend: number;
  impressions: number;
  clicks: number;
  leads: number;
  updatedAt: string;
}

export type AdRuleMetric = "spend" | "cpl" | "ctr";
export type AdRuleOperator = ">" | "<" | ">=" | "<=";
export type AdRuleAction =
  | "pause_campaign"
  | "increase_budget_20"
  | "alert_only";

export interface AdRule {
  id: string;
  workspaceId: string;
  platform: PlatformId;
  name: string;
  metric: AdRuleMetric;
  operator: AdRuleOperator;
  threshold: number;
  requireZeroLeads: boolean;
  action: AdRuleAction;
  isActive: boolean;
  createdAt: string;
}

export interface AdRuleLog {
  id: string;
  workspaceId: string;
  ruleId?: string | null;
  campaignId?: string | null;
  ruleName: string;
  campaignName: string;
  actionTaken: string;
  message: string;
  createdAt: string;
}

export interface WorkspaceSettings {
  id: string;
  name: string;
  aiProvider: AIProviderType;
  telegramChatId?: string | null;
}

export interface SandboxDatabase {
  workspace: WorkspaceSettings;
  products: Product[];
  channels: ChannelConnection[];
  contents: ContentItem[];
  conversations: Conversation[];
  messages: ChatMessage[];
  orders: Order[];
  adCampaigns: AdCampaign[];
  adRules: AdRule[];
  adRuleLogs: AdRuleLog[];
}
