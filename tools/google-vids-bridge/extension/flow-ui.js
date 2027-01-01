/* Native Google Flow (labs.google/fx/tools/flow) automation. Auth stays in this tab. */
(function () {
  "use strict";
  const BUILD = 55;
  if (window.__affFlowUIV1?.status().busy) return;
  if (window.__affFlowUIV1?.build === BUILD) return;
  window.__affFlowUIV1?.dispose();
  const returnedUrls = (window.__affFlowReturnedUrls =
    window.__affFlowReturnedUrls || new Set());

  const isFlowPath = () =>
    (location.origin === "https://labs.google" &&
      /\/flow(?:\/|$)/i.test(location.pathname)) ||
    location.origin === "https://flow.google.com";

  let lastCreatedFileInput = null;
  let suppressFilePicker = false;
  let pendingUploadFile = null;
  let pickerConsumed = false;
  const origInputClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === "file") {
      lastCreatedFileInput = this;
      if (suppressFilePicker) return;
    }
    return origInputClick.apply(this, arguments);
  };
  const origShowOpenFilePicker =
    typeof window.showOpenFilePicker === "function"
      ? window.showOpenFilePicker.bind(window)
      : null;
  if (origShowOpenFilePicker) {
    try {
      window.showOpenFilePicker = async function (...args) {
        if (pendingUploadFile) {
          const file = pendingUploadFile;
          pickerConsumed = true;
          return [
            {
              kind: "file",
              name: file.name,
              getFile: async () => file,
              isSameEntry: async () => false,
              queryPermission: async () => "granted",
              requestPermission: async () => "granted",
            },
          ];
        }
        return origShowOpenFilePicker(...args);
      };
    } catch {}
  }

  // Passively watch BOTH fetch AND XMLHttpRequest responses for newly generated Flow video & image URLs
  const capturedVideoUrls = [];
  const capturedImageUrls = [];
  const nativeFetch = window.fetch.bind(window);
  const xhrOpen = XMLHttpRequest.prototype.open;
  const xhrSend = XMLHttpRequest.prototype.send;
  const xhrUrls = new WeakMap();
  function normalizeFullResImageUrl(u) {
    if (!u || typeof u !== "string") return "";
    let out = u.trim();
    try {
      if (/\/_next\/image\?/i.test(out)) {
        const parsed = new URL(out, location.origin);
        const inner = parsed.searchParams.get("url");
        if (inner && /^https?:\/\//i.test(inner)) out = inner;
      }
    } catch {}
    if (/googleusercontent\.com|flow\.google\.com\/asb\//i.test(out)) {
      if (/=[^/?#]+(?=[?#]|$)/.test(out)) {
        out = out.replace(/=[^/?#]+(?=[?#]|$)/, "=s0");
      } else {
        const qIdx = out.search(/[?#]/);
        out =
          qIdx >= 0
            ? `${out.slice(0, qIdx)}=s0${out.slice(qIdx)}`
            : `${out}=s0`;
      }
    }
    return out;
  }
  function pushCapturedImage(u) {
    if (!u) return;
    if (!capturedImageUrls.includes(u)) {
      capturedImageUrls.push(u);
      if (capturedImageUrls.length > 30) capturedImageUrls.shift();
    }
  }
  function captureFromText(text) {
    if (!text || text.length > 12_000_000) return;
    if (
      !/storage\.googleapis\.com|usercontent\.google\.com|googleusercontent\.com|googlevideo\.com|flow\.google\.com\/asb\/|fifeUrl|encodedImage|rawBytes|getMediaUrlRedirect|video/i.test(
        text,
      )
    )
      return;
    try {
      const parsed = JSON.parse(text.replace(/^\)\]\}'[^\n]*\n/, ""));
      const foundVideos = [];
      const foundImages = [];
      scanJsonForMediaUrls(parsed, foundVideos, foundImages);
      for (const u of foundVideos) {
        if (!capturedVideoUrls.includes(u)) {
          capturedVideoUrls.push(u);
          if (capturedVideoUrls.length > 40) capturedVideoUrls.shift();
        }
      }
      for (const u of foundImages) {
        pushCapturedImage(u);
      }
    } catch {}
  }
  function scanJsonForMediaUrls(value, outVideos, outImages) {
    if (!value) return;
    if (typeof value === "string") {
      if (
        /^https:\/\/(?:storage\.googleapis\.com|[^/]*usercontent\.google\.com|[^/]*googleusercontent\.com|[^/]*googlevideo\.com|flow\.google\.com\/asb\/|labs\.google\/fx\/api\/trpc\/media\.getMediaUrlRedirect)/i.test(
          value,
        )
      ) {
        if (
          /\.(?:png|jpe?g|webp)(?:\?|$)/i.test(value) ||
          /\/image\/|googleusercontent\.com|flow\.google\.com\/asb\//i.test(
            value,
          )
        ) {
          outImages.push(normalizeFullResImageUrl(value));
        }
        if (
          !/\.(?:png|jpe?g|webp)(?:\?|$)/i.test(value) &&
          (/\.(?:mp4|webm)(?:\?|$)/i.test(value) ||
            /video|fifeUrl|media|download|ai-sandbox-videofx|googlevideo/i.test(
              value,
            ))
        ) {
          outVideos.push(value);
          if (/ai-sandbox-videofx|fifeUrl|getMediaUrlRedirect/i.test(value)) {
            outImages.push(normalizeFullResImageUrl(value));
          }
        }
      }
      return;
    }
    if (Array.isArray(value)) {
      for (const item of value)
        scanJsonForMediaUrls(item, outVideos, outImages);
      return;
    }
    if (typeof value === "object") {
      for (const key of Object.keys(value)) {
        const v = value[key];
        if (
          typeof v === "string" &&
          /^(?:encodedImage|rawBytes|imageBytes)$/i.test(key) &&
          v.length > 40_000 &&
          /^[A-Za-z0-9+/=\s]+$/.test(v.slice(0, 128))
        ) {
          const clean = v.replace(/\s+/g, "");
          const mime = clean.startsWith("iVBOR")
            ? "image/png"
            : clean.startsWith("UklGR")
              ? "image/webp"
              : "image/jpeg";
          outImages.push(`data:${mime};base64,${clean}`);
        } else if (
          typeof v === "string" &&
          /^https:\/\//.test(v) &&
          /video|fifeUrl|servingUrl|mediaUrl|downloadUrl|signedUrl|imageUrl/i.test(
            key,
          )
        ) {
          if (
            /\.(?:png|jpe?g|webp)(?:\?|$)/i.test(v) ||
            /image/i.test(key) ||
            /googleusercontent\.com|\/image\//i.test(v)
          ) {
            outImages.push(normalizeFullResImageUrl(v));
          } else {
            outVideos.push(v);
            if (
              /fifeUrl|servingUrl|mediaUrl|downloadUrl|signedUrl/i.test(key)
            ) {
              outImages.push(normalizeFullResImageUrl(v));
            }
          }
        } else {
          scanJsonForMediaUrls(v, outVideos, outImages);
        }
      }
    }
  }
  window.fetch = async function (input, init) {
    const response = await nativeFetch(input, init);
    try {
      const url = input instanceof Request ? input.url : String(input);
      if (
        /labs\.google|googleapis\.com|google\.com/i.test(url) &&
        response.ok
      ) {
        const ct = response.headers.get("content-type") || "";
        if (/json|text/i.test(ct)) {
          void response
            .clone()
            .text()
            .then(captureFromText)
            .catch(() => {});
        }
      }
    } catch {}
    return response;
  };
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    xhrUrls.set(this, String(url || ""));
    return xhrOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const url = xhrUrls.get(this) || "";
    if (/labs\.google|googleapis\.com|google\.com/i.test(url)) {
      this.addEventListener(
        "loadend",
        () => {
          try {
            if (
              this.status >= 200 &&
              this.status < 300 &&
              typeof this.responseText === "string"
            ) {
              captureFromText(this.responseText);
            }
          } catch {}
        },
        { once: true },
      );
    }
    return xhrSend.call(this, body);
  };

  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const rects = el.getClientRects();
    if (!rects.length) return false;
    const style = getComputedStyle(el);
    return style.visibility !== "hidden" && style.display !== "none";
  };

  const label = (el) =>
    String(
      el.getAttribute("aria-label") ||
        el.getAttribute("data-tooltip") ||
        el.title ||
        el.textContent ||
        "",
    )
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, " ");

  const elementText = (el) => {
    if (!el) return "";
    const aria = el.getAttribute?.("aria-label") || "";
    const tooltip = el.getAttribute?.("data-tooltip") || el.title || "";
    const text = el.textContent || "";
    return `${aria} ${tooltip} ${text}`
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, " ");
  };

  const controls = () =>
    [
      ...document.querySelectorAll(
        'button,[role="button"],[role="tab"],[role="option"],[role="menuitem"],[role="menuitemradio"],[role="radio"],[role="combobox"]',
      ),
    ].filter(visible);

  const safe = (text) =>
    typeof text === "string" &&
    text.length <= 180 &&
    !/https?:|@|[A-Za-z0-9_-]{60,}/.test(text)
      ? text
      : "[omitted]";

  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  function error(code, uncertain = false) {
    return Object.assign(new Error(code), { uncertain });
  }

  function press(el) {
    el.scrollIntoView?.({ block: "nearest" });
    const rect = el.getBoundingClientRect?.() || {
      left: 0,
      top: 0,
      width: 0,
      height: 0,
    };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    if (typeof PointerEvent === "function") {
      for (const type of [
        "pointerover",
        "pointerenter",
        "pointerdown",
        "pointerup",
      ]) {
        el.dispatchEvent(
          new PointerEvent(type, {
            bubbles: type !== "pointerenter",
            cancelable: true,
            view: window,
            pointerId: 1,
            pointerType: "mouse",
            isPrimary: true,
            clientX: cx,
            clientY: cy,
            button: 0,
            buttons: type === "pointerdown" ? 1 : 0,
          }),
        );
      }
    }
    for (const type of ["mousedown", "mouseup"]) {
      el.dispatchEvent(
        new MouseEvent(type, {
          bubbles: true,
          cancelable: true,
          view: window,
          clientX: cx,
          clientY: cy,
          button: 0,
          buttons: type === "mousedown" ? 1 : 0,
        }),
      );
    }
    try {
      el.click?.();
    } catch {}
  }

  async function until(predicate, code, ms = 15000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const value = predicate();
      if (value) return value;
      await pause(150);
    }
    throw error(code);
  }

  function promptField() {
    const candidates = [
      ...document.querySelectorAll('textarea,[contenteditable="true"]'),
    ].filter(visible);
    return (
      candidates.find((el) =>
        /describe your goal|generate|video|prompt|describe|mô tả|tạo|what do you want|create/i.test(
          `${el.getAttribute("placeholder") || ""} ${el.getAttribute("aria-label") || ""}`,
        ),
      ) ||
      candidates.find((el) => el.tagName === "TEXTAREA") ||
      candidates[0] ||
      null
    );
  }

  function allVideoUrls() {
    return [...document.querySelectorAll("video, video source")]
      .flatMap((el) => [el.currentSrc, el.src])
      .filter(
        (u, i, a) =>
          typeof u === "string" &&
          u.length > 0 &&
          a.indexOf(u) === i &&
          (u.startsWith("https://") || u.startsWith("blob:")),
      );
  }

  function promptContainer() {
    const field = promptField();
    if (!field) return document.body;
    let node = field.parentElement;
    for (let i = 0; i < 6 && node; i++) {
      if (node.querySelectorAll("button").length >= 3) return node;
      node = node.parentElement;
    }
    return field.parentElement || document.body;
  }

  function findModeButton() {
    return controls().find((el) =>
      /^(?:Text to Video|Frames to Video|Ingredients to Video|Create Image|Chuyển văn bản thành video|Khung hình thành video|Thành phần thành video)/i.test(
        label(el),
      ),
    );
  }

  function findSettingsButton() {
    const all = controls();
    const exact = all.find((el) => /^Settings trigger$/i.test(label(el)));
    if (exact) return exact;
    const scope = promptContainer();
    const scoped = all.filter((el) => scope.contains(el));
    const list = scoped.length ? scoped : all;
    return list.find((el) => {
      const t = elementText(el);
      return (
        /\b(?:tune|settings|cài đặt|Veo\s*3|9:16|16:9|Portrait|Landscape)\b/i.test(
          t,
        ) && !/account|profile|help|feedback/i.test(t)
      );
    });
  }

  function findGenerateButton() {
    const all = controls().filter((el) => el.getAttribute("role") !== "tab");
    const exactAll = all.find((el) =>
      /^(?:Start generation|arrow_forward|Generate|Create|Submit|Send|Tạo|Gửi)$/i.test(
        label(el),
      ),
    );
    if (exactAll) return exactAll;
    const scope = promptContainer();
    const scoped = all.filter((el) => scope.contains(el));
    const list = scoped.length ? scoped : all;
    return list.find((el) =>
      /\b(?:start generation|arrow_forward|generate|submit|create)\b/i.test(
        elementText(el),
      ),
    );
  }

  function findFileInput() {
    if (lastCreatedFileInput && lastCreatedFileInput.isConnected) {
      return lastCreatedFileInput;
    }
    const inDoc = [...document.querySelectorAll('input[type="file"]')].find(
      (el) =>
        !el.accept ||
        /image/i.test(el.accept) ||
        /\.(png|jpe?g|webp)/i.test(el.accept),
    );
    if (inDoc) return inDoc;
    if (lastCreatedFileInput) return lastCreatedFileInput;
    return null;
  }

  function findAddIngredientButton() {
    const all = controls();
    const exact = all.find((el) =>
      /^(?:Start|Add ingredients to the prompt box|Add ingredients|Add avatar or ingredients|Ingredients|Add image|Add ingredient)$/i.test(
        label(el),
      ),
    );
    if (exact) return exact;
    const scope = promptContainer();
    const scoped = all.filter((el) => scope.contains(el));
    const list = scoped.length ? scoped : all;
    return (
      list.find((el) =>
        /^(?:add|\+|Add|Upload|Thêm|Tải lên)$/i.test(label(el)),
      ) ||
      list.find((el) =>
        /\b(?:add ingredients|add_photo|add|upload|ingredient)\b/i.test(
          elementText(el),
        ),
      )
    );
  }

  function countAttachedImages() {
    const scope = promptContainer();
    return [...scope.querySelectorAll("img")].filter(
      (img) => visible(img) && (img.naturalWidth > 20 || img.width > 20),
    ).length;
  }

  async function ensureIngredientsMode() {
    // If Flow Agent mode is ON ("Describe your goal"), toggle it OFF to use direct Video generation
    const field = promptField();
    const fieldHint = `${field?.getAttribute?.("aria-label") || ""} ${field?.getAttribute?.("placeholder") || ""}`;
    if (/Describe your goal/i.test(fieldHint)) {
      const agentToggle = controls().find((el) =>
        /^Flow Agent$/i.test(label(el)),
      );
      if (agentToggle) {
        press(agentToggle);
        await pause(500);
      }
    }
    // If there is a Video vs Image toggle, ensure Video is selected
    const videoTab = controls().find(
      (el) =>
        /^Video$/i.test(label(el)) &&
        el.getAttribute("aria-selected") !== "true" &&
        el.getAttribute("aria-pressed") !== "true",
    );
    if (videoTab) {
      press(videoTab);
      await pause(350);
    }
    const modeBtn = findModeButton();
    if (!modeBtn) return;
    if (/Ingredients to Video|Thành phần thành video/i.test(label(modeBtn))) {
      return;
    }
    press(modeBtn);
    await pause(350);
    const ingOption = controls().find((el) =>
      /Ingredients to Video|Thành phần thành video/i.test(label(el)),
    );
    if (ingOption) {
      press(ingOption);
      await pause(400);
    }
  }

  async function configurePortraitFast(mode = "ingredients") {
    const settingsBtn = findSettingsButton();
    if (!settingsBtn) return;
    // Open Settings trigger popover if Video/Image radios aren't already visible
    if (!controls().some((el) => /^(?:videocam)?Video$/i.test(label(el)))) {
      press(settingsBtn);
      await pause(400);
    }

    if (mode === "image") {
      // Switch to Image mode (radio "imageImage")
      const imgOpt = controls().find(
        (el) =>
          /^(?:image)?Image$/i.test(label(el)) &&
          el.getAttribute("role") === "radio",
      );
      if (
        imgOpt &&
        imgOpt.getAttribute("aria-checked") !== "true" &&
        imgOpt.getAttribute("aria-selected") !== "true"
      ) {
        press(imgOpt);
        await pause(350);
      }
      // Aspect ratio 9:16 (check radio first, then dropdown)
      const portraitImgRadio = controls().find(
        (el) =>
          el.getAttribute("role") === "radio" &&
          /(?:9:16|Portrait|Vertical|Khổ dọc)/i.test(label(el)),
      );
      if (portraitImgRadio) {
        if (
          portraitImgRadio.getAttribute("aria-checked") !== "true" &&
          portraitImgRadio.getAttribute("aria-selected") !== "true"
        ) {
          press(portraitImgRadio);
          await pause(250);
        }
      } else {
        const aspectTrigger = controls().find((el) =>
          /^Aspect ratio:/i.test(label(el)),
        );
        if (aspectTrigger && !/9:16|Portrait/i.test(label(aspectTrigger))) {
          press(aspectTrigger);
          await pause(300);
          const pOpt = controls().find(
            (el) =>
              el !== aspectTrigger &&
              /(?:9:16|Portrait)/i.test(elementText(el)),
          );
          if (pOpt) {
            press(pOpt);
            await pause(250);
          }
        }
      }
      const oneOut = controls().find((el) => /^(?:1|x1)$/i.test(label(el)));
      if (oneOut && oneOut.getAttribute("aria-checked") !== "true") {
        press(oneOut);
        await pause(200);
      }
      if (controls().some((el) => /^(?:videocam)?Video$/i.test(label(el)))) {
        press(settingsBtn);
        await pause(250);
      }
      return;
    }

    // 0. Ensure Video mode (radio "videocamVideo")
    const videoOpt = controls().find((el) =>
      /^(?:videocam)?Video$/i.test(label(el)),
    );
    if (
      videoOpt &&
      videoOpt.getAttribute("aria-checked") !== "true" &&
      videoOpt.getAttribute("aria-selected") !== "true" &&
      videoOpt.getAttribute("aria-pressed") !== "true"
    ) {
      press(videoOpt);
      await pause(350);
    }

    // 0.5. Select Frames (for 1-image Start Frame animation!) or Ingredients (for 2-3 images)
    const targetSubModeRe = mode === "frames" ? /Frames/i : /Ingredients/i;
    const subRadio = controls().find(
      (el) =>
        targetSubModeRe.test(label(el)) && el.getAttribute("role") === "radio",
    );
    if (
      subRadio &&
      subRadio.getAttribute("aria-checked") !== "true" &&
      subRadio.getAttribute("aria-selected") !== "true"
    ) {
      press(subRadio);
      await pause(250);
    }

    // 1. Portrait (9:16): match "crop_9_169:16" (no leading word boundary!) or dropdown
    const portraitRadio = controls().find(
      (el) =>
        el.getAttribute("role") === "radio" &&
        /(?:9:16|Portrait|Vertical|Khổ dọc)/i.test(label(el)),
    );
    if (portraitRadio) {
      if (
        portraitRadio.getAttribute("aria-checked") !== "true" &&
        portraitRadio.getAttribute("aria-selected") !== "true"
      ) {
        press(portraitRadio);
        await pause(250);
      }
    } else {
      const aspectTrigger = controls().find((el) =>
        /^Aspect ratio:/i.test(label(el)),
      );
      if (aspectTrigger && !/9:16|Portrait/i.test(label(aspectTrigger))) {
        press(aspectTrigger);
        await pause(300);
        const portraitOpt = controls().find(
          (el) =>
            el !== aspectTrigger &&
            /(?:9:16|Portrait|Vertical|Khổ dọc)/i.test(elementText(el)),
        );
        if (portraitOpt) {
          press(portraitOpt);
          await pause(250);
        }
      }
    }

    // 1.5. Prefer 1080p if available, else 720p (never 360p)
    const hdRadio =
      controls().find(
        (el) =>
          el.getAttribute("role") === "radio" && /^1080p$/i.test(label(el)),
      ) ||
      controls().find(
        (el) =>
          el.getAttribute("role") === "radio" && /^720p$/i.test(label(el)),
      );
    if (
      hdRadio &&
      hdRadio.getAttribute("aria-checked") !== "true" &&
      hdRadio.getAttribute("aria-selected") !== "true"
    ) {
      press(hdRadio);
      await pause(200);
    }

    // 2. Outputs per prompt = x1 (save credits!)
    const oneOut = controls().find((el) =>
      /^(?:1|x1|1 output|1 video)$/i.test(label(el)),
    );
    if (
      oneOut &&
      oneOut.getAttribute("aria-checked") !== "true" &&
      oneOut.getAttribute("aria-selected") !== "true"
    ) {
      press(oneOut);
      await pause(200);
    }

    // 3. Prefer Omni 1.2 Flash for realistic human motion & sharpness, fallback to Veo 3.1 - Lite / Fast
    const modelTrigger = controls().find(
      (el) =>
        /^Select model/i.test(label(el)) ||
        (/\b(?:Omni|Veo)\b/i.test(elementText(el)) &&
          el.getAttribute("aria-haspopup") !== null),
    );
    if (modelTrigger && !/Omni/i.test(elementText(modelTrigger))) {
      press(modelTrigger);
      await pause(300);
      const preferredModel =
        controls().find(
          (el) =>
            el !== modelTrigger &&
            /Omni\s*1\.2\s*Flash|\bOmni\b/i.test(elementText(el)),
        ) ||
        controls().find(
          (el) =>
            el !== modelTrigger &&
            /Veo\s*3(?:\.\d)?\s*[-–]?\s*Lite|\bLite\b/i.test(elementText(el)),
        ) ||
        controls().find(
          (el) =>
            el !== modelTrigger &&
            /Veo\s*3(?:\.\d)?\s*[-–]?\s*Fast|Fast/i.test(elementText(el)),
        );
      if (preferredModel) {
        press(preferredModel);
        await pause(250);
      }
    }

    // Close settings popover
    if (controls().some((el) => /^(?:videocam)?Video$/i.test(label(el)))) {
      press(settingsBtn);
      await pause(250);
    }
  }

  async function fillPrompt(text) {
    const field = await until(promptField, "FLOW_PROMPT_FIELD_MISSING", 10000);
    field.focus();
    if (field.tagName === "TEXTAREA" || field.tagName === "INPUT") {
      const proto =
        field.tagName === "TEXTAREA"
          ? HTMLTextAreaElement.prototype
          : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(field);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand("insertText", false, text);
      field.dispatchEvent(
        new InputEvent("input", { bubbles: true, data: text }),
      );
    }
    await pause(200);
  }

  async function uploadImages(images) {
    // Clear any existing attached ingredient thumbnails / Start Frame in the prompt bar
    const clearBtn = controls().find((el) => /^Clear prompt$/i.test(label(el)));
    if (clearBtn) {
      press(clearBtn);
      await pause(400);
    }
    const scope = promptContainer();
    for (let n = 0; n < 6; n++) {
      const rem = controls().find(
        (el) =>
          scope.contains(el) &&
          /^(?:close|remove|delete|×|x|Xóa|Gỡ)$/i.test(label(el)),
      );
      if (!rem) break;
      press(rem);
      await pause(250);
    }

    const countIngredientChips = () =>
      controls().filter((el) => /^(?:Image\s+)?Ingredient$/i.test(label(el)))
        .length;

    const stamp = Date.now().toString(36).slice(-5);
    for (let i = 0; i < images.length; i++) {
      const beforeImgs = countAttachedImages();
      const beforeChips = countIngredientChips();
      const dataUrl = images[i];
      const binary = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
      const mime = dataUrl.slice(5, dataUrl.indexOf(";"));
      const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
      const fileName = `ing-${stamp}-${i + 1}.jpg`;
      let file = new File([bytes], fileName, {
        type: mime === "image/png" ? "image/png" : "image/jpeg",
      });
      if (mime === "image/webp" || mime === "image/png") {
        try {
          const rawBlob = new Blob([bytes], { type: mime });
          const bmp = await createImageBitmap(rawBlob);
          try {
            const canvas = document.createElement("canvas");
            canvas.width = bmp.width;
            canvas.height = bmp.height;
            canvas.getContext("2d").drawImage(bmp, 0, 0);
            const jpg = await new Promise((r) =>
              canvas.toBlob(r, "image/jpeg", 0.9),
            );
            if (jpg) file = new File([jpg], fileName, { type: "image/jpeg" });
          } finally {
            bmp.close();
          }
        } catch {}
      }

      lastCreatedFileInput = null;
      pickerConsumed = false;
      pendingUploadFile = file;
      let input = findFileInput();
      if (!input) {
        suppressFilePicker = true;
        try {
          let uploadOpt = controls().find((el) =>
            /(?:Upload media|Upload from computer|Upload image|^Upload$|Tải lên|Tải ảnh lên)/i.test(
              label(el),
            ),
          );
          if (!uploadOpt) {
            const addBtn = findAddIngredientButton();
            if (addBtn) {
              press(addBtn);
              await pause(500);
              uploadOpt = controls().find((el) =>
                /(?:Upload media|Upload from computer|Upload image|^Upload$|Tải lên|Tải ảnh lên)/i.test(
                  label(el),
                ),
              );
            }
          }
          if (uploadOpt) {
            press(uploadOpt);
            await pause(500);
          }
          // Wait up to 3s for either showOpenFilePicker to consume or <input type="file"> to appear
          const findEnd = Date.now() + 3000;
          while (!pickerConsumed && !findFileInput() && Date.now() < findEnd) {
            await pause(150);
          }
          input = findFileInput();
        } finally {
          suppressFilePicker = false;
          pendingUploadFile = null;
        }
      } else {
        pendingUploadFile = null;
      }

      if (pickerConsumed) {
        // File already delivered via window.showOpenFilePicker!
      } else if (input) {
        const dt = new DataTransfer();
        dt.items.add(file);
        input.files = dt.files;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
      } else {
        // Fallback: dispatch paste + drop directly onto Flow prompt box ("Start creating or drop media")
        const target = promptField() || promptContainer();
        const dt = new DataTransfer();
        dt.items.add(file);
        try {
          target.focus?.();
          target.dispatchEvent(
            new ClipboardEvent("paste", {
              bubbles: true,
              cancelable: true,
              clipboardData: dt,
            }),
          );
        } catch {}
        for (const type of ["dragenter", "dragover", "drop"]) {
          try {
            target.dispatchEvent(
              new DragEvent(type, {
                bubbles: true,
                cancelable: true,
                dataTransfer: dt,
              }),
            );
          } catch {}
        }
      }

      // Wait for the newly uploaded file to appear in the Flow Assets/Uploads popover
      // (as role="option" containing file.name) and attach it to the prompt!
      // Important: freshly uploaded images undergo a 2-15s safety/face scan before
      // Flow allows selecting them — so retry selecting every ~2.5s across the full 90s window
      // instead of giving up after 4 fast attempts in the first 2 seconds.
      const baseName = file.name.replace(/\.[^.]+$/, "");
      let attached = false;
      let selectAttempts = 0;
      let lastSelectAt = 0;
      const waitEnd = Date.now() + 90000;
      while (Date.now() < waitEnd) {
        const allCtrl = controls();
        const cropSave = allCtrl.find((el) =>
          /^(?:Crop and Save|Crop & Save|Save|Done|Apply|Confirm|Cắt và lưu|Lưu|Xong)$/i.test(
            label(el),
          ),
        );
        if (cropSave) {
          cropSave.click();
          await pause(600);
          continue;
        }
        if (
          countAttachedImages() > beforeImgs ||
          countIngredientChips() > beforeChips
        ) {
          attached = true;
          break;
        }

        const opt = allCtrl.find(
          (el) =>
            el.getAttribute("role") === "option" &&
            label(el).includes(baseName),
        );
        const now = Date.now();
        if (opt && now - lastSelectAt >= 2000) {
          lastSelectAt = now;
          selectAttempts += 1;
          opt.scrollIntoView?.({ block: "nearest" });
          const innerTarget =
            opt.querySelector?.("button, img, [role='checkbox']") || opt;
          const isSelected =
            opt.getAttribute("aria-selected") === "true" ||
            opt.getAttribute("data-state") === "checked";

          if (!isSelected) {
            const mode = selectAttempts % 4;
            if (mode === 1) {
              opt.click();
            } else if (mode === 2) {
              press(innerTarget);
            } else if (mode === 3) {
              press(opt);
            } else {
              opt.focus?.();
              opt.dispatchEvent(
                new KeyboardEvent("keydown", {
                  key: "Enter",
                  code: "Enter",
                  keyCode: 13,
                  bubbles: true,
                  cancelable: true,
                }),
              );
              opt.dispatchEvent(
                new KeyboardEvent("keyup", {
                  key: "Enter",
                  code: "Enter",
                  keyCode: 13,
                  bubbles: true,
                  cancelable: true,
                }),
              );
            }
            await pause(550);
          }

          if (
            countAttachedImages() > beforeImgs ||
            countIngredientChips() > beforeChips
          ) {
            attached = true;
            break;
          }

          const addBtn = controls().find((el) =>
            /^Add to prompt$/i.test(label(el)),
          );
          if (
            addBtn &&
            !addBtn.disabled &&
            addBtn.getAttribute("aria-disabled") !== "true"
          ) {
            addBtn.click();
            await pause(300);
            if (
              countAttachedImages() <= beforeImgs &&
              countIngredientChips() <= beforeChips
            ) {
              press(addBtn);
            }
            await pause(650);
          }
          if (
            countAttachedImages() > beforeImgs ||
            countIngredientChips() > beforeChips
          ) {
            attached = true;
            break;
          }
          continue;
        } else if (!opt && waitEnd - Date.now() < 84000) {
          // If popover was closed before attachment, re-open "+" menu so we can select the uploaded asset
          const hasPopover = allCtrl.some(
            (el) =>
              el.getAttribute("role") === "option" ||
              /^Add to prompt$/i.test(label(el)),
          );
          if (!hasPopover && now - lastSelectAt >= 3000) {
            lastSelectAt = now;
            const reopenBtn = findAddIngredientButton();
            if (reopenBtn) {
              press(reopenBtn);
              await pause(600);
              continue;
            }
          }
          const uploadsTab = allCtrl.find(
            (el) =>
              /drive_folder_uploadUploads|^Uploads$/i.test(label(el)) &&
              el.getAttribute("role") === "tab" &&
              el.getAttribute("aria-selected") !== "true",
          );
          if (uploadsTab) {
            uploadsTab.click();
            await pause(500);
          }
        }
        await pause(400);
      }
      if (
        !attached &&
        countAttachedImages() <= beforeImgs &&
        countIngredientChips() <= beforeChips
      ) {
        throw error("FLOW_INGREDIENT_NOT_ATTACHED");
      }
      await pause(500);
    }
  }

  let busy = false;

  function inspect() {
    const scope = promptContainer();
    return {
      ok: true,
      engine: "flow-ui",
      url: location.pathname,
      videoUrls: allVideoUrls(),
      capturedVideoUrls: capturedVideoUrls.slice(-10),
      modeButton: findModeButton() ? safe(label(findModeButton())) : null,
      settingsButton: findSettingsButton()
        ? safe(label(findSettingsButton()))
        : null,
      generateButton: findGenerateButton()
        ? safe(label(findGenerateButton()))
        : null,
      attachedImages: countAttachedImages(),
      galleryImages: [...document.querySelectorAll("img")]
        .filter(
          (img) =>
            visible(img) &&
            !promptContainer().contains(img) &&
            img.naturalWidth >= 80,
        )
        .slice(0, 8)
        .map((img) => ({
          w: img.naturalWidth,
          h: img.naturalHeight,
          src: String(img.currentSrc || img.src || "").slice(0, 120),
        })),
      controls: controls()
        .slice(0, 120)
        .map((el) => ({
          label: safe(label(el)),
          role: el.getAttribute("role") || el.tagName.toLowerCase(),
          inPrompt: scope.contains(el),
          disabled:
            el.disabled === true || el.getAttribute("aria-disabled") === "true",
        })),
      fields: [
        ...document.querySelectorAll('input,textarea,[contenteditable="true"]'),
      ]
        .filter((el) => visible(el) || el.type === "file")
        .slice(0, 25)
        .map((el) => ({
          label: safe(
            el.getAttribute("aria-label") ||
              el.getAttribute("placeholder") ||
              "",
          ),
          type: el.type || el.tagName.toLowerCase(),
          accept: el.type === "file" ? safe(el.accept) : "",
        })),
    };
  }

  async function generate(job) {
    const images = Array.isArray(job?.images)
      ? job.images
      : job?.image
        ? [job.image]
        : [];
    const prompt = String(job?.prompt || "").trim();
    if (!prompt || !images.length) throw error("FLOW_INVALID_INPUT");

    const beforeDomVideos = new Set(allVideoUrls());
    const beforeNetVideos = new Set(capturedVideoUrls);
    const getGalleryImgSrcs = () =>
      [...document.querySelectorAll("img")]
        .filter(
          (img) =>
            visible(img) &&
            img.naturalWidth >= 150 &&
            !promptContainer().contains(img),
        )
        .map((img) => img.currentSrc || img.src || "")
        .filter(Boolean);
    const beforeGalleryImgs = new Set(getGalleryImgSrcs());

    // Use Frames mode when animating 1 pre-composed try-on photo (locks face & room 98%!),
    // or Ingredients mode when combining 2-3 separate images.
    const flowMode =
      job?.flowMode === "image"
        ? "image"
        : images.length === 1
          ? "frames"
          : "ingredients";
    await ensureIngredientsMode();
    await configurePortraitFast(flowMode);
    await uploadImages(images);
    await fillPrompt(prompt);

    // Ironclad safety guard: NEVER click Start generation unless at least 1 image/Start Frame
    // is actually attached in the prompt bar (prevents accidental Text-to-Video with random person!).
    const hasAttachedMedia =
      controls().some((el) => /^(?:Image\s+)?Ingredient$/i.test(label(el))) ||
      countAttachedImages() > 0;
    if (!hasAttachedMedia) {
      throw error("FLOW_START_FRAME_MISSING");
    }

    const genBtn = await until(
      () => {
        const b = findGenerateButton();
        return b && !b.disabled && b.getAttribute("aria-disabled") !== "true"
          ? b
          : null;
      },
      "FLOW_GENERATE_NOT_READY",
      20000,
    );

    // Close any open asset/settings popover before clicking Start generation so first click isn't swallowed
    if (controls().some((el) => /^Add to prompt$/i.test(label(el)))) {
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          code: "Escape",
          keyCode: 27,
          bubbles: true,
        }),
      );
      await pause(300);
    }

    // Snapshot existing gallery images RIGHT BEFORE clicking Start generation
    // (never overwrite beforeGalleryImgs AFTER clicking, because fast Flow Image generations finish in 3-5s!)
    for (const u of getGalleryImgSrcs()) beforeGalleryImgs.add(u);
    const beforeCardCount = document.querySelectorAll("img, video").length;

    // Click Start generation and verify submission actually started (retry up to 3x if swallowed by focus/popover)
    for (let submitTry = 0; submitTry < 3; submitTry++) {
      const btn = findGenerateButton();
      if (
        !btn ||
        btn.disabled ||
        btn.getAttribute("aria-disabled") === "true"
      ) {
        break;
      }
      if (submitTry === 0) {
        btn.click();
      } else if (submitTry === 1) {
        press(btn);
      } else {
        const pf = promptField();
        if (pf) {
          pf.focus();
          pf.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Enter",
              code: "Enter",
              keyCode: 13,
              bubbles: true,
              cancelable: true,
            }),
          );
        }
        btn.click();
      }
      await pause(2200);
      const afterCards = document.querySelectorAll("img, video").length;
      const btnAfter = findGenerateButton();
      const started =
        afterCards > beforeCardCount ||
        !btnAfter ||
        btnAfter.disabled ||
        btnAfter.getAttribute("aria-disabled") === "true" ||
        /\b\d{1,2}%\b/.test(document.body.innerText);
      if (started) break;
    }

    const beforeBlockedCount = (
      document.body.innerText.match(
        /This result was blocked|You will be refunded/gi,
      ) || []
    ).length;

    if (flowMode === "image") {
      // Flow Image mode (Imagen / Nano Banana): pause 1.5s then immediately watch for the new gallery <img>
      await pause(1500);
      const imgEnd = Date.now() + 2 * 60 * 1000;
      while (Date.now() < imgEnd) {
        const nowBlocked = (
          document.body.innerText.match(
            /This result was blocked|You will be refunded/gi,
          ) || []
        ).length;
        if (nowBlocked > beforeBlockedCount) {
          throw error("FLOW_SAFETY_BLOCKED_REFUNDED", false);
        }
        const foundImg = [...document.querySelectorAll("img")].find((img) => {
          if (!visible(img) || !img.complete) return false;
          // Reject 128x128 square loading spinners & UI icons; accept portrait thumbnails (>=180x220) or high-res images (>=400px)
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          const isSmallSquare = w < 400 && Math.abs(w - h) <= 24;
          if (isSmallSquare || w < 180 || h < 220) return false;
          if (promptContainer().contains(img)) return false;
          const src = img.currentSrc || img.src || "";
          if (!src || beforeGalleryImgs.has(src) || returnedUrls.has(src))
            return false;
          if (/spinner|loading|loader|\.svg(?:\?|$)/i.test(src)) return false;
          return true;
        });
        if (foundImg) {
          const rawDomSrc = foundImg.currentSrc || foundImg.src;
          let bestSrc = normalizeFullResImageUrl(rawDomSrc);
          const bestW = foundImg.naturalWidth || 0;
          const bestH = foundImg.naturalHeight || 0;
          returnedUrls.add(rawDomSrc);
          returnedUrls.add(bestSrc);
          const netImages = capturedImageUrls.filter(
            (u) => !beforeNetImages.has(u) && !returnedUrls.has(u),
          );
          for (const u of netImages) returnedUrls.add(u);
          const candidateUrls = [
            ...netImages.filter((u) => u.startsWith("data:image/")),
            ...netImages.filter(
              (u) =>
                !u.startsWith("data:image/") &&
                /storage\.googleapis\.com|googleusercontent\.com/i.test(u),
            ),
            ...netImages.filter(
              (u) =>
                !u.startsWith("data:image/") &&
                !/storage\.googleapis\.com|googleusercontent\.com/i.test(u),
            ),
            bestSrc,
            rawDomSrc,
          ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i);
          // Grid thumbnails in Flow are 288x512 WebP, but FIFE URLs (flow.google.com/asb/...=s0
          // or googleusercontent.com/...=s0) serve Full-Res directly without needing a lightbox click!
          const hasDirectFullResUrl = candidateUrls.some(
            (u) =>
              /^data:image\//i.test(u) ||
              (/(?:flow\.google\.com\/asb\/|googleusercontent\.com)/i.test(u) &&
                /=s0(?=[?#]|$)/.test(u)),
          );
          if (bestW < 640 && bestH < 1000 && !hasDirectFullResUrl) {
            foundImg.scrollIntoView?.({ block: "center" });
            await pause(250);
            const rect = foundImg.getBoundingClientRect();
            return {
              ok: true,
              kind: "image",
              needsTrustedClick: true,
              clickX: Math.round(rect.left + rect.width / 2),
              clickY: Math.round(rect.top + rect.height / 2),
              url: candidateUrls[0] || bestSrc,
              candidateUrls,
              width: bestW,
              height: bestH,
              engine: "flow-image",
            };
          }
          await pause(600);
          return {
            ok: true,
            kind: "image",
            url: candidateUrls[0] || bestSrc,
            candidateUrls,
            width: bestW || 1080,
            height: bestH || 1920,
            engine: "flow-image",
          };
        }
        await pause(1000);
      }
      throw error("FLOW_IMAGE_GENERATE_TIMEOUT", true);
    }

    // Veo 3.1 takes at least ~25s to render a new 8s clip; any gallery/API video URLs
    // observed in the first 20s are pre-existing project clips and must be ignored!
    const warmupEnd = Date.now() + 12000;
    while (Date.now() < warmupEnd) {
      for (const u of allVideoUrls()) beforeDomVideos.add(u);
      for (const u of capturedVideoUrls) beforeNetVideos.add(u);
      await pause(1000);
    }

    // Wait up to 8 minutes for a NEW video URL (DOM <video>, captured API URL, or new gallery card)
    const end = Date.now() + 8 * 60 * 1000;
    let openedNewCard = false;
    while (Date.now() < end) {
      const nowBlockedCount = (
        document.body.innerText.match(
          /This result was blocked|You will be refunded/gi,
        ) || []
      ).length;
      if (nowBlockedCount > beforeBlockedCount) {
        throw error("FLOW_SAFETY_BLOCKED_REFUNDED", false);
      }
      const domNew = allVideoUrls().find(
        (u) => !beforeDomVideos.has(u) && !returnedUrls.has(u),
      );
      if (domNew) {
        returnedUrls.add(domNew);
        await pause(1000);
        let finalUrl = domNew;
        let outW = 720;
        let outH = 1280;
        // Attempt true 1080p download/upscale from Flow's Download menu
        const dlBtn = controls().find(
          (el) =>
            /^(?:download\s*)?Download(?:\s|$)|Tải xuống/i.test(label(el)) ||
            /^Download$/i.test(elementText(el)),
        );
        if (dlBtn) {
          press(dlBtn);
          await pause(500);
          const opt1080 = controls().find(
            (el) =>
              el !== dlBtn && /1080p/i.test(`${label(el)} ${elementText(el)}`),
          );
          if (opt1080) {
            const seenNetBefore1080 = new Set(capturedVideoUrls);
            let interceptedUrl = "";
            const origAnchorClick = HTMLAnchorElement.prototype.click;
            HTMLAnchorElement.prototype.click = function () {
              if (
                this.href &&
                (this.href.startsWith("https://") ||
                  this.href.startsWith("blob:"))
              ) {
                interceptedUrl = this.href;
                return; // Capture URL without triggering a duplicate browser download
              }
              return origAnchorClick.apply(this, arguments);
            };
            try {
              press(opt1080);
              const dlDeadline = Date.now() + 35_000;
              while (Date.now() < dlDeadline) {
                if (interceptedUrl && interceptedUrl !== domNew) {
                  finalUrl = interceptedUrl;
                  outW = 1080;
                  outH = 1920;
                  returnedUrls.add(finalUrl);
                  break;
                }
                const net1080 = capturedVideoUrls.find(
                  (u) =>
                    !seenNetBefore1080.has(u) &&
                    u !== domNew &&
                    !returnedUrls.has(u),
                );
                if (net1080) {
                  finalUrl = net1080;
                  outW = 1080;
                  outH = 1920;
                  returnedUrls.add(finalUrl);
                  break;
                }
                await pause(800);
              }
            } finally {
              HTMLAnchorElement.prototype.click = origAnchorClick;
            }
          }
        }
        if (openedNewCard) {
          document.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              code: "Escape",
              keyCode: 27,
              bubbles: true,
            }),
          );
        }
        return {
          ok: true,
          url: finalUrl,
          width: outW,
          height: outH,
          engine: "flow-ui",
        };
      }
      const netNew = capturedVideoUrls.find(
        (u) => !beforeNetVideos.has(u) && !returnedUrls.has(u),
      );
      if (netNew) {
        returnedUrls.add(netNew);
        await pause(1200);
        return {
          ok: true,
          url: netNew,
          width: 720,
          height: 1280,
          engine: "flow-ui",
        };
      }
      // If a brand-new gallery thumbnail card appeared (Flow renders a static thumbnail until hovered/clicked),
      // hover & click it to mount its <video> player and extract the exact MP4 URL!
      if (!openedNewCard) {
        const newImg = [...document.querySelectorAll("img")].find(
          (img) =>
            visible(img) &&
            img.naturalWidth >= 150 &&
            !promptContainer().contains(img) &&
            (img.currentSrc || img.src) &&
            !beforeGalleryImgs.has(img.currentSrc || img.src),
        );
        if (newImg) {
          const card = newImg.closest('button,[role="button"],a,div') || newImg;
          card.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
          card.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
          await pause(800);
          if (!allVideoUrls().some((u) => !beforeDomVideos.has(u))) {
            press(card);
            openedNewCard = true;
            await pause(1500);
          }
        }
      }
      await pause(1500);
    }
    throw error("FLOW_GENERATE_TIMEOUT", true);
  }

  async function prepareGenerate(job) {
    const prompt = String(job?.prompt || "").trim();
    const images = Array.isArray(job?.images)
      ? job.images.filter((s) => typeof s === "string" && s.startsWith("data:"))
      : job?.image
        ? [job.image]
        : [];
    if (!prompt) throw error("FLOW_PROMPT_MISSING");
    if (!images.length) throw error("FLOW_IMAGE_MISSING");

    const beforeDomVideos = new Set(allVideoUrls());
    const beforeNetVideos = new Set(capturedVideoUrls);
    const getGalleryImgSrcs = () =>
      [...document.querySelectorAll("img")]
        .filter(
          (img) =>
            visible(img) &&
            img.naturalWidth >= 150 &&
            !promptContainer().contains(img),
        )
        .map((img) => img.currentSrc || img.src || "")
        .filter(Boolean);
    const beforeGalleryImgs = new Set(getGalleryImgSrcs());

    const flowMode =
      job?.flowMode === "image"
        ? "image"
        : images.length === 1
          ? "frames"
          : "ingredients";
    await ensureIngredientsMode();
    await configurePortraitFast(flowMode);
    await uploadImages(images);
    await fillPrompt(prompt);

    const hasAttachedMedia =
      controls().some((el) => /^(?:Image\s+)?Ingredient$/i.test(label(el))) ||
      countAttachedImages() > 0;
    if (!hasAttachedMedia) {
      throw error("FLOW_START_FRAME_MISSING");
    }

    const genBtn = await until(
      () => {
        const b = findGenerateButton();
        return b && !b.disabled && b.getAttribute("aria-disabled") !== "true"
          ? b
          : null;
      },
      "FLOW_GENERATE_NOT_READY",
      20000,
    );

    if (controls().some((el) => /^Add to prompt$/i.test(label(el)))) {
      document.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          code: "Escape",
          keyCode: 27,
          bubbles: true,
        }),
      );
      await pause(300);
    }

    for (const u of getGalleryImgSrcs()) beforeGalleryImgs.add(u);
    const beforeGalleryCount = getGalleryImgSrcs().length;
    const beforeBlockedCount = (
      document.body.innerText.match(
        /This result was blocked|You will be refunded/gi,
      ) || []
    ).length;

    genBtn.scrollIntoView?.({ block: "center" });
    await pause(150);
    const rect = genBtn.getBoundingClientRect();
    window.__affFlowPendingRun = {
      flowMode,
      beforeDomVideos,
      beforeNetVideos,
      beforeNetImages: new Set(capturedImageUrls),
      beforeGalleryImgs,
      beforeGalleryCount,
      beforeBlockedCount,
    };
    return {
      ok: true,
      flowMode,
      clickX: Math.round(rect.left + rect.width / 2),
      clickY: Math.round(rect.top + rect.height / 2),
    };
  }

  async function waitGenerate() {
    const ctx = window.__affFlowPendingRun;
    if (!ctx) throw error("FLOW_PENDING_RUN_MISSING");
    const {
      flowMode,
      beforeDomVideos,
      beforeNetVideos,
      beforeNetImages = new Set(),
      beforeGalleryImgs,
      beforeGalleryCount = 0,
      beforeBlockedCount,
    } = ctx;
    const getGalleryImgSrcs = () =>
      [...document.querySelectorAll("img")]
        .filter(
          (img) =>
            visible(img) &&
            img.naturalWidth >= 150 &&
            !promptContainer().contains(img),
        )
        .map((img) => img.currentSrc || img.src || "")
        .filter(Boolean);

    if (flowMode === "image") {
      await pause(1500);
      const imgEnd = Date.now() + 2 * 60 * 1000;
      while (Date.now() < imgEnd) {
        const nowBlocked = (
          document.body.innerText.match(
            /This result was blocked|You will be refunded/gi,
          ) || []
        ).length;
        if (nowBlocked > beforeBlockedCount) {
          throw error("FLOW_SAFETY_BLOCKED_REFUNDED", false);
        }
        const foundImg = [...document.querySelectorAll("img")].find((img) => {
          if (!visible(img) || !img.complete) return false;
          const w = img.naturalWidth;
          const h = img.naturalHeight;
          const isSmallSquare = w < 400 && Math.abs(w - h) <= 24;
          if (isSmallSquare || w < 180 || h < 220) return false;
          if (promptContainer().contains(img)) return false;
          const src = img.currentSrc || img.src || "";
          if (!src || beforeGalleryImgs.has(src) || returnedUrls.has(src))
            return false;
          if (/spinner|loading|loader|\.svg(?:\?|$)/i.test(src)) return false;
          return true;
        });
        if (foundImg) {
          const rawDomSrc = foundImg.currentSrc || foundImg.src;
          let bestSrc = normalizeFullResImageUrl(rawDomSrc);
          const bestW = foundImg.naturalWidth || 0;
          const bestH = foundImg.naturalHeight || 0;
          returnedUrls.add(rawDomSrc);
          returnedUrls.add(bestSrc);
          const netImages = capturedImageUrls.filter(
            (u) => !beforeNetImages.has(u) && !returnedUrls.has(u),
          );
          for (const u of netImages) returnedUrls.add(u);
          const candidateUrls = [
            ...netImages.filter((u) => u.startsWith("data:image/")),
            ...netImages.filter(
              (u) =>
                !u.startsWith("data:image/") &&
                /storage\.googleapis\.com|googleusercontent\.com/i.test(u),
            ),
            ...netImages.filter(
              (u) =>
                !u.startsWith("data:image/") &&
                !/storage\.googleapis\.com|googleusercontent\.com/i.test(u),
            ),
            bestSrc,
            rawDomSrc,
          ].filter((u, i, arr) => Boolean(u) && arr.indexOf(u) === i);
          // Grid thumbnails in Flow are 288x512 WebP, but FIFE URLs (flow.google.com/asb/...=s0
          // or googleusercontent.com/...=s0) serve Full-Res directly without needing a lightbox click!
          const hasDirectFullResUrl = candidateUrls.some(
            (u) =>
              /^data:image\//i.test(u) ||
              (/(?:flow\.google\.com\/asb\/|googleusercontent\.com)/i.test(u) &&
                /=s0(?=[?#]|$)/.test(u)),
          );
          if (bestW < 640 && bestH < 1000 && !hasDirectFullResUrl) {
            foundImg.scrollIntoView?.({ block: "center" });
            await pause(250);
            const rect = foundImg.getBoundingClientRect();
            return {
              ok: true,
              kind: "image",
              needsTrustedClick: true,
              clickX: Math.round(rect.left + rect.width / 2),
              clickY: Math.round(rect.top + rect.height / 2),
              url: candidateUrls[0] || bestSrc,
              candidateUrls,
              width: bestW,
              height: bestH,
              engine: "flow-image",
            };
          }
          await pause(600);
          return {
            ok: true,
            kind: "image",
            url: candidateUrls[0] || bestSrc,
            candidateUrls,
            width: bestW || 1080,
            height: bestH || 1920,
            engine: "flow-image",
          };
        }
        await pause(1000);
      }
      throw error("FLOW_IMAGE_GENERATE_TIMEOUT", true);
    }

    if (!ctx.warmedUp) {
      ctx.startedAt = Date.now();
      const warmupEnd = Date.now() + 12000;
      while (Date.now() < warmupEnd) {
        for (const u of allVideoUrls()) beforeDomVideos.add(u);
        for (const u of capturedVideoUrls) beforeNetVideos.add(u);
        await pause(1000);
      }
      ctx.warmedUp = true;
      ctx.deadline = Date.now() + 8 * 60 * 1000;
    }

    const end = ctx.deadline || Date.now() + 8 * 60 * 1000;
    let lastCardClickAt = ctx.lastCardClickAt || 0;
    let openedNewCard = false;
    while (Date.now() < end) {
      const nowBlockedCount = (
        document.body.innerText.match(
          /This result was blocked|You will be refunded/gi,
        ) || []
      ).length;
      if (nowBlockedCount > beforeBlockedCount) {
        throw error("FLOW_SAFETY_BLOCKED_REFUNDED", false);
      }
      const domNew = allVideoUrls().find(
        (u) => !beforeDomVideos.has(u) && !returnedUrls.has(u),
      );
      if (domNew) {
        returnedUrls.add(domNew);
        await pause(1000);
        let finalUrl = domNew;
        let outW = 720;
        let outH = 1280;
        // Attempt true 1080p download/upscale from Flow's Download menu
        const dlBtn = controls().find(
          (el) =>
            /^(?:download\s*)?Download(?:\s|$)|Tải xuống/i.test(label(el)) ||
            /^Download$/i.test(elementText(el)),
        );
        if (dlBtn) {
          press(dlBtn);
          await pause(500);
          const opt1080 = controls().find(
            (el) =>
              el !== dlBtn && /1080p/i.test(`${label(el)} ${elementText(el)}`),
          );
          if (opt1080) {
            const seenNetBefore1080 = new Set(capturedVideoUrls);
            let interceptedUrl = "";
            const origAnchorClick = HTMLAnchorElement.prototype.click;
            HTMLAnchorElement.prototype.click = function () {
              if (
                this.href &&
                (this.href.startsWith("https://") ||
                  this.href.startsWith("blob:"))
              ) {
                interceptedUrl = this.href;
                return; // Capture URL without triggering a duplicate browser download
              }
              return origAnchorClick.apply(this, arguments);
            };
            try {
              press(opt1080);
              const dlDeadline = Date.now() + 35_000;
              while (Date.now() < dlDeadline) {
                if (interceptedUrl && interceptedUrl !== domNew) {
                  finalUrl = interceptedUrl;
                  outW = 1080;
                  outH = 1920;
                  returnedUrls.add(finalUrl);
                  break;
                }
                const net1080 = capturedVideoUrls.find(
                  (u) =>
                    !seenNetBefore1080.has(u) &&
                    u !== domNew &&
                    !returnedUrls.has(u),
                );
                if (net1080) {
                  finalUrl = net1080;
                  outW = 1080;
                  outH = 1920;
                  returnedUrls.add(finalUrl);
                  break;
                }
                await pause(800);
              }
            } finally {
              HTMLAnchorElement.prototype.click = origAnchorClick;
            }
          }
        }
        if (openedNewCard) {
          document.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              code: "Escape",
              keyCode: 27,
              bubbles: true,
            }),
          );
        }
        return {
          ok: true,
          url: finalUrl,
          width: outW,
          height: outH,
          engine: "flow-ui",
        };
      }
      const netNew = capturedVideoUrls.find(
        (u) => !beforeNetVideos.has(u) && !returnedUrls.has(u),
      );
      if (netNew) {
        returnedUrls.add(netNew);
        await pause(1200);
        return {
          ok: true,
          url: netNew,
          width: 720,
          height: 1280,
          engine: "flow-ui",
        };
      }
      if (Date.now() - lastCardClickAt >= 12000) {
        const galleryCandidates = [...document.querySelectorAll("img")].filter(
          (img) => {
            if (!visible(img) || !img.complete) return false;
            const w = img.naturalWidth;
            const h = img.naturalHeight;
            if (w < 180 || h < 220) return false;
            if (w < 400 && Math.abs(w - h) <= 24) return false;
            if (promptContainer().contains(img)) return false;
            const r = img.getBoundingClientRect();
            // Exclude tiny left-sidebar thumbnails (e.g. 40px wide at x=40)
            if (r.width < 100 || r.height < 140 || r.left < 120) return false;
            const src = img.currentSrc || img.src || "";
            if (!src || /spinner|loading|loader|\.svg(?:\?|$)/i.test(src))
              return false;
            return true;
          },
        );
        // Pick first unseen thumbnail, OR if gallery grew (Flow puts newest video at index 0!),
        // OR after 40s elapsed check the leftmost real gallery card in case it replaced a placeholder!
        const elapsedMs = Date.now() - (ctx.startedAt || 0);
        const newImg =
          galleryCandidates.find(
            (img) => !beforeGalleryImgs.has(img.currentSrc || img.src || ""),
          ) ||
          (galleryCandidates.length > beforeGalleryCount
            ? galleryCandidates[0]
            : null) ||
          (elapsedMs >= 40_000 ? galleryCandidates[0] : null);
        if (newImg) {
          lastCardClickAt = Date.now();
          ctx.lastCardClickAt = lastCardClickAt;
          newImg.scrollIntoView?.({ block: "center" });
          await pause(250);
          // Hovering a finished video card on flow.google.com immediately mounts <video src="...=mm,22,18,15">!
          const card = newImg.closest('button,[role="button"],a,div') || newImg;
          card.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
          card.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
          await pause(1200);
          const hoveredNew = allVideoUrls().find(
            (u) => !beforeDomVideos.has(u) && !returnedUrls.has(u),
          );
          const rect = newImg.getBoundingClientRect();
          if (rect.width >= 100 && rect.height >= 140) {
            // Always hand off to controller.js so trustedClick can open the detail viewer
            // and trigger Google Flow's native Download -> 1080p upscale automatically!
            return {
              ok: true,
              kind: "video-card",
              needsTrustedClick: true,
              clickX: Math.round(rect.left + rect.width / 2),
              clickY: Math.round(rect.top + rect.height / 2),
              fallbackUrl: hoveredNew || "",
              knownUrls: [
                ...beforeDomVideos,
                ...beforeNetVideos,
                ...returnedUrls,
              ].slice(-40),
              engine: "flow-ui",
            };
          }
          if (hoveredNew) {
            returnedUrls.add(hoveredNew);
            return {
              ok: true,
              url: hoveredNew,
              width: 720,
              height: 1280,
              engine: "flow-ui",
            };
          }
        }
      }
      await pause(1500);
    }
    throw error("FLOW_GENERATE_TIMEOUT", true);
  }

  const api = Object.freeze({
    build: BUILD,
    dispose: () => {
      window.fetch = nativeFetch;
      XMLHttpRequest.prototype.open = xhrOpen;
      XMLHttpRequest.prototype.send = xhrSend;
      HTMLInputElement.prototype.click = origInputClick;
      if (origShowOpenFilePicker) {
        try {
          window.showOpenFilePicker = origShowOpenFilePicker;
        } catch {}
      }
    },
    status: () => ({
      version: 1,
      build: BUILD,
      engine: "flow-ui",
      ready: isFlowPath() && !!promptField() && !busy,
      busy,
    }),
    run: async (action, job) => {
      if (!isFlowPath())
        return { ok: false, code: "FLOW_PAGE_REQUIRED", uncertain: false };
      if (action === "inspect") return inspect();
      if (busy) return { ok: false, code: "FLOW_UI_BUSY", uncertain: false };
      busy = true;
      try {
        if (action === "select-create") {
          await ensureIngredientsMode();
          return inspect();
        }
        if (action === "open-settings") {
          const sb = findSettingsButton();
          if (sb) {
            press(sb);
            await pause(400);
          }
          return inspect();
        }
        if (action === "extract-fullres-image") {
          const beforeNetSnapshot = new Set(capturedImageUrls);
          const deadline = Date.now() + 8000;
          let hiUrl = "";
          let hiW = 0;
          let hiH = 0;
          let triedDownload = false;
          const extraUrls = [];
          while (Date.now() < deadline) {
            const freshNet = capturedImageUrls.filter(
              (u) => !beforeNetSnapshot.has(u),
            );
            for (const u of freshNet) {
              if (!extraUrls.includes(u)) extraUrls.push(u);
            }
            const hiImg = [...document.querySelectorAll("img")]
              .filter((img) => {
                if (!visible(img) || !img.complete) return false;
                if (promptContainer().contains(img)) return false;
                const s = img.currentSrc || img.src || "";
                if (!s || /spinner|loading|loader|\.svg(?:\?|$)/i.test(s))
                  return false;
                return img.naturalWidth >= 500 || img.naturalHeight >= 800;
              })
              .sort(
                (a, b) =>
                  b.naturalWidth * b.naturalHeight -
                  a.naturalWidth * a.naturalHeight,
              )[0];
            if (hiImg) {
              hiUrl = normalizeFullResImageUrl(hiImg.currentSrc || hiImg.src);
              hiW = hiImg.naturalWidth;
              hiH = hiImg.naturalHeight;
              break;
            }
            if (!triedDownload && Date.now() > deadline - 5000) {
              const dlBtn = controls().find(
                (el) =>
                  /^(?:download\s*)?Download(?:\s|$)|Tải xuống/i.test(
                    label(el),
                  ) || /^Download$/i.test(elementText(el)),
              );
              if (dlBtn) {
                triedDownload = true;
                const origAnchorClick = HTMLAnchorElement.prototype.click;
                let capturedHref = "";
                HTMLAnchorElement.prototype.click = function () {
                  if (
                    this.href &&
                    /^https?:|^blob:|^data:image\//i.test(this.href)
                  ) {
                    capturedHref = this.href;
                    return;
                  }
                  return origAnchorClick.apply(this, arguments);
                };
                try {
                  press(dlBtn);
                  await pause(700);
                  if (!capturedHref) {
                    const optHi = controls().find(
                      (el) =>
                        el !== dlBtn &&
                        /(?:original|full|2k|1k|png|jpg|high)/i.test(
                          `${label(el)} ${elementText(el)}`,
                        ),
                    );
                    if (optHi) {
                      press(optHi);
                      await pause(1200);
                    }
                  }
                } finally {
                  HTMLAnchorElement.prototype.click = origAnchorClick;
                }
                if (capturedHref) {
                  hiUrl = normalizeFullResImageUrl(capturedHref);
                  hiW = 1080;
                  hiH = 1920;
                  break;
                }
              }
            }
            await pause(350);
          }
          if (!hiUrl && extraUrls.length) {
            hiUrl = extraUrls[extraUrls.length - 1];
          }
          document.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              code: "Escape",
              keyCode: 27,
              bubbles: true,
            }),
          );
          await pause(500);
          return {
            ok: Boolean(hiUrl),
            url: hiUrl,
            candidateUrls: [hiUrl, ...extraUrls].filter(Boolean),
            width: hiW,
            height: hiH,
          };
        }
        if (action === "get-video-cards") {
          const mediaEls = [...document.querySelectorAll("video, img")].filter((el) => {
            if (!visible(el)) return false;
            if (el.tagName === "IMG" && (!el.complete || el.naturalWidth < 150))
              return false;
            if (promptContainer().contains(el)) return false;
            const r = el.getBoundingClientRect();
            return r.width >= 100 && r.height >= 140 && r.left >= 120;
          });
          // Deduplicate overlapping <video> + poster <img> inside the same card
          const rawCards = [];
          for (const el of mediaEls) {
            const r = el.getBoundingClientRect();
            const cx = Math.round(r.left + r.width / 2);
            const cy = Math.round(r.top + r.height / 2);
            if (rawCards.some((c) => Math.abs(c.x - cx) < 35 && Math.abs(c.y - cy) < 35))
              continue;
            const tile = el.closest('[role="button"], button, a, article, li') || el.parentElement;
            const tileText = (tile?.innerText || "").trim();
            const isVideoTile =
              el.tagName === "VIDEO" ||
              Boolean(tile?.querySelector("video")) ||
              /\b0:\d{2}\b/.test(tileText) ||
              /play_arrow|videocam|video/i.test(tile?.innerHTML || "");
            rawCards.push({
              el,
              isVideoTile,
              x: cx,
              y: cy,
              w: Math.round(r.width),
              h: Math.round(r.height),
            });
          }
          // Prioritize actual video tiles so image Start Frames don't consume the 3-card harvest slots!
          const prioritized = [
            ...rawCards.filter((c) => c.isVideoTile),
            ...rawCards.filter((c) => !c.isVideoTile),
          ].slice(0, 3);
          for (const item of prioritized) {
            const c =
              item.el.closest('button,[role="button"],a,div') || item.el;
            c.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
            c.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
            await pause(450);
          }
          const cards = prioritized.map(({ x, y, w, h }) => ({ x, y, w, h }));
          return { ok: true, videosTab: null, cards };
        }
        if (action === "prepare-1080p-capture") {
          const origClick =
            window.__affOrigAnchorClick || HTMLAnchorElement.prototype.click;
          window.__affOrigAnchorClick = origClick;
          window.__affIntercepted1080Url = "";
          window.__affNetBefore1080 = new Set(capturedVideoUrls);
          HTMLAnchorElement.prototype.click = function () {
            if (
              this.href &&
              (this.href.startsWith("https://") || this.href.startsWith("blob:"))
            ) {
              window.__affIntercepted1080Url = this.href;
              return;
            }
            return origClick.apply(this, arguments);
          };
          return { ok: true };
        }
        if (action === "wait-1080p-capture") {
          const fallbackUrl = String(job?.fallbackUrl || "");
          const timeoutMs = Number(job?.timeoutMs || 45_000);
          const beforeSet =
            window.__affNetBefore1080 instanceof Set
              ? window.__affNetBefore1080
              : new Set();
          const deadline = Date.now() + timeoutMs;
          let url1080 = "";
          try {
            while (Date.now() < deadline) {
              const intercepted = String(window.__affIntercepted1080Url || "");
              if (intercepted && intercepted !== fallbackUrl) {
                url1080 = intercepted;
                break;
              }
              const net1080 = capturedVideoUrls.find(
                (u) =>
                  !beforeSet.has(u) &&
                  u !== fallbackUrl &&
                  !returnedUrls.has(u),
              );
              if (net1080) {
                url1080 = net1080;
                break;
              }
              await pause(650);
            }
          } finally {
            if (window.__affOrigAnchorClick) {
              HTMLAnchorElement.prototype.click = window.__affOrigAnchorClick;
            }
            window.__affIntercepted1080Url = "";
          }
          if (url1080) returnedUrls.add(url1080);
          return { ok: Boolean(url1080), url: url1080 };
        }
        if (action === "extract-active-video") {
          const urls = allVideoUrls();
          const dlBtn = controls().find(
            (el) =>
              /^(?:download\s*)?Download(?:\s|$)|Tải xuống/i.test(label(el)) ||
              /^Download$/i.test(elementText(el)),
          );
          const opt1080 = controls().find(
            (el) =>
              el !== dlBtn && /1080p/i.test(`${label(el)} ${elementText(el)}`),
          );
          const rectOf = (el) => {
            const r = el.getBoundingClientRect();
            return {
              x: Math.round(r.left + r.width / 2),
              y: Math.round(r.top + r.height / 2),
            };
          };
          return {
            ok: true,
            urls,
            captured: capturedVideoUrls.slice(-6),
            dlBtn: dlBtn ? rectOf(dlBtn) : null,
            opt1080: opt1080 ? rectOf(opt1080) : null,
          };
        }
        if (action === "close-viewer") {
          document.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              code: "Escape",
              keyCode: 27,
              bubbles: true,
            }),
          );
          return { ok: true };
        }
        if (action === "harvest-videos") {
          const videosTab = controls().find((el) =>
            /^Videos$/i.test(label(el)),
          );
          if (videosTab) {
            press(videosTab);
            await pause(800);
          }
          const found = [];
          const seen = new Set();
          const getCards = () =>
            [...document.querySelectorAll("img")]
              .filter((img) => {
                if (!visible(img) || !img.complete) return false;
                if (img.naturalWidth < 180 || img.naturalHeight < 220)
                  return false;
                if (promptContainer().contains(img)) return false;
                return true;
              })
              .map((img) => img.closest('button,[role="button"],a,div') || img);

          const total = getCards().length;
          for (let i = 0; i < Math.min(total, 3) && found.length < 2; i++) {
            const c = getCards()[i];
            if (!c) break;
            c.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
            c.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
            await pause(450);
            press(c);
            await pause(1800);
            for (const u of allVideoUrls()) {
              if (!seen.has(u)) {
                seen.add(u);
                found.push(u);
                break;
              }
            }
            const backBtn = controls().find((el) =>
              /Back button|Close/i.test(label(el)),
            );
            if (backBtn && document.querySelectorAll("video").length > 0) {
              press(backBtn);
            } else {
              document.dispatchEvent(
                new KeyboardEvent("keydown", {
                  key: "Escape",
                  code: "Escape",
                  keyCode: 27,
                  bubbles: true,
                }),
              );
            }
            await pause(800);
          }
          const allMediaTab = controls().find((el) =>
            /^All media$/i.test(label(el)),
          );
          if (allMediaTab) {
            press(allMediaTab);
            await pause(400);
          }
          return {
            ok: found.length > 0,
            videoUrl: found.join("\n"),
          };
        }
        if (action === "prepare-generate") {
          return await prepareGenerate(job);
        }
        if (action === "wait-generate") {
          return await waitGenerate();
        }
        if (action === "generate-create") {
          return await generate(job);
        }
        return { ok: false, code: "UI_ACTION_UNSUPPORTED", uncertain: false };
      } catch (cause) {
        const rawCode = String(cause?.message || "");
        const cleanCode = rawCode.startsWith("FLOW_")
          ? rawCode.split(":")[0]
          : "FLOW_UI_FAILED";
        return {
          ...inspect(),
          ok: false,
          code: /^[A-Z0-9_]{1,70}$/.test(cleanCode)
            ? cleanCode
            : "FLOW_UI_FAILED",
          detail: rawCode.slice(0, 180),
          uncertain: cause?.uncertain === true,
        };
      } finally {
        busy = false;
      }
    },
  });

  Object.defineProperty(window, "__affFlowUIV1", {
    value: api,
    configurable: true,
  });
})();
