(function () {
  const BADGE_CLASS = "sp-badge";

  function createBadge(text) {
    const el = document.createElement("span");
    el.className = BADGE_CLASS;
    el.textContent = text;
    el.style.display = "inline-block";
    el.style.padding = "4px 8px";
    el.style.borderRadius = "12px";
    el.style.background = "#0b6e4f";
    el.style.color = "#fff";
    el.style.fontSize = "12px";
    el.style.fontWeight = "600";
    return el;
  }

  function initBadge(root) {
    const productId = root.getAttribute("data-product-id");
    const threshold = Number(root.getAttribute("data-threshold") || "10");
    const endpoint = root.getAttribute("data-endpoint");
    if (!productId || !endpoint) return;

    fetch(`${endpoint}?productId=${encodeURIComponent(productId)}`, {
      method: "GET",
      headers: { "content-type": "application/json" },
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data || !data.ok) return;
        if (typeof data.views !== "number") return;
        if (data.views < threshold) return;
        const badge = createBadge("In demand");
        root.appendChild(badge);
      })
      .catch(() => {});
  }

  document.querySelectorAll("[data-sp-badge]").forEach(initBadge);
})();
