(function () {
  "use strict";
  var STYLE_ID = "sp-cart-count-styles";

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      ".sp-cart-count{display:flex;align-items:center;gap:.5em;margin:.5rem 0;font-size:.875rem;line-height:1.4;color:var(--sp-cc-color,inherit)}" +
      ".sp-cart-count::before{content:'';flex:none;width:.5em;height:.5em;border-radius:50%;background:var(--sp-cc-dot,#d9480f)}";
    document.head.appendChild(style);
  }

  function render(el, count) {
    var min = Number(el.getAttribute("data-min") || "2");
    if (!(count >= min)) return;
    var template =
      count === 1 ? el.getAttribute("data-text-one") : el.getAttribute("data-text-other");
    if (!template) return;
    el.textContent = template.split("[[count]]").join(String(count));
    ensureStyles();
    el.hidden = false;
  }

  function init(el) {
    if (el.getAttribute("data-sp-ready")) return;
    el.setAttribute("data-sp-ready", "1");
    var endpoint = el.getAttribute("data-endpoint");
    var shop = el.getAttribute("data-shop");
    var productId = el.getAttribute("data-product-id");
    if (!endpoint || !shop || !productId) return;

    var url = new URL(endpoint);
    url.searchParams.set("shop", shop);
    url.searchParams.set("productId", productId);
    url.searchParams.set("cartHours", el.getAttribute("data-hours") || "24");

    fetch(url.toString())
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (data && data.ok && typeof data.inCarts === "number") render(el, data.inCarts);
      })
      .catch(function () {});
  }

  function scan() {
    document.querySelectorAll("[data-sp-cart-count]").forEach(init);
  }

  scan();
  // Theme editor re-renders sections without a page load.
  document.addEventListener("shopify:section:load", scan);
})();
