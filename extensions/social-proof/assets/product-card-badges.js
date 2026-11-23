(function () {
  const scriptTag = document.currentScript;
  const endpoint = scriptTag?.getAttribute("data-endpoint");
  const shop = scriptTag?.getAttribute("data-shop");
  const threshold = Number(scriptTag?.getAttribute("data-threshold") || "10");
  const cartThreshold = Number(
    scriptTag?.getAttribute("data-cart-threshold") || "1",
  );
  const windowDays = Math.min(
    14,
    Math.max(1, Number(scriptTag?.getAttribute("data-window-days") || "7") || 7),
  );
  const viewTemplate =
    scriptTag?.getAttribute("data-view-template") ||
    "VIEWED [[views]] TIMES RECENTLY";
  const cartTemplate =
    scriptTag?.getAttribute("data-cart-template") ||
    "ADDED TO CART [[carts]] TIMES RECENTLY";
  const rotateMs = Math.max(
    1500,
    Number(scriptTag?.getAttribute("data-rotate-ms") || "3500") || 3500,
  );

  if (!endpoint || !shop) return;

  const BADGE_CLASS = "sp-card-badge";
  const BADGE_CONTAINER_ACTIVE_CLASS = "sp-has-app-badge";
  const BADGE_CONTAINER_SELECTOR = ".product-badges";
  const STYLE_ID = "sp-card-badge-styles";
  const seenHandles = new Set();
  const countsByHandle = new Map();
  const widthCache = new Map();
  let fetched = false;

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      .product-badges.${BADGE_CONTAINER_ACTIVE_CLASS} {
        flex-wrap: wrap;
        align-items: flex-start;
      }
      .product-badges .${BADGE_CLASS} {
        order: -1;
      }
      .product-badges .${BADGE_CLASS} .sp-card-badge-rotator {
        display: grid;
      }
      .product-badges .${BADGE_CLASS} .sp-card-badge-text {
        grid-area: 1 / 1;
        opacity: 1;
        transition: opacity 220ms ease;
        font-variant-numeric: tabular-nums;
      }
      .product-badges .${BADGE_CLASS} .sp-card-badge-text:not(.is-active) {
        opacity: 0;
        pointer-events: none;
      }
    `;
    document.head.appendChild(style);
  }

  function extractHandle(url) {
    if (!url) return null;
    try {
      const parsed = new URL(url, window.location.origin);
      const match = parsed.pathname.match(/\/products\/([^/?#]+)/i);
      if (!match || !match[1]) return null;
      return decodeURIComponent(match[1]).toLowerCase();
    } catch {
      const match = String(url).match(/\/products\/([^/?#]+)/i);
      if (!match || !match[1]) return null;
      return decodeURIComponent(match[1]).toLowerCase();
    }
  }

  function currentPageProductHandle() {
    return extractHandle(window.location.pathname || "");
  }

  function formatTemplate(template, counts) {
    return String(template)
      .replaceAll("[[views]]", String(counts.views || 0))
      .replaceAll("[[carts]]", String(counts.carts || 0))
      .replaceAll("[[in_carts]]", String(counts.inCarts || 0));
  }

  function buildMessages(counts) {
    const messages = [];
    if ((counts.views || 0) >= threshold) {
      messages.push(formatTemplate(viewTemplate, counts));
    }
    const cartMetric = String(cartTemplate).includes("[[in_carts]]")
      ? counts.inCarts
      : counts.carts;
    if ((cartMetric || 0) >= cartThreshold) {
      messages.push(formatTemplate(cartTemplate, counts));
    }
    return Array.from(new Set(messages.filter(Boolean)));
  }

  function attachRotation(textEls, badge) {
    if (textEls.length <= 1) return;
    let index = 0;
    const timer = setInterval(() => {
      if (!document.body.contains(badge)) {
        clearInterval(timer);
        return;
      }
      index = (index + 1) % textEls.length;
      textEls.forEach((el, i) => {
        el.classList.toggle("is-active", i === index);
      });
    }, rotateMs);
  }

  function measureBadgeWidth(messages, container) {
    if (!container) return 0;
    const key = `${messages.join("||")}::${container.className || ""}`;
    if (widthCache.has(key)) return widthCache.get(key);

    const probe = document.createElement("div");
    probe.className =
      "product-badges__badge product-badges__badge--rectangle color-scheme-5";
    probe.style.position = "absolute";
    probe.style.left = "-9999px";
    probe.style.top = "-9999px";
    probe.style.visibility = "hidden";
    probe.style.pointerEvents = "none";
    probe.style.whiteSpace = "nowrap";

    const text = document.createElement("span");
    text.className = "sp-card-badge-text";
    probe.appendChild(text);
    container.appendChild(probe);

    let max = 0;
    messages.forEach((message) => {
      text.textContent = message;
      const width = Math.ceil(probe.getBoundingClientRect().width);
      if (width > max) max = width;
    });

    probe.remove();
    widthCache.set(key, max);
    return max;
  }

  function createBadge(messages, container) {
    const badge = document.createElement("div");
    badge.className =
      `${BADGE_CLASS} product-badges__badge ` +
      "product-badges__badge--rectangle color-scheme-5";
    const rotator = document.createElement("span");
    rotator.className = "sp-card-badge-rotator";
    const textEls = messages.map((message, index) => {
      const textEl = document.createElement("span");
      textEl.className = "sp-card-badge-text";
      if (index === 0) textEl.classList.add("is-active");
      textEl.textContent = message;
      rotator.appendChild(textEl);
      return textEl;
    });
    const fixedWidth = measureBadgeWidth(messages, container);
    if (fixedWidth > 0) {
      badge.style.width = `${fixedWidth}px`;
      badge.style.boxSizing = "border-box";
    }
    badge.appendChild(rotator);
    attachRotation(textEls, badge);

    // Recompute after fonts finish loading to prevent late width shifts.
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!document.body.contains(badge)) return;
        const postFontWidth = measureBadgeWidth(messages, container);
        if (postFontWidth > 0) {
          badge.style.width = `${postFontWidth}px`;
        }
      });
    }

    return badge;
  }

  function findProductLinkForContainer(container) {
    if (!container) return null;

    let node = container;
    for (let i = 0; i < 8 && node; i += 1) {
      const links = node.querySelectorAll('a[href*="/products/"]');
      if (links.length === 1) return links[0];
      node = node.parentElement;
    }

    const parent = container.parentElement;
    if (!parent) return null;

    const siblingLinks = parent.querySelectorAll('a[href*="/products/"]');
    if (siblingLinks.length === 1) return siblingLinks[0];

    let prev = container.previousElementSibling;
    while (prev) {
      const link = prev.matches?.('a[href*="/products/"]')
        ? prev
        : prev.querySelector?.('a[href*="/products/"]');
      if (link) return link;
      prev = prev.previousElementSibling;
    }

    let next = container.nextElementSibling;
    while (next) {
      const link = next.matches?.('a[href*="/products/"]')
        ? next
        : next.querySelector?.('a[href*="/products/"]');
      if (link) return link;
      next = next.nextElementSibling;
    }

    return null;
  }

  function collectBadgeTargets() {
    const containers = document.querySelectorAll(BADGE_CONTAINER_SELECTOR);
    const targets = [];
    const pageHandle = currentPageProductHandle();
    containers.forEach((container) => {
      const link = findProductLinkForContainer(container);
      const handle = link
        ? extractHandle(link.getAttribute("href"))
        : pageHandle;
      if (!handle) return;
      targets.push({ container, handle });
      seenHandles.add(handle);
    });
    return targets;
  }

  function fetchCounts(handles) {
    const url = new URL(endpoint, window.location.origin);
    url.searchParams.set("shop", shop);
    url.searchParams.set("handles", handles.join(","));
    url.searchParams.set("days", String(windowDays));

    return fetch(url.toString(), {
      method: "GET",
      headers: { "content-type": "application/json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !data.ok || !Array.isArray(data.products)) return;
        data.products.forEach((product) => {
          if (!product?.handle) return;
          countsByHandle.set(String(product.handle).toLowerCase(), {
            views: Number(product.views || 0),
            carts: Number(product.cartAdds || 0),
            inCarts: Number(product.inCarts || 0),
          });
        });
      })
      .catch(() => {});
  }

  function applyBadges() {
    try {
      const targets = collectBadgeTargets();
      targets.forEach(({ container, handle }) => {
        if (container.querySelector(`.${BADGE_CLASS}`)) return;
        const counts = countsByHandle.get(handle);
        if (!counts) return;
        const messages = buildMessages(counts);
        if (!messages.length) return;
        container.classList.add(BADGE_CONTAINER_ACTIVE_CLASS);
        container.prepend(createBadge(messages, container));
      });
    } catch (_err) {
      return;
    }
  }

  function start() {
    const targets = collectBadgeTargets();
    if (!targets.length) return;

    if (!fetched) {
      fetched = true;
      const handles = Array.from(seenHandles).slice(0, 150);
      fetchCounts(handles).then(applyBadges);
    } else {
      applyBadges();
    }
  }

  start();
  ensureStyles();

  const observer = new MutationObserver(() => {
    start();
  });

  try {
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  } catch (_err) {
    return;
  }
})();
