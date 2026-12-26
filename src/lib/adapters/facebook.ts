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
    const allAffLinks = Array.isArray(item.affiliateLinks)
      ? item.affiliateLinks.filter((l) => l && typeof l.url === "string" && l.url.trim())
      : [];
    const shopeeLinks = allAffLinks.filter(
      (l) =>
        l.platform === "shopee" ||
        /shopee\.|shp\.ee|s\.shopee/i.test(l.url),
    );
    const commentLinks =
      shopeeLinks.length > 0
        ? shopeeLinks
        : allAffLinks.filter((l) => l.platform !== "tiktokshop");

    // Keep Facebook Reels caption ultra-short (2-3 lines max, no "...Xem thêm" cut-off)
    const cleanTitle = String(item.title || "")
      .replace(/\s*\((?:Lina|Test|Vids|Flow)[^)]*\)/gi, "")
      .replace(/\s*·\s*\d+s\b[^)]*/gi, "")
      .replace(/https?:\/\/\S+/gi, "")
      .trim();
    const rawBody = String(item.body || "")
      .replace(/https?:\/\/\S+/gi, "")
      .trim();
    const isInternalTechBody = /^(?:Lina\s*v\d|Full HD|OOTD\s*\d+s)/i.test(rawBody);
    const headline =
      cleanTitle || (!isInternalTechBody ? rawBody.split(/\r?\n/)[0].trim() : "Lên đồ xinh mỗi ngày 🎀");

    // Never post #tiktokshop or #tiktok hashtags on Facebook Reels; keep max 3 short hashtags
    const fbHashtags = (Array.isArray(item.hashtags) ? item.hashtags : [])
      .map((h) => String(h || "").trim())
      .filter((h) => h && !/^#?tiktok/i.test(h))
      .slice(0, 3);
    const finalHashtags =
      fbHashtags.length > 0
        ? fbHashtags
        : ["#ChiMacGi", "#OOTD", "#thoitrangnu"];

    const caption = [
      headline,
      commentLinks.length > 0
        ? "Link đồ ở bình luận nhé 👇"
        : item.cta
          ? item.cta
          : "",
      finalHashtags.join(" "),
    ]
      .filter(Boolean)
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
      let publishedVideoId: string | null = null;
      let usedReelsApi = false;
      let reelsFallbackReason = "";

      // 1. Prefer official Meta Page Reels API (/{pageId}/video_reels) for crisp 9:16 HD Reels encoding & reach
      try {
        const startRes = await fetch(
          `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/video_reels`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              upload_phase: "start",
              access_token: accessToken,
            }),
          },
        );
        const startData = await startRes.json().catch(() => ({}));
        if (startRes.ok && startData.video_id && startData.upload_url) {
          const videoId = String(startData.video_id);
          const uploadUrl = String(startData.upload_url);

          // Upload directly via rupload hosted file_url first (preserves original MP4 bitrate without serverless timeout)
          let upRes = await fetch(uploadUrl, {
            method: "POST",
            headers: {
              Authorization: `OAuth ${accessToken}`,
              file_url: item.videoUrl,
            },
          });
          let upData = await upRes.json().catch(() => ({}));

          // Fallback to direct binary buffer upload if hosted file_url fails
          if (!upRes.ok || upData.error) {
            const mediaRes = await fetch(item.videoUrl);
            if (mediaRes.ok) {
              const videoBuf = Buffer.from(await mediaRes.arrayBuffer());
              upRes = await fetch(uploadUrl, {
                method: "POST",
                headers: {
                  Authorization: `OAuth ${accessToken}`,
                  offset: "0",
                  file_size: String(videoBuf.byteLength),
                  "Content-Type": "application/octet-stream",
                },
                body: videoBuf,
              });
              upData = await upRes.json().catch(() => ({}));
            }
          }

          if (upRes.ok && !upData.error) {
            const finishUrl = new URL(
              `https://graph.facebook.com/${GRAPH_VERSION}/${pageId}/video_reels`,
            );
            finishUrl.searchParams.set("upload_phase", "finish");
            finishUrl.searchParams.set("video_id", videoId);
            finishUrl.searchParams.set("video_state", "PUBLISHED");
            finishUrl.searchParams.set("description", caption);
            finishUrl.searchParams.set("access_token", accessToken);

            const finishRes = await fetch(finishUrl.toString(), {
              method: "POST",
            });
            const finishData = await finishRes.json().catch(() => ({}));
            if (finishRes.ok && finishData.success && !finishData.error) {
              publishedVideoId = videoId;
              usedReelsApi = true;
            } else {
              reelsFallbackReason =
                finishData.error?.message || `Reels finish HTTP ${finishRes.status}`;
            }
          } else {
            reelsFallbackReason =
              upData.error?.message || `Reels upload HTTP ${upRes.status}`;
          }
        } else {
          reelsFallbackReason =
            startData.error?.message || `Reels start HTTP ${startRes.status}`;
        }
      } catch (reelsErr) {
        reelsFallbackReason =
          reelsErr instanceof Error ? reelsErr.message : String(reelsErr);
      }

      // 2. Fallback to standard /{pageId}/videos if Reels API is unavailable for this token/page
      if (!publishedVideoId) {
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
            log: `[LIVE ERROR] Meta Video API: ${data.error?.message || res.statusText}${reelsFallbackReason ? ` (Reels: ${reelsFallbackReason})` : ""}`,
          };
        }
        publishedVideoId = String(data.id);
      }

      let commentNote = "";
      if (commentLinks.length > 0 && publishedVideoId) {
        try {
          // Brief pause so Facebook finishes indexing the newly created Reel/Video before commenting
          await new Promise((r) => setTimeout(r, usedReelsApi ? 4000 : 2500));
          const lines = commentLinks.map((l) =>
            l.label ? `👉 ${l.label}: ${l.url.trim()}` : `👉 ${l.url.trim()}`,
          );
          const commentMessage = `🛒 Link săn sale Shopee cho mấy bà nè:\n${lines.join("\n")}`;
          const cRes = await fetch(
            `https://graph.facebook.com/${GRAPH_VERSION}/${encodeURIComponent(publishedVideoId)}/comments`,
            {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                message: commentMessage,
                access_token: accessToken,
              }),
            },
          );
          const cData = await cRes.json().catch(() => ({}));
          if (cRes.ok && cData.id) {
            commentNote = ` · Đã tự động bình luận ${commentLinks.length} link Shopee!`;
          } else {
            commentNote = ` · Lưu ý: chưa tự bình luận được (${cData.error?.message || cRes.status}), bạn bình luận tay link Shopee nhé.`;
          }
        } catch {
          commentNote = " · Lưu ý: chưa tự bình luận được link Shopee, bạn dán tay dưới video nhé.";
        }
      }

      return {
        ok: true,
        externalPostId: publishedVideoId,
        log: `[LIVE] Đã đăng ${usedReelsApi ? "Reels HD" : "Video"} lên Facebook Page ${pageId} (ID: ${publishedVideoId})${commentNote}`,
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
