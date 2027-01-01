/* global chrome */
"use strict";
const LOCAL = "http://127.0.0.1:4317";
const byId = (id) => document.getElementById(id);
let running = false;
let activeJob = false;
let token = "";
let selectedTab = null;
let savedSignature = "";
const BLUEPRINT_KEY = "affVidsBlueprintV1";
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const show = (message) => {
  byId("status").textContent = message;
};
// Show the installed manifest version before connecting, even if Vids or the
// local bridge is unavailable. Page-script and extension versions may differ.
byId("version").textContent =
  `Extension ${chrome.runtime.getManifest().version} · Chưa kết nối tab Vids`;

async function api(path, options = {}) {
  const response = await fetch(`${LOCAL}${path}`, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${token}` },
    signal: options.signal || AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`LOCAL_HTTP_${response.status}`);
  return response;
}
const isFlowUrl = (u) =>
  typeof u === "string" &&
  (/^https:\/\/labs\.google\/.*\/flow(?:\/|\?|$)/i.test(u) ||
    /^https:\/\/flow\.google\.com\//i.test(u));
const isSupportedUrl = (u) =>
  typeof u === "string" &&
  (u.startsWith("https://docs.google.com/videos/") || isFlowUrl(u));
async function isCurrentTabFlow() {
  if (!selectedTab || !chrome.tabs?.get) return false;
  try {
    const tab = await chrome.tabs.get(selectedTab);
    return isFlowUrl(tab?.url);
  } catch {
    return false;
  }
}
async function keepFlowTabReadyQuietly(tabId) {
  if (!tabId || !chrome.tabs?.get) return;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab || tab.active) return;
    // Only activate Flow inside its own separate window — NEVER switch tabs in
    // the user's currently focused window and NEVER bring Flow's window to front.
    const focusedWin = await chrome.windows.getLastFocused().catch(() => null);
    if (focusedWin && focusedWin.id === tab.windowId) {
      return;
    }
    await chrome.tabs.update(tabId, { active: true });
  } catch {}
}
async function ensureTab() {
  if (selectedTab && chrome.tabs?.get) {
    try {
      const tab = await chrome.tabs.get(selectedTab);
      if (isSupportedUrl(tab?.url)) return selectedTab;
    } catch {}
  }
  await findTabs();
  return selectedTab;
}
async function inPage(action, job) {
  try {
    await ensureTab();
    if (!selectedTab) return { installed: false, ready: false };
    const results = await chrome.scripting.executeScript({
      target: { tabId: selectedTab },
      world: "MAIN",
      func: async (name, input) => {
        const bridge =
          window.__affVidsBridgeV4 ||
          window.__affVidsBridgeV3 ||
          window.__affVidsBridgeV2 ||
          window.__affVidsBridge;
        if (!bridge) return { installed: false, ready: false };
        if (name === "status") return bridge.status();
        if (name === "run") {
          if (bridge.status().protocolVersion !== 4)
            return {
              ok: false,
              code: "PAGE_VERSION_MISMATCH",
              uncertain: false,
            };
          return bridge.run(input);
        }
        if (name === "exportBlueprint") return bridge.exportBlueprint();
        if (name === "restoreBlueprint") return bridge.restoreBlueprint(input);
        return { ok: false, code: "UNKNOWN_ACTION" };
      },
      args: [action, job || null],
    });
    return results[0]?.result;
  } catch (error) {
    if (/No tab with id/i.test(error?.message || "")) {
      await findTabs();
      show(
        "Tab Google Vids vừa được làm mới. Vui lòng chọn lại tab và bấm Kết nối.",
      );
    }
    throw error;
  }
}
async function syncBlueprint(status) {
  const protocol = window.__affVidsProtocol;
  if (!status.hasBlueprint) {
    const stored = await chrome.storage.local.get(BLUEPRINT_KEY);
    let value;
    try {
      value = protocol.validateBlueprint(stored[BLUEPRINT_KEY]);
    } catch {
      value = protocol.validateBlueprint(window.__affVidsSeed);
    }
    await inPage("restoreBlueprint", value);
  }
  const exported = await inPage("exportBlueprint");
  if (exported) {
    const value = protocol.validateBlueprint(exported);
    const signature = JSON.stringify(value);
    if (signature !== savedSignature) {
      await chrome.storage.local.set({ [BLUEPRINT_KEY]: value });
      savedSignature = signature;
    }
  }
  return inPage("status");
}
async function performUiCheck(check) {
  if (check.action === "reload-tab") {
    if (selectedTab) await chrome.tabs.reload(selectedTab).catch(() => {});
    await api(`/ui/${check.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true }),
    });
    return;
  }
  if (check.action === "reload-extension") {
    await api(`/ui/${check.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true }),
    });
    setTimeout(() => chrome.runtime.reload(), 150);
    return;
  }
  const flow = await isCurrentTabFlow();
  if (flow) {
    await chrome.scripting.executeScript({
      target: { tabId: selectedTab },
      world: "MAIN",
      files: ["flow-ui.js"],
    });
    if (check.action === "harvest-videos") {
      // Use real hardware-trusted clicks (chrome.debugger) so Flow mounts <video> cleanly!
      const flowRun = async (act, inp) => {
        const r = await chrome.scripting.executeScript({
          target: { tabId: selectedTab },
          world: "MAIN",
          func: (a, i) => window.__affFlowUIV1.run(a, i),
          args: [act, inp || null],
        });
        return r[0]?.result || { ok: false };
      };
      const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));
      await keepFlowTabReadyQuietly(selectedTab);
      await sleepMs(400);
      let info = await flowRun("get-video-cards");
      if (info?.videosTab) {
        try {
          await trustedClick(selectedTab, info.videosTab.x, info.videosTab.y);
          await sleepMs(900);
          info = await flowRun("get-video-cards");
        } catch {}
      }
      const cards = Array.isArray(info?.cards) ? info.cards : [];
      const foundUrls = [];
      const seen = new Set();
      for (let i = 0; i < Math.min(cards.length, 3) && foundUrls.length < 2; i++) {
        try {
          await trustedClick(selectedTab, cards[i].x, cards[i].y);
          await sleepMs(2200);
          const ext = await flowRun("extract-active-video");
          const allU = [...(ext?.urls || []), ...(ext?.captured || [])];
          const picked = allU.find((u) => typeof u === "string" && u.startsWith("https://") && !seen.has(u));
          if (picked) {
            seen.add(picked);
            foundUrls.push(picked);
          }
          await flowRun("close-viewer");
          await sleepMs(700);
        } catch {}
      }
      const saved = [];
      for (let idx = 0; idx < foundUrls.length; idx++) {
        try {
          const r = await fetch(foundUrls[idx], { credentials: "include", signal: AbortSignal.timeout(60_000) });
          if (r.ok) {
            const blob = await r.blob();
            if (blob.size > 50_000) {
              const up = await api(`/harvest/${idx + 1}`, {
                method: "POST",
                headers: { "Content-Type": "video/mp4" },
                body: blob,
              });
              if (up.ok) saved.push(`clip-${idx + 1}:${blob.size}`);
            }
          }
        } catch {}
      }
      await api(`/ui/${check.id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ok: saved.length > 0,
          videoUrl: saved.join(","),
          controls: [],
          fields: [],
        }),
      });
      return;
    }
    const responses = await chrome.scripting.executeScript({
      target: { tabId: selectedTab },
      world: "MAIN",
      func: (action, input) => window.__affFlowUIV1.run(action, input),
      args: [check.action, check.input || null],
    });
    const out = responses[0]?.result || { ok: false, code: "UI_CHECK_FAILED" };
    // When harvesting existing Flow clips, download them with Chrome session cookies & upload to local bridge
    if (check.action === "harvest-videos" && out?.ok && typeof out.videoUrl === "string") {
      const urls = out.videoUrl.split("\n").map((s) => s.trim()).filter(Boolean);
      const saved = [];
      for (let idx = 0; idx < urls.length; idx++) {
        try {
          const r = await fetch(urls[idx], { credentials: "include", signal: AbortSignal.timeout(60_000) });
          if (r.ok) {
            const blob = await r.blob();
            if (blob.size > 50_000) {
              const up = await api(`/harvest/${idx + 1}`, {
                method: "POST",
                headers: { "Content-Type": "video/mp4" },
                body: blob,
              });
              if (up.ok) saved.push(`clip-${idx + 1}:${blob.size}`);
            }
          }
        } catch {}
      }
      out.videoUrl = saved.join(",");
    }
    await api(`/ui/${check.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(out),
    });
    return;
  }
  const native = check.action !== "select-animate";
  await chrome.scripting.executeScript({
    target: { tabId: selectedTab },
    world: "MAIN",
    files: [native ? "create-ui.js" : "native-ui.js"],
  });
  const responses = await chrome.scripting.executeScript({
    target: { tabId: selectedTab },
    world: "MAIN",
    func: (action, input, useNative) =>
      useNative
        ? window.__affVidsCreateUIV1.run(action, input)
        : window.__affVidsNativeUIV1.run(action),
    args: [check.action, check.input || null, native],
  });
  await api(`/ui/${check.id}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      responses[0]?.result || { ok: false, code: "UI_CHECK_FAILED" },
    ),
  });
}
async function flowPage(action, input) {
  try {
    await ensureTab();
    if (!selectedTab) return null;
    const result = await chrome.scripting.executeScript({
      target: { tabId: selectedTab },
      world: "MAIN",
      func: (action, input) =>
        action === "status"
          ? window.__affFlowUIV1?.status()
          : window.__affFlowUIV1.run(action, input),
      args: [action, input || null],
    });
    return result[0]?.result;
  } catch (error) {
    if (/No tab with id/i.test(error?.message || "")) {
      await findTabs();
      show("Tab Google Flow vừa được làm mới. Vui lòng chọn lại tab và bấm Kết nối.");
    }
    throw error;
  }
}
async function nativePage(action, input) {
  try {
    await ensureTab();
    if (!selectedTab) return null;
    const result = await chrome.scripting.executeScript({
      target: { tabId: selectedTab },
      world: "MAIN",
      func: (action, input) =>
        action === "status"
          ? window.__affVidsCreateUIV1?.status()
          : window.__affVidsCreateUIV1.run(action, input),
      args: [action, input || null],
    });
    return result[0]?.result;
  } catch (error) {
    if (/No tab with id/i.test(error?.message || "")) {
      await findTabs();
      show(
        "Tab Google Vids vừa được làm mới. Vui lòng chọn lại tab và bấm Kết nối.",
      );
    }
    throw error;
  }
}
async function findTabs() {
  const [labsTabs, flowDomainTabs, vidsTabs] = await Promise.all([
    chrome.tabs.query({ url: "https://labs.google/*" }),
    chrome.tabs.query({ url: "https://flow.google.com/*" }),
    chrome.tabs.query({ url: "https://docs.google.com/videos/*" }),
  ]);
  const flowTabs = [...labsTabs.filter((t) => isFlowUrl(t.url)), ...flowDomainTabs];
  const tabs = [...flowTabs, ...vidsTabs];
  byId("tab").replaceChildren();
  for (const tab of tabs) {
    const option = document.createElement("option");
    option.value = String(tab.id);
    const prefix = isFlowUrl(tab.url) ? "[Flow] " : "[Vids] ";
    option.textContent =
      prefix + (tab.title || (isFlowUrl(tab.url) ? `Google Flow (${tab.id})` : `Google Vids (${tab.id})`));
    byId("tab").append(option);
  }
  if (
    tabs.length &&
    (!selectedTab || !tabs.some((t) => t.id === selectedTab))
  ) {
    selectedTab = tabs[0].id;
    byId("tab").value = String(selectedTab);
  }
}
async function reportFailure(id, code, uncertain, detail) {
  await api(`/jobs/${id}/failure`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, uncertain, ...(detail ? { detail } : {}) }),
  });
}
async function trustedClick(tabId, x, y, clickCount = 1) {
  const target = { tabId };
  await chrome.debugger.attach(target, "1.3");
  try {
    await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x,
      y,
      button: "none",
    });
    for (let c = 1; c <= clickCount; c++) {
      await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
        type: "mousePressed",
        x,
        y,
        button: "left",
        clickCount: c,
      });
      await chrome.debugger.sendCommand(target, "Input.dispatchMouseEvent", {
        type: "mouseReleased",
        x,
        y,
        button: "left",
        clickCount: c,
      });
    }
  } finally {
    await chrome.debugger.detach(target).catch(() => {});
  }
}

