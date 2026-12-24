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

const GRAPH_VERSION = "v21.0";

export class FacebookAdapter implements ChannelAdapter {
  readonly platform = "facebook" as const;
  readonly displayName = "Facebook (Page, Messenger & Ads)";
  readonly supportedFeatures = {
    contentPublish: true,
    chatbotWebhook: true,
    adsAutomation: true,
  };

  async publishContent(
    item: ContentItem & { imageUrls?: string[] },
    connection: ChannelConnection,
  ): Promise<PublishResult> {
    const fullMessage = [
      item.title,
      "",
      item.body,
      item.cta ? `\n👉 ${item.cta}` : "",
      item.hashtags.length ? `\n${item.hashtags.join(" ")}` : "",
    ]
      .filter((line) => line !== undefined)
      .join("\n")
      .trim();

    // Live Meta Graph API /{pageId}/photos or /{pageId}/feed
    const pageId =
      connection.credentials.pageId || process.env.FACEBOOK_PAGE_ID;
    const accessToken =
      connection.credentials.accessToken ||
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN;

    if (!pageId || !accessToken) {
      return {
        ok: false,
        log: "Chưa kết nối Facebook Page. Hãy vào mục Kết nối kênh (/connections) dán Page Access Token và bấm Kiểm tra kết nối.",
      };
    }

    try {
      const candidateUrls = Array.from(
        new Set(
          [
            ...(Array.isArray(item.imageUrls) ? item.imageUrls : []),
            ...(item.thumbnailUrl ? [item.thumbnailUrl] : []),
          ].filter((u): u is string => Boolean(u && /^https?:\/\//i.test(u)))
        )
      ).slice(0, 4);

      // Download images server-side so Facebook never blocks external TikTok CDN URLs
      const downloadedBlobs: Blob[] = [];
      for (const imgUrl of candidateUrls) {
        const imgRes = await fetch(imgUrl, {
          headers: { "User-Agent": "Mozilla/5.0" },
          signal: AbortSignal.timeout(12_000),
        }).catch(() => null);
        if (imgRes && imgRes.ok) {
          const blob = await imgRes.blob();
          if (blob.size > 500) downloadedBlobs.push(blob);
        }
      }

      let res: Response;
      let photoCount = 0;

      if (downloadedBlobs.length >= 2) {
        // Multi-photo Facebook Page post: upload each with published=false, then attach to /{pageId}/feed
        const mediaIds: string[] = [];
        for (let i = 0; i < downloadedBlobs.length; i++) {
          const fd = new FormData();
          fd.append("source", downloadedBlobs[i], `product-${i + 1}.jpg`);
          fd.append("published", "false");
          fd.append("access_token", accessToken);
          const upRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/photos`,
            { method: "POST", body: fd }
          );
          const upData = await upRes.json().catch(() => ({}));
          if (upRes.ok && upData.id) {
            mediaIds.push(String(upData.id));
          }
        }

        if (mediaIds.length > 0) {
          photoCount = mediaIds.length;
          res = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/feed`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                message: fullMessage,
                attached_media: mediaIds.map((id) => ({ media_fbid: id })),
                access_token: accessToken,
              }),
            }
          );
        } else {
          res = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/feed`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                message: fullMessage,
                access_token: accessToken,
              }),
            }
          );
        }
      } else if (downloadedBlobs.length === 1) {
        photoCount = 1;
        const formData = new FormData();
        formData.append("source", downloadedBlobs[0], "product.jpg");
        formData.append("caption", fullMessage);
        formData.append("access_token", accessToken);

        res = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/photos`,
          {
            method: "POST",
            body: formData,
          }
        );
      } else {
        res = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/feed`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              message: fullMessage,
              access_token: accessToken,
            }),
          }
        );
      }

      const data = await res.json();
      if (!res.ok || data.error) {
        return {
          ok: false,
          log: `[LIVE ERROR] Meta Graph API: ${data.error?.message || res.statusText}`,
        };
      }
      const postId = data.post_id || data.id;
      return {
        ok: true,
        externalPostId: postId,
        log: `[LIVE] Đăng thành công (${photoCount > 0 ? `${photoCount} Ảnh + Caption` : "Bài viết"}) lên Facebook Page ${pageId} (Post ID: ${postId}).`,
      };
    } catch (err) {
      return {
        ok: false,
        log: `[LIVE ERROR] Kết nối Meta Graph API thất bại: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async publishVideo(
    item: ContentItem,
    connection: ChannelConnection,
  ): Promise<PublishResult> {
    const caption = [
      item.title,
      "",
      item.body,
      item.cta ? `\n👉 ${item.cta}` : "",
      item.hashtags.length ? `\n${item.hashtags.join(" ")}` : "",
    ]
      .join("\n")
      .trim();

    const pageId =
      connection.credentials.pageId || process.env.FACEBOOK_PAGE_ID;
    const accessToken =
      connection.credentials.accessToken ||
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN;

    if (!pageId || !accessToken) {
      return {
        ok: false,
        log: "Chưa kết nối Facebook Page. Hãy vào mục Kết nối kênh (/connections) để cấu hình.",
      };
    }
    if (!item.videoUrl) {
      return {
        ok: false,
        log: "Video này chưa có file MP4 trên Storage. Hãy Render Video trong Studio trước khi đăng.",
      };
    }

    try {
      const res = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/videos`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            file_url: item.videoUrl,
            description: caption,
            access_token: accessToken,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || data.error) {
        return {
          ok: false,
          log: `[LIVE ERROR] Meta Video API: ${data.error?.message || res.statusText}`,
        };
      }
      return {
        ok: true,
        externalPostId: data.id,
        log: `[LIVE] Đã đăng Video lên Facebook Page ${pageId} (Video ID: ${data.id}).`,
      };
    } catch (err) {
      return {
        ok: false,
        log: `[LIVE ERROR] Meta Video API lỗi: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async sendMessage(
    recipientId: string,
    text: string,
    connection: ChannelConnection,
  ): Promise<SendMessageResult> {
    if (connection.mode !== "live") {
      return {
        ok: true,
        externalMessageId: `fb_sandbox_msg_${Date.now()}`,
        log: `[SANDBOX] Đã gửi tin nhắn Messenger tới ${recipientId}.`,
      };
    }

    const accessToken =
      connection.credentials.accessToken ||
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
    if (!accessToken) {
      return {
        ok: false,
        log: "[LIVE ERROR] Thiếu Facebook Page Access Token.",
      };
    }

    try {
      const res = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/me/messages?access_token=${encodeURIComponent(accessToken)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            recipient: { id: recipientId },
            message: { text },
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || data.error) {
        return {
          ok: false,
          log: `[LIVE ERROR] Messenger Send API: ${data.error?.message || res.statusText}`,
        };
      }
      return {
        ok: true,
        externalMessageId: data.message_id,
        log: `[LIVE] Đã gửi Messenger reply (Message ID: ${data.message_id}).`,
      };
    } catch (err) {
      return {
        ok: false,
        log: `[LIVE ERROR] Messenger API lỗi: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async pauseCampaign(
    campaign: AdCampaign,
    connection: ChannelConnection,
  ): Promise<AdActionResult> {
    if (connection.mode !== "live" || !campaign.externalCampaignId) {
      return {
        ok: true,
        log: `[SANDBOX] Đã tạm dừng chiến dịch Facebook Ads "${campaign.name}".`,
      };
    }

    const accessToken =
      connection.credentials.accessToken ||
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
    if (!accessToken) {
      return {
        ok: false,
        log: "[LIVE ERROR] Thiếu Access Token cho Meta Ads.",
      };
    }

    try {
      const res = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${campaign.externalCampaignId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            status: "PAUSED",
            access_token: accessToken,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || data.error) {
        return {
          ok: false,
          log: `[LIVE ERROR] Meta Marketing API: ${data.error?.message || res.statusText}`,
        };
      }
      return {
        ok: true,
        log: `[LIVE] Đã gửi lệnh PAUSED tới Meta Ads campaign ${campaign.externalCampaignId}.`,
      };
    } catch (err) {
      return {
        ok: false,
        log: `[LIVE ERROR] Meta Marketing API lỗi: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  async updateCampaignBudget(
    campaign: AdCampaign,
    newDailyBudget: number,
    connection: ChannelConnection,
  ): Promise<AdActionResult> {
    if (connection.mode !== "live" || !campaign.externalCampaignId) {
      return {
        ok: true,
        log: `[SANDBOX] Đã cập nhật ngân sách "${campaign.name}" lên ${newDailyBudget.toLocaleString("vi-VN")}đ/ngày.`,
      };
    }

    const accessToken =
      connection.credentials.accessToken ||
      process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
    if (!accessToken) {
      return {
        ok: false,
        log: "[LIVE ERROR] Thiếu Access Token cho Meta Ads.",
      };
    }

    try {
      const res = await fetch(
        `https://graph.facebook.com/${GRAPH_VERSION}/${campaign.externalCampaignId}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            daily_budget: newDailyBudget,
            access_token: accessToken,
          }),
        },
      );
      const data = await res.json();
      if (!res.ok || data.error) {
        return {
          ok: false,
          log: `[LIVE ERROR] Meta Marketing API: ${data.error?.message || res.statusText}`,
        };
      }
      return {
        ok: true,
        log: `[LIVE] Đã tăng daily_budget Meta Ads ${campaign.externalCampaignId} lên ${newDailyBudget.toLocaleString("vi-VN")}đ.`,
      };
    } catch (err) {
      return {
        ok: false,
        log: `[LIVE ERROR] Meta Marketing API lỗi: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }
}
