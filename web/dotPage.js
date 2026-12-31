async function dotDocument(action, expected) {
  if (location.origin !== "https://chatgpt.com" || !/^\/dots(?:\/|$)/.test(location.pathname))
    return { state: "login" };
  const room = location.pathname + location.search + location.hash;
  // Only offer destinations exposed by ChatGPT navigation. Never collect
  // message links, account menus, or arbitrary query strings from the page.
  function choices() {
    let dotPath =
      /^\/dots(?:\/[\w-]+){0,2}(?:\?(?:dot|dot_id|dotId)=[\w-]+)?$/.test(room) && room.length <= 240
        ? room
        : "";
    const dots = new Map();
    for (const link of document.querySelectorAll(
      'nav a[href],aside a[href],[role="navigation"] a[href],a[data-dot-id][href],[data-testid="dot-switcher"] a[href]',
    )) {
      if (
        link.closest(
          '.message-row,[data-message-id],[data-role="composer"],[hidden],[inert],[aria-hidden="true"]',
        ) ||
        !link.getClientRects().length ||
        link.origin !== location.origin ||
        link.username ||
        link.password ||
        link.hasAttribute("download") ||
        link.hash ||
        !/^\/dots\/(?:home|[\w-]+(?:\/home)?|home\/[\w-]+)$/.test(link.pathname) ||
        /^\/dots\/(?:settings|new|create|discover|invite|join|explore|shared|manage|search|help|activity)(?:\/|$)/i.test(
          link.pathname,
        ) ||
        (link.search && !/^\?(?:dot|dot_id|dotId)=[\w-]+$/.test(link.search))
      )
        continue;
      const path = link.pathname + link.search;
      const name = (
        link.querySelector('[data-role="dot-name"],[data-testid="dot-name"]')?.textContent ||
        link.innerText.split("\n")[0] ||
        link.getAttribute("aria-label")
      )?.trim();
      if (!name || name.length > 64 || path.length > 240) continue;
      if (link.getAttribute("aria-current") === "page") {
        dotPath = path;
        continue;
      }
      if (path === room) continue;
      const badge = link.querySelector('[data-unread-count],[data-testid="unread-count"]');
      const raw =
        link.getAttribute("data-unread-count") ??
        badge?.getAttribute("data-unread-count") ??
        badge?.textContent?.trim();
      const unread = /^\d{1,5}\+?$/.test(raw ?? "") ? parseInt(raw, 10) : 0;
      const image = link.querySelector("img")?.currentSrc;
      const icon =
        image?.length < 110000 && /^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(image)
          ? image
          : null;
      dots.set(path, { name, path, ...(unread && { unread }), ...(icon && { icon }) });
      if (dots.size >= 50) break;
    }
    dots.delete(dotPath);
    return { dotPath, dots: [...dots.values()] };
  }
  const activeIdentity = () => {
    const profile = document.querySelector(
      '[data-testid="dot-profile-button"],button[data-role="dot-profile"]',
    );
    return JSON.stringify([
      profile?.getAttribute("data-dot-id"),
      profile?.getAttribute("aria-label"),
      profile?.querySelector('[data-role="dot-name"],[data-testid="dot-name"]')?.textContent,
      document.querySelector('nav [aria-current="page"][data-dot-id]')?.getAttribute("data-dot-id"),
    ]);
  };
  if (expected?.identity && activeIdentity() !== expected.identity) return { state: "busy" };
  // Serialized into both the conversation and the isolated transcript viewer.
  // Use the call header structure, never a phrase found in a user's message.
  function historyCards(row) {
    const cards = [];
    for (const node of row.querySelectorAll("button[aria-description], div.w-80.flex-col")) {
      if (
        node.closest(".message-row") !== row ||
        node.closest(".reply-reference,.message-text code")
      )
        continue;
      const header = node.querySelector(":scope > span.flex.items-center.select-none");
      const label = header?.querySelector(":scope > span.min-w-0.flex-1")?.textContent.trim();
      if (!label || !header.querySelector("svg")) continue;
      const transcript =
        node.matches('button[type="button"][aria-description]') &&
        (node.getAttribute("aria-description") === "Show transcript" ||
          (node.matches(".w-80.flex-col") && header.querySelector("span.shrink-0 svg") !== null));
      if (!transcript && !node.matches("div.w-80.flex-col")) continue;
      const summary = node.querySelector(
        ":scope > span.whitespace-pre-wrap, :scope > span[role=status]",
      );
      cards.push({
        node,
        label: label.slice(0, 128),
        summary: summary?.textContent.trim().slice(0, 32000) || "",
        transcript,
      });
    }
    return cards;
  }

  async function openTranscriptPanel(room, target) {
    const here = () =>
      location.origin === "https://chatgpt.com" &&
      location.pathname + location.search + location.hash === room;
    const panel = '[data-app-shell-focus-area="right-panel"]:not([inert]):not([aria-hidden=true])';
    let clicked = false;
    for (let attempt = 0; attempt < 80 && here(); attempt++) {
      if (!clicked) {
        const row = [...document.querySelectorAll(".message-row[data-message-id]")].find(
          (el) =>
            el.dataset.messageId === target.id &&
            !el.closest(".reply-chain-panel,.reply-chain-focus-panel"),
        );
        const card = row && historyCards(row)[target.index];
        if (
          card?.transcript &&
          card.label === target.label &&
          card.node.getClientRects().length &&
          !card.node.disabled
        ) {
          card.node.click();
          clicked = true;
        }
      } else {
        const pane = document.querySelector(panel);
        if (
          pane?.getClientRects().length &&
          (pane.querySelector(
            '[data-panel-id^="orbit-call-transcript"],[data-testid="call-transcript"]',
          ) ||
            /call transcript/i.test(pane.innerText) ||
            pane.getAttribute("aria-label") === "Call transcript")
        )
          return true;
      }
      await new Promise((resolve) => setTimeout(resolve, 150));
    }
    return false;
  }

  if (action === "transcript") return openTranscriptPanel(expected.room, expected);
  // Read only the live Dot footer. Historical message text and activities
  // inside reply panels must never turn into a live conversation status.
  const indicatorSelector = '.typing-indicator[data-visible="true"]';
  function currentActivity() {
    for (const root of document.querySelectorAll(indicatorSelector)) {
      if (
        root.closest(
          '.message-row,.reply-chain-panel,.reply-chain-focus-panel,[hidden],[inert],[aria-hidden="true"],[data-replacing="true"]',
        ) ||
        root.hasAttribute("data-replacement-message-id") ||
        !root.getClientRects().length
      )
        continue;
      // A participant typing in a shared room isn't the user's Dot.
      if (!root.hasAttribute("data-dot-typing") && root.querySelector(".typing-label")) continue;
      const working = root.querySelector('.working-indicator[data-visible="true"]');
      const label = working
        ?.querySelector(".working-indicator-label")
        ?.textContent?.replace(/\s+/g, " ")
        .trim()
        .slice(0, 160);
      if (label) return { kind: "working", label };
      // The dots are aria-hidden by design. Their parent carries the status.
      if (
        root.querySelector('.typing-bubble[data-visible="true"],.typing-label') ||
        (root.hasAttribute("data-dot-typing") && !working)
      )
        return { kind: "typing" };
      if (working) return { kind: "working" };
    }
    return null;
  }
  function tailSignature(row) {
    if (!row) return "";
    const text = row.textContent ?? "";
    return JSON.stringify([row.dataset.messageId, text.length, text.slice(-80)]);
  }
  if (action === "watchActivity") {
    if (room !== expected.room) return false;
    const previous = JSON.stringify(expected.activity);
    const signal = ".typing-indicator,.message-row[data-message-id]";
    const changed = () =>
      JSON.stringify(currentActivity()) !== previous ||
      tailSignature(allRows().at(-1)) !== expected.lastRow;
    if (changed()) return true;
    // Wake the regular read early. Never leave a permanent listener in
    // the page and never stream unrelated DOM changes back to T3.
    return new Promise((resolve) => {
      const finish = (changed) => {
        observer.disconnect();
        clearTimeout(timer);
        resolve(changed);
      };
      const observer = new MutationObserver((records) => {
        const relevant = records.some(
          (record) =>
            (record.target.nodeType === 1 ? record.target : record.target.parentElement)?.closest(
              signal,
            ) ||
            [...record.addedNodes, ...record.removedNodes].some(
              (node) => node.nodeType === 1 && (node.matches(signal) || node.querySelector(signal)),
            ),
        );
        if (relevant && changed()) finish(true);
      });
      const timer = setTimeout(() => finish(false), 1500);
      observer.observe(document.documentElement, {
        subtree: true,
        childList: true,
        characterData: true,
        attributeFilter: [
          "data-visible",
          "data-replacing",
          "data-replacement-message-id",
          "aria-hidden",
          "hidden",
        ],
      });
    });
  }
  const callButton = (pattern) =>
    [...document.querySelectorAll("button")].find(
      (b) =>
        !b.disabled &&
        b.getClientRects().length &&
        pattern.test((b.getAttribute("aria-label") || b.title || b.innerText || "").trim()),
    );
  if (action === "picker" && expected.room === room) {
    const trigger = callButton(/^(?:switch dots?|choose (?:a )?dot|open dot switcher|your dots)$/i);
    if (
      trigger &&
      !trigger.closest(".message-row,[data-message-id],[data-role=composer]") &&
      trigger.getAttribute("aria-expanded") !== "true"
    )
      trigger.click();
    return;
  }
  const endPattern =
    /^(?:end (?:voice )?call|hang up|leave call|end voice(?: mode| chat)?|stop call)$/i;
  if (action === "hangup") {
    if (expected.room !== room) return { state: "busy" };
    const end = callButton(endPattern);
    if (!end) return { state: "review" };
    end.click();
    return { state: "ended" };
  }
  // An open profile dialog can make the underlying composer inert.
  if (action === "profile") {
    if (expected?.room && expected.room !== room) return { state: "busy" };
    return { state: "ready", ...(await identity()) };
  }
  // A reply can replace the entire composer, including its editor.
  const composerNode = () =>
    [...document.querySelectorAll('[data-role="composer"]')].find(
      (el) =>
        !el.closest(
          '[hidden],[inert],[aria-hidden="true"],.reply-chain-panel,.reply-chain-focus-panel',
        ) &&
        [...el.querySelectorAll('textarea,[contenteditable="true"]')].some(
          (e) => e.getClientRects().length,
        ),
    );
  // A hidden webview may throttle even short timers to a second. Observe the
  // actual transition first. Poll only as a fallback for value-only changes.
  async function waitForChange(root, ready, timeout) {
    if (ready()) return true;
    return new Promise((resolve) => {
      const finish = (result) => {
        observer.disconnect();
        clearInterval(poll);
        clearTimeout(deadline);
        resolve(result);
      };
      const check = () => {
        if (ready()) finish(true);
      };
      const observer = new MutationObserver(check);
      observer.observe(root, {
        subtree: true,
        childList: true,
        attributes: true,
        characterData: true,
      });
      const poll = setInterval(check, 80);
      const deadline = setTimeout(() => finish(false), timeout);
    });
  }
  let composer = composerNode();
  const currentEditor = () =>
    [...(composer?.querySelectorAll('textarea,[contenteditable="true"]') || [])].find(
      (e) => e.getClientRects().length && !e.closest('[hidden],[inert],[aria-hidden="true"]'),
    );
  let editor = currentEditor();
  if (!(action === "file" && expected.ref) && (!editor || !editor.getClientRects().length)) {
    const login = () =>
      document.querySelector(
        '[data-testid="login-button"],a[href*="/auth/login"],iframe[src^="https://challenges.cloudflare.com/"],#challenge-running,#challenge-form',
      ) || callButton(/^(?:log in|sign in|log in or sign up|continue with email)$/i);
    if (action === "read" && !login()) {
      await waitForChange(document.documentElement, () => composerNode() || login(), 1000);
      composer = composerNode();
      editor = currentEditor();
    }
    if (!editor || !editor.getClientRects().length) return { state: login() ? "login" : "loading" };
  }
  if (action === "directory") {
    const navigation = choices();
    if (!navigation.dots.length) return { state: "loading" };
    return { state: "ready", room, ...(await identity()), ...navigation };
  }
  if (action === "check") return { state: "ready", room };
  // Read identity only on the selected Dot, never on account/sign-in pages.
  async function identity() {
    // Restrict artwork to the selected Dot. Never capture the surrounding page,
    // the account menu, a message attachment or arbitrary image URLs.
    const excluded =
      '[hidden],[inert],.message-row,[data-message-id],[data-role="composer"],[data-testid*="account"],[data-testid*="user-profile"],[data-testid*="user-avatar"],[data-testid*="attachment"],[data-output-id]';
    const eligible = (el) =>
      el.getClientRects().length &&
      !el.closest(excluded) &&
      getComputedStyle(el).visibility === "visible";
    const visible = (el) => eligible(el) && !el.closest('[aria-hidden="true"]');
    const first = (selector) => [...document.querySelectorAll(selector)].find(visible);
    const profile =
      first('[data-testid="dot-profile-button"],[data-role="dot-profile"]') ||
      [...document.querySelectorAll('button[aria-label^="Open "][aria-label$="profile"]')].find(
        (el) =>
          visible(el) && !el.closest("nav,aside") && /^Open .+?[’']s? profile$/i.test(el.ariaLabel),
      );
    const link = [
      ...document.querySelectorAll('a[href^="/dots/"],a[href^="https://chatgpt.com/dots/"]'),
    ].find(
      (el) =>
        visible(el) &&
        el.origin === location.origin &&
        el.pathname === location.pathname &&
        (el.getAttribute("aria-current") === "page" || el.pathname === "/dots/home"),
    );
    const label = profile?.getAttribute("aria-label") || "";
    // The inspector already verified the room before opening its modal.
    // A modal may have made the name button underneath it inert.
    const name = [
      label.match(/^Open (.+?)(?:[’']s|[’']) profile$/i)?.[1],
      profile?.querySelector('[data-testid="dot-name"],[data-role="dot-name"]')?.textContent,
      profile?.innerText?.split("\n")[0],
      link?.innerText?.split("\n")[0],
      action === "profile" && expected?.room === room ? expected.name : undefined,
      document.title?.replace(/^(?:ChatGPT|Dots?)\s+[-–—|]\s+|\s+[-–—|]\s+ChatGPT$/i, ""),
    ]
      .map((v) => v?.trim())
      .find(
        (v) =>
          v &&
          v.length <= 64 &&
          !/^(?:ChatGPT|Dots?|Open profile|Profile|New chat|Log in|Sign in)$/i.test(v),
      );
    if (!name) return {};
    if (expected?.cachedName === name && expected.room === room) return { name };
    // The character can be a decorated group of layers.
    const avatarSelector =
      '[data-testid="dot-avatar"],[data-role="dot-avatar"],[data-dot-avatar],[data-testid="dot-character"],[data-role="dot-character"]';
    const findArt = (root) => root && [...root.querySelectorAll(avatarSelector)].find(eligible);
    const panel =
      action === "profile" &&
      [
        ...document.querySelectorAll(
          '[data-testid="dot-profile"],[data-testid="dot-activity"],[data-app-shell-focus-area="right-panel"],[role="dialog"],[role="menu"],[data-radix-popper-content-wrapper],aside',
        ),
      ]
        .reverse()
        .find(
          (el) =>
            visible(el) &&
            (el.matches('[data-testid="dot-profile"]') ||
              /activity|customize|scheduled|devices|outputs/i.test(el.innerText)),
        );
    const edit =
      panel &&
      [
        ...panel.querySelectorAll(
          'button[aria-label],button[title],[data-testid="dot-profile-edit"]',
        ),
      ].find(
        (el) =>
          eligible(el) &&
          (el.matches('[data-testid="dot-profile-edit"]') ||
            /^(?:customize|edit) (?:dot|dot profile|appearance|avatar)$/i.test(
              el.ariaLabel || el.title,
            )),
      );
    const avatar =
      findArt(edit) ||
      findArt(panel) ||
      findArt(profile) ||
      findArt(link) ||
      [...document.querySelectorAll(avatarSelector)].find(
        (el) =>
          eligible(el) &&
          !el.closest("nav,aside,a[href],button,[role=listitem],[role=dialog],[role=menu]"),
      );
    const candidates = new Set();
    const media = "canvas,img,video,svg";
    function add(root) {
      if (!root || !eligible(root)) return;
      if (root.matches(media) || root === avatar || root.matches("[aria-hidden=true]"))
        candidates.add(root);
      if (root === profile || root === edit) {
        const decoration = [...root.children].find(
          (el) =>
            el.matches("div,span") &&
            !el.textContent.trim() &&
            !el.querySelector(media) &&
            el.getBoundingClientRect().width >= 24 &&
            eligible(el),
        );
        if (decoration) candidates.add(decoration);
      }
      for (const el of root.querySelectorAll(media)) {
        if (!eligible(el)) continue;
        if (
          el.matches("svg") &&
          !el.matches("[data-dot-avatar]") &&
          !avatar?.contains(el) &&
          (el.getBoundingClientRect().width < 24 ||
            (el.closest("a[href]") && !el.matches('[role="img"]')) ||
            root === edit)
        )
          continue;
        candidates.add(el);
      }
    }
    add(avatar);
    add(edit);
    add(profile);
    // Some headers position the animated face immediately above the name
    // button as a non-interactive sibling. Do not scan the whole header.
    for (const anchor of [profile, edit]) {
      if (!anchor) continue;
      for (const sibling of [anchor.previousElementSibling, anchor.nextElementSibling]) {
        if (
          !sibling ||
          !eligible(sibling) ||
          sibling.matches("a,button,[role=button],img,svg") ||
          sibling.querySelector("button,a,input,[role=button],img,svg") ||
          sibling.textContent.trim()
        )
          continue;
        const box = sibling.getBoundingClientRect(),
          button = anchor.getBoundingClientRect();
        if (
          box.width >= 24 &&
          box.width <= 200 &&
          box.height >= 16 &&
          box.height <= 200 &&
          Math.abs(box.left + box.width / 2 - button.left - button.width / 2) < 24 &&
          box.bottom >= button.top - 32 &&
          box.top <= button.bottom &&
          (sibling.matches("canvas,video") ||
            sibling.querySelector("canvas,video") ||
            sibling.matches("[aria-hidden=true]"))
        )
          add(sibling);
      }
    }
    add(link);
    if (!candidates.size) return { name };
    const size = 96;
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { name };
    const png = () =>
      ctx.getImageData(0, 0, size, size).data.some((v, i) => i % 4 === 3 && v > 64)
        ? canvas.toDataURL("image/png")
        : undefined;
    const emoji = avatar?.textContent?.trim();
    if (
      emoji &&
      emoji.length <= 24 &&
      /^\p{Extended_Pictographic}[\p{Extended_Pictographic}\p{Emoji_Modifier}\u200d\ufe0f]*$/u.test(
        emoji,
      )
    ) {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = '72px "Apple Color Emoji","Segoe UI Emoji",sans-serif';
      ctx.fillText(emoji, 48, 48, 92);
      return { name, icon: png() };
    }
    async function decode(svg) {
      const raw = new XMLSerializer().serializeToString(svg);
      if (raw.length > 100000) return;
      const image = new Image();
      image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(raw);
      await image.decode();
      return image;
    }
    // Rebuild only painted geometry from small, text-free HTML characters.
    // No original markup, handlers, page text or remote resources are copied.
    async function shapes(root) {
      if (
        root.textContent.trim() ||
        root.querySelector("img,svg,video,canvas,button,a,input,iframe") ||
        root.querySelectorAll("*").length > 48
      )
        return;
      const box = root.getBoundingClientRect();
      if (!box.width || !box.height || box.width > 300 || box.height > 300) return;
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("viewBox", "0 0 " + box.width + " " + box.height);
      svg.setAttribute("width", box.width);
      svg.setAttribute("height", box.height);
      const layer = document.createElementNS(svg.namespaceURI, "foreignObject");
      layer.setAttribute("width", "100%");
      layer.setAttribute("height", "100%");
      svg.append(layer);
      function paint(shape, style) {
        for (const key of [
          "backgroundColor",
          "backgroundImage",
          "backgroundSize",
          "backgroundPosition",
          "backgroundRepeat",
          "border",
          "borderRadius",
          "boxShadow",
          "opacity",
          "clipPath",
          "zIndex",
        ]) {
          const value = style[key];
          if (
            !/url\(|image-set\(|paint\(/i.test(value) ||
            /^url\("data:image\/(?:png|webp|jpeg);base64,[a-z0-9+/]+=*"\)$/i.test(value)
          )
            shape.style[key] = value;
        }
      }
      for (const el of [root, ...root.querySelectorAll("*")]) {
        if (!eligible(el)) continue;
        const style = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        const shape = document.createElement("div");
        Object.assign(shape.style, {
          position: "absolute",
          boxSizing: "border-box",
          left: rect.left - box.left + "px",
          top: rect.top - box.top + "px",
          width: rect.width + "px",
          height: rect.height + "px",
        });
        paint(shape, style);
        // Eyes and accents are frequently painted as empty pseudo-elements.
        for (const pseudo of ["::before", "::after"]) {
          const part = getComputedStyle(el, pseudo);
          if (part.content !== '""' || part.position !== "absolute" || part.display === "none")
            continue;
          const child = document.createElement("div");
          for (const key of [
            "position",
            "boxSizing",
            "left",
            "top",
            "width",
            "height",
            "transform",
            "transformOrigin",
          ])
            child.style[key] = part[key];
          paint(child, part);
          shape.append(child);
        }
        layer.append(shape);
      }
      return decode(svg);
    }
    let waitedForFrame = false;
    for (const el of candidates) {
      try {
        let image = el;
        if (el.matches("svg")) {
          if (
            el.querySelector(
              "script,foreignObject,image,style,text,animate,animateTransform,set",
            ) ||
            el.querySelectorAll("*").length > 256
          )
            continue;
          const svg = el.cloneNode(true);
          const originals = [el, ...el.querySelectorAll("*")];
          for (const [i, node] of [svg, ...svg.querySelectorAll("*")].entries()) {
            const style = getComputedStyle(originals[i]);
            node.removeAttribute("style");
            for (const attr of [...node.attributes])
              if (
                /^on/i.test(attr.name) ||
                (attr.localName === "href" && !attr.value.startsWith("#"))
              )
                node.removeAttribute(attr.name);
            for (const k of [
              "fill",
              "stroke",
              "stroke-width",
              "opacity",
              "color",
              "stop-color",
              "stop-opacity",
            ])
              node.style.setProperty(k, style.getPropertyValue(k));
          }
          const box = el.getBoundingClientRect();
          svg.setAttribute("width", box.width);
          svg.setAttribute("height", box.height);
          image = await decode(svg);
        } else if (!el.matches(media)) image = await shapes(el);
        if (!image) continue;
        const w = image.naturalWidth || image.videoWidth || image.width;
        const h = image.naturalHeight || image.videoHeight || image.height;
        if (!(w > 0 && h > 0)) continue;
        const scale = size / Math.max(w, h);
        const draw = () => {
          canvas.width = size;
          ctx.drawImage(
            image,
            (size - w * scale) / 2,
            (size - h * scale) / 2,
            w * scale,
            h * scale,
          );
          return png();
        };
        let icon = draw();
        // WebGL's drawing buffer can be cleared immediately after compositing.
        // Try in a paint frame, without blocking reads on a throttled guest.
        if (!icon && !waitedForFrame && !document.hidden && el.matches("canvas"))
          icon = await new Promise((resolve) => {
            waitedForFrame = true;
            const frame = requestAnimationFrame(() => {
              clearTimeout(timer);
              try {
                resolve(draw());
              } catch {
                resolve();
              }
            });
            const timer = setTimeout(() => {
              cancelAnimationFrame(frame);
              resolve();
            }, 80);
          });
        if (icon) return { name, icon };
      } catch {
        // An unloaded or cross-origin image must not break the conversation.
        canvas.width = size;
      }
    }
    return { name };
  }
  if (["call", "dictate", "attach"].includes(action)) {
    if (room !== expected.room) return { state: "busy" };
    const labels = {
      call: /^Start call$/i,
      dictate: /^Dictate$/i,
      attach: /^Add files and more$/i,
    };
    const target = action === "call" ? document : composer;
    const button = [...target.querySelectorAll("button")].find(
      (b) =>
        !b.disabled &&
        b.getClientRects().length &&
        labels[action].test((b.getAttribute("aria-label") || b.title || b.innerText || "").trim()),
    );
    if (!button) return { state: "review" };
    button.click();
    return { state: "opened" };
  }
  // innerText inserts two line breaks between <p> blocks. The rich editor
  // stores one per paragraph and a trailing <br> only holds the caret.
  const normalizeDraft = (text) =>
    text
      .replace(/\r\n?/g, "\n")
      .replace(/\u00a0/g, " ")
      .normalize("NFC")
      .trim();
  function draft() {
    if (typeof editor.value === "string") return normalizeDraft(editor.value);
    const blocks = Array.from(editor.childNodes);
    if (!blocks.length || !blocks.every((n) => n.nodeName === "P" || n.nodeName === "DIV"))
      return normalizeDraft(editor.innerText ?? "");
    function inline(node) {
      if (node.nodeType === 3) return node.data;
      if (node.nodeName === "BR")
        return node.classList.contains("ProseMirror-trailingBreak") ||
          (!node.previousSibling && !node.nextSibling)
          ? ""
          : "\n";
      return Array.from(node.childNodes, inline).join("");
    }
    return normalizeDraft(blocks.map(inline).join("\n"));
  }
  const fileSelector =
    'button[aria-label^="Remove"]:not([data-action*="reply"]):not([aria-label*="reply" i]),[data-testid*="remove-file"],[data-testid*="remove-attachment"]';
  const stagedFiles = () => composer.querySelector(fileSelector);
  const findRow = (id) =>
    [...document.querySelectorAll(".message-row[data-message-id]")].find(
      (row) =>
        row.dataset.messageId === id && !row.closest(".reply-chain-panel,.reply-chain-focus-panel"),
    );
  const messageAction = (row, kind) =>
    row?.querySelector(
      '.message-inline-actions button[data-action="' + kind + '"]:not(:disabled)',
    ) ||
    (kind === "reply" &&
      row?.querySelector(
        '.message-inline-actions button[aria-label="Reply" i]:not(:disabled),button[data-action="reply"]:not(:disabled):not(.message-text *)',
      ));
  const sameRoom = () =>
    (!expected.identity || activeIdentity() === expected.identity) &&
    room === expected.room &&
    location.pathname + location.search + location.hash === room;
  if (action === "react") {
    if (
      !/^\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*$/u.test(
        expected.emoji,
      ) &&
      expected.emoji !== "‼️"
    )
      return false;
    if (!sameRoom()) return false;
    const row = findRow(expected.id);
    const trigger = messageAction(row, "toggle-reaction-picker");
    if (!trigger || trigger.getAttribute("aria-expanded") === "true") return false;
    const selected = () =>
      row.querySelector('.message-reaction[aria-pressed="true"][data-emoji]')?.dataset.emoji;
    if ((selected() === expected.emoji) !== expected.remove) return false;
    trigger.click();
    let clicked = false;
    try {
      for (let i = 0; i < 24; i++) {
        await new Promise((resolve) => setTimeout(resolve, 50));
        if (!sameRoom() || findRow(expected.id) !== row || !trigger.isConnected) return false;
        const id = trigger.getAttribute("aria-controls");
        const picker =
          id && document.getElementById(id)?.querySelector("[data-reaction-picker-surface]");
        if (!picker) continue;
        const choice = [...picker.querySelectorAll("button[aria-pressed]:not(:disabled)")].find(
          (button) =>
            [
              button.dataset.emoji,
              button.innerText?.trim(),
              ...(button.getAttribute("aria-label") || "").split(/\s+/),
            ].some(
              (t) => t && t.replaceAll("\uFE0F", "") === expected.emoji.replaceAll("\uFE0F", ""),
            ) && (button.getAttribute("aria-pressed") === "true") === expected.remove,
        );
        if (!choice) continue;
        choice.click();
        clicked = true;
        break;
      }
      if (!clicked) return false;
      for (let i = 0; i < 24; i++) {
        if (!sameRoom() || findRow(expected.id) !== row) return false;
        if ((selected() === expected.emoji) !== expected.remove) return true;
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
      return false;
    } finally {
      if (!clicked && trigger.isConnected && trigger.getAttribute("aria-expanded") === "true")
        trigger.click();
    }
  }
  const markerSelector =
    'button[data-action="clear-reply"],button[data-action="cancel-reply"],button[aria-label="Cancel reply" i],button[aria-label="Remove reply" i],button[aria-label="Clear reply" i],[data-testid="composer-reply"],[data-reply-message-id],[data-reply-to-id],.reply-reference[data-message-id]';
  function replyMarker() {
    return (
      (composer?.matches("[data-reply-to-id],[data-reply-message-id]") ? composer : null) ||
      composer?.querySelector(markerSelector) ||
      composer
        ?.closest('form,[data-role="composer-container"],.composer-container')
        ?.querySelector(markerSelector)
    );
  }
  function markerId() {
    const source = (
      composer.closest('form,[data-role="composer-container"],.composer-container') || composer
    ).querySelector(
      '[data-reply-to-id],[data-reply-message-id],.reply-reference[data-message-id],[data-action="jump-reply"][data-message-id]',
    );
    return (
      source?.dataset.replyToId ||
      source?.dataset.replyMessageId ||
      source?.dataset.messageId ||
      replyMarker()?.dataset.messageId ||
      composer.dataset.replyToId ||
      composer.dataset.replyMessageId
    );
  }
  let marker = null;
  const validReply = () => {
    if (!marker) return !replyMarker() && !composer.hasAttribute("data-activity-reply-topic");
    const current = replyMarker(),
      id = markerId();
    return (
      !!current &&
      (id ? id === expected.replyId : current === marker) &&
      (!composer.hasAttribute("data-activity-reply-topic") || id === expected.replyId)
    );
  };
  if (action === "files" || action === "write") {
    if (!sameRoom() || editor.disabled || editor.readOnly) return { state: "busy" };
    if (stagedFiles() || draft() || replyMarker()) return { state: "draft" };
    editor.focus();
    if (
      document.activeElement !== editor ||
      !sameRoom() ||
      replyMarker() ||
      composer.hasAttribute("data-activity-reply-topic")
    )
      return { state: "busy" };
    if (expected.replyId) {
      const reply = messageAction(findRow(expected.replyId), "reply");
      if (!reply || draft() || stagedFiles() || editor.disabled || editor.readOnly)
        return { state: "busy" };
      reply.click();
      const found = await waitForChange(
        document.documentElement,
        () => {
          if (!sameRoom()) return true;
          composer = composerNode();
          editor = currentEditor();
          if (!editor || editor.disabled || editor.readOnly) return false;
          marker = replyMarker();
          return (
            !!marker &&
            ((markerId() && markerId() !== expected.replyId) ||
              (validReply() && !draft() && !stagedFiles()))
          );
        },
        3200,
      );
      if (!found || !sameRoom() || !editor || !marker || !validReply() || draft() || stagedFiles())
        return { state: "busy" };
      editor.focus();
    }
  }
  if (action === "switch") {
    if (
      room !== expected.room ||
      draft() ||
      stagedFiles() ||
      replyMarker() ||
      callButton(endPattern)
    )
      return { state: "busy" };
    if (expected.path === null) return { state: "picker" };
    const match = choices().dots.find(
      (dot) => dot.path === expected.path && dot.name === expected.name,
    );
    return match ? { state: "switch", path: match.path } : { state: "busy" };
  }
  let uploadsReady;
  if (action === "files") {
    if (
      room !== expected.room ||
      draft() ||
      document.activeElement !== editor ||
      editor.disabled ||
      !Array.isArray(expected.files) ||
      !expected.files.length
    )
      return { state: "busy" };
    const previews = () =>
      [...composer.querySelectorAll(fileSelector)].filter((b) => b.getClientRects().length);
    if (previews().length) return { state: "busy" };
    const transfer = new DataTransfer();
    for (const f of expected.files) {
      const bytes = Uint8Array.from(atob(f.data), (s) => s.charCodeAt(0));
      transfer.items.add(new File([bytes], f.name, { type: f.type }));
    }
    const input = composer.querySelector("input[type=file]:not([disabled])");
    if (input && (input.multiple || transfer.files.length === 1)) {
      input.files = transfer.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    } else {
      editor.dispatchEvent(
        new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: transfer }),
      );
    }
    // Never send a text-only message if ChatGPT ignored a file or is still uploading.
    // Leave any uncertain draft in the official composer for review.
    const matches = () => {
      const chips = previews();
      if (
        chips.length !== expected.files.length ||
        composer.querySelector('[role="alert"],[role="progressbar"],[aria-busy="true"],progress')
      )
        return false;
      return expected.files.every(
        (f) =>
          composer.innerText.includes(f.name) ||
          chips.some((b) => b.getAttribute("aria-label")?.includes(f.name)),
      );
    };
    // Keep the initial guard for optimistic chips. A single deadline avoids
    // three consecutive throttled timers, then observe upload completion.
    const validUpload = () =>
      sameRoom() && editor.isConnected && composer.isConnected && validReply() && !draft();
    const started = performance.now();
    await waitForChange(
      composer,
      () => !validUpload() || (performance.now() - started >= 750 && matches()),
      4500,
    );
    if (!validUpload() || !matches()) return { state: "not-sent" };
    editor.focus();
    uploadsReady = matches;
  }
  if (action === "write" || action === "files") {
    const stillHere = () =>
      sameRoom() && composer.isConnected && editor.isConnected && validReply();
    if (
      !stillHere() ||
      draft() ||
      document.activeElement !== editor ||
      (!uploadsReady && stagedFiles())
    )
      return { state: "not-sent" };
    const wanted = normalizeDraft(expected.text);
    if (expected.text) document.execCommand("insertText", false, expected.text);
    // Rich editors can finish updating the draft and enabling Send on
    // different frames. Wait for both, then perform exactly one click.
    let button;
    const prepared = () => {
      if (!stillHere()) return true;
      if (draft() !== wanted || (uploadsReady ? !uploadsReady() : stagedFiles())) return false;
      button = [...composer.querySelectorAll("button")].find(
        (b) =>
          !b.disabled &&
          b.getAttribute("aria-disabled") !== "true" &&
          b.getClientRects().length &&
          /^send(?: message)?(?: \(enter\))?$/i.test(
            (b.getAttribute("aria-label") || b.title || b.innerText).trim(),
          ),
      );
      return !!button;
    };
    const ready = await waitForChange(composer, prepared, 2000);
    if (!ready || !stillHere() || !prepared() || !button) return { state: "not-sent" };
    if (expected.trackTurn) {
      // The pending bubble can change IDs on delivery. Bind only once the Dot starts
      // typing, and never match a later answer by position alone.
      const anchor = allRows().at(-1)?.dataset.messageId;
      if (currentActivity() || (anchor ?? null) !== expected.anchor) return { state: "not-sent" };
      let typingFor;
      let match;
      button.click();
      await waitForChange(document.body, () => {
        if (!sameRoom()) return true;
        const rows = allRows();
        const index = anchor ? rows.findIndex((row) => row.dataset.messageId === anchor) : -1;
        if (anchor && index < 0) return true;
        const fresh = rows.slice(index + 1);
        if (!fresh.length) return !!typingFor;
        const [sent, answer] = fresh;
        if (fresh.length > 2 || !sent.classList.contains("self")) return true;
        const sentId = sent.dataset.messageId;
        if (typingFor && typingFor !== sentId) return true;
        const typing = document.querySelector('.typing-indicator[data-dot-typing][data-visible="true"]:not([data-replacing="true"])');
        if (!answer) {
          if (typing) typingFor = sentId;
          return !!typingFor && !typing;
        }
        if (answer.classList.contains("self") || !answer.hasAttribute("data-dot-message")) return true;
        const quote = answer.querySelector('.reply-reference[data-action="jump-reply"][data-message-id]');
        if (quote ? quote.dataset.messageId === sentId : typingFor === sentId && !typing)
          match = { sentId, replyId: answer.dataset.messageId };
        return true;
      }, 150000);
      return match ? { state: "accepted", ...match } : { state: "review" };
    }
    button.click();
    // A click alone is not an acknowledgement. When the same ChatGPT
    // composer consumes the draft we can release the editor while the
    // actual message row is still animating. Never click a second time.
    const connected = () => sameRoom() && editor.isConnected && composer.isConnected;
    const consumed = () => !draft() && !stagedFiles() && !composer.querySelector('[role="alert"]');
    await waitForChange(composer, () => !connected() || consumed(), 600);
    if (connected() && consumed()) return { state: "accepted" };
    return { state: "submitted" };
  }
  function allRows() {
    return Array.from(document.querySelectorAll(".message-row[data-message-id]")).filter(
      (row) => !row.closest(".reply-chain-panel,.reply-chain-focus-panel"),
    );
  }
  let rows = allRows();
  let cursor;
  // Older pages are read on a dedicated, disposable view. Keep the live
  // composer at the newest message and never advance past a missing anchor.
  if (action === "older") {
    if (!sameRoom() || !expected.before) return null;
    const before = () => rows.findIndex((r) => r.dataset.messageId === expected.before);
    for (let i = 0; i < 40 && before() <= 0; i++) {
      const anchor = rows[0];
      if (!anchor) break;
      if (
        i >= 20 &&
        before() === 0 &&
        !document.querySelector("[aria-busy=true],[role=progressbar]")
      )
        break;
      if (i % 10 === 0) {
        let scroller = anchor.parentElement;
        while (
          scroller &&
          !(
            scroller.scrollHeight > scroller.clientHeight &&
            /auto|scroll/.test(getComputedStyle(scroller).overflowY)
          )
        )
          scroller = scroller.parentElement;
        (scroller || document.scrollingElement)?.scrollTo({ top: 0, behavior: "instant" });
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (!sameRoom()) return null;
      rows = allRows();
    }
    const index = before();
    if (index === 0 && document.querySelector("[aria-busy=true],[role=progressbar]"))
      return { state: "loading" };
    if (index < 0) return { state: "gap", messages: [] };
    rows = rows.slice(Math.max(0, index - 100), index);
    cursor = rows[0]?.dataset.messageId;
  } else if (action === "read") rows = rows.slice(-150);

  function attachmentsFor(row) {
    const selector =
      "[data-dot-file-card],[data-dot-file-chip],.attachment-card,.attachment-image-card,.attachment-video,[data-message-image],[data-attachment-id],[data-role=attachment],.attachment-list img,.message-bubble img";
    const cards = [...row.querySelectorAll(selector)].filter(
      (node) =>
        node.closest(".message-row") === row &&
        !node.closest(".reply-reference,.message-reactions,[data-orbit-browser-only]") &&
        !node.parentElement.closest(selector),
    );
    return cards.slice(0, 20).map((node) => {
      const image = node.matches("img") ? node : node.querySelector("img");
      const name = (
        node.querySelector(".attachment-name,span[title]")?.textContent ||
        node.querySelector("[title]")?.getAttribute("title") ||
        image?.alt ||
        node.getAttribute("data-file-name") ||
        node.querySelector("[download]")?.getAttribute("download") ||
        (node.matches("[data-dot-file-card],[data-dot-file-chip]") ? node.textContent : "") ||
        ""
      )
        .trim()
        .slice(0, 255);
      return { name, image, node };
    });
  }
  // Only provider-owned controls in a single, incoming, live request are eligible.
  // Match the complete question and alternatives again at decision time.
  function requestFor(row) {
    if (!row || row.matches(".self:not(.assistant)")) return null;
    const label = (el) =>
      (el.innerText || el.getAttribute("aria-label") || "").replace(/\s+/g, " ").trim();
    const candidates = row.querySelectorAll('button,[role="button"]');
    if (candidates.length < 2) return null;
    const buttons = [...candidates].filter(
      (el) =>
        el.closest(".message-row") === row &&
        el.getClientRects().length &&
        !el.closest(
          "a,form,.message-text,.reply-reference,.message-reactions,.message-inline-actions,code,pre,[inert],[hidden],[aria-hidden=true]",
        ) &&
        !el.matches(":disabled,[aria-disabled=true]") &&
        getComputedStyle(el).visibility === "visible" &&
        !el.querySelector("button,[role=button]"),
    );
    const yes =
      /^(?:always allow|allow(?: once| this time| for this session| your dot to access this app)?|approve(?: once| for this session)?|confirm|accept|continue)$/i;
    const no = /^(?:deny|decline|reject|cancel|don['’]t allow|not now|skip)$/i;
    const nodes = buttons.filter((b) => yes.test(label(b)) || no.test(label(b)));
    if (!nodes.length) return null;
    const choices = nodes.map(label);
    if (
      !choices.some((c) => yes.test(c)) ||
      !choices.some((c) => no.test(c)) ||
      choices.length > 8 ||
      new Set(choices).size !== choices.length
    )
      return null;
    let card = nodes[0].parentElement;
    while (card && row.contains(card)) {
      if (nodes.every((b) => card.contains(b))) {
        const clone = card.cloneNode(true);
        clone
          .querySelectorAll(
            "button,[role=button],svg,script,style,.message-inline-actions,.reply-reference,[hidden],[aria-hidden=true]",
          )
          .forEach((n) => n.remove());
        clone.querySelectorAll("div,p,section,br,li,h2,h3").forEach((n) => n.after("\n"));
        const prompt = clone.textContent
          .replace(/[ \t]+/g, " ")
          .replace(/ *\n\s*/g, "\n")
          .trim();
        if (prompt.length >= 5 && prompt.length <= 8000) {
          if (
            card.querySelector("input,textarea,select,[contenteditable=true]") ||
            buttons.some((b) => card.contains(b) && !nodes.includes(b))
          )
            return null;
          const key = JSON.stringify([row.dataset.messageId, prompt, choices]);
          return { nodes, card, data: { prompt, choices, key } };
        }
      }
      card = card.parentElement;
    }
    return null;
  }
  if (action === "decide") {
    if (!sameRoom() || rows.filter((r) => r.dataset.messageId === expected.id).length !== 1)
      return null;
    const row = findRow(expected.id);
    const req = requestFor(row);
    if (
      !req ||
      req.data.key !== expected.key ||
      !Number.isSafeInteger(expected.index) ||
      req.data.choices[expected.index] !== expected.label ||
      !req.nodes[expected.index]
    )
      return { state: "stale" };
    if (row.dataset.t3Decided === req.data.key) return { state: "pending" };
    row.dataset.t3Decided = req.data.key;
    req.nodes[expected.index].click();
    for (let i = 0; i < 16; i++) {
      await new Promise((resolve) => setTimeout(resolve, 125));
      if (!sameRoom()) return null;
      const next = findRow(expected.id);
      if (!next || requestFor(next)?.data.key !== expected.key) return { state: "changed" };
    }
    return { state: "pending" };
  }
  if (action === "file" || action === "openFile") {
    if (!sameRoom() || !Number.isSafeInteger(expected.index)) return null;
    const row = findRow(expected.id);
    const output = expected.ref && window[Symbol.for("t3dot.panel")]?.get(expected.ref);
    if (
      expected.ref &&
      (!output ||
        output.category !== "outputs" ||
        !output.el.isConnected ||
        !output.root.contains(output.el) ||
        output.label !== expected.name ||
        !output.el.getClientRects().length)
    )
      return null;
    const card = output
      ? { node: output.el, name: output.label }
      : row && attachmentsFor(row)[expected.index];
    if (!card || card.name !== expected.name || card.node.closest(".message-text,.reply-reference"))
      return null;
    if (action === "openFile") {
      // The primary file control opens ChatGPT's viewer. Never click a
      // sibling menu, download action or a control inside message text.
      if (output || !card.node.matches("[data-dot-file-card],[data-dot-file-chip]")) return null;
      const controls = card.node.querySelectorAll('button[class~="peer/resource-card"]');
      const button = controls[0];
      if (
        controls.length !== 1 ||
        button.disabled ||
        button.closest('a,form,[hidden],[inert],[aria-disabled="true"],.message-inline-actions') ||
        !button.getClientRects().length ||
        button.matches('[data-action], [aria-label^="Download" i]') ||
        button.closest("[data-dot-file-card],[data-dot-file-chip]") !== card.node
      )
        return null;
      button.click();
      return { state: "opened" };
    }
    const a = card.node.matches("a[download]") ? card.node : card.node.querySelector("a[download]");
    const url = URL.parse(
      a?.href || card.image?.currentSrc || card.node.querySelector("video,audio")?.currentSrc || "",
    );
    if (
      !url ||
      url.username ||
      url.password ||
      !(
        (url.protocol === "blob:" && url.origin === location.origin) ||
        (url.protocol === "https:" &&
          (url.origin === location.origin || url.hostname.endsWith(".oaiusercontent.com")))
      )
    )
      return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetch(url, {
        signal: controller.signal,
        credentials: "same-origin",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
      const mime = res.headers.get("content-type")?.split(";")[0].toLowerCase();
      const limit = 12 * 1024 * 1024;
      if (
        !res.ok ||
        !res.body ||
        Number(res.headers.get("content-length")) > limit ||
        !/^(?:text\/(?:plain|markdown|csv)|application\/(?:pdf|json|octet-stream)|image\/(?:jpeg|webp|png|gif)|audio\/(?:mpeg|ogg|wav|mp4)|video\/(?:mp4|webm))$/.test(
          mime,
        )
      )
        return null;
      const reader = res.body.getReader(),
        chunks = [];
      let size = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if ((size += value.length) > limit) {
          await reader.cancel();
          return null;
        }
        chunks.push(value);
      }
      if (!sameRoom() || (!output && findRow(expected.id) !== row) || !card.node.isConnected)
        return null;
      const data = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = reject;
        r.readAsDataURL(new Blob(chunks, { type: mime }));
      });
      return { state: "file", data };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      controller.abort();
    }
  }
  if (action === "download" || action === "review") {
    if (!sameRoom()) return false;
    const row = findRow(expected.id);
    if (!row) return false;
    const card = action === "download" ? attachmentsFor(row)[expected.index] : null;
    const node = action === "download" ? card?.node : row;
    if (!node || (card && (card.name !== expected.name || !Number.isSafeInteger(expected.index))))
      return false;
    node.scrollIntoView({ block: "center" });
    node.style.outline = "2px solid #40b6bb";
    setTimeout(() => {
      node.style.outline = "";
    }, 4000);
    if (action === "review") return true;
    const selector =
      'a[download],button[data-action="download"],button[aria-label="Download" i],button[aria-label^="Download file" i]';
    const control = node.matches(selector) ? node : node.querySelector(selector);
    if (!control || control.disabled || control.closest(".message-text,.reply-reference"))
      return false;
    if (control.matches("a")) {
      const url = URL.parse(control.href);
      if (
        !url ||
        url.username ||
        url.password ||
        !(
          url.origin === location.origin ||
          (url.protocol === "https:" && url.hostname.endsWith(".oaiusercontent.com"))
        )
      )
        return false;
    }
    control.click();
    return true;
  }
  if (action === "preview") {
    if (room !== expected.room) return null;
    const row = rows.find((node) => node.dataset.messageId === expected.id);
    const img = row && attachmentsFor(row)[expected.index]?.image;
    if (!img?.naturalWidth || !img.naturalHeight) return null;
    // Return just the rendered attachment. Never pass signed URLs or
    // credentials to T3 or take a screenshot of surrounding messages.
    try {
      const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/webp", 0.86);
    } catch {
      return null;
    }
  }
  // In a hidden bubble innerText can include SVG styles and lose paragraph
  // breaks. Keep a plain transcript for delivery matching and only send
  // semantic elements for formatted replies, never the site's HTML.
  // ChatGPT portals this badge just after the paragraph containing the
  // settings link. Its "exclude" flag is for copying, not for visibility.
  const badgeSelector = 'span[data-dd-privacy="mask"].inline-flex > span[role="status"]';
  const settingsURL = "https://chatgpt.com/settings/passwords#onepassword";
  const connectURL = "https://chatgpt.com/settings/passwords?connect=onepassword";
  function messageText(root, self) {
    if (!root) return { text: "" };
    let text = "";
    let breaks = 0;
    let remaining = 4096;
    const parts = self ? null : [];
    function append(value, literal, target) {
      if (!value) return;
      if (!literal) {
        value = value.replace(/[ \t\u00a0]+/g, " ");
        if (breaks || !text || /[ \n]$/.test(text)) value = value.trimStart();
        if (!value) return;
      }
      if (breaks && text) text = text.trimEnd() + "\n".repeat(breaks);
      breaks = 0;
      value = value.slice(0, Math.max(0, 32000 - text.length));
      text += value;
      if (value) target?.push(value);
    }
    function visit(node, literal, depth, target) {
      if (depth > 64 || text.length >= 32000 || --remaining < 0) return;
      if (node.nodeType === 3) {
        append(node.data, literal, target);
        return;
      }
      if (node.nodeType !== 1) return;
      if (
        target &&
        !literal &&
        node.matches('span[data-markdown-copy="exclude"]:not([hidden]):not([aria-hidden=true])')
      ) {
        const status = node.querySelector(":scope > " + badgeSelector);
        if (!status || status.closest("[hidden],[aria-hidden=true]")) return;
        const label = status.textContent.trim().slice(0, 240);
        // Only a real ChatGPT settings card can expose this action. Never
        // use a destination, handler or enrollment URL supplied by a reply.
        if (!label.includes("1Password")) return;
        const link = status.nextElementSibling;
        const actionLabel =
          link?.matches("a[href]:not([aria-disabled=true]):not([hidden])") &&
          link.href === connectURL
            ? link.textContent.trim().slice(0, 96)
            : "";
        breaks = Math.max(breaks, 1);
        append(label, false);
        if (actionLabel) append(" " + actionLabel, false);
        breaks = 1;
        target.push({
          tag: "connection",
          children: [label],
          ...(actionLabel && { actionLabel }),
        });
        return;
      }
      if (
        node !== root &&
        node.matches(
          'svg,style,script,noscript,template,canvas,iframe,object,[hidden],.sr-only,[data-markdown-copy="exclude"],.message-reactions,.reply-reference,[data-dot-file-card],[data-dot-file-chip],.attachment-list',
        )
      )
        return;
      if (target && !literal && node.matches(".katex-display,.katex,math,[data-math]")) {
        const formula = (
          node.querySelector('annotation[encoding="application/x-tex"]')?.textContent ||
          node.dataset.math ||
          ""
        ).trim();
        if (formula && formula.length <= 4096) {
          append(formula, true);
          target.push({
            tag: node.matches('.katex-display,[display="block"]') ? "math-block" : "math",
            children: [formula],
          });
          return;
        }
      }
      let tag = node.localName;
      if (tag === "br") {
        breaks = Math.min(2, breaks + 1);
        target?.push({ tag, children: [] });
        return;
      }
      if (tag === "img" && node.alt && /\p{Extended_Pictographic}/u.test(node.alt)) {
        append(node.alt, true, target);
        return;
      }
      if (tag === "b") tag = "strong";
      if (tag === "i") tag = "em";
      if (tag === "section") tag = "div";
      let href;
      if (tag === "a" && node.getAttribute("href") && node.href.length <= 4096) {
        const url = URL.parse(node.href);
        if (
          url &&
          (url.protocol === "https:" || url.protocol === "http:") &&
          !url.username &&
          !url.password
        )
          href = url.href;
      }
      if (href === settingsURL) {
        tag = "password-settings";
        href = undefined;
      }
      const list = tag === "ol" || tag === "ul";
      const inItem =
        node.parentElement?.localName === "li" && node === node.parentElement.firstElementChild;
      const gap =
        inItem && (tag === "p" || tag === "div")
          ? 0
          : list || /^(p|h[1-6]|pre|blockquote|table)$/.test(tag)
            ? 2
            : /^(div|tr)$/.test(tag)
              ? 1
              : 0;
      breaks = Math.max(breaks, gap);
      if ((tag === "td" || tag === "th") && node.previousElementSibling) append("\t", true);
      const structured =
        target &&
        node !== root &&
        (href ||
          tag === "password-settings" ||
          /^(strong|em|s|del|code|pre|p|div|blockquote|h[1-6]|ol|ul|li|sub|sup|table|thead|tbody|tfoot|th|td|tr|caption)$/.test(
            tag,
          ));
      const children = structured ? [] : target;
      let number = tag === "ol" ? node.start : 1;
      for (const child of node.childNodes) {
        if (text.length >= 32000 || remaining <= 0) break;
        if (list && child.localName === "li") {
          if (child.hidden) continue;
          if (child.hasAttribute("value")) number = child.value;
          append(tag === "ol" ? number++ + ". " : "• ", true);
          visit(child, literal, depth + 1, children);
          breaks = 1;
        } else visit(child, literal || tag === "pre" || tag === "code", depth + 1, children);
      }
      if (structured && children.length) {
        target.push({
          tag,
          children,
          ...(href && { href }),
          ...(tag === "ol" && node.start !== 1 && { start: node.start }),
          ...(tag === "li" && node.hasAttribute("value") && { value: node.value }),
        });
      }
      breaks = Math.max(breaks, gap);
    }
    visit(root, self, 0, parts);
    return {
      text: text.slice(0, 32000),
      ...(parts?.some((part) => typeof part !== "string") && { parts }),
    };
  }
  const dividers = new Map();
  for (const time of document.querySelectorAll("time.timestamp-divider[datetime]")) {
    if (!time.closest(".reply-chain-panel,.reply-chain-focus-panel,[aria-hidden=true]"))
      dividers.set(time.dateTime, time.textContent.trim().slice(0, 100));
  }
  const messages = rows
    .map((el) => {
      const clock = el.querySelector("time[data-message-timestamp][datetime]");
      let divider = el.previousElementSibling;
      while (divider?.matches(".unread-divider,.system-message"))
        divider = divider.previousElementSibling;
      const preceding = divider?.matches("time.timestamp-divider:not([aria-hidden=true])")
        ? divider
        : null;
      const rawDate = clock?.dateTime || preceding?.dateTime;
      const stamp = rawDate && Date.parse(rawDate);
      const createdAt = Number.isFinite(stamp) ? new Date(stamp).toISOString() : undefined;
      const timestamp = preceding?.textContent.trim().slice(0, 100) || dividers.get(rawDate);
      if (rawDate) dividers.delete(rawDate);
      const calls = historyCards(el).map(({ label, summary, transcript }) => ({
        label,
        summary,
        transcript,
      }));
      const self = el.classList.contains("self") && !el.classList.contains("assistant");
      const body = el.querySelector(".message-body") ?? el;
      const attachments = attachmentsFor(el).map(({ name, image }) => ({
        name,
        ...(image?.naturalWidth && { image: true }),
      }));
      const attachment =
        attachments.length || body.querySelector('.attachment-list,[data-testid*="attachment"]');
      // Outgoing fitted text can be visibility:hidden during send animations
      // in a background view. innerText is then empty even after acceptance.
      // Only read message content, never the row's menus, timestamps or quotes.
      // A portal can sit beside the text node within the presentation.
      const presentation = !self && body.querySelector(".message-content-presentation");
      const content =
        (presentation && presentation.querySelector(badgeSelector) ? presentation : null) ??
        body.querySelector(".message-text") ??
        body.querySelector(
          ".message-content-presentation,[data-orbit-message-parts],[data-dot-selectable-message],[data-fitted-message-text]",
        ) ??
        body.querySelector(".message-bubble");
      const request = !self && requestFor(el)?.data;
      const message = request ? { text: request.prompt } : messageText(content, self);
      // Only site-rendered, enabled interactive controls outside authored text.
      // Opening the card never presses a decision button.
      const review =
        !self &&
        [
          ...body.querySelectorAll(
            'button:not([disabled]),[role="button"]:not([aria-disabled=true])',
          ),
        ]
          .filter(
            (el) =>
              el.getClientRects().length &&
              !el.closest(
                ".message-text,.message-inline-actions,.message-reactions,.reply-reference,[hidden],[aria-hidden=true]",
              ),
          )
          .map((el) => (el.getAttribute("aria-label") || el.innerText || "").trim())
          .find(
            (label) =>
              /^(approve|allow|confirm|review|authorize|sign in|reconnect|connect|fill with 1password|open task|view task|continue|select|choose|view details)($| )/i.test(
                label,
              ) && label.length <= 100,
          );
      if (review && !message.text) message.text = review;
      const delivery =
        self && el.querySelector('.message-delivery-indicator,[data-action="retry-message"]')
          ? "issue"
          : self && el.classList.contains("pending")
            ? "pending"
            : undefined;
      // Dot renders badges separately from message text. A reaction can be
      // the entire response, with no new assistant row.
      const reactions = [...el.querySelectorAll(".message-reactions .message-reaction[data-emoji]")]
        .filter((badge) => badge.closest(".message-row") === el)
        .map((badge) => badge.dataset.emoji.trim())
        .filter((emoji) => emoji && emoji.length <= 64)
        .slice(0, 8);
      const ownReaction = el.querySelector(
        '.message-reactions .message-reaction[aria-pressed="true"][data-emoji]',
      )?.dataset.emoji;
      const quote = el.querySelector('.reply-reference[data-action="jump-reply"][data-message-id]');
      const replyTo = quote && {
        id: quote.dataset.messageId,
        text: messageText(quote, false).text.trim().slice(0, 240),
      };
      // Every outgoing row can have receipt text in the DOM. Only the
      // active receipt is unhidden by Dot. Keep its own localized time.
      const receipt =
        self && !delivery && !el.hasAttribute("data-message-send-animating")
          ? el
              .querySelector(
                '[role="status"][aria-hidden="false"][data-markdown-copy="exclude"] span.inline-block',
              )
              ?.textContent.trim()
              .replace(/\s+/g, " ")
              .slice(0, 100)
          : undefined;
      return {
        id: el.getAttribute("data-message-id"),
        self,
        attachment: !!attachment,
        ...(attachments.length && { attachments }),
        ...(createdAt && { createdAt }),
        ...(timestamp && { timestamp }),
        ...(calls.length
          ? {
              calls,
              text: calls.map((c) => [c.label, c.summary].filter(Boolean).join("\n")).join("\n"),
            }
          : message),
        ...(request ? { request } : review && { review }),
        ...(reactions.length && { reactions }),
        ...(ownReaction && { ownReaction }),
        ...(replyTo && { replyTo }),
        ...(messageAction(el, "reply") && { canReply: true }),
        ...(messageAction(el, "toggle-reaction-picker") && { canReact: true }),
        ...(receipt && { receipt }),
        ...(delivery && { delivery }),
      };
    })
    .filter((m) => m.text || m.attachment || m.delivery);
  if (action === "older") return { state: "page", messages, cursor };
  const selected = activeIdentity();
  const { name, icon } = await identity();
  if (selected !== activeIdentity()) return { state: "loading" };
  return {
    state: "ready",
    room,
    identity: selected,
    ...choices(),
    messages,
    lastRow: tailSignature(rows.at(-1)),
    name,
    icon,
    activity: currentActivity(),
    callActive: !!callButton(endPattern),
    hasDraft: !!(draft() || stagedFiles() || replyMarker()),
    controls: true,
    uploads: true,
  };
}