async function perform(job) {
  activeJob = true;
  let submitted = false;
  let heartbeat;
  try {
    show(
      job.kind === "upload"
        ? "Đang kiểm tra upload ảnh. Không gọi Generate."
        : job.engine === "flow-image"
          ? "Đang ghép ảnh KOL mặc đồ trong phòng thật trên Google Flow…"
          : "Đang tải ảnh và tạo một clip trong Google Flow / Vids…",
    );
    submitted = true;
    if (["create-ui", "fashion-ingredients", "flow-image"].includes(job.engine))
      heartbeat = setInterval(() => {
        void api("/worker/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            installed: true,
            protocolVersion: 4,
            version: chrome.runtime.getManifest().version,
            nativeProtocol: 1,
            nativeReady: false,
            fashionIngredientsProtocol: 1,
            fashionIngredientsReady: false,
            ready: false,
            uploadReady: false,
            busy: true,
            uiTools: true,
          }),
        }).catch(() => {});
      }, 3000);
    // Keep Flow ready in its own window WITHOUT stealing focus or switching the user's active tab!
    await keepFlowTabReadyQuietly(selectedTab);
    const isFlow = await isCurrentTabFlow();
    let result;
    if (isFlow) {
      const flowPayload = {
        id: job.id,
        prompt: job.prompt,
        ...(job.durationSec ? { durationSec: job.durationSec } : {}),
        ...(job.engine === "flow-image" ? { flowMode: "image" } : {}),
        ...(job.engine === "fashion-ingredients" || job.engine === "flow-image"
          ? { images: job.images }
          : { image: job.image }),
        confirmGeneration: true,
      };
      const prep = await flowPage("prepare-generate", flowPayload);
      if (!prep?.ok) {
        result = prep;
      } else {
        // Dispatch a real hardware-trusted mouse click (isTrusted=true) on the Start generation arrow!
        try {
          await trustedClick(selectedTab, prep.clickX, prep.clickY);
        } catch {
          // Fallback to regular generate-create if debugger permission is unavailable
          result = await flowPage("generate-create", flowPayload);
        }
        if (!result) {
          result = await flowPage("wait-generate", { flowMode: prep.flowMode });
        }
        // When Flow renders a newly finished video as a gallery thumbnail card, synthetic
        // clicks do not mount <video>. Use a real hardware-trusted click (chrome.debugger)
        // to open the card, extract the active <video> URL, and close the viewer!
        let cardAttempts = 0;
        while (
          result?.ok &&
          result.kind === "video-card" &&
          result.needsTrustedClick &&
          result.clickX &&
          result.clickY &&
          cardAttempts < 15
        ) {
          cardAttempts++;
          const known = new Set(Array.isArray(result.knownUrls) ? result.knownUrls : []);
          let foundVideoUrl = String(result.fallbackUrl || "");
          let outW = 720;
          let outH = 1280;
          try {
            await keepFlowTabReadyQuietly(selectedTab);
            await new Promise((r) => setTimeout(r, 300));
            await trustedClick(selectedTab, result.clickX, result.clickY, 1);
            const pollEnd = Date.now() + 5500;
            let activeExt = null;
            while (Date.now() < pollEnd) {
              await new Promise((r) => setTimeout(r, 650));
              const ext = await flowPage("extract-active-video", {});
              activeExt = ext;
              const allU = [
                ...(Array.isArray(ext?.urls) ? ext.urls : []),
                ...(Array.isArray(ext?.captured) ? ext.captured : []),
              ];
              const picked = allU.find(
                (u) =>
                  typeof u === "string" &&
                  (u.startsWith("https://") || u.startsWith("blob:")) &&
                  !known.has(u),
              );
              if (picked) {
                foundVideoUrl = picked;
              }
              if (foundVideoUrl && ext?.dlBtn) break;
            }
            // Automatically click Download -> 1080p in Google Flow so every clip is Full HD 1080p!
            const fallback720Url = foundVideoUrl;
            const candidatePool = [
              ...(Array.isArray(activeExt?.urls) ? activeExt.urls : []),
              ...(Array.isArray(activeExt?.captured) ? activeExt.captured : []),
            ].filter((u) => typeof u === "string" && u.startsWith("https://"));
            if (foundVideoUrl && activeExt?.dlBtn) {
              try {
                await flowPage("prepare-1080p-capture", {});
                await trustedClick(selectedTab, activeExt.dlBtn.x, activeExt.dlBtn.y, 1);
                await new Promise((r) => setTimeout(r, 650));
                const menuExt = await flowPage("extract-active-video", {});
                if (menuExt?.opt1080) {
                  show("Đang yêu cầu Google Flow xuất bản Full HD 1080p (tự động)…");
                  await trustedClick(selectedTab, menuExt.opt1080.x, menuExt.opt1080.y, 1);
                  const cap1080 = await flowPage("wait-1080p-capture", {
                    fallbackUrl: foundVideoUrl,
                    timeoutMs: 45_000,
                  });
                  if (cap1080?.ok && cap1080.url) {
                    foundVideoUrl = cap1080.url;
                    outW = 1080;
                    outH = 1920;
                  }
                } else {
                  await flowPage("wait-1080p-capture", {
                    fallbackUrl: foundVideoUrl,
                    timeoutMs: 100,
                  });
                }
              } catch {}
            }
            await flowPage("close-viewer", {}).catch(() => {});
            await new Promise((r) => setTimeout(r, 500));
            if (foundVideoUrl) {
              const candidateUrls = [
                ...new Set(
                  [foundVideoUrl, fallback720Url, ...candidatePool].filter(
                    (u) => typeof u === "string" && u.length > 0,
                  ),
                ),
              ];
              result = {
                ok: true,
                url: foundVideoUrl,
                candidateUrls,
                width: outW,
                height: outH,
                engine: "flow-ui",
              };
              break;
            }
          } catch {}
          if (foundVideoUrl) {
            result = {
              ok: true,
              url: foundVideoUrl,
              candidateUrls: [foundVideoUrl],
              width: outW,
              height: outH,
              engine: "flow-ui",
            };
            break;
          }
          await new Promise((r) => setTimeout(r, 6000));
          result = await flowPage("wait-generate", { flowMode: prep.flowMode, resume: true });
        }
        // If Flow returned a 288x512 grid thumbnail for Step 1 Try-On image, use a real
        // hardware-trusted click (chrome.debugger) to open the lightbox and capture Full-Res!
        if (
          result?.ok &&
          result.kind === "image" &&
          result.needsTrustedClick &&
          result.clickX &&
          result.clickY
        ) {
          try {
            await keepFlowTabReadyQuietly(selectedTab);
            await new Promise((r) => setTimeout(r, 350));
            await trustedClick(selectedTab, result.clickX, result.clickY, 1);
            let full = await flowPage("extract-fullres-image", {});
            if (!full?.ok || !full.url) {
              await trustedClick(selectedTab, result.clickX, result.clickY, 2);
              full = await flowPage("extract-fullres-image", {});
            }
            if (full?.ok && full.url) {
              const merged = [
                full.url,
                ...(Array.isArray(full.candidateUrls) ? full.candidateUrls : []),
                ...(Array.isArray(result.candidateUrls) ? result.candidateUrls : []),
                result.url,
              ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i);
              result.url = full.url;
              result.candidateUrls = merged;
              result.width = full.width || 1080;
              result.height = full.height || 1920;
            }
          } catch {}
        }
      }
    } else {
      result = ["create-ui", "fashion-ingredients"].includes(job.engine)
        ? await nativePage("generate-create", {
            id: job.id,
            prompt: job.prompt,
            ...(job.durationSec ? { durationSec: job.durationSec } : {}),
            ...(job.engine === "fashion-ingredients"
              ? { images: job.images }
              : { image: job.image }),
            confirmGeneration: true,
          })
        : await inPage("run", {
            prompt: job.prompt,
            image: job.image,
            uploadOnly: job.kind === "upload",
          });
    }
    if (!result?.ok) {
      await reportFailure(
        job.id,
        result?.code || "PAGE_DISCONNECTED",
        result?.uncertain ?? true,
        result?.detail,
      );
      show(
        `Đã ghi nhận: ${result?.code || "PAGE_DISCONNECTED"}${result?.detail ? " - " + result.detail : ""}. Sẵn sàng nhận tác vụ mới.`,
      );
      if (result?.uncertain === true && !result?.detail) running = false;
      return;
    }
    if (result.uploadOnly) {
      await api(`/jobs/${job.id}/upload-verified`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      show("Upload ảnh thành công. Chưa gọi Generate và chưa tạo clip.");
      return;
    }
    if (job.engine === "flow-image" || result.kind === "image") {
      show("Đã nhận ảnh ghép từ Google Flow. Đang tải ảnh Full-Res về máy…");
      const expandCandidateUrls = (urls) => {
        const out = [];
        const add = (u) => {
          if (u && typeof u === "string" && !out.includes(u)) out.push(u);
        };
        for (const raw of urls) {
          if (!raw || typeof raw !== "string") continue;
          if (raw.startsWith("data:image/")) {
            add(raw);
            continue;
          }
          if (!raw.startsWith("https://")) continue;
          // Unwrap Next.js /_next/image?url=... proxy to get raw original image
          try {
            if (/\/_next\/image\?/i.test(raw)) {
              const p = new URL(raw);
              const inner = p.searchParams.get("url");
              if (inner && /^https:\/\//i.test(inner)) {
                if (/googleusercontent\.com/i.test(inner)) {
                  add(inner.replace(/=[^/?#]+(?=[?#]|$)/, "=s0"));
                }
                add(inner);
              }
              add(raw.replace(/([?&])w=\d+/i, "$1w=1920"));
              add(raw.replace(/([?&])w=\d+/i, "$1w=1080"));
            }
          } catch {}
          if (/googleusercontent\.com|flow\.google\.com\/asb\//i.test(raw)) {
            if (/=[^/?#]+(?=[?#]|$)/.test(raw)) {
              add(raw.replace(/=[^/?#]+(?=[?#]|$)/, "=s0"));
            } else {
              const qIdx = raw.search(/[?#]/);
              add(qIdx >= 0 ? `${raw.slice(0, qIdx)}=s0${raw.slice(qIdx)}` : `${raw}=s0`);
            }
          }
          if (/[?&](?:w|width|sz)=\d+/i.test(raw)) {
            add(raw.replace(/([?&])(w|width|sz)=\d+/gi, "$1$2=2048"));
          }
          add(raw);
        }
        return out;
      };
      const rawInputs = [
        ...(Array.isArray(result.candidateUrls) ? result.candidateUrls : []),
        String(result.url || ""),
      ].filter(Boolean);
      const candidateUrls = expandCandidateUrls(rawInputs);

      let bestBlob = null;
      let bestW = 0;
      let bestH = 0;
      const measureBlob = async (b) => {
        if (!b || b.size < 5_000) return null;
        try {
          const bmp = await createImageBitmap(b);
          const dims = { w: bmp.width, h: bmp.height };
          bmp.close();
          return dims;
        } catch {
          return null;
        }
      };
      const considerBlob = async (b) => {
        const dims = await measureBlob(b);
        if (!dims) return false;
        if (dims.w * dims.h > bestW * bestH) {
          bestBlob = b;
          bestW = dims.w;
          bestH = dims.h;
        }
        return bestW >= 640 || bestH >= 1000;
      };

      outer: for (const tryUrl of candidateUrls) {
        if (tryUrl.startsWith("data:image/")) {
          try {
            const res = await fetch(tryUrl);
            if (await considerBlob(await res.blob())) break outer;
          } catch {}
          continue;
        }
        for (const cred of ["include", "omit"]) {
          try {
            const r = await fetch(tryUrl, {
              credentials: cred,
              signal: AbortSignal.timeout(45_000),
            });
            if (!r.ok) continue;
            // If redirected to a resized googleusercontent or flow.google.com/asb URL, immediately try =s0!
            if (
              r.url &&
              /googleusercontent\.com|flow\.google\.com\/asb\//i.test(r.url) &&
              !/=s0(?=[?#]|$)/.test(r.url)
            ) {
              const s0Url = /=[^/?#]+(?=[?#]|$)/.test(r.url)
                ? r.url.replace(/=[^/?#]+(?=[?#]|$)/, "=s0")
                : `${r.url.split(/[?#]/)[0]}=s0`;
              try {
                const r0 = await fetch(s0Url, {
                  credentials: cred,
                  signal: AbortSignal.timeout(45_000),
                });
                if (r0.ok && (await considerBlob(await r0.blob()))) break outer;
              } catch {}
            }
            if (await considerBlob(await r.blob())) break outer;
            break;
          } catch {}
        }
      }

      if ((bestW < 600 && bestH < 900) && selectedTab) {
        for (const tryUrl of candidateUrls.filter((u) => u.startsWith("https://")).slice(0, 4)) {
          try {
            const tabImg = await chrome.scripting.executeScript({
              target: { tabId: selectedTab },
              world: "MAIN",
              func: async (src) => {
                try {
                  const r = await fetch(src, { credentials: "include" });
                  if (r.ok) {
                    const buf = await r.arrayBuffer();
                    const bytes = new Uint8Array(buf);
                    let bin = "";
                    for (let i = 0; i < bytes.length; i += 0x8000) {
                      bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
                    }
                    return {
                      ok: true,
                      finalUrl: r.url || src,
                      mime: r.headers.get("content-type") || "image/jpeg",
                      base64: btoa(bin),
                    };
                  }
                } catch {}
                return { ok: false };
              },
              args: [tryUrl],
            });
            const ti = tabImg[0]?.result;
            if (ti?.ok && ti.base64) {
              const bin = atob(ti.base64);
              const bytes = new Uint8Array(bin.length);
              for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
              const b = new Blob([bytes], { type: ti.mime || "image/jpeg" });
              if (await considerBlob(b)) break;
            }
          } catch {}
        }
      }

      if (!bestBlob) throw new Error("FLOW_IMAGE_DOWNLOAD_FAILED");
      if (bestW > 0 && bestW < 500 && bestH < 800) {
        let hostHint = "";
        try {
          const u0 = new URL(candidateUrls[0] || String(result.url || ""));
          hostHint = ` (${u0.hostname}${u0.pathname.slice(0, 32)})`;
        } catch {}
        await reportFailure(
          job.id,
          "FLOW_IMAGE_LOW_RES_THUMBNAIL",
          false,
          `Ảnh thử đồ lấy về chỉ có ${bestW}x${bestH}${hostHint}, đã dừng để tránh mất mặt mẫu & tốn credit.`,
        );
        return;
      }
      const contentType = /^image\/(jpeg|png|webp)/i.test(bestBlob.type)
        ? bestBlob.type
        : "image/jpeg";
      await api(`/jobs/${job.id}/result`, {
        method: "POST",
        headers: { "Content-Type": contentType },
        body: bestBlob,
        signal: AbortSignal.timeout(60_000),
      });
      show(`Đã ghép xong ảnh KOL Full-Res (${bestW}x${bestH})! Đang chuyển sang tạo video…`);
      return;
    }
    const isBlobResult = typeof result.url === "string" && result.url.startsWith("blob:");
    const url = isBlobResult ? null : new URL(result.url);
    const isAllowedGoogleHost = (host) =>
      host === window.__affVidsProtocol.RESULT_HOST ||
      host === "storage.googleapis.com" ||
      host === "labs.google" ||
      host.endsWith(".labs.google") ||
      host.endsWith(".google.com") ||
      host.endsWith(".googleusercontent.com") ||
      host.endsWith(".usercontent.goog") ||
      host.endsWith(".googlevideo.com") ||
      host.endsWith(".googleapis.com") ||
      host.endsWith(".gstatic.com") ||
      host.endsWith(".ggpht.com") ||
      host.endsWith(".gvt1.com") ||
      host.endsWith(".gvt2.com");
    if (
      !isBlobResult &&
      (url.protocol !== "https:" ||
        !isAllowedGoogleHost(url.hostname) ||
        url.username ||
        url.password ||
        url.port)
    ) {
      const msg = `URL bị từ chối: ${url.hostname}${url.pathname.slice(0, 48)}`;
      show(msg);
      await reportFailure(job.id, "INVALID_RESULT_URL", true, msg);
      return;
    }
    show("Đã nhận kết quả Google. Đang tải MP4 về máy…");
    let authuser = null;
    try {
      const tab = selectedTab ? await chrome.tabs.get(selectedTab) : null;
      const m = tab?.url?.match(/\/videos\/u\/(\d+)\//);
      if (m) authuser = m[1];
    } catch {}
    const seenHref = new Set();
    const candidates = [];
    const addCandidate = (href, credentials = "include") => {
      const key = `${credentials}:${href}`;
      if (!href || seenHref.has(key)) return;
      seenHref.add(key);
      candidates.push({ href, credentials });
    };
    if (!isBlobResult) {
      // For multi-account (/videos/u/1/...), Google usercontent hosts authenticate via /u/N/ path prefix!
      if (authuser && authuser !== "0") {
        if (url.pathname.startsWith("/u/0/")) {
          const uRep = new URL(url.href);
          uRep.pathname = uRep.pathname.replace(/^\/u\/0\//, `/u/${authuser}/`);
          addCandidate(uRep.href, "include");
        } else if (!/^\/u\/\d+\//.test(url.pathname)) {
          const uPrefix = new URL(url.href);
          uPrefix.pathname = `/u/${authuser}${url.pathname}`;
          addCandidate(uPrefix.href, "include");
          const uBoth = new URL(uPrefix.href);
          uBoth.searchParams.set("authuser", authuser);
          addCandidate(uBoth.href, "include");
        }
        const uQuery = new URL(url.href);
        uQuery.searchParams.set("authuser", authuser);
        addCandidate(uQuery.href, "include");
      }
      if (url.hostname === "storage.googleapis.com") {
        addCandidate(url.href, "omit");
        addCandidate(url.href, "include");
      } else {
        addCandidate(url.href, "include");
        addCandidate(url.href, "omit");
      }
      if (Array.isArray(result.candidateUrls)) {
        for (const extraHref of result.candidateUrls) {
          try {
            const eu = new URL(String(extraHref || ""));
            if (eu.protocol === "https:" && isAllowedGoogleHost(eu.hostname)) {
              if (eu.hostname === "storage.googleapis.com") {
                addCandidate(eu.href, "omit");
                addCandidate(eu.href, "include");
              } else {
                addCandidate(eu.href, "include");
                addCandidate(eu.href, "omit");
              }
            }
          } catch {}
        }
      }
    }

    let response = null;
    let firstErrorStatus = 0;
    const tryFetchCandidates = async (list) => {
      for (const c of list) {
        try {
          const r = await fetch(c.href, {
            credentials: c.credentials,
            signal: AbortSignal.timeout(120_000),
          });
          if (r.ok) return r;
          if (!firstErrorStatus) firstErrorStatus = r.status;
        } catch {}
      }
      return null;
    };

    response = await tryFetchCandidates(candidates);
    let videoBlob = null;
    if (!response && selectedTab) {
      // Ask the live Flow / Vids tab to fetch with its own authenticated session, cookies & Referer
      const fallbackUrls = [
        ...(typeof result.url === "string" ? [result.url] : []),
        ...(Array.isArray(result.candidateUrls) ? result.candidateUrls : []),
      ].filter((u) => typeof u === "string" && u.length > 0);
      const tabScan = await chrome.scripting.executeScript({
        target: { tabId: selectedTab },
        world: "MAIN",
        args: [fallbackUrls],
        func: async (initialUrls) => {
          const readUrls = () =>
            [...document.querySelectorAll("video, video source")]
              .flatMap((el) => [el.currentSrc, el.src])
              .filter(
                (u, i, a) =>
                  typeof u === "string" &&
                  u.length > 0 &&
                  a.indexOf(u) === i &&
                  !u.includes("gstatic.com/docs/videos/videos/likeness/"),
              );
          let urls = readUrls();
          const end = Date.now() + 5000;
          while (!urls.length && Date.now() < end) {
            await new Promise((r) => setTimeout(r, 300));
            urls = readUrls();
          }
          const toBase64 = (buf) => {
            const bytes = new Uint8Array(buf);
            let binary = "";
            for (let i = 0; i < bytes.length; i += 0x8000) {
              binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
            }
            return btoa(binary);
          };
          // Try fetching directly inside the authenticated tab (blob: first, then https: with cookies/Referer)
          const tryUrls = [...new Set([...urls, ...(Array.isArray(initialUrls) ? initialUrls : [])])];
          const ordered = [
            ...tryUrls.filter((u) => u.startsWith("blob:")),
            ...tryUrls.filter((u) => u.startsWith("https://")),
          ];
          for (const targetUrl of ordered) {
            const credsList = targetUrl.startsWith("blob:")
              ? ["same-origin"]
              : targetUrl.includes("storage.googleapis.com")
                ? ["omit", "include"]
                : ["include", "omit"];
            for (const creds of credsList) {
              try {
                const res = await fetch(targetUrl, { credentials: creds });
                if (!res.ok) continue;
                const buf = await res.arrayBuffer();
                if (buf.byteLength > 50_000 && buf.byteLength <= 80 * 1024 * 1024) {
                  return { ok: true, base64: toBase64(buf) };
                }
              } catch {}
            }
          }
          return { ok: false, urls: urls.filter((u) => u.startsWith("https://")) };
        },
      });
      const scanRes = tabScan[0]?.result;
      if (scanRes?.ok && scanRes.base64) {
        const bin = atob(scanRes.base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        videoBlob = new Blob([bytes], { type: "video/mp4" });
      } else if (Array.isArray(scanRes?.urls) && scanRes.urls.length) {
        const extra = [];
        for (const uStr of scanRes.urls.reverse()) {
          try {
            const parsed = new URL(uStr);
            if (isAllowedGoogleHost(parsed.hostname)) {
              extra.push({ href: parsed.href, credentials: "include" });
              if (authuser && authuser !== "0" && !/^\/u\/\d+\//.test(parsed.pathname)) {
                const up = new URL(parsed.href);
                up.pathname = `/u/${authuser}${parsed.pathname}`;
                extra.push({ href: up.href, credentials: "include" });
              }
            }
          } catch {}
        }
        response = await tryFetchCandidates(extra);
      }
    }

    if (response) {
      const finalUrl = new URL(response.url);
      if (
        finalUrl.protocol !== "https:" ||
        !isAllowedGoogleHost(finalUrl.hostname)
      )
        throw new Error("INVALID_DOWNLOAD_HOST");
      const advertisedSize = Number(response.headers.get("content-length"));
      if (advertisedSize > 80 * 1024 * 1024) throw new Error("VIDEO_TOO_LARGE");
      const reader = response.body.getReader();
      const chunks = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > 80 * 1024 * 1024) {
          await reader.cancel();
          throw new Error("VIDEO_TOO_LARGE");
        }
        chunks.push(value);
      }
      videoBlob = new Blob(chunks, { type: "video/mp4" });
    }
    if (!videoBlob) {
      throw new Error(`DOWNLOAD_HTTP_${firstErrorStatus || 403}`);
    }
    await api(`/jobs/${job.id}/result`, {
      method: "POST",
      headers: {
        "Content-Type": "video/mp4",
        "X-Vids-Width": String(result.width),
        "X-Vids-Height": String(result.height),
      },
      body: videoBlob,
      signal: AbortSignal.timeout(120_000),
    });
    show(
      `Đã lưu clip. Kích thước do Google trả về: ${result.width} × ${result.height}. Xem tại ${LOCAL}.`,
    );
  } catch (error) {
    // Report static codes only, never a captured URL or Chrome exception text.
    const code = /^[A-Z][A-Z0-9_]{1,70}$/.test(error.message)
      ? error.message
      : "BRIDGE_DISCONNECTED";
    await reportFailure(job.id, code, submitted).catch(() => {});
    show(
      `Đã dừng: ${code}. Nếu Generate đã gửi, kiểm tra lịch sử Vids trước khi thử lại.`,
    );
    running = false;
  } finally {
    clearInterval(heartbeat);
    activeJob = false;
  }
}
async function loop() {
  while (running) {
    try {
      const isFlow = await isCurrentTabFlow();
      if (isFlow) {
        let flow = await flowPage("status");
        if (!flow || (typeof flow.build === "number" && flow.build < 32)) {
          await chrome.scripting.executeScript({
            target: { tabId: selectedTab },
            world: "MAIN",
            files: ["flow-ui.js"],
          });
          flow = await flowPage("status");
        }
        byId("version").textContent =
          `Extension ${chrome.runtime.getManifest().version} · Google Flow (build ${flow?.build || 1})`;
        const ready = !!flow?.ready;
        await api("/worker/status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            installed: true,
            protocolVersion: 4,
            version: chrome.runtime.getManifest().version,
            nativeProtocol: 1,
            nativeReady: ready,
            fashionIngredientsProtocol: 1,
            fashionIngredientsReady: ready,
            legacyReady: ready,
            uiTools: true,
            uploadReady: ready,
            ready,
            hasBlueprint: true,
            sessionReady: true,
            busy: !!flow?.busy,
            ageSec: 0,
            error: null,
          }),
        });
        const { check } = await (await api("/worker/ui?version=1")).json();
        if (check) await performUiCheck(check);
        const { job } = ready
          ? await (
              await api(
                `/worker/next?allowGenerate=1&protocolVersion=4&nativeProtocol=1&fashionIngredientsProtocol=1`,
              )
            ).json()
          : { job: null };
        if (job) await perform(job);
        else if (!ready) {
          show(
            "Mở 1 dự án (New project) trong tab Google Flow để hiện ô nhập prompt.",
          );
        } else if (
          !byId("status").textContent.startsWith("Đã lưu") &&
          !byId("status").textContent.startsWith("Đã ghi nhận")
        ) {
          show("Sẵn sàng (Google Flow). Gửi tác vụ từ Vipee để tạo clip bằng credits Flow.");
        }
        if (running) await pause(2000);
        continue;
      }
      let status = await inPage("status");
      if (status?.protocolVersion !== 4) {
        show("Đang cập nhật script trong tab Vids. Không tạo clip học mẫu…");
        await chrome.scripting.executeScript({
          target: { tabId: selectedTab },
          world: "MAIN",
          files: ["protocol.js", "page.js"],
        });
        status = await inPage("status");
      }
      const compatible = status?.protocolVersion === 4;
      if (compatible) status = await syncBlueprint(status);
      let native = await nativePage("status");
      if (!native || (typeof native.build === "number" && native.build < 30)) {
        await chrome.scripting.executeScript({
          target: { tabId: selectedTab },
          world: "MAIN",
          files: ["create-ui.js"],
        });
        native = await nativePage("status");
      }
      byId("version").textContent =
        `Extension ${chrome.runtime.getManifest().version} · Tab Vids ${status?.version || "chưa xác định"}`;
      const ready = !!native?.ready;
      await api("/worker/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          installed: !!status?.installed,
          protocolVersion: status?.protocolVersion,
          version: chrome.runtime.getManifest().version,
          nativeProtocol: native?.version,
          nativeReady: ready,
          fashionIngredientsProtocol: native?.build >= 6 ? 1 : 0,
          fashionIngredientsReady: ready && native?.build >= 6,
          legacyReady: !!status?.ready,
          uiTools: true,
          uploadReady: compatible && !!status?.uploadReady,
          ready: compatible && ready,
          hasBlueprint: !!status?.hasBlueprint,
          sessionReady: !!status?.sessionReady,
          busy: !!status?.busy || !!native?.busy,
          ageSec: status?.ageSec ?? null,
          error: status?.error || null,
        }),
      });
      if (!compatible) {
        show(
          "PAGE_VERSION_MISMATCH: đóng cửa sổ kết nối cũ, tải lại extension và mở cửa sổ mới.",
        );
        running = false;
        continue;
      }
      const { check } = await (await api("/worker/ui?version=1")).json();
      if (check) await performUiCheck(check);
      const { job } = status?.uploadReady
        ? await (
            await api(
              `/worker/next?allowGenerate=${ready || status?.ready ? "1" : "0"}&protocolVersion=4&nativeProtocol=1&fashionIngredientsProtocol=${native?.build >= 6 ? "1" : "0"}`,
            )
          ).json()
        : { job: null };
      if (job) await perform(job);
      else if (!ready) {
        if (!byId("status").textContent.startsWith("Upload ảnh thành công"))
          show(
            "Mở bảng AI video trong tab Vids đã đăng nhập để nhận tác vụ Create. Không cần tạo clip mẫu.",
          );
      } else if (
        !byId("status").textContent.startsWith("Đã lưu") &&
        !byId("status").textContent.startsWith("Upload ảnh thành công")
      )
        show("Sẵn sàng. Chọn ảnh và gửi một tác vụ từ trang local.");
    } catch {
      show("Đang chờ kết nối server local hoặc tab Google Vids…");
      await pause(3000);
    }
    if (running) await pause(2000);
  }
  byId("connect").disabled = false;
  byId("stop").disabled = true;
  byId("tab").disabled = false;
  byId("token").disabled = false;
}
byId("refresh").addEventListener("click", async () => {
  if (running) return;
  await findTabs();
  const count = byId("tab").options.length;
  show(
    count
      ? `Đã tìm thấy ${count} tab Google Flow / Vids. Chọn tab rồi bấm Kết nối.`
      : "Không tìm thấy tab Google Flow hoặc Google Vids nào đang mở.",
  );
});
byId("connect").addEventListener("click", () => {
  if (running || activeJob) return;
  token = byId("token").value.trim();
  selectedTab = Number(byId("tab").value);
  if (!/^[a-f0-9]{64}$/.test(token) || !selectedTab) {
    show("Chọn tab Vids và nhập mã kết nối local 64 ký tự.");
    return;
  }
  running = true;
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("affVidsToken", token);
      localStorage.setItem("affVidsAutoConnect", "true");
    }
  } catch {}
  byId("connect").disabled = true;
  byId("stop").disabled = false;
  byId("tab").disabled = true;
  byId("token").disabled = true;
  void loop();
});
byId("reconnect").addEventListener("click", () => {
  if (!selectedTab || activeJob) return;
  void chrome.tabs.reload(selectedTab);
  show(
    "Đang tải lại Vids để nhận phiên mới. Mở bảng tạo video; không cần tạo clip mẫu.",
  );
});
byId("stop").addEventListener("click", () => {
  running = false;
  try {
    if (typeof localStorage !== "undefined")
      localStorage.setItem("affVidsAutoConnect", "false");
  } catch {}
  show(
    activeJob
      ? "Đã ngừng nhận tác vụ mới. Tác vụ đã gửi vẫn có thể hoàn tất và dùng hạn mức."
      : "Đã ngừng nhận tác vụ.",
  );
});
async function init() {
  try {
    await findTabs();
    if (typeof localStorage !== "undefined") {
      const saved = localStorage.getItem("affVidsToken");
      if (saved && !byId("token").value) byId("token").value = saved;
      const auto = localStorage.getItem("affVidsAutoConnect") === "true";
      const currentToken = byId("token").value.trim();
      if (
        auto &&
        /^[a-f0-9]{64}$/.test(currentToken) &&
        selectedTab &&
        !running
      ) {
        byId("connect").click();
      }
    }
  } catch {}
}
void init();
