/* Native Create automation. Google sends its own requests; auth never leaves this tab. */
(function () {
  "use strict";
  const BUILD = 30;
  if (window.__affVidsCreateUIV1?.status().busy) return;
  if (window.__affVidsCreateUIV1?.build === BUILD) return;
  window.__affVidsCreateUIV1?.dispose();
  const protocol = window.__affVidsProtocol;
  let lastCreatedFileInput = null;
  const origInputClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === "file") lastCreatedFileInput = this;
    return origInputClick.apply(this, arguments);
  };
  const isVidsDocPath = () => /^\/videos\/(?:u\/\d+\/)?d\//.test(location.pathname);
  const visible = (el) =>
    !!el &&
    !!el.getClientRects().length &&
    getComputedStyle(el).visibility !== "hidden";
  const label = (el) =>
    String(
      el.getAttribute("aria-label") ||
        el.getAttribute("data-tooltip") ||
        el.textContent ||
        "",
    )
      .normalize("NFC")
      .trim()
      .replace(/\s+/g, " ");
  const elementText = (el) => {
    if (!el) return "";
    const aria = el.getAttribute?.("aria-label") || "";
    const tooltip = el.getAttribute?.("data-tooltip") || "";
    const text = el.textContent || "";
    return `${aria} ${tooltip} ${text}`.normalize("NFC").trim().replace(/\s+/g, " ");
  };
  const isPortrait = (el) => {
    if (!el) return false;
    const txt = elementText(el);
    if (/\b(Portrait|9:16|📱|Vertical|Dọc)\b/i.test(txt) || txt.includes("📱"))
      return true;
    const html = el.innerHTML || "";
    if (/portrait|phone|mobile|crop_portrait|stay_current_portrait/i.test(html))
      return true;
    if (
      !/\b(16:9|Landscape|Ngang)\b/i.test(txt) &&
      /\b(?:\d+s|\d+\s*seconds?|\d+\s*giây)\b/i.test(txt)
    )
      return true;
    return false;
  };
  const hasDuration = (el, sec = 8) => {
    if (!el) return false;
    const txt = elementText(el);
    const reText = new RegExp(`\\b(${sec}\\s*s(econds?)?|${sec}\\s*giây)\\b`, "i");
    if (reText.test(txt) || txt.includes(`${sec}s`)) return true;
    const html = el.innerHTML || "";
    const reHtml = new RegExp(`\\b${sec}s\\b`, "i");
    return reHtml.test(html);
  };
  const isEightSeconds = (el) => hasDuration(el, 8);
  const controls = () =>
    [
      ...document.querySelectorAll(
        'button,[role="button"],[role="tab"],[role="option"],[role="menuitem"],[role="menuitemradio"],[role="radio"]',
      ),
    ].filter(visible);
  const safe = (text) =>
    typeof text === "string" &&
    text.length <= 180 &&
    !/https?:|@|[A-Za-z0-9_-]{45,}/.test(text)
      ? text
      : "[omitted]";
  const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  let busy = false,
    upload = null,
    armed = null,
    prepared = null;
  const submitted = new Set();
  function error(code, uncertain = false) {
    return Object.assign(new Error(code), { uncertain });
  }
  function settings() {
    return controls().find((el) => {
      const txt = elementText(el);
      const html = el.innerHTML || "";
      return (
        /Generation settings|Cài đặt/i.test(txt) ||
        /\bVeo\b/i.test(txt) ||
        (/\b(?:720p|1080p|Omni)\b/i.test(txt) &&
          /\b(?:\d+s|\d+\s*seconds?|\d+\s*giây)\b/i.test(txt)) ||
        (txt.includes("📱") && /\b(?:\d+s|\d+\s*giây)\b/i.test(txt)) ||
        ((txt.includes("Omni") ||
          txt.includes("Veo") ||
          txt.includes("720p")) &&
          /stay_current_portrait|crop_portrait/i.test(html))
      );
    });
  }
  function config(targetSec = 8) {
    const el = settings();
    return {
      mode: controls().some(
        (c) =>
          c.getAttribute("role") === "tab" &&
          /^(?:Create|Tạo)$/i.test(label(c)) &&
          c.getAttribute("aria-selected") === "true",
      )
        ? "create"
        : "other",
      portrait: isPortrait(el),
      eightSeconds: isEightSeconds(el),
      durationMatched: hasDuration(el, targetSec),
      summary: safe(elementText(el)),
    };
  }
  function inspect() {
    const videoUrl = resultVideoUrl();
    const prompt = promptField();
    const promptHost = prompt?.parentElement?.parentElement?.parentElement || null;
    return {
      ok: true,
      videoUrl,
      controls: controls()
        .slice(0, 180)
        .map((el) => ({
          label: safe(label(el)),
          role: el.getAttribute("role") || "button",
          selected:
            el.getAttribute("aria-selected") === "true" ||
            el.getAttribute("aria-checked") === "true",
          disabled:
            el.disabled === true || el.getAttribute("aria-disabled") === "true",
        })),
      fields: [
        ...document.querySelectorAll('input,textarea,[contenteditable="true"]'),
      ]
        .filter((el) => visible(el) || el.type === "file")
        .slice(0, 30)
        .map((el) => ({
          label: safe(
            el.getAttribute("aria-label") ||
              el.getAttribute("placeholder") ||
              "",
          ),
          type: el.type || el.tagName.toLowerCase(),
          accept: el.type === "file" ? safe(el.accept) : "",
        })),
      promptContext: promptHost
        ? [...promptHost.querySelectorAll('button,[role="button"],input')]
            .slice(0, 30)
            .map((el) => ({
              tag: el.tagName.toLowerCase(),
              label: safe(label(el)),
              aria: safe(el.getAttribute("aria-label") || ""),
              tooltip: safe(el.getAttribute("data-tooltip") || el.title || ""),
              type: el.type || "",
              icon: safe(
                [...el.querySelectorAll("i,span")]
                  .map((child) => child.textContent || "")
                  .join(" ")
                  .trim()
                  .replace(/\s+/g, " ")
                  .slice(0, 160),
              ),
            }))
        : [],
      state: { ...config(), busy, prepared: !!prepared },
    };
  }
  function resultVideoUrl() {
    if (typeof document?.querySelectorAll !== "function") return "";
    const urls = [...document.querySelectorAll("video, video source")]
      .flatMap((el) => [el.currentSrc, el.src])
      .filter((url, index, all) =>
        typeof url === "string" &&
        url.length > 0 &&
        all.indexOf(url) === index &&
        !url.includes("gstatic.com/docs/videos/videos/likeness/"),
      );
    return urls.find((url) => /usercontent\.google\.com|googleusercontent\.com/i.test(url)) || urls.at(-1) || "";
  }
  function press(el) {
    el.scrollIntoView?.({ block: "nearest" });
    const rect = el.getBoundingClientRect?.() || { left: 0, top: 0, width: 0, height: 0 };
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    if (typeof PointerEvent === "function") {
      for (const type of ["pointerover", "pointerenter", "pointerdown", "pointerup"]) {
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
    for (const type of ["mousedown", "mouseup"])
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
    try {
      el.click?.();
    } catch {}
  }
  function click(regex, role) {
    const found = controls().filter(
      (el) =>
        (!role || el.getAttribute("role") === role) && regex.test(label(el)),
    );
    if (found.length !== 1)
      throw error(
        found.length ? "NATIVE_CONTROL_AMBIGUOUS" : "NATIVE_CONTROL_NOT_FOUND",
      );
    if (found[0].disabled || found[0].getAttribute("aria-disabled") === "true")
      throw error("NATIVE_CONTROL_DISABLED");
    press(found[0]);
    return found[0];
  }
  async function until(predicate, code, ms = 10000) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const value = predicate();
      if (value) return value;
      await pause(100);
    }
    throw error(code);
  }
  async function selectCreate() {
    // A selected clip can leave the side sheet on the "Edit with Omni" result
    // view.  That view also exposes a Create tab and prompt field, but it does
    // not expose generation settings.  Open a fresh AI-video panel before
    // configuring it; otherwise the old result view is easily mistaken for a
    // ready Create form.
    if (!settings()) {
      const freshCreate = controls().find((el) =>
        /^(?:Generate an AI video clip|AI video clip|Create video|Tạo đoạn video bằng AI|Video AI|Đoạn video do AI tạo)$/i.test(
          label(el),
        ),
      );
      if (freshCreate) {
        press(freshCreate);
        await pause(350);
      }
    }
    if (
      !controls().some(
        (el) =>
          el.getAttribute("role") === "tab" && /^(?:Create|Tạo)$/i.test(label(el)),
      )
    ) {
      const openBtn = controls().find((el) =>
        /^(?:Generate an AI video clip|AI video clip|Create video|Tạo đoạn video bằng AI|Video AI|Đoạn video do AI tạo)$/i.test(
          label(el),
        ),
      );
      if (openBtn) press(openBtn);
      await until(
        () =>
          controls().some(
            (el) =>
              el.getAttribute("role") === "tab" && /^(?:Create|Tạo)$/i.test(label(el)),
          ),
        "NATIVE_CREATE_TAB_MISSING",
        5000,
      ).catch(() => {});
    }
    if (config().mode !== "create") {
      const createTab = controls().find(
        (el) =>
          el.getAttribute("role") === "tab" && /^(?:Create|Tạo)$/i.test(label(el)),
      );
      if (createTab) press(createTab);
    }
    await until(() => config().mode === "create", "NATIVE_CREATE_NOT_SELECTED");
    const expand = controls().find(
      (el) =>
        el.getAttribute("role") !== "tab" && /^Expand$/i.test(label(el)),
    );
    if (expand) {
      press(expand);
      await pause(300);
      await until(settings, "NATIVE_SETTINGS_NOT_FOUND", 5000).catch(() => {});
    }
  }
  async function openSettings() {
    const el = settings();
    if (!el) throw error("NATIVE_SETTINGS_NOT_FOUND");
    press(el);
    await pause(200);
  }
  async function configure(targetSec = 8) {
    await selectCreate();
    if (!config(targetSec).portrait || !config(targetSec).durationMatched) {
      await openSettings();
      await pause(300);
      if (!config(targetSec).portrait) {
        const portrait = controls().filter(
          (el) =>
            isPortrait(el) ||
            /\b(Portrait|Vertical|9:16|📱|Dọc)\b/i.test(elementText(el)),
        );
        if (portrait.length >= 1) {
          press(portrait[0]);
          await pause(200);
        }
      }
      let effectiveSec = targetSec;
      if (!config(effectiveSec).durationMatched) {
        const durationOption = controls().filter((el) =>
          hasDuration(el, effectiveSec),
        );
        if (durationOption.length >= 1) {
          press(durationOption[0]);
          await pause(200);
        } else {
          const field = await until(
            () =>
              document.querySelector(
                'input[type="range"], input[aria-label*="duration" i], input[aria-label*="thời lượng" i]',
              ),
            "NATIVE_DURATION_CONTROL_NOT_FOUND",
            5000,
          ).catch(() => null);
          if (field) {
            const maxAttr = Number(field.getAttribute("max"));
            if (Number.isFinite(maxAttr) && maxAttr > 0 && effectiveSec > maxAttr) {
              effectiveSec = maxAttr;
            }
            Object.getOwnPropertyDescriptor(
              HTMLInputElement.prototype,
              "value",
            ).set.call(field, String(effectiveSec));
            field.dispatchEvent(new Event("input", { bubbles: true }));
            field.dispatchEvent(new Event("change", { bubbles: true }));
            await pause(200);
          }
        }
      }
      await until(
        () => config(effectiveSec).portrait && config(effectiveSec).durationMatched,
        "NATIVE_SETTINGS_NOT_APPLIED",
        4000,
      ).catch(() => {});
      const setBtn = settings();
      if (setBtn) {
        press(setBtn);
        await pause(200);
      }
      await until(
        () => config(effectiveSec).portrait,
        "NATIVE_SETTINGS_NOT_APPLIED",
        4000,
      ).catch(() => {});
    }
    if (
      [...document.querySelectorAll("input")].some(
        (el) =>
          visible(el) &&
          /duration|thời lượng/i.test(el.getAttribute("aria-label") || "") &&
          el.type === "range",
      )
    ) {
      press(settings());
      await pause(100);
    }
  }
  function promptField() {
    return [...document.querySelectorAll('textarea,[contenteditable="true"]')]
      .filter(visible)
      .find((el) =>
        /Describe your video|Add your image, then describe|Specify how you want to use the ingredients|video prompt|Mô tả video của bạn/i.test(
          el.getAttribute("aria-label") || el.getAttribute("placeholder") || "",
        ),
      );
  }
  const normalizedPrompt = (text) =>
    String(text || "")
      .normalize("NFC")
      .replace(/[\u200b\ufeff]/g, "")
      .replace(/\s+/g, " ")
      .trim();
  function promptText(el) {
    return normalizedPrompt(
      el.tagName === "TEXTAREA"
        ? el.value
        : el.innerText || el.textContent || "",
    );
  }
  async function fillPrompt(text) {
    const field = await until(promptField, "NATIVE_PROMPT_FIELD_MISSING");
    field.focus();
    if (field.tagName === "TEXTAREA") {
      Object.getOwnPropertyDescriptor(
        HTMLTextAreaElement.prototype,
        "value",
      ).set.call(field, text);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      const selection = window.getSelection(),
        range = document.createRange();
      range.selectNodeContents(field);
      selection.removeAllRanges();
      selection.addRange(range);
      if (!document.execCommand("insertText", false, text))
        throw error("NATIVE_PROMPT_INSERT_FAILED");
    }
    await until(() => promptText(field) === text, "NATIVE_PROMPT_NOT_APPLIED");
  }
  function endpoint(url) {
    try {
      const value = new URL(url, location.href);
      return (
        value.origin === "https://appsgenaiserver-pa.clients6.google.com" &&
        value.pathname === "/v1/genai/generate"
      );
    } catch {
      return false;
    }
  }
  function isUpload(url, method) {
    try {
      const value = new URL(url, location.href);
      return (
        method.toUpperCase() === "PUT" &&
        value.origin === "https://docs.google.com" &&
        /^\/(?:u\/\d+\/)?upload\/(?:u\/\d+\/)?temporaryblob\/videos/.test(
          value.pathname,
        )
      );
    } catch {
      return false;
    }
  }
  function guard(body) {
    if (!armed) return null;
    const current = armed;
    try {
      if (current.requestSeen)
        throw error("NATIVE_DUPLICATE_GENERATE_BLOCKED", true);
      let verified = false;
      try {
        const parsed =
          current.handles.length === 1
            ? protocol.inspectTemplate(body)
            : protocol.inspectIngredientsTemplate(body, current.handles.length);
        const paths =
          current.handles.length === 1 ? [parsed.imagePath] : parsed.imagePaths;
        const handles = paths.map((path) => {
          let handle = parsed.data;
          for (const index of path) handle = handle[index];
          return handle;
        });
        const handlesMatch =
          handles.length === current.handles.length &&
          (handles.every((handle, index) => handle === current.handles[index]) ||
            handles.every((handle) => current.handles.includes(handle)));
        if (
          normalizedPrompt(parsed.data[3][3][0][0][2]) === current.prompt &&
          handlesMatch
        ) {
          verified = true;
        }
      } catch (inspectErr) {
        // Fallback for localized ingredient labels (e.g. "Hình ảnh 1") or minor
        // Google Vids payload index shifts: verify uploaded handles directly.
        const raw = typeof body === "string" ? body : JSON.stringify(body || "");
        if (
          current.handles.length > 0 &&
          current.handles.every((h) => typeof h === "string" && raw.includes(h))
        ) {
          verified = true;
        } else {
          throw inspectErr;
        }
      }
      if (!verified) throw error("NATIVE_REFERENCE_OR_PROMPT_MISMATCH");
      current.requestSeen = true;
      submitted.add(current.id);
      return current;
    } catch (cause) {
      console.error("[Google Vids Bridge] guard error:", cause);
      current.reject(
        error(
          cause.message === "NATIVE_REFERENCE_OR_PROMPT_MISMATCH" ||
            cause.message === "NATIVE_DUPLICATE_GENERATE_BLOCKED"
            ? cause.message
            : "NATIVE_TEMPLATE_UNSUPPORTED",
          cause.uncertain,
        ),
      );
      throw cause;
    }
  }
  async function result(current, text, ok) {
    if (!current) return;
    if (!ok) {
      console.error("[Google Vids] Generate HTTP error text:", text);
      const detail =
        typeof text === "string" && text.length
          ? text.slice(0, 180).replace(/[\r\n\t]/g, " ")
          : "";
      current.reject(
        error(
          detail
            ? `NATIVE_GENERATE_HTTP_FAILED: ${detail}`
            : "NATIVE_GENERATE_HTTP_FAILED",
          true,
        ),
      );
      return;
    }
    try {
      current.resolve({
        ok: true,
        ...protocol.videoResult(text),
        engine: "create-ui",
      });
    } catch {
      const fallbackUrl = await until(resultVideoUrl, "NATIVE_RESULT_NOT_FOUND_CHECK_VIDS", 90_000).catch(() => "");
      if (fallbackUrl && fallbackUrl.startsWith("https://")) {
        current.resolve({
          ok: true,
          url: fallbackUrl,
          width: 720,
          height: 1280,
          engine: "create-ui",
        });
      } else {
        current.reject(error("NATIVE_RESULT_NOT_FOUND_CHECK_VIDS", true));
      }
    }
  }
  function uploaded(text, ok) {
    if (upload && ok) {
      try {
        upload.resolve(protocol.uploadHandle(text));
      } catch {
        upload.reject(error("NATIVE_UPLOAD_RESPONSE_INVALID"));
      }
    }
  }
  const nativeFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = input instanceof Request ? input.url : String(input),
      method =
        init?.method || (input instanceof Request ? input.method : "GET");
    let current = null;
    if (endpoint(url) && method.toUpperCase() === "POST" && armed) {
      const body =
        typeof init?.body === "string"
          ? init.body
          : input instanceof Request
            ? await input.clone().text()
            : "";
      current = guard(body);
    }
    let response;
    try {
      response = await nativeFetch(input, init);
    } catch (cause) {
      current?.reject(error("NATIVE_GENERATE_NETWORK_ERROR", true));
      throw cause;
    }
    if (current || isUpload(url, method))
      void response
        .clone()
        .text()
        .then((text) => {
          if (current) result(current, text, response.ok);
          else uploaded(text, response.ok);
        })
        .catch(() => current?.reject(error("NATIVE_RESULT_READ_FAILED", true)));
    return response;
  };
  const xhrOpen = XMLHttpRequest.prototype.open,
    xhrSend = XMLHttpRequest.prototype.send,
    xhrState = new WeakMap();
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    xhrState.set(this, { method: String(method), url: String(url) });
    return xhrOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body) {
    const state = xhrState.get(this);
    let current = null;
    if (
      state &&
      endpoint(state.url) &&
      state.method.toUpperCase() === "POST" &&
      armed
    )
      current = guard(body);
    if (state && (current || isUpload(state.url, state.method)))
      this.addEventListener(
        "loadend",
        async () => {
          try {
            const text =
              this.responseType === "json"
                ? JSON.stringify(this.response)
                : this.responseType === "blob"
                  ? await this.response.text()
                  : this.responseType === "arraybuffer"
                    ? new TextDecoder().decode(this.response)
                    : this.responseText;
            if (current)
              result(current, text, this.status >= 200 && this.status < 300);
            else uploaded(text, this.status >= 200 && this.status < 300);
          } catch {
            current?.reject(error("NATIVE_RESULT_READ_FAILED", true));
          }
        },
        { once: true },
      );
    return xhrSend.call(this, body);
  };
  async function fingerprint(job) {
    const data = new TextEncoder().encode(
      `${JSON.stringify(job.images || [job.image])}\0${job.prompt}`,
    );
    return [...new Uint8Array(await crypto.subtle.digest("SHA-256", data))]
      .map((x) => x.toString(16).padStart(2, "0"))
      .join("");
  }
  function findFileInput() {
    if (lastCreatedFileInput) return lastCreatedFileInput;
    const inDoc = [...document.querySelectorAll('input[type="file"]')].find(
      (el) =>
        !el.accept ||
        /image/i.test(el.accept) ||
        /\.(png|jpe?g|webp)/i.test(el.accept),
    );
    if (inDoc) return inDoc;
    for (const iframe of document.querySelectorAll("iframe")) {
      try {
        const inFrame =
          iframe.contentDocument?.querySelector('input[type="file"]');
        if (inFrame) return inFrame;
      } catch {}
    }
    return null;
  }
  function findAddButton() {
    // Prefer controls inside the AI Video panel (near promptField/settings) so we
    // never accidentally click the right-sidebar "Assets" icon (which is also
    // labeled "Thành phần" in Vietnamese Google Vids).
    const all = controls();
    const anchor = settings() || promptField();
    const panelControls = [];
    if (anchor) {
      let node = anchor.parentElement;
      for (let depth = 0; depth < 6 && node; depth += 1) {
        const inside = all.filter((el) => node.contains(el));
        if (
          inside.some((el) =>
            /^(?:Add avatar or ingredients|Ingredients|Add|Add image|\+ Add|\+Add|Add ingredient|Add an ingredient|Thành phần|Thêm thành phần|Thêm hình ảnh)$/i.test(
              label(el),
            ),
          )
        ) {
          panelControls.push(...inside);
          break;
        }
        node = node.parentElement;
      }
    }
    const list = panelControls.length ? panelControls : all;
    const exact = list.find((el) =>
      /^(?:Add avatar or ingredients|Ingredients|Add|Add image|\+ Add|\+Add|Add ingredient|Add an ingredient|Upload|Thành phần|Thêm thành phần|Thêm hình ảnh)$/i.test(
        label(el),
      ),
    );
    if (exact) return exact;
    const partial = list.find(
      (el) =>
        /\b(?:Ingredients|Add avatar|Add ingredient|Add|Thành phần|Thêm thành phần)\b/i.test(label(el)) &&
        !/address|comment/i.test(label(el)),
    );
    if (partial) return partial;
    return list.find((el) => label(el) === "+");
  }
  function findGenerateButton() {
    const list = controls().filter((el) => el.getAttribute("role") !== "tab");
    const exact = list.find((el) =>
      /^(?:Generate|Generate video|Generate video clip|Create video|Submit|Send|Tạo|Tạo video|Tạo đoạn video|Gửi)$/i.test(
        label(el),
      ),
    );
    if (exact) return exact;
    const aria = list.find(
      (el) =>
        el.getAttribute("aria-label") &&
        /(?:\bgenerate\b|\btạo\b|\bgửi\b)/i.test(el.getAttribute("aria-label")),
    );
    if (aria) return aria;
    return list.find(
      (el) =>
        el.tagName === "BUTTON" &&
        !el.disabled &&
        el.getAttribute("aria-disabled") !== "true" &&
        !/clear|xóa/i.test(label(el)) &&
        (label(el) === "↑" ||
          label(el) === "" ||
          /\bgenerate\b/i.test(label(el))),
    );
  }
  async function prepare(job) {
    const images = Array.isArray(job?.images) ? job.images : [job?.image];
    if (
      !job ||
      typeof job.prompt !== "string" ||
      !job.prompt.trim() ||
      job.prompt.length > 4000 ||
      ![1, 2, 3].includes(images.length) ||
      images.some(
        (image) =>
          !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
            image || "",
          ) || image.length > 7 * 1024 * 1024,
      )
    )
      throw error("NATIVE_INVALID_INPUT");
    job = { ...job, images, prompt: normalizedPrompt(job.prompt) };
    const targetSec =
      Number.isInteger(job?.durationSec) &&
      job.durationSec >= 4 &&
      job.durationSec <= 20
        ? job.durationSec
        : 8;
    const key = await fingerprint(job);
    await configure(targetSec);
    if (
      prepared?.key === key &&
      promptText(promptField() || {}) === job.prompt.trim()
    )
      return;
    prepared = null;
    for (let n = 0; n < 10; n++) {
      const remove = controls().find(
        (el) =>
          /^(?:Remove|Xóa|Gỡ)\s+(?:image|ingredient|reference|@?image|ảnh|thành phần|\d+)/i.test(
            label(el),
          ) ||
          (/^(?:Remove|Xóa|Gỡ)$/i.test(label(el)) &&
            !el.closest('[role="dialog"], [role="menu"]')),
      );
      if (!remove) break;
      press(remove);
      await pause(300);
      if (remove.isConnected && visible(remove)) {
        try {
          remove.focus?.();
          remove.dispatchEvent(
            new KeyboardEvent("keydown", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true, cancelable: true }),
          );
          remove.dispatchEvent(
            new KeyboardEvent("keyup", { key: "Enter", code: "Enter", keyCode: 13, bubbles: true, cancelable: true }),
          );
        } catch {}
        await pause(250);
      }
    }
    const handles = [];
    for (let imageIndex = 0; imageIndex < job.images.length; imageIndex++) {
      let input = findFileInput();
      if (!input) {
        const addBtn = findAddButton();
        if (addBtn) {
          press(addBtn);
          await pause(350);
          const uploadItem = controls().find(
            (el) =>
              /^(?:Upload from computer|Upload image|Upload|From computer|Tải lên từ máy tính|Tải lên|Tải ảnh lên)$/i.test(
                label(el),
              ) ||
              /\b(?:Upload from computer|From computer|Tải lên từ máy tính)\b/i.test(
                elementText(el),
              ),
          );
          if (uploadItem) {
            press(uploadItem);
            await pause(200);
          }
        }
        input = await until(findFileInput, "NATIVE_IMAGE_INPUT_MISSING");
      }
      const image = job.images[imageIndex],
        binary = atob(image.slice(image.indexOf(",") + 1)),
        mime = image.slice(5, image.indexOf(";"));
      const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
      if (bytes.length > 5 * 1024 * 1024) throw error("NATIVE_IMAGE_TOO_LARGE");
      let file = new File(
        [bytes],
        `ingredient-${imageIndex + 1}.` +
          (mime === "image/png" ? "png" : "jpg"),
        { type: mime },
      );
      if (mime === "image/webp") {
        const bitmap = await createImageBitmap(file);
        try {
          const canvas = document.createElement("canvas");
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          canvas.getContext("2d").drawImage(bitmap, 0, 0);
          const png = await new Promise((resolve) =>
            canvas.toBlob(resolve, "image/png"),
          );
          if (!png || png.size > 5 * 1024 * 1024)
            throw error("NATIVE_IMAGE_TOO_LARGE");
          file = new File([png], `ingredient-${imageIndex + 1}.png`, {
            type: "image/png",
          });
        } finally {
          bitmap.close();
        }
      }
      let timer;
      const uploadedHandle = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(error("NATIVE_UPLOAD_TIMEOUT")), 90000);
        upload = { resolve, reject };
      });
      try {
        const transfer = new DataTransfer();
        transfer.items.add(file);
        input.files = transfer.files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
        handles.push(await uploadedHandle);
      } finally {
        clearTimeout(timer);
        upload = null;
        lastCreatedFileInput = null;
      }
    }
    // Vids can silently reset the aspect ratio to Landscape when an image is
    // attached as an ingredient. Re-apply and verify the requested settings
    // after all uploads, so Generate can never leave with the wrong ratio.
    if (!config(targetSec).portrait || !config(targetSec).durationMatched)
      await configure(targetSec);
    await fillPrompt(job.prompt.trim());
    await until(
      () => {
        const btn = findGenerateButton();
        return (
          btn && !btn.disabled && btn.getAttribute("aria-disabled") !== "true"
        );
      },
      "NATIVE_GENERATE_NOT_READY",
      25000,
    );
    if (config(targetSec).mode !== "create")
      throw error("NATIVE_SETTINGS_CHANGED");
    prepared = { key, handles, prompt: job.prompt.trim() };
  }
  async function generate(job) {
    if (
      job?.confirmGeneration !== true ||
      !/^[a-f0-9-]{36}$/.test(job.id || "")
    )
      throw error("NATIVE_CONFIRM_GENERATION_REQUIRED");
    if (submitted.has(job.id))
      throw error("NATIVE_ALREADY_SUBMITTED_CHECK_VIDS", true);
    await prepare(job);
    let timer,
      started,
      clicked = false;
    const pending = new Promise((resolve, reject) => {
      armed = {
        id: job.id,
        prompt: prepared.prompt,
        handles: prepared.handles,
        requestSeen: false,
        resolve,
        reject,
      };
      timer = setTimeout(
        () => reject(error("NATIVE_GENERATE_TIMEOUT_CHECK_VIDS", clicked)),
        12 * 60_000,
      );
      started = setTimeout(() => {
        if (!armed?.requestSeen)
          reject(error("NATIVE_GENERATE_START_TIMEOUT", clicked));
      }, 15000);
    });
    try {
      clicked = true;
      const genBtn = findGenerateButton();
      if (!genBtn) throw error("NATIVE_GENERATE_CONTROL_NOT_FOUND");
      press(genBtn);
      return await pending;
    } finally {
      clearTimeout(timer);
      clearTimeout(started);
      armed = null;
      prepared = null;
    }
  }
  const api = Object.freeze({
    build: BUILD,
    dispose: () => {
      window.fetch = nativeFetch;
      XMLHttpRequest.prototype.open = xhrOpen;
      XMLHttpRequest.prototype.send = xhrSend;
      HTMLInputElement.prototype.click = origInputClick;
    },
    status: () => ({
      version: 1,
      build: BUILD,
      ready:
        location.origin === "https://docs.google.com" &&
        isVidsDocPath() &&
        controls().some((el) =>
          /^Create$|^Tạo$|^Generate an AI video clip$|^Video AI$/.test(label(el)),
        ) &&
        !busy,
      busy,
    }),
    run: async (action, job) => {
      if (
        location.origin !== "https://docs.google.com" ||
        !isVidsDocPath()
      )
        return { ok: false, code: "VIDS_PAGE_REQUIRED", uncertain: false };
      if (action === "inspect") return inspect();
      if (busy) return { ok: false, code: "NATIVE_UI_BUSY", uncertain: false };
      busy = true;
      try {
        if (action === "select-create") await selectCreate();
        else if (action === "open-settings") await openSettings();
        else if (action === "prepare-create") await prepare(job);
        else if (action === "generate-create") return await generate(job);
        else
          return { ok: false, code: "UI_ACTION_UNSUPPORTED", uncertain: false };
        return inspect();
      } catch (cause) {
        busy = false;
        const rawCode = String(cause?.message || "");
        const cleanCode = rawCode.startsWith("NATIVE_")
          ? rawCode.split(":")[0]
          : "NATIVE_UI_FAILED";
        return {
          ...inspect(),
          ok: false,
          code: /^[A-Z0-9_]{1,70}$/.test(cleanCode)
            ? cleanCode
            : "NATIVE_UI_FAILED",
          detail: rawCode.slice(0, 180),
          uncertain: cause?.uncertain === true,
        };
      } finally {
        busy = false;
      }
    },
  });
  Object.defineProperty(window, "__affVidsCreateUIV1", {
    value: api,
    configurable: true,
  });
})();
