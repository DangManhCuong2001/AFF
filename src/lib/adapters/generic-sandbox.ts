import type {
  AdCampaign,
  ChannelConnection,
  ContentItem,
  PlatformId,
} from "@/types/domain";
import type {
  AdActionResult,
  ChannelAdapter,
  PublishResult,
  SendMessageResult,
} from "./types";

/**
 * Extensible Sandbox-first adapter for Threads, TikTok, and Shopee.
 * Ready to swap in live API calls (Threads Publishing API, TikTok Content Posting API, Shopee Open Platform)
 * without changing any UI or core business logic.
 */
export class GenericPlatformAdapter implements ChannelAdapter {
  readonly platform: PlatformId;
  readonly displayName: string;
  readonly supportedFeatures: {
    contentPublish: boolean;
    chatbotWebhook: boolean;
    adsAutomation: boolean;
  };
  private readonly liveApiHint: string;

  constructor(config: {
    platform: PlatformId;
    displayName: string;
    liveApiHint: string;
    adsAutomation?: boolean;
  }) {
    this.platform = config.platform;
    this.displayName = config.displayName;
    this.liveApiHint = config.liveApiHint;
    this.supportedFeatures = {
      contentPublish: true,
      chatbotWebhook: true,
      adsAutomation: config.adsAutomation ?? false,
    };
  }

  async publishContent(
    _item: ContentItem,
    _connection: ChannelConnection
  ): Promise<PublishResult> {
    return {
      ok: false,
      log: `Kênh ${this.displayName} chưa cấu hình kết nối Live API (${this.liveApiHint}). Hãy kết nối tại mục Kết nối kênh (/connections).`,
    };
  }

  async publishVideo(
    _item: ContentItem,
    _connection: ChannelConnection
  ): Promise<PublishResult> {
    return {
      ok: false,
      log: `Kênh ${this.displayName} chưa cấu hình Live Video API (${this.liveApiHint}).`,
    };
  }

  async sendMessage(
    recipientId: string,
    _text: string,
    connection: ChannelConnection
  ): Promise<SendMessageResult> {
    return {
      ok: true,
      externalMessageId: `${this.platform}_msg_${Date.now()}`,
      log: `[${connection.mode.toUpperCase()}] Đã gửi tin nhắn ${this.displayName} tới ${recipientId}.`,
    };
  }

  async pauseCampaign(
    campaign: AdCampaign,
    _connection: ChannelConnection
  ): Promise<AdActionResult> {
    return {
      ok: true,
      log: `[SANDBOX] Đã tạm dừng chiến dịch ${this.displayName} "${campaign.name}".`,
    };
  }

  async updateCampaignBudget(
    campaign: AdCampaign,
    newDailyBudget: number,
    _connection: ChannelConnection
  ): Promise<AdActionResult> {
    return {
      ok: true,
      log: `[SANDBOX] Đã cập nhật ngân sách ${this.displayName} "${campaign.name}" lên ${newDailyBudget.toLocaleString("vi-VN")}đ/ngày.`,
    };
  }
}
