(function () {
  "use strict";

  const scriptTag = document.currentScript;
  const attr = (name, fallback) => scriptTag?.getAttribute(name) || fallback;

  const endpoint = attr("data-endpoint");
  const shop = attr("data-shop");
  if (!endpoint || !shop) return;

  const threshold = Number(attr("data-threshold", "10")) || 10;
  const cartThreshold = Number(attr("data-cart-threshold", "2")) || 2;
  const windowDays = Math.min(14, Math.max(1, Number(attr("data-window-days", "7")) || 7));
  // "In carts" counts shoppers whose cart activity in the last N hours included the product.
  const cartHours = Math.min(72, Math.max(1, Number(attr("data-cart-hours", "24")) || 24));
  const viewTemplate = attr("data-view-template", "[[views]] recent views");
  const cartTemplate = attr("data-cart-template", "In [[in_carts]] carts");
  const closeLabel = attr("data-close-label", "Hide");
  // Show at most this many pills per product; strongest signal first.
  const maxBadges = Math.min(2, Math.max(1, Number(attr("data-max-badges", "1")) || 1));
  // Merchant toggles per badge type (default on).
  const showCart = attr("data-show-cart", "true") !== "false";
  const showViews = attr("data-show-views", "true") !== "false";
  const position = /^(top|bottom)-(left|right)$/.test(attr("data-position", ""))
    ? attr("data-position")
    : "bottom-left";
  const bg = attr("data-bg", "#ffffff");
  const fg = attr("data-text", "#1a1a1a");

  // Product cards (Horizon card-gallery) and the PDP media gallery. Horizon only
  // renders .product-badges for sale/sold-out items, so we add our own holder.
  const CARD_SELECTOR = ".card-gallery";
  const PDP_GALLERY_SELECTOR = "media-gallery";
  const HOLDER_CLASS = "sp-badges";
  const GROUP_CLASS = "sp-pills";
  const STYLE_ID = "sp-pill-styles";
  const HIDDEN_KEY = "sp:hidden";
  const MAX_HANDLES = 150;

  const countsByHandle = new Map();
  const requested = new Set();

  // ---- dismissals: closing a pill hides that message type for the session
  const hiddenTypes = (() => {
    try {
      return new Set(JSON.parse(sessionStorage.getItem(HIDDEN_KEY) || "[]"));
    } catch {
      return new Set();
    }
  })();
  const hideType = (type) => {
    hiddenTypes.add(type);
    try {
      sessionStorage.setItem(HIDDEN_KEY, JSON.stringify([...hiddenTypes]));
    } catch {
      /* storage blocked: hide for this page only */
    }
    document.querySelectorAll(`.sp-pill[data-type="${type}"]`).forEach((el) => {
      const holder = el.closest(`.${HOLDER_CLASS}`);
      el.remove();
      if (holder && !holder.querySelector(".sp-pill")) holder.remove();
    });
  };

  // ---- icons (inline SVG, 1.5px outline, inherit colour)
  const svg = (path) =>
    `<svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;
  const ICONS = {
    views: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    cart: svg('<path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/>'),
    close: svg('<path d="M7 7l10 10M17 7L7 17"/>'),
  };

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .${HOLDER_CLASS}{position:absolute;z-index:3;pointer-events:none;max-width:calc(100% - 20px)}
      .${HOLDER_CLASS}--bottom-left{bottom:10px;left:10px}
      .${HOLDER_CLASS}--bottom-right{bottom:10px;right:10px}
      .${HOLDER_CLASS}--top-left{top:10px;left:10px}
      .${HOLDER_CLASS}--top-right{top:10px;right:10px}
      .${HOLDER_CLASS}--lift{bottom:var(--sp-overlay-lift,40px)}
      @media (max-width:749px){.${HOLDER_CLASS}--lift-mobile{bottom:var(--sp-overlay-lift,40px)}}
      .${GROUP_CLASS}{display:flex;flex-direction:column;align-items:flex-start;gap:4px}
      .${HOLDER_CLASS}--bottom-right .${GROUP_CLASS},.${HOLDER_CLASS}--top-right .${GROUP_CLASS}{align-items:flex-end}
      .sp-pill{--sp-bg:${bg};--sp-fg:${fg};display:inline-flex;align-items:center;gap:4px;max-width:100%;
        padding:2px 2px 2px 6px;border-radius:999px;font-size:11px;line-height:16px;font-weight:400;
        letter-spacing:0;text-transform:none;white-space:nowrap;font-variant-numeric:tabular-nums;
        color:var(--sp-fg);background:var(--sp-bg);background:color-mix(in srgb,var(--sp-bg) 88%,transparent);
        box-shadow:0 0 0 0.5px color-mix(in srgb,var(--sp-fg) 14%,transparent);pointer-events:auto}
      .sp-pill svg{flex:none;opacity:.75}
      .sp-pill__text{overflow:hidden;text-overflow:ellipsis}
      .sp-pill__close{all:unset;position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;
        width:14px;height:14px;border-radius:50%;cursor:pointer;color:inherit;opacity:.55}
      .sp-pill__close::before{content:"";position:absolute;inset:-5px}
      .sp-pill__close:hover{opacity:1}
      .sp-pill__close:focus-visible{opacity:1;outline:1px solid currentColor;outline-offset:1px}
      .sp-pill__close svg{width:9px;height:9px;opacity:1}
      @media (prefers-reduced-motion:no-preference){.sp-pill{animation:sp-in .25s ease-out both}}
      @keyframes sp-in{from{opacity:0;transform:translateY(2px)}}
    `;
    document.head.appendChild(style);
  }

  // ---- handles
  function extractHandle(url) {
    if (!url) return null;
    const m = String(url).match(/\/products\/([^/?#]+)/i);
    if (!m) return null;
    try {
      return decodeURIComponent(m[1]).toLowerCase();
    } catch {
      return m[1].toLowerCase();
    }
  }

  function handleForContainer(container) {
    let node = container;
    for (let i = 0; i < 8 && node; i += 1) {
      const links = node.querySelectorAll('a[href*="/products/"]');
      if (links.length === 1) return extractHandle(links[0].getAttribute("href"));
      if (links.length > 1) {
        const handles = new Set([...links].map((a) => extractHandle(a.getAttribute("href"))));
        if (handles.size === 1) return [...handles][0];
        break;
      }
      node = node.parentElement;
    }
    return extractHandle(window.location.pathname);
  }

  // ---- messages
  const fill = (template, counts) =>
    String(template)
      .split("[[views]]").join(String(counts.views || 0))
      .split("[[carts]]").join(String(counts.carts || 0))
      .split("[[in_carts]]").join(String(counts.inCarts || 0));

  function messagesFor(counts) {
    const out = [];
    const cartMetric = String(cartTemplate).includes("[[in_carts]]") ? counts.inCarts : counts.carts;
    if (showCart && !hiddenTypes.has("cart") && (cartMetric || 0) >= cartThreshold) {
      out.push({ type: "cart", text: fill(cartTemplate, counts) });
    }
    if (showViews && !hiddenTypes.has("views") && (counts.views || 0) >= threshold) {
      out.push({ type: "views", text: fill(viewTemplate, counts) });
    }
    // Priority: shoppers with it in their cart now > recent views.
    return out.slice(0, maxBadges);
  }

  function pill({ type, text }) {
    const el = document.createElement("span");
    el.className = "sp-pill";
    el.dataset.type = type;
    el.innerHTML = `${ICONS[type === "views" ? "views" : "cart"]}<span class="sp-pill__text"></span>`;
    el.querySelector(".sp-pill__text").textContent = text;

    const close = document.createElement("button");
    close.type = "button";
    close.className = "sp-pill__close";
    close.setAttribute("aria-label", closeLabel);
    close.innerHTML = ICONS.close;
    // Cards are links: don't navigate when closing.
    const stop = (e) => {
      e.preventDefault();
      e.stopPropagation();
    };
    close.addEventListener("pointerdown", (e) => e.stopPropagation());
    close.addEventListener("click", (e) => {
      stop(e);
      hideType(type);
    });
    el.appendChild(close);
    return el;
  }

  function render(host, handle) {
    if (host.querySelector(`:scope > .${HOLDER_CLASS}`)) return;
    const counts = countsByHandle.get(handle);
    if (!counts) return;
    const msgs = messagesFor(counts);
    if (!msgs.length) return;
    // Own positioning: Horizon's badge inset vars aren't defined inside the PDP gallery.
    const holder = document.createElement("div");
    holder.className = `${HOLDER_CLASS} ${HOLDER_CLASS}--${position}`;
    const group = document.createElement("span");
    group.className = GROUP_CLASS;
    msgs.forEach((m) => group.appendChild(pill(m)));
    holder.appendChild(group);
    host.appendChild(holder);
    avoidOverlays(host, holder);
  }

  // Lift bottom-positioned pills above swatch rows the theme lays over the
  // image bottom. Pure DOM check + CSS class: no layout reads (those forced
  // full reflows per card on the busy live collection pages).
  const OVERLAY_SELECTOR =
    '[class*="variations-overlay"], [class*="swatches-overlay"], product-variations';
  // PDP: mobile gallery dots (Horizon slideshow-controls) sit over the image bottom.
  const PDP_OVERLAY_SELECTOR = "slideshow-controls, .slideshow-controls, .media-gallery__mobile-controls";
  function avoidOverlays(host, holder) {
    if (!position.startsWith("bottom")) return;
    const gallery = host.closest(PDP_GALLERY_SELECTOR);
    if (gallery) {
      if (gallery.querySelector(PDP_OVERLAY_SELECTOR)) holder.classList.add(`${HOLDER_CLASS}--lift-mobile`);
      return;
    }
    const card = host.closest("li, article, product-card, .product-card") || host.parentElement;
    const overlay = card && card.querySelector(OVERLAY_SELECTOR);
    if (overlay && !host.contains(overlay)) holder.classList.add(`${HOLDER_CLASS}--lift`);
  }

  // ---- hosts: each card/gallery is processed once (cheap on busy pages)
  const processed = new WeakSet();
  const handleCache = new WeakMap();
  const HOST_SELECTOR = `${CARD_SELECTOR}, ${PDP_GALLERY_SELECTOR}`;

  function cardHandle(el) {
    if (handleCache.has(el)) return handleCache.get(el);
    const card = el.closest("li, article, product-card, .product-card");
    const link = card && card.querySelector('a[href*="/products/"]');
    const handle = link ? extractHandle(link.getAttribute("href")) : handleForContainer(el);
    handleCache.set(el, handle);
    return handle;
  }

  function newHosts() {
    const out = [];
    document.querySelectorAll(CARD_SELECTOR).forEach((el) => {
      if (processed.has(el)) return;
      out.push([el, cardHandle(el)]);
    });
    const pageHandle = extractHandle(window.location.pathname);
    if (pageHandle) {
      document.querySelectorAll(PDP_GALLERY_SELECTOR).forEach((el) => {
        if (processed.has(el) || el.closest("dialog, quick-add-dialog, .quick-add-modal")) return;
        processed.add(el);
        // Anchor to the image area (slideshow) or first media, not the whole gallery.
        const host =
          el.querySelector("slideshow-container") ||
          el.querySelector(".product-media-container") ||
          el;
        if (getComputedStyle(host).position === "static") host.style.position = "relative";
        out.push([host, pageHandle]);
      });
    }
    return out;
  }

  // ---- data
  function fetchCounts(handles) {
    const url = new URL(endpoint, window.location.origin);
    url.searchParams.set("shop", shop);
    url.searchParams.set("handles", handles.join(","));
    url.searchParams.set("days", String(windowDays));
    url.searchParams.set("cartHours", String(cartHours));
    return fetch(url.toString())
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        (data?.ok && Array.isArray(data.products) ? data.products : []).forEach((p) => {
          if (!p?.handle) return;
          countsByHandle.set(String(p.handle).toLowerCase(), {
            views: Number(p.views || 0),
            carts: Number(p.cartAdds || 0),
            inCarts: Number(p.inCarts || 0),
          });
        });
      })
      .catch(() => {});
  }

  // ---- scan: only new cards (filters/infinite scroll), one request per batch
  function scan() {
    if ((!showCart || hiddenTypes.has("cart")) && (!showViews || hiddenTypes.has("views"))) return;
    const ready = [];
    const waiting = [];
    const missing = [];
    newHosts().forEach(([host, handle]) => {
      processed.add(host);
      if (!handle) return;
      if (countsByHandle.has(handle)) ready.push([host, handle]);
      else {
        waiting.push([host, handle]);
        if (!requested.has(handle)) missing.push(handle);
      }
    });
    ready.forEach(([c, h]) => render(c, h));
    if (!waiting.length) return;
    const batch = [...new Set(missing)].slice(0, MAX_HANDLES);
    batch.forEach((h) => requested.add(h));
    const done = batch.length ? fetchCounts(batch) : Promise.resolve();
    done.then(() => waiting.forEach(([c, h]) => render(c, h)));
  }

  let queued = false;
  const queueScan = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  };

  // Only react when the theme inserts cards/galleries (not every DOM tick:
  // countdowns and carousels mutate constantly).
  const addsHost = (n) =>
    n.nodeType === 1 &&
    !n.closest?.(`.${HOLDER_CLASS}`) &&
    (n.matches?.(HOST_SELECTOR) || !!n.querySelector?.(HOST_SELECTOR));

  ensureStyles();
  scan();
  try {
    new MutationObserver((records) => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (addsHost(n)) {
            queueScan();
            return;
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  } catch {
    /* no observer: initial scan only */
  }
})();
