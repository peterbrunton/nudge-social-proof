(function () {
  const scriptTag = document.currentScript;
  const endpoint = scriptTag?.getAttribute("data-endpoint");
  const shop = scriptTag?.getAttribute("data-shop");
  const threshold = Number(scriptTag?.getAttribute("data-threshold") || "10");
  const label = scriptTag?.getAttribute("data-label") || "Trending";
  const bgColor = scriptTag?.getAttribute("data-bg") || "#111111";
  const textColor = scriptTag?.getAttribute("data-text") || "#ffffff";

  if (!endpoint || !shop) return;

  const BADGE_CLASS = "sp-card-badge";
  const seenHandles = new Set();
  const countsByHandle = new Map();
  let fetched = false;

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

  function createBadge() {
    const badge = document.createElement("span");
    badge.className = BADGE_CLASS;
    badge.textContent = label;
    badge.style.display = "inline-flex";
    badge.style.alignItems = "center";
    badge.style.padding = "2px 8px";
    badge.style.borderRadius = "999px";
    badge.style.background = bgColor;
    badge.style.color = textColor;
    badge.style.fontSize = "11px";
    badge.style.fontWeight = "600";
    badge.style.lineHeight = "1.8";
    return badge;
  }

  function createBadgeRow() {
    const row = document.createElement("div");
    row.className = "sp-card-badge-row";
    row.style.display = "block";
    row.style.marginTop = "4px";
    row.appendChild(createBadge());
    return row;
  }

  function isBadgeLikeElement(el) {
    if (!(el instanceof HTMLElement)) return false;
    const className = String(el.className || "").toLowerCase();
    return (
      el.matches(".badge, [data-badge], [class*='badge']") ||
      className.includes("badge")
    );
  }

  function findInsertTarget(link) {
    let cursor = link.nextElementSibling;
    let lastBadgeSibling = null;

    while (cursor) {
      if (!isBadgeLikeElement(cursor)) break;
      lastBadgeSibling = cursor;
      cursor = cursor.nextElementSibling;
    }

    return lastBadgeSibling || link;
  }

  function collectLinks() {
    const links = document.querySelectorAll('a[href*="/products/"]');
    const candidates = [];
    links.forEach((link) => {
      const handle = extractHandle(link.getAttribute("href"));
      if (!handle) return;
      candidates.push({ link, handle });
      seenHandles.add(handle);
    });
    return candidates;
  }

  function fetchCounts(handles) {
    const url = new URL(endpoint, window.location.origin);
    url.searchParams.set("shop", shop);
    url.searchParams.set("handles", handles.join(","));

    return fetch(url.toString(), {
      method: "GET",
      headers: { "content-type": "application/json" },
    })
      .then((res) => res.json())
      .then((data) => {
        if (!data || !data.ok || !Array.isArray(data.products)) return;
        data.products.forEach((product) => {
          if (!product?.handle) return;
          countsByHandle.set(String(product.handle).toLowerCase(), {
            views: Number(product.views || 0),
            carts: Number(product.cartAdds || 0),
          });
        });
      })
      .catch(() => {});
  }

  function applyBadges() {
    const links = collectLinks();
    links.forEach(({ link, handle }) => {
      if (link.parentElement?.querySelector(`.${BADGE_CLASS}`)) return;
      const counts = countsByHandle.get(handle);
      if (!counts) return;
      if (counts.views < threshold) return;
      const target = findInsertTarget(link);
      target.insertAdjacentElement("afterend", createBadgeRow());
    });
  }

  function start() {
    const links = collectLinks();
    if (!links.length) return;

    if (!fetched) {
      fetched = true;
      const handles = Array.from(seenHandles).slice(0, 150);
      fetchCounts(handles).then(applyBadges);
    } else {
      applyBadges();
    }
  }

  start();

  const observer = new MutationObserver(() => {
    start();
  });

  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
  });
})();
