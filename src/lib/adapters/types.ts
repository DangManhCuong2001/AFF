import type {
  AdCampaign,
  ChannelConnection,
  ContentItem,
  PlatformId,
} from "@/types/domain";

export interface PublishResult {
  ok: boolean;
  externalPostId?: string;
  log: string;
}

export interface SendMessageResult {
  ok: boolean;
  externalMessageId?: string;
  log: string;
}

export interface AdActionResult {
  ok: boolean;
  log: string;
}

/**
 * Generic ChannelAdapter contract.
 * Implement this interface to add new platforms (Threads, TikTok, Shopee, Zalo)
 * without touching core Content, Chatbot, or Ads Rule modules.
 */
export interface ChannelAdapter {
  readonly platform: PlatformId;
  readonly displayName: string;
  readonly supportedFeatures: {
    contentPublish: boolean;
    chatbotWebhook: boolean;
    adsAutomation: boolean;
  };

  publishContent(
    item: ContentItem,
    connection: ChannelConnection
  ): Promise<PublishResult>;

  publishVideo(
    item: ContentItem,
    connection: ChannelConnection
  ): Promise<PublishResult>;

  sendMessage(
    recipientId: string,
    text: string,
    connection: ChannelConnection
  ): Promise<SendMessageResult>;

  pauseCampaign(
    campaign: AdCampaign,
    connection: ChannelConnection
  ): Promise<AdActionResult>;

  updateCampaignBudget(
    campaign: AdCampaign,
    newDailyBudget: number,
    connection: ChannelConnection
  ): Promise<AdActionResult>;
}
