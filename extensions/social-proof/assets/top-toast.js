(function () {
  const scriptTag = document.currentScript;
  const endpoint = scriptTag?.getAttribute("data-endpoint");
  const position = scriptTag?.getAttribute("data-position") || "bottom-right";
  const bgColor = scriptTag?.getAttribute("data-bg") || "#f3f3f3";
  const textColor = scriptTag?.getAttribute("data-text") || "#111111";
  const ctaColor = scriptTag?.getAttribute("data-cta") || "#111111";
  const headingText = scriptTag?.getAttribute("data-heading") || "Popular right now";
  const shadowSetting = scriptTag?.getAttribute("data-shadow") || "medium";
  const windowHours = scriptTag?.getAttribute("data-window-hours");
  const viewTextTpl =
    scriptTag?.getAttribute("data-view-text") ||
    "[[count]] people are viewing this right now";
  const cartTextTpl =
    scriptTag?.getAttribute("data-cart-text") ||
    "[[count]] people added this to cart";
  const cartThreshold = Number(scriptTag?.getAttribute("data-cart-threshold") || "0");
  const shopDomain = scriptTag?.getAttribute("data-shop-domain");
  const topOffsetAttr = scriptTag?.getAttribute("data-top-offset");
  const ctaText = scriptTag?.getAttribute("data-cta-text") || "View";
  if (!endpoint) return;

  const SESSION_KEY = "sp-toast-shown";
  const MAX_TOASTS = 3;
  const START_DELAY_MS = 4000;
  const ROTATE_MS = 20000;

  function productUrl(item) {
    const base = shopDomain ? `https://${shopDomain}` : window.location.origin;
    if (item.handle) return `${base}/products/${item.handle}`;
    return null;
  }

  function formatLine(tpl, count) {
    return String(tpl)
      .replaceAll("[[count]]", count)
      .replaceAll("{count}", count);
  }

  function createToast(item) {
    const container = document.createElement("div");
    container.style.position = "fixed";
    const inset = "16px";
    const topOffset = position.startsWith("top")
      ? `${topOffsetAttr || 100}px`
      : inset;
    const setPos = {
      "top-left": () => {
        container.style.top = topOffset;
        container.style.left = inset;
      },
      "top-right": () => {
        container.style.top = topOffset;
        container.style.right = inset;
      },
      "top-center": () => {
        container.style.top = topOffset;
        container.style.left = "50%";
        container.style.transform = "translateX(-50%)";
      },
      "bottom-left": () => {
        container.style.bottom = inset;
        container.style.left = inset;
      },
      "bottom-right": () => {
        container.style.bottom = inset;
        container.style.right = inset;
      },
      "bottom-center": () => {
        container.style.bottom = inset;
        container.style.left = "50%";
        container.style.transform = "translateX(-50%)";
      },
    };
    (setPos[position] || setPos["bottom-right"])();
    container.style.zIndex = "9999";
    container.style.background = bgColor;
    container.style.color = textColor;
    container.style.padding = "12px 14px";
    container.style.borderRadius = "12px";
    const shadowMap = {
      none: "none",
      light: "0 8px 18px rgba(0,0,0,0.12)",
      medium: "0 15px 40px rgba(0,0,0,0.18)",
      strong: "0 22px 60px rgba(0,0,0,0.28)",
    };
    container.style.boxShadow = shadowMap[shadowSetting] || shadowMap.medium;
    container.style.fontSize = "13px";
    container.style.maxWidth = "420px";
    container.style.width = "fit-content";
    container.style.lineHeight = "1.4";
    container.style.display = "flex";
    container.style.flexDirection = "column";
    container.style.gap = "8px";

    const headingRow = document.createElement("div");
    headingRow.style.display = "flex";
    headingRow.style.justifyContent = "space-between";
    headingRow.style.alignItems = "center";

    const heading = document.createElement("div");
    heading.textContent = headingText;
    heading.style.fontWeight = "700";
    headingRow.appendChild(heading);

    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "×";
    close.setAttribute("aria-label", "Close");
    close.style.background = "transparent";
    close.style.color = "#444";
    close.style.border = "none";
    close.style.fontSize = "16px";
    close.style.cursor = "pointer";
    close.addEventListener("click", () => container.remove());
    headingRow.appendChild(close);

    container.appendChild(headingRow);

    const rowTop = document.createElement("div");
    rowTop.style.display = "flex";
    rowTop.style.justifyContent = "space-between";
    rowTop.style.alignItems = "center";
    rowTop.style.gap = "12px";

    const titleLink = productUrl(item);
    const title = document.createElement(titleLink ? "a" : "span");
    title.textContent = item.title || "Product";
    title.style.fontWeight = "700";
    title.style.color = textColor;
    title.style.textDecoration = "none";
    if (titleLink) {
      title.href = titleLink;
    }

    rowTop.appendChild(title);

    if (titleLink) {
      const cta = document.createElement("a");
      cta.href = titleLink;
      cta.textContent = ctaText;
      cta.style.color = ctaColor;
      cta.style.fontWeight = "600";
      cta.style.textDecoration = "underline";
      rowTop.appendChild(cta);
    }

    container.appendChild(rowTop);

    const list = document.createElement("div");
    list.style.display = "flex";
    list.style.flexDirection = "column";
    list.style.gap = "6px";

    const viewsCount = item.views ?? 0;
    if (viewsCount > 0) {
      const line = document.createElement("div");
      line.style.display = "flex";
      line.style.alignItems = "center";
      line.style.gap = "8px";
      const icon = document.createElement("span");
      icon.textContent = "👀";
      icon.style.filter = "grayscale(100%)";
      icon.style.opacity = "0.8";
      const txt = document.createElement("span");
      txt.textContent = formatLine(viewTextTpl, viewsCount);
      line.appendChild(icon);
      line.appendChild(txt);
      list.appendChild(line);
    }

    const cartsCount = item.carts ?? 0;
    if (cartsCount > cartThreshold) {
      const line = document.createElement("div");
      line.style.display = "flex";
      line.style.alignItems = "center";
      line.style.gap = "8px";
      const icon = document.createElement("span");
      icon.textContent = "🔥";
      icon.style.filter = "grayscale(100%)";
      icon.style.opacity = "0.8";
      const txt = document.createElement("span");
      txt.textContent = formatLine(cartTextTpl, cartsCount);
      line.appendChild(icon);
      line.appendChild(txt);
      list.appendChild(line);
    }

    container.appendChild(list);

    // single CTA handled in the top row now

    document.body.appendChild(container);
    setTimeout(() => container.remove(), 9000);
  }

  function mergeItems(data) {
    const merged = new Map();
    (data.topViews || []).forEach((item) => {
      merged.set(item.id, { ...item });
    });
    (data.topCarts || []).forEach((item) => {
      const current = merged.get(item.id) || { id: item.id, views: 0, carts: 0 };
      current.carts = item.carts;
      current.views = current.views || 0;
      if (item.title && !current.title) current.title = item.title;
      if (item.handle && !current.handle) current.handle = item.handle;
      merged.set(item.id, current);
    });
    return Array.from(merged.values());
  }

  function scheduleToasts(items) {
    if (!items.length) return;
    const shown = Number(sessionStorage.getItem(SESSION_KEY) || "0");
    if (shown >= MAX_TOASTS) return;

    let index = 0;
    const showNext = () => {
      const count = Number(sessionStorage.getItem(SESSION_KEY) || "0");
      if (count >= MAX_TOASTS || index >= items.length) return;
      createToast(items[index]);
      sessionStorage.setItem(SESSION_KEY, String(count + 1));
      index += 1;
      if (index < items.length && count + 1 < MAX_TOASTS) {
        setTimeout(showNext, ROTATE_MS);
      }
    };

    setTimeout(showNext, START_DELAY_MS);
  }

  const fetchUrl = (() => {
    try {
      const url = new URL(endpoint, window.location.origin);
      if (windowHours && !url.searchParams.has("hours")) {
        url.searchParams.set("hours", windowHours);
      }
      return url.toString();
    } catch {
      return windowHours ? `${endpoint}&hours=${encodeURIComponent(windowHours)}` : endpoint;
    }
  })();

  fetch(fetchUrl, { method: "GET", headers: { "content-type": "application/json" } })
    .then((res) => res.json())
    .then((data) => {
      if (!data || !data.ok) return;
      const items = mergeItems(data);
      if (!items.length) return;
      scheduleToasts(items.slice(0, 3));
    })
    .catch(() => {});
})();
