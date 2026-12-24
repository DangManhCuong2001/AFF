const DEFAULT_BASE = "auto";
const LIVE_BASE = "https://www.vipee.io.vn";
const LOCAL_BASE = "http://localhost:3000";

async function resolveApiBase() {
  const { apiBase } = await chrome.storage.local.get({ apiBase: DEFAULT_BASE });
  if (apiBase && apiBase !== "auto") return apiBase;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 1200);
    const res = await fetch(`${LOCAL_BASE}/api/products`, {
      method: "GET",
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (res.ok) return LOCAL_BASE;
  } catch {
    // fallback to live
  }
  return LIVE_BASE;
}

/** Runs directly inside the user's open product tab (TikTok Shop / Shopee / any web store). */
function extractProductFromPage() {
  const url = window.location.href;
  const host = window.location.hostname.toLowerCase();

  let source = "website";
  if (host.includes("tiktok.com")) source = "tiktokshop";
  else if (host.includes("shopee")) source = "shopee";
  else if (host.includes("facebook.com")) source = "facebook";

  const cleanText = (s) => (s || "").replace(/\s+/g, " ").trim();

  // 1. Title: prefer visible H1 / TikTok PDP title / og:title / document.title
  let name = "";
  const titleSelectors = [
    '[data-e2e="pdp-product-title"]',
    '[data-testid="pdp-product-title"]',
    "h1",
    '[class*="ProductTitle"]',
    '[class*="product-title"]',
    '[class*="title-"] span',
  ];
  for (const sel of titleSelectors) {
    const el = document.querySelector(sel);
    const txt = cleanText(el?.textContent);
    if (txt.length >= 6 && txt.length <= 260) {
      name = txt;
      break;
    }
  }
  if (!name) {
    const ogTitle = document.querySelector('meta[property="og:title"]')?.getAttribute("content");
    name = cleanText(ogTitle || document.title);
  }
  name = name
    .replace(/\s*[\|\-–]\s*(TikTok Shop|Shopee Việt Nam|Shopee|Lazada|Tiki).*$/i, "")
    .trim();

  // 2. Price (VND): parse from price elements or visible text
  const parseVnd = (str) => {
    if (!str) return 0;
    const matches = str.match(/(\d{1,3}(?:[.,]\d{3})+|\d{4,8})\s*(?:₫|đ|vnd|k)?/gi) || [];
    const nums = [];
    for (const m of matches) {
      const digits = m.replace(/[^\d]/g, "");
      const n = parseInt(digits, 10);
      if (n >= 1000 && n <= 200000000) nums.push(n);
    }
    return nums[0] || 0;
  };

  let price = 0;
  let compareAtPrice = null;
  const metaPrice = document.querySelector('meta[property="product:price:amount"]')?.getAttribute("content");
  if (metaPrice && Number(metaPrice) >= 1000) {
    price = Math.round(Number(metaPrice));
  }

  const priceEls = Array.from(
    document.querySelectorAll(
      '[data-e2e*="price"], [class*="price"], [class*="Price"], span, div'
    )
  ).slice(0, 400);

  const foundPrices = [];
  for (const el of priceEls) {
    if (el.children.length > 2) continue;
    const txt = cleanText(el.textContent);
    if (!txt || txt.length > 40) continue;
    if (!/[₫đ]|VND/i.test(txt)) continue;
    const val = parseVnd(txt);
    if (val >= 1000 && !foundPrices.includes(val)) {
      foundPrices.push(val);
      if (foundPrices.length >= 4) break;
    }
  }
  if (!price && foundPrices.length > 0) {
    price = Math.min(...foundPrices);
    const maxP = Math.max(...foundPrices);
    if (maxP > price * 1.05) compareAtPrice = maxP;
  }

  // 3. Images: og:image + high-res product images rendered on page
  const imgSet = new Set();
  const addImg = (raw) => {
    if (!raw || typeof raw !== "string") return;
    if (!raw.startsWith("http")) return;
    if (/avatar|icon|logo|badge|emoji|sprite|1x1|blank/i.test(raw)) return;
    imgSet.add(raw);
  };

  addImg(document.querySelector('meta[property="og:image"]')?.getAttribute("content"));
  const imgs = Array.from(document.querySelectorAll("img"));
  for (const img of imgs) {
    const src = img.currentSrc || img.getAttribute("src") || img.getAttribute("data-src") || "";
    const w = img.naturalWidth || img.width || 0;
    const h = img.naturalHeight || img.height || 0;
    const isProductCdn =
      /ibyteimg\.com|tiktokcdn|susercontent\.com|shopee\.vn|slatic\.net|tikicdn/i.test(src);
    if ((w >= 260 && h >= 260) || (isProductCdn && w >= 120)) {
      addImg(src);
    }
    if (imgSet.size >= 6) break;
  }

  // 4. Description
  const ogDesc =
    document.querySelector('meta[property="og:description"]')?.getAttribute("content") ||
    document.querySelector('meta[name="description"]')?.getAttribute("content") ||
    "";
  const description = cleanText(ogDesc).slice(0, 600);

  return {
    name: name || "Sản phẩm mới",
    source,
    price,
    compareAtPrice,
    description,
    productUrl: url,
    affiliateUrl: url,
    images: Array.from(imgSet).slice(0, 6),
  };
}

