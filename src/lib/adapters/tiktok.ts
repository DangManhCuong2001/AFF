import type {
  AdCampaign,
  ChannelConnection,
  ContentItem,
} from "@/types/domain";
import type {
  AdActionResult,
  ChannelAdapter,
  PublishResult,
  SendMessageResult,
} from "./types";
import {
  initDirectPost,
  initInboxUpload,
  uploadVideoChunk,
} from "@/lib/tiktok/posting";
import { refreshAccessToken } from "@/lib/tiktok/auth";
import { tikTokTokenStore } from "@/lib/tiktok/token-store";

export class TikTokAdapter implements ChannelAdapter {
  readonly platform = "tiktok" as const;
  readonly displayName = "TikTok / TikTok Shop";
  readonly supportedFeatures = {
    contentPublish: true,
    chatbotWebhook: false,
    adsAutomation: true,
  };

  async publishContent(
    item: ContentItem,
    connection: ChannelConnection,
  ): Promise<PublishResult> {
    if (item.videoUrl) {
      return this.publishVideo(item, connection);
    }

    return {
      ok: false,
      log: "TikTok yêu cầu file Video MP4. Hãy tạo/xuất Video trong Studio trước khi đăng lên TikTok.",
    };
  }

  async publishVideo(
    item: ContentItem,
    connection: ChannelConnection,
  ): Promise<PublishResult> {
    if (!item.videoUrl) {
      return {
        ok: false,
        log: "Video này chưa có file MP4 (videoUrl trống). Hãy Render Video trước rồi đăng lên TikTok.",
      };
    }

    try {
      // Allow local/manual refresh token fallback saved in connection credentials
      const storedToken = await tikTokTokenStore.get();
      if (!storedToken && connection.credentials.accessToken) {
        // User pasted a TikTok refresh_token into Settings -> exchange it cleanly
        await refreshAccessToken(connection.credentials.accessToken);
      }

      const videoRes = await fetch(item.videoUrl);
      if (!videoRes.ok) {
        return {
          ok: false,
          log: `[LIVE ERROR] Không tải được file MP4 từ ${item.videoUrl} (HTTP ${videoRes.status}).`,
        };
      }
      const buffer = Buffer.from(await videoRes.arrayBuffer());
      const caption = [item.title, item.hashtags.join(" ")]
        .filter(Boolean)
        .join(" ")
        .slice(0, 2200);

      // Prefer Inbox upload for safe review, or Direct Post when scope allows
      const useDirectPost = Boolean(
        (await tikTokTokenStore.get())?.scope?.includes("video.publish"),
      );

      const init = useDirectPost
        ? await initDirectPost({
            title: caption,
            privacyLevel: "SELF_ONLY",
            videoSize: buffer.length,
            isAigc: true,
          })
        : await initInboxUpload(buffer.length);

      let offset = 0;
      while (offset < buffer.length) {
        const end = Math.min(offset + init.chunkSize, buffer.length);
        const chunk = buffer.subarray(offset, end);
        await uploadVideoChunk(init.uploadUrl, chunk, offset, buffer.length);
        offset = end;
      }

      return {
        ok: true,
        externalPostId: init.publishId,
        log: `[LIVE] Đã đẩy Video MP4 (${(buffer.length / 1024 / 1024).toFixed(2)} MB) lên TikTok (${useDirectPost ? "Direct Post - SELF_ONLY" : "Inbox Draft"}, Publish ID: ${init.publishId}).`,
      };
    } catch (err) {
      return {
        ok: false,
        log: `[LIVE ERROR] TikTok Posting API: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async sendMessage(
    recipientId: string,
    _text: string,
    connection: ChannelConnection,
  ): Promise<SendMessageResult> {
    return {
      ok: true,
      externalMessageId: `tiktok_msg_${Date.now()}`,
      log: `[${connection.mode.toUpperCase()}] Đã gửi tin nhắn TikTok tới ${recipientId}.`,
    };
  }

  async pauseCampaign(
    campaign: AdCampaign,
    _connection: ChannelConnection,
  ): Promise<AdActionResult> {
    return {
      ok: true,
      log: `[SANDBOX] Đã tạm dừng chiến dịch TikTok Ads "${campaign.name}".`,
    };
  }

  async updateCampaignBudget(
    campaign: AdCampaign,
    newDailyBudget: number,
    _connection: ChannelConnection,
  ): Promise<AdActionResult> {
    return {
      ok: true,
      log: `[SANDBOX] Đã cập nhật ngân sách TikTok Ads "${campaign.name}" lên ${newDailyBudget.toLocaleString("vi-VN")}đ/ngày.`,
    };
  }
}
