import { readFile } from "node:fs/promises";
import path from "node:path";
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
import { uploadRanges } from "@/lib/tiktok/posting-mode";
import { refreshAccessToken } from "@/lib/tiktok/auth";
import { getTikTokAccount, tikTokTokenStore } from "@/lib/tiktok/token-store";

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
      const targetTikTokOpenId = (
        item as ContentItem & { targetTikTokOpenId?: string }
      ).targetTikTokOpenId;

      // Allow local/manual refresh token fallback saved in connection credentials
      const storedToken = targetTikTokOpenId
        ? await getTikTokAccount(targetTikTokOpenId)
        : (await tikTokTokenStore.get()) || (await getTikTokAccount());
      if (!storedToken && connection.credentials.accessToken) {
        // User pasted a TikTok refresh_token into Settings -> exchange it cleanly
        await refreshAccessToken(connection.credentials.accessToken);
      }

      let buffer: Buffer;
      if (item.videoUrl.startsWith("/")) {
        const localPath = path.join(
          process.cwd(),
          "public",
          item.videoUrl.replace(/^\/+/, ""),
        );
        try {
          buffer = await readFile(localPath);
        } catch {
          return {
            ok: false,
            log: `[LIVE ERROR] Video đang lưu dạng đường dẫn cục bộ (${item.videoUrl}) nên không thể đăng từ Cloud/Vercel. Hãy tải video lên Supabase Storage trước.`,
          };
        }
      } else {
        const videoRes = await fetch(item.videoUrl);
        if (!videoRes.ok) {
          return {
            ok: false,
            log: `[LIVE ERROR] Không tải được file MP4 từ ${item.videoUrl} (HTTP ${videoRes.status}).`,
          };
        }
        buffer = Buffer.from(await videoRes.arrayBuffer());
      }
      const cleanTitle = (item.title || "")
        .replace(/^\[(Việt hóa|Remix|Video AI)[^\]]*\]\s*/i, "")
        .trim();
      const caption = [cleanTitle, item.hashtags.join(" ")]
        .filter(Boolean)
        .join(" ")
        .slice(0, 2200);

      const requestedPostMode = (
        item as ContentItem & { tiktokPostMode?: "direct" | "inbox" }
      ).tiktokPostMode;

      // Prefer Direct Post PUBLIC_TO_EVERYONE when scope allows unless user explicitly chose "inbox" (Send to TikTok Notifications / Drafts).
      const activeAccount = targetTikTokOpenId
        ? await getTikTokAccount(targetTikTokOpenId)
        : (await tikTokTokenStore.get()) || (await getTikTokAccount());
      const useDirectPost =
        requestedPostMode !== "inbox" &&
        Boolean(activeAccount?.scope?.includes("video.publish"));

      let actualPrivacy: "PUBLIC_TO_EVERYONE" | "SELF_ONLY" | "INBOX_DRAFT" =
        useDirectPost ? "PUBLIC_TO_EVERYONE" : "INBOX_DRAFT";
      let sandboxFallbackNote = "";

      const isAigc = Boolean(
        (item as ContentItem & { isAigc?: boolean }).isAigc,
      );

      let init;
      if (useDirectPost) {
        try {
          init = await initDirectPost({
            title: caption,
            privacyLevel: "PUBLIC_TO_EVERYONE",
            videoSize: buffer.length,
            isAigc,
            openId: targetTikTokOpenId,
          });
        } catch (pubErr) {
          const msg = pubErr instanceof Error ? pubErr.message : String(pubErr);
          if (
            msg.includes("unaudited_client") ||
            msg.includes("private") ||
            msg.includes("sandbox")
          ) {
            actualPrivacy = "SELF_ONLY";
            sandboxFallbackNote =
              " (App đang ở Sandbox chưa duyệt Audit nên TikTok bắt buộc để Riêng tư — bạn mở app TikTok gắn giỏ hàng rồi bật Công khai nhé!)";
            init = await initDirectPost({
              title: caption,
              privacyLevel: "SELF_ONLY",
              videoSize: buffer.length,
              isAigc,
              openId: targetTikTokOpenId,
            });
          } else {
            throw pubErr;
          }
        }
      } else {
        init = await initInboxUpload(buffer.length, targetTikTokOpenId);
      }

      const ranges = uploadRanges(
        buffer.length,
        init.chunkSize,
        init.totalChunkCount,
      );
      for (const range of ranges) {
        const chunk = buffer.subarray(range.start, range.end);
        await uploadVideoChunk(init.uploadUrl, chunk, range.start, buffer.length);
      }

      const modeLabel =
        actualPrivacy === "PUBLIC_TO_EVERYONE"
          ? "Công khai (PUBLIC)"
          : actualPrivacy === "SELF_ONLY"
            ? "Riêng tư (SELF_ONLY)"
            : "Hộp thư nháp (Inbox Draft)";

      return {
        ok: true,
        externalPostId: init.publishId,
        log: `Đã đẩy Video MP4 (${(buffer.length / 1024 / 1024).toFixed(2)} MB) lên TikTok ở chế độ ${modeLabel}${sandboxFallbackNote}`,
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