async function refreshPopup() {
  const { apiBase, lastStatus } = await chrome.storage.local.get({
    apiBase: DEFAULT_BASE,
    lastStatus: null,
  });
  const selectEl = document.getElementById("apiBaseSelect");
  const connEl = document.getElementById("connStatus");
  const countEl = document.getElementById("pendingCount");

  selectEl.value = apiBase || DEFAULT_BASE;

  if (lastStatus && lastStatus.connected) {
    const label = lastStatus.activeBase?.includes("localhost")
      ? "Local"
      : "Live";
    connEl.textContent = lastStatus.paused
      ? `${label} (Tạm dừng)`
      : `Đã kết nối (${label})`;
    connEl.className = "ok";
    countEl.textContent = String(lastStatus.pendingCount || 0);
  } else {
    connEl.textContent = "Chưa kết nối";
    connEl.className = "err";
    countEl.textContent = "0";
  }
}

document.getElementById("saveProductBtn").addEventListener("click", async () => {
  const btn = document.getElementById("saveProductBtn");
  const resultEl = document.getElementById("saveResult");
  btn.disabled = true;
  btn.textContent = "Đang đọc sản phẩm từ trang...";
  resultEl.style.display = "none";
  resultEl.className = "save-result";

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !tab.url || !tab.url.startsWith("http")) {
      throw new Error("Hãy mở một trang sản phẩm (TikTok Shop / Shopee / Web) trước nhé!");
    }

    const injected = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: extractProductFromPage,
    });
    const extracted = injected?.[0]?.result;
    if (!extracted || !extracted.name || extracted.name.length < 2) {
      throw new Error("Không đọc được thông tin sản phẩm trên trang này.");
    }

    btn.textContent = "Đang lưu vào Kho Vipee...";
    const base = await resolveApiBase();
    const res = await fetch(`${base}/api/products`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(extracted),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.product?.id) {
      throw new Error(data.error || `Lỗi lưu sản phẩm (HTTP ${res.status})`);
    }

    const priceText = extracted.price
      ? `${Number(extracted.price).toLocaleString("vi-VN")}đ`
      : "Chưa rõ giá";
    const productPageUrl = `${base}/products/${data.product.id}`;

    resultEl.innerHTML = `
      <div><strong>✅ Đã lưu vào Kho Vipee!</strong></div>
      <div style="margin-top:3px;">${extracted.name.slice(0, 68)}${extracted.name.length > 68 ? "..." : ""}</div>
      <div style="color:#a7f3d0;margin-top:2px;">Giá: ${priceText} · ${extracted.images.length} ảnh</div>
      <a href="${productPageUrl}" target="_blank">Mở sản phẩm trong Vipee ↗</a>
    `;
    resultEl.style.display = "block";
  } catch (err) {
    resultEl.className = "save-result is-err";
    resultEl.textContent = `❌ ${err instanceof Error ? err.message : "Lỗi lưu sản phẩm"}`;
    resultEl.style.display = "block";
  } finally {
    btn.disabled = false;
    btn.textContent = "+ Lưu sản phẩm trang này vào Vipee";
  }
});

document.getElementById("apiBaseSelect").addEventListener("change", async (e) => {
  await chrome.storage.local.set({ apiBase: e.target.value });
  await chrome.runtime.sendMessage({ type: "POLL_NOW" });
  await refreshPopup();
});

document.getElementById("checkBtn").addEventListener("click", async () => {
  const btn = document.getElementById("checkBtn");
  btn.disabled = true;
  btn.textContent = "Đang kiểm tra...";
  await chrome.runtime.sendMessage({ type: "POLL_NOW" });
  await refreshPopup();
  btn.disabled = false;
  btn.textContent = "Kiểm tra lịch ngay";
});

void refreshPopup();
