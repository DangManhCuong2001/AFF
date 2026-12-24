(() => {
  if (window.__marketallFbContentLoaded) return;
  window.__marketallFbContentLoaded = true;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function showBanner(text, isError = false) {
    const existing = document.getElementById("marketall-fb-banner");
    if (existing) existing.remove();
    const el = document.createElement("div");
    el.id = "marketall-fb-banner";
    el.textContent = text;
    Object.assign(el.style, {
      position: "fixed",
      bottom: "20px",
      right: "20px",
      zIndex: "999999",
      padding: "12px 16px",
      borderRadius: "12px",
      fontFamily: "system-ui, -apple-system, sans-serif",
      fontSize: "13px",
      fontWeight: "600",
      color: "#fff",
      background: isError
        ? "linear-gradient(135deg,#be123c,#e11d48)"
        : "linear-gradient(135deg,#ec4899,#a21caf)",
      boxShadow: "0 10px 30px rgba(0,0,0,0.45)",
      maxWidth: "360px",
      lineHeight: "1.4",
    });
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 12000);
  }

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 10 && rect.height > 10;
  }

  async function waitFor(fn, timeoutMs = 15000, intervalMs = 350) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const val = fn();
      if (val) return val;
      await sleep(intervalMs);
    }
    return null;
  }

  function findComposerTrigger() {
    const patterns = [
      /bạn viết gì đi/i,
      /tạo bài viết công khai/i,
      /viết gì đó/i,
      /write something/i,
      /create a public post/i,
      /start a discussion/i,
    ];
    const buttons = Array.from(document.querySelectorAll('[role="button"], span'));
    for (const el of buttons) {
      const txt = (el.textContent || "").trim();
      if (txt.length > 0 && txt.length < 60 && patterns.some((p) => p.test(txt))) {
        const clickable = el.closest('[role="button"]') || el;
        if (isVisible(clickable)) return clickable;
      }
    }
    return null;
  }

  function findComposerDialog() {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"]')).filter(isVisible);
    for (const d of dialogs) {
      if (d.querySelector('[contenteditable="true"][role="textbox"]')) {
        return d;
      }
    }
    return null;
  }

  function dataUrlToFile(dataUrl, idx) {
    const [header, b64] = dataUrl.split(",");
    const mimeMatch = header.match(/data:(image\/[a-zA-Z0-9.+-]+);base64/);
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new File([bytes], `marketall-${idx + 1}.${ext}`, { type: mime });
  }

  async function insertTextIntoFacebookEditor(textbox, text) {
    textbox.focus();
    await sleep(250);

    // Primary method: synthetic Paste event (works reliably with Facebook Lexical editor)
    try {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      const pasteEvent = new ClipboardEvent("paste", {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      textbox.dispatchEvent(pasteEvent);
      await sleep(500);
      if ((textbox.textContent || "").trim().length >= Math.min(12, text.length)) {
        return true;
      }
    } catch {
      // fall through
    }

    // Fallback: execCommand insertText
    try {
      document.execCommand("insertText", false, text);
      await sleep(400);
      if ((textbox.textContent || "").trim().length >= Math.min(12, text.length)) {
        return true;
      }
    } catch {
      // fall through
    }

    return false;
  }

  async function attachImagesToDialog(dialog, imageDataUrls) {
    if (!imageDataUrls || imageDataUrls.length === 0) return true;

    let fileInput = dialog.querySelector('input[type="file"][accept*="image"]');
    if (!fileInput) {
      // Click "Ảnh/video" or "Photo/video" button inside the composer dialog
      const mediaBtn = Array.from(dialog.querySelectorAll('[role="button"], [aria-label]')).find(
        (el) => {
          const lbl = (el.getAttribute("aria-label") || el.textContent || "").trim();
          return /^(ảnh\/video|photo\/video|thêm ảnh|add photos?)$/i.test(lbl);
        }
      );
      if (mediaBtn) {
        mediaBtn.click();
        await sleep(900);
      }
      fileInput =
        dialog.querySelector('input[type="file"][accept*="image"]') ||
        document.querySelector('input[type="file"][accept*="image"]');
    }

    if (!fileInput) return false;

    const dt = new DataTransfer();
    imageDataUrls.forEach((dUrl, idx) => {
      dt.items.add(dataUrlToFile(dUrl, idx));
    });
    fileInput.files = dt.files;
    fileInput.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(2800);
    return true;
  }

  function findPostButton(dialog) {
    const candidates = Array.from(
      dialog.querySelectorAll('[role="button"], button')
    ).filter(isVisible);
    for (const btn of candidates) {
      const aria = (btn.getAttribute("aria-label") || "").trim();
      const txt = (btn.textContent || "").trim();
      const isMatch = /^(đăng|post)$/i.test(aria) || /^(đăng|post)$/i.test(txt);
      const disabled =
        btn.getAttribute("aria-disabled") === "true" || btn.disabled === true;
      if (isMatch && !disabled) return btn;
    }
    return null;
  }

  function parseVietnameseCount(raw) {
    if (!raw) return 0;
    const cleaned = String(raw).trim().toLowerCase().replace(/\s+/g, "");
    const kMatch = cleaned.match(/(\d+(?:[.,]\d+)?)\s*(k|nghìn)/i);
    if (kMatch) {
      return Math.round(parseFloat(kMatch[1].replace(",", ".")) * 1000);
    }
    const mMatch = cleaned.match(/(\d+(?:[.,]\d+)?)\s*(m|tr|triệu)/i);
    if (mMatch) {
      return Math.round(parseFloat(mMatch[1].replace(",", ".")) * 1000000);
    }
    const num = cleaned.match(/\d[\d.,]*/);
    if (!num) return 0;
    return parseInt(num[0].replace(/[.,]/g, ""), 10) || 0;
  }

  function findMatchingArticle(snippet) {
    const articles = Array.from(document.querySelectorAll('[role="article"]'));
    // If already directly on a single post permalink page, the first top-level article is our post
    if (/\/(posts|permalink)\/\d+/i.test(location.href)) {
      return articles[0] || document.body;
    }
    if (articles.length === 0) return null;
    const cleanSnippet = String(snippet || "")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
    // Require a real match against the user's own post text — NEVER scrape someone else's post!
    const candidates = [
      cleanSnippet.slice(0, 32),
      cleanSnippet.slice(10, 42),
    ].filter((s) => s.length >= 10);

    for (const needle of candidates) {
      const matched = articles.find((a) =>
        (a.innerText || "").replace(/\s+/g, " ").toLowerCase().includes(needle)
      );
      if (matched) return matched;
    }
    return null;
  }

  async function extractPermalinkWithHydrate(rootEl) {
    if (/\/(posts|permalink)\/\d+/i.test(location.href)) {
      return location.href.split("?")[0];
    }
    if (!rootEl) return "";

    const scanLinks = () => {
      const links = Array.from(rootEl.querySelectorAll("a[href]"));
      for (const a of links) {
        const href = a.href || "";
        if (/facebook\.com\/groups\/[^/]+\/(posts|permalink)\/\d+/i.test(href)) {
          return href.split("?")[0];
        }
        // Also catch ?multi_permalinks=123456789
        const multi = href.match(/facebook\.com\/groups\/([^/?#]+)\/?\?.*multi_permalinks=(\d+)/i);
        if (multi) {
          return `https://www.facebook.com/groups/${multi[1]}/posts/${multi[2]}/`;
        }
      }
      return "";
    };

    let found = scanLinks();
    if (found) return found;

    // Facebook lazy-hydrates timestamp permalink hrefs on hover/focus — trigger it!
    const anchors = Array.from(rootEl.querySelectorAll('a[role="link"], a[href="#"]')).slice(0, 12);
    for (const a of anchors) {
      try {
        a.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
        a.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
        a.dispatchEvent(new PointerEvent("pointerenter", { bubbles: true }));
      } catch {
        // ignore
      }
    }
    await sleep(600);
    found = scanLinks();
    return found;
  }

  async function extractMetricsFromRoot(rootEl) {
    if (!rootEl) return { found: false, likes: 0, comments: 0, postUrl: "" };
    let likes = 0;
    let comments = 0;

    // 1. Only inspect interactive buttons / spans in the reaction & comment footer (never post body text!)
    const buttons = Array.from(
      rootEl.querySelectorAll('[role="button"], a[role="link"], span[aria-label]')
    );
    for (const node of buttons) {
      const aria = (node.getAttribute("aria-label") || "").trim();
      const txt = (node.textContent || "").trim();

      // Exact comment button text: e.g. "12 bình luận", "3 comments", "1,2K bình luận"
      if (
        /^\d+(?:[.,]\d+)?\s*(?:k|m|nghìn|triệu)?\s*(?:bình luận|comments?)$/i.test(
          txt
        )
      ) {
        comments = Math.max(comments, parseVietnameseCount(txt));
      } else if (
        /^\d+(?:[.,]\d+)?\s*(?:k|m|nghìn|triệu)?\s*(?:bình luận|comments?)$/i.test(
          aria
        )
      ) {
        comments = Math.max(comments, parseVietnameseCount(aria));
      }

      // Reaction summary aria-label: e.g. "Thích: 5 người", "Tất cả cảm xúc: 12", "Like: 8 people"
      if (
        /(?:tất cả cảm xúc|all reactions|thích:\s*\d|like:\s*\d|yêu thích:\s*\d)/i.test(
          aria
        )
      ) {
        likes = Math.max(likes, parseVietnameseCount(aria));
      }
    }

    // 2. Fallback: look for the reaction counter right next to "Tất cả cảm xúc:"
    if (!likes) {
      const rxNode = rootEl.querySelector(
        '[aria-label*="cảm xúc"], [aria-label*="reactions"]'
      );
      if (rxNode) {
        const containerText = (rxNode.parentElement?.textContent || "").trim();
        const m = containerText.match(/^(\d+(?:[.,]\d+)?\s*(?:k|m)?)/i);
        if (m) likes = parseVietnameseCount(m[1]);
      }
    }

    const postUrl = await extractPermalinkWithHydrate(rootEl);
    return { found: true, likes, comments, postUrl };
  }

  async function runMetricsSync(task) {
    await sleep(3000);
    const root = findMatchingArticle(task.snippet);
    if (!root) {
      return {
        ok: false,
        found: false,
        detail: "Chưa tìm thấy bài viết trên Group (có thể bài đang chờ quản trị viên duyệt).",
      };
    }
    const metrics = await extractMetricsFromRoot(root);
    return {
      ok: true,
      found: true,
      likes: metrics.likes,
      comments: metrics.comments,
      postUrl: metrics.postUrl || "",
    };
  }

  async function runPostFlow(job, imageDataUrls) {
    showBanner(`Marketall đang chuẩn bị bài cho "${job.groupName}"...`);

    const trigger = await waitFor(findComposerTrigger, 15000);
    if (!trigger) {
      const msg =
        "Không tìm thấy ô tạo bài viết trong Group (kiểm tra bạn đã đăng nhập & tham gia Group chưa).";
      showBanner(msg, true);
      return { ok: false, status: "failed", detail: msg };
    }

    trigger.click();
    const dialog = await waitFor(findComposerDialog, 12000);
    if (!dialog) {
      const msg = "Không mở được hộp thoại soạn bài Facebook Group.";
      showBanner(msg, true);
      return { ok: false, status: "failed", detail: msg };
    }

    const textbox = dialog.querySelector('[contenteditable="true"][role="textbox"]');
    const inserted = await insertTextIntoFacebookEditor(textbox, job.text);
    if (!inserted) {
      const msg = "Không điền được nội dung vào ô soạn bài Facebook.";
      showBanner(msg, true);
      return { ok: false, status: "failed", detail: msg };
    }

    let imgNote = "";
    if (imageDataUrls && imageDataUrls.length > 0) {
      const attached = await attachImagesToDialog(dialog, imageDataUrls);
      imgNote = attached
        ? ` + đã đính kèm ${imageDataUrls.length} ảnh`
        : " (chưa tự đính ảnh được)";
    }

    if (job.mode !== "auto_post") {
      const msg = `Marketall đã điền sẵn bài${imgNote} — kiểm tra rồi bấm Đăng nhé!`;
      showBanner(msg);
      return { ok: true, status: "prefilled", detail: msg };
    }

    // Auto-post mode: wait until photos finish uploading and Post button is enabled (up to 15s)
    await sleep(2000);
    const postBtn = await waitFor(() => findPostButton(dialog), 15000, 400);
    if (!postBtn) {
      const msg = `Đã điền bài${imgNote} nhưng nút Đăng vẫn đang bị khóa (có thể đang chờ tải ảnh).`;
      showBanner(msg, true);
      return { ok: true, status: "prefilled", detail: msg };
    }

    postBtn.scrollIntoView({ block: "center" });
    await sleep(300);
    postBtn.click();
    await sleep(5000);

    const article = findMatchingArticle(job.text);
    const postUrl = await extractPermalinkWithHydrate(article);
    const msg = `Đã tự động đăng bài${imgNote} vào "${job.groupName}"!`;
    showBanner(msg);
    return { ok: true, status: "posted", detail: msg, postUrl };
  }

  async function runDiscoverGroups(task) {
    const mode = task?.mode === "joined" ? "joined" : "search";
    const targetLimit = Math.max(5, Math.min(100, Number(task?.limit) || 15));
    // Fetch slightly more than targetLimit so after deduplicating already-saved groups we still hit targetLimit
    const desiredCollect = Math.min(110, targetLimit + 15);
    await sleep(2500);

    // Scroll dynamically based on requested group count (up to 12 scrolls)
    const maxScrolls = Math.min(12, Math.max(4, Math.ceil(desiredCollect / 7)));
    for (let i = 0; i < maxScrolls; i++) {
      window.scrollTo(0, document.body.scrollHeight);
      await sleep(950);
    }
    window.scrollTo(0, 0);
    await sleep(400);

    const IGNORE_SLUGS = new Set([
      "feed",
      "joins",
      "discover",
      "create",
      "notifications",
      "search",
      "categories",
    ]);

    const seen = new Map();
    const links = Array.from(document.querySelectorAll('a[href*="/groups/"]'));

    for (const a of links) {
      const rawHref = a.href || "";
      const match = rawHref.match(
        /^https?:\/\/(?:www\.|m\.)?facebook\.com\/groups\/([^/?#]+)\/?(?:\?.*)?$/i
      );
      if (!match) continue;
      const slug = match[1];
      if (!slug || IGNORE_SLUGS.has(slug.toLowerCase())) continue;

      const text = (a.textContent || "").replace(/\s+/g, " ").trim();
      if (!text || text.length < 3 || text.length > 140) continue;
      // Skip action buttons like "Xem nhóm" / "Truy cập" / "Visit"
      if (/^(xem nhóm|truy cập|tham gia|visit|join|view group|nhóm công khai|nhóm riêng tư)$/i.test(text)) {
        continue;
      }

      const normalizedUrl = `https://www.facebook.com/groups/${slug}/`;
      if (seen.has(normalizedUrl)) continue;

      // Walk up a few levels to inspect card metadata (members, privacy, join state)
      let card = a.closest('[role="article"], [role="listitem"]');
      if (!card) {
        let p = a.parentElement;
        for (let depth = 0; depth < 6 && p; depth++) {
          const t = (p.innerText || "").trim();
          if (t.length > text.length + 12 && t.length < 700) {
            card = p;
            break;
          }
          p = p.parentElement;
        }
      }

      const cardText = (card?.innerText || "").replace(/\u00a0/g, " ");
      const memberMatch = cardText.match(
        /(\d+(?:[.,]\d+)?\s*(?:k|m|nghìn|triệu)?\s*(?:thành viên|members?))/i
      );
      const privacyMatch = cardText.match(
        /(công khai|riêng tư|public|private)/i
      );

      let joined = mode === "joined";
      if (mode === "search" && card) {
        const btns = Array.from(card.querySelectorAll('[role="button"], a[role="link"]'));
        const hasVisitOrJoined = btns.some((b) =>
          /^(truy cập|đã tham gia|visit|joined|xem nhóm)$/i.test(
            (b.textContent || b.getAttribute("aria-label") || "").trim()
          )
        );
        const hasJoinBtn = btns.some((b) =>
          /^(tham gia|join|tham gia nhóm|join group)$/i.test(
            (b.textContent || b.getAttribute("aria-label") || "").trim()
          )
        );
        joined = hasVisitOrJoined && !hasJoinBtn;
      }

      seen.set(normalizedUrl, {
        name: text,
        url: normalizedUrl,
        membersText: memberMatch ? memberMatch[1].trim() : "",
        privacy: privacyMatch ? privacyMatch[1].trim() : "",
        joined,
      });

      if (seen.size >= desiredCollect) break;
    }

    const groups = Array.from(seen.values());
    return {
      ok: true,
      groups,
      detail:
        groups.length > 0
          ? `Đã quét được ${groups.length} Group từ Facebook!`
          : "Không thấy Group nào (kiểm tra bạn đã đăng nhập Facebook trên Chrome chưa).",
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "MARKETALL_FB_POST") {
      runPostFlow(msg.job, msg.imageDataUrls || []).then(sendResponse);
      return true;
    }
    if (msg?.type === "MARKETALL_FB_SYNC_METRICS") {
      runMetricsSync(msg.task || {}).then(sendResponse);
      return true;
    }
    if (msg?.type === "MARKETALL_FB_DISCOVER_GROUPS") {
      runDiscoverGroups(msg.task || {}).then(sendResponse);
      return true;
    }
    return false;
  });
})();
