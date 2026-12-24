const LIVE_API_BASE = "https://www.vipee.io.vn";
const LOCAL_API_BASE = "http://localhost:3000";
const POLL_ALARM = "marketall-fb-group-poll";

let activeJobId = null;

async function resolveActiveApiBase() {
  const { apiBase } = await chrome.storage.local.get({ apiBase: "auto" });
  if (apiBase && apiBase !== "auto") {
    return { base: apiBase.replace(/\/+$/, ""), preFetched: null };
  }
  // Auto mode: prefer Local if running, otherwise automatically use Live vipee.io.vn!
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 1500);
    const r = await fetch(`${LOCAL_API_BASE}/api/groups/queue?for=extension`, {
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(t);
    if (r.ok) return { base: LOCAL_API_BASE, preFetched: await r.json() };
  } catch {
    // local server is off -> seamlessly use Live vipee.io.vn
  }
  return { base: LIVE_API_BASE, preFetched: null };
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function fetchImageAsDataUrl(apiBase, rawUrl) {
  try {
    const proxyUrl = `${apiBase}/api/assets/proxy-image?url=${encodeURIComponent(rawUrl)}`;
    const res = await fetch(proxyUrl);
    if (!res.ok) return null;
    const mime = (res.headers.get("content-type") || "image/jpeg").split(
      ";",
    )[0];
    const buf = await res.arrayBuffer();
    if (buf.byteLength < 200 || buf.byteLength > 8 * 1024 * 1024) return null;
    return `data:${mime};base64,${arrayBufferToBase64(buf)}`;
  } catch {
    return null;
  }
}

async function reportJob(apiBase, jobId, status, detail, postUrl) {
  try {
    await fetch(`${apiBase}/api/groups/queue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "report",
        jobId,
        status,
        detail,
        ...(postUrl ? { postUrl } : {}),
      }),
    });
  } catch {
    // ignore network failure
  }
}

async function executeDiscoveryTask(apiBase, discoveryTask) {
  activeJobId = discoveryTask.id;
  let tab = null;
  try {
    tab = await chrome.tabs.create({
      url: discoveryTask.targetUrl,
      active: false,
    });
    await waitForTabComplete(tab.id, 22000);
    await new Promise((r) => setTimeout(r, 2500));

    const result = await sendToTabWithRetry(tab.id, {
      type: "MARKETALL_FB_DISCOVER_GROUPS",
      task: discoveryTask,
    });

    await fetch(`${apiBase}/api/groups/queue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "report_discovery",
        taskId: discoveryTask.id,
        groups: Array.isArray(result?.groups) ? result.groups : [],
        detail: result?.detail || "",
      }),
    });
  } catch (err) {
    await fetch(`${apiBase}/api/groups/queue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "report_discovery",
        taskId: discoveryTask.id,
        groups: [],
        detail: err instanceof Error ? err.message : "Lỗi quét Group trên Facebook",
      }),
    }).catch(() => {});
  } finally {
    if (tab?.id) {
      chrome.tabs.remove(tab.id).catch(() => {});
    }
    activeJobId = null;
  }
}

async function executeMetricsSync(apiBase, syncTask) {
  activeJobId = syncTask.id;
  let tab = null;
  try {
    tab = await chrome.tabs.create({
      url: syncTask.targetUrl,
      active: false,
    });
    await waitForTabComplete(tab.id, 20000);
    await new Promise((r) => setTimeout(r, 2500));

    const result = await sendToTabWithRetry(tab.id, {
      type: "MARKETALL_FB_SYNC_METRICS",
      task: syncTask,
    });

    if (result?.found === false) {
      await fetch(`${apiBase}/api/groups/queue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "report_metrics",
          syncId: syncTask.id,
          jobId: syncTask.jobId,
        }),
      });
    } else {
      const repRes = await fetch(`${apiBase}/api/groups/queue`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "report_metrics",
          syncId: syncTask.id,
          jobId: syncTask.jobId,
          likes: typeof result?.likes === "number" ? result.likes : 0,
          comments: typeof result?.comments === "number" ? result.comments : 0,
          ...(result?.postUrl ? { postUrl: result.postUrl } : {}),
        }),
      });
      const repData = await repRes.json().catch(() => ({}));
      if (repData?.newAlert && chrome.notifications) {
        const alert = repData.newAlert;
        const notifId = `mkt-cmt-${alert.id}`;
        await chrome.storage.local.set({ [`notifUrl:${notifId}`]: alert.postUrl });
        chrome.notifications.create(notifId, {
          type: "basic",
          iconUrl:
            "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjgiIGhlaWdodD0iMTI4Ij48cmVjdCB3aWR0aD0iMTI4IiBoZWlnaHQ9IjEyOCIgcng9IjI4IiBmaWxsPSIjZWM0ODk5Ii8+PHRleHQgeD0iNjQiIHk9IjgyIiBmb250LXNpemU9IjY0IiB0ZXh0LWFuY2hvcj0ibWlkZGxlIiBmaWxsPSIjZmZmIj7wn5KsPC90ZXh0Pjwvc3ZnPg==",
          title: `💬 +${alert.delta} bình luận mới (${alert.groupName})`,
          message: `Tổng ${alert.newComments} bình luận · Bấm vào đây để mở bài trả lời ngay!`,
          priority: 2,
        });
      }
    }
  } catch {
    await fetch(`${apiBase}/api/groups/queue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "report_metrics",
        syncId: syncTask.id,
        jobId: syncTask.jobId,
      }),
    }).catch(() => {});
  } finally {
    if (tab?.id) {
      chrome.tabs.remove(tab.id).catch(() => {});
    }
    activeJobId = null;
  }
}

function waitForTabComplete(tabId, timeoutMs = 25000) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      chrome.tabs.onUpdated.removeListener(listener);
      resolve();
    }, timeoutMs);

    function listener(updatedId, info) {
      if (updatedId === tabId && info.status === "complete") {
        clearTimeout(timer);
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    }
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function sendToTabWithRetry(tabId, payload, retries = 8) {
  for (let i = 0; i < retries; i++) {
    try {
      const resp = await chrome.tabs.sendMessage(tabId, payload);
      if (resp) return resp;
    } catch {
      // content script may still be initializing; inject explicitly on attempt 2
      if (i === 2) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId },
            files: ["content.js"],
          });
        } catch {
          // ignore
        }
      }
      await new Promise((r) => setTimeout(r, 1200));
    }
  }
  return {
    ok: false,
    status: "failed",
    detail: "Không kết nối được script trên tab Facebook Group.",
  };
}

async function executeJob(apiBase, job) {
  activeJobId = job.id;
  try {
    const imageUrls = Array.isArray(job.imageUrls)
      ? job.imageUrls.slice(0, 4)
      : [];
    const imageDataUrls = (
      await Promise.all(imageUrls.map((u) => fetchImageAsDataUrl(apiBase, u)))
    ).filter(Boolean);

    const tab = await chrome.tabs.create({
      url: job.groupUrl,
      active: true,
    });

    await waitForTabComplete(tab.id, 25000);
    // Give Facebook SPA a moment to render feed composer
    await new Promise((r) => setTimeout(r, 3000));

    const result = await sendToTabWithRetry(tab.id, {
      type: "MARKETALL_FB_POST",
      job: {
        id: job.id,
        groupName: job.groupName,
        text: job.text,
        mode: job.mode,
      },
      imageDataUrls,
    });

    const finalStatus = result.status || (result.ok ? "prefilled" : "failed");
    let capturedPostUrl = result.postUrl || "";

    // If posted but permalink wasn't hydrated on the main feed yet, reload Group sorted by Newest (CHRONOLOGICAL) to grab exact /posts/{id}/ URL
    if (finalStatus === "posted" && !capturedPostUrl && tab?.id) {
      try {
        const newestUrl = `${job.groupUrl.replace(/\/+$/, "")}/?sorting_setting=CHRONOLOGICAL`;
        await chrome.tabs.update(tab.id, { url: newestUrl });
        await waitForTabComplete(tab.id, 15000);
        await new Promise((r) => setTimeout(r, 2500));
        const syncRes = await sendToTabWithRetry(tab.id, {
          type: "MARKETALL_FB_SYNC_METRICS",
          task: {
            jobId: job.id,
            snippet: job.text.replace(/\s+/g, " ").trim().slice(0, 60),
          },
        }, 4);
        if (syncRes?.postUrl) {
          capturedPostUrl = syncRes.postUrl;
        }
      } catch {
        // non-fatal
      }
    }

    await reportJob(
      apiBase,
      job.id,
      finalStatus,
      result.detail || (result.ok ? "Hoàn tất" : "Lỗi không xác định"),
      capturedPostUrl
    );

    // Automatically close the Group tab once Facebook finishes posting
    if (finalStatus === "posted" && tab?.id) {
      await new Promise((r) => setTimeout(r, 1000));
      try {
        await chrome.tabs.remove(tab.id);
      } catch {
        // tab may already be closed
      }
    }
  } catch (err) {
    await reportJob(
      apiBase,
      job.id,
      "failed",
      err instanceof Error ? err.message : "Lỗi chạy job trong Extension",
    );
  } finally {
    activeJobId = null;
  }
}

async function pollMarketall() {
  if (activeJobId) return;
  try {
    const { base: apiBase, preFetched } = await resolveActiveApiBase();
    let data = preFetched;
    if (!data) {
      const res = await fetch(`${apiBase}/api/groups/queue?for=extension`, {
        cache: "no-store",
      });
      if (!res.ok) {
        await chrome.storage.local.set({
          lastStatus: {
            connected: false,
            activeBase: apiBase,
            checkedAt: Date.now(),
            pendingCount: 0,
          },
        });
        return;
      }
      data = await res.json();
    }
    await chrome.storage.local.set({
      lastStatus: {
        connected: true,
        activeBase: apiBase,
        paused: Boolean(data.paused),
        pendingCount: data.pendingCount || 0,
        checkedAt: Date.now(),
      },
    });
    if (data.job) {
      await executeJob(apiBase, data.job);
    } else if (data.syncTask) {
      await executeMetricsSync(apiBase, data.syncTask);
    } else if (data.discoveryTask) {
      await executeDiscoveryTask(apiBase, data.discoveryTask);
    }
  } catch {
    await chrome.storage.local.set({
      lastStatus: { connected: false, checkedAt: Date.now(), pendingCount: 0 },
    });
  }
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: 0.25 });
  void pollMarketall();
});

chrome.runtime.onStartup.addListener(() => {
  chrome.alarms.create(POLL_ALARM, { periodInMinutes: 0.25 });
  void pollMarketall();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === POLL_ALARM) {
    void pollMarketall();
  }
});

chrome.notifications?.onClicked.addListener(async (notifId) => {
  const key = `notifUrl:${notifId}`;
  const stored = await chrome.storage.local.get(key);
  const url = stored[key];
  if (url) {
    chrome.tabs.create({ url, active: true });
    chrome.storage.local.remove(key);
  }
  chrome.notifications.clear(notifId);
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "POLL_NOW") {
    pollMarketall().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
