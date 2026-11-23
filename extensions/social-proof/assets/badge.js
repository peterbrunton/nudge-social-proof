(function () {
  const BADGE_CLASS = "sp-badge";

  function createBadge(text, bgColor, textColor) {
    const el = document.createElement("span");
    el.className = BADGE_CLASS;
    el.textContent = text;
    el.style.display = "inline-block";
    el.style.padding = "4px 8px";
    el.style.borderRadius = "12px";
    el.style.background = bgColor || "#0b6e4f";
    el.style.color = textColor || "#fff";
    el.style.fontSize = "12px";
    el.style.fontWeight = "600";
    return el;
  }

  function buildUrl(endpoint, shop, productId) {
    const url = new URL(endpoint, window.location.origin);
    url.searchParams.set("shop", shop);
    url.searchParams.set("productId", productId);
    return url.toString();
  }

  function initBadge(root) {
    try {
      const productId = root.getAttribute("data-product-id");
      const shop = root.getAttribute("data-shop");
      const threshold = Number(root.getAttribute("data-threshold") || "10");
      const label = root.getAttribute("data-label") || "In demand";
      const bgColor = root.getAttribute("data-bg") || "#0b6e4f";
      const textColor = root.getAttribute("data-text") || "#fff";
      const endpoint = root.getAttribute("data-endpoint");
      if (!productId || !shop || !endpoint) return;
      if (root.querySelector(`.${BADGE_CLASS}`)) return;

      fetch(buildUrl(endpoint, shop, productId), {
        method: "GET",
        headers: { "content-type": "application/json" },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!data || !data.ok) return;
          if (typeof data.views !== "number") return;
          if (data.views < threshold) return;
          const badge = createBadge(label, bgColor, textColor);
          root.appendChild(badge);
        })
        .catch(() => {});
    } catch (_err) {
      return;
    }
  }

  try {
    document.querySelectorAll("[data-sp-badge]").forEach(initBadge);
  } catch (_err) {
    return;
  }
})();
