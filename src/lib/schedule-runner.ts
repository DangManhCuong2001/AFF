import { store } from "@/lib/db/store";
import { getChannelAdapter } from "@/lib/adapters/registry";
import {
  acquireScheduledJobLock,
  getScheduleState,
  listDueScheduledJobs,
  releaseScheduledJobLock,
  updateScheduledJob,
  type ScheduledPublishJob,
} from "@/lib/schedule-store";

const globalForScheduler = globalThis as unknown as {
  __vipeeScheduleTimer?: ReturnType<typeof setInterval>;
  __vipeeScheduleRunning?: boolean;
};

export async function executeScheduledJob(
  job: ScheduledPublishJob,
  options?: { forceUnlock?: boolean },
): Promise<ScheduledPublishJob> {
  if (options?.forceUnlock) {
    await releaseScheduledJobLock(job.id);
  }
  const claimed = await acquireScheduledJobLock(job.id);
  if (!claimed) {
    // Already claimed/published by another runner (e.g. Vercel Cron vs local server)
    const latest = (await getScheduleState()).jobs.find((j) => j.id === job.id);
    return latest || job;
  }

  await updateScheduledJob(job.id, {
    status: "running",
    resultLog: "Đang tự động đăng bài theo lịch...",
  });

  try {
    const contents = await store.listContents();
    const item = contents.find((c) => c.id === job.contentId);
    if (!item) {
      return (
        (await updateScheduledJob(job.id, {
          status: "failed",
          executedAt: new Date().toISOString(),
          resultLog: "Không tìm thấy video/bài viết trong Kho nội dung.",
        })) || job
      );
    }

    const connection = await store.getChannel(job.platform);
    if (!connection) {
      return (
        (await updateScheduledJob(job.id, {
          status: "failed",
          executedAt: new Date().toISOString(),
          resultLog: `Chưa kết nối kênh ${job.platform}.`,
        })) || job
      );
    }

    let effectiveConnection = connection;
    let selectedFbPageId: string | undefined;
    let selectedFbPageName: string | undefined;
    if (job.platform === "facebook") {
      const savedPages = Array.isArray(connection.credentials?.pages)
        ? connection.credentials.pages
        : [];
      const matchedPage = job.facebookPageId
        ? savedPages.find((p) => p.pageId === job.facebookPageId)
        : savedPages.find((p) => p.pageId === connection.credentials?.pageId);

      if (matchedPage) {
        selectedFbPageId = matchedPage.pageId;
        selectedFbPageName = matchedPage.name;
        effectiveConnection = {
          ...connection,
          accountName: matchedPage.name,
          credentials: {
            ...connection.credentials,
            pageId: matchedPage.pageId,
            accessToken: matchedPage.accessToken,
          },
        };
      } else {
        selectedFbPageId = connection.credentials?.pageId || undefined;
        selectedFbPageName = connection.accountName || undefined;
      }
    }

    let productImages: string[] = [];
    if (item.productId) {
      const products = await store.listProducts();
      const prod = products.find((p) => p.id === item.productId);
      if (prod?.images?.length) {
        productImages = Array.from(new Set(prod.images)).slice(0, 4);
      }
    }

    const enrichedItem = {
      ...item,
      thumbnailUrl: item.thumbnailUrl || productImages[0] || null,
      imageUrls: productImages,
      ...(job.platform === "tiktok" && job.tiktokPostMode
        ? { tiktokPostMode: job.tiktokPostMode }
        : {}),
      ...(job.platform === "tiktok" && job.tiktokOpenId
        ? { targetTikTokOpenId: job.tiktokOpenId }
        : {}),
    };

    const adapter = getChannelAdapter(job.platform);
    const result =
      item.mediaType === "video" || item.videoUrl
        ? await adapter.publishVideo(enrichedItem, effectiveConnection)
        : await adapter.publishContent(enrichedItem, effectiveConnection);

    const now = new Date().toISOString();
    const existingRecords = item.publishedPlatforms || [];
    const nextRecords = result.ok
      ? [
          ...existingRecords.filter((r) => {
            if (r.groupId) return true;
            if (job.platform === "facebook" && selectedFbPageId) {
              return !(
                r.platform === "facebook" &&
                (!r.pageId || r.pageId === selectedFbPageId)
              );
            }
            return r.platform !== job.platform;
          }),
          {
            platform: job.platform,
            publishedAt: now,
            externalPostId: result.externalPostId,
            ...(selectedFbPageId ? { pageId: selectedFbPageId } : {}),
            ...(selectedFbPageName ? { pageName: selectedFbPageName } : {}),
            log: result.log,
          },
        ]
      : existingRecords;

    await store.updateContent(item.id, {
      status: result.ok ? "published" : item.status,
      publishedAt: result.ok ? now : item.publishedAt,
      externalPostId: result.externalPostId ?? item.externalPostId ?? null,
      publishLog: result.log,
      publishedPlatforms: nextRecords,
    });

    const externalUrl =
      result.externalPostId && job.platform === "facebook"
        ? `https://www.facebook.com/${result.externalPostId}`
        : null;

    return (
      (await updateScheduledJob(job.id, {
        status: result.ok ? "published" : "failed",
        executedAt: now,
        resultLog: result.log,
        externalUrl,
      })) || job
    );
  } catch (err) {
    return (
      (await updateScheduledJob(job.id, {
        status: "failed",
        executedAt: new Date().toISOString(),
        resultLog:
          err instanceof Error ? err.message : "Lỗi đăng bài theo lịch.",
      })) || job
    );
  }
}

export async function runDueScheduledJobs(): Promise<{
  checked: number;
  executed: ScheduledPublishJob[];
}> {
  if (globalForScheduler.__vipeeScheduleRunning) {
    return { checked: 0, executed: [] };
  }
  globalForScheduler.__vipeeScheduleRunning = true;
  try {
    const due = await listDueScheduledJobs();
    const executed: ScheduledPublishJob[] = [];
    for (const job of due) {
      const done = await executeScheduledJob(job);
      executed.push(done);
    }
    return { checked: due.length, executed };
  } finally {
    globalForScheduler.__vipeeScheduleRunning = false;
  }
}

/**
 * Ensures the background 30s auto-publisher loop is running on the local Node server
 * so scheduled jobs fire on time (e.g. 12:00 & 19:00) even when the browser tab is closed.
 */
export function ensureScheduleWorkerStarted(): void {
  if (globalForScheduler.__vipeeScheduleTimer) return;
  globalForScheduler.__vipeeScheduleTimer = setInterval(() => {
    void runDueScheduledJobs().catch(() => {});
  }, 30_000);
}

export async function runScheduledJobById(
  id: string,
): Promise<ScheduledPublishJob | null> {
  const state = await getScheduleState();
  const job = state.jobs.find((j) => j.id === id);
  if (!job) return null;
  if (job.status === "running" || job.status === "published") return job;
  return executeScheduledJob(job, { forceUnlock: job.status === "failed" });
}
