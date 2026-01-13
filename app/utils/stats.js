const DEFAULT_WINDOW_HOURS = 24;
const MAX_WINDOW_HOURS = 168;

export function parseHours(url) {
  const raw = url.searchParams.get("hours");
  const n = raw ? Number(raw) : DEFAULT_WINDOW_HOURS;
  if (Number.isNaN(n) || n < 1) return DEFAULT_WINDOW_HOURS;
  return Math.min(n, MAX_WINDOW_HOURS);
}

export function expandProductId(value) {
  if (typeof value !== "string") return [];
  const trimmed = value.trim();
  if (!trimmed) return [];
  const ids = new Set([trimmed]);
  if (trimmed.startsWith("gid://shopify/Product/")) {
    const numeric = trimmed.split("/").pop();
    if (numeric) ids.add(numeric);
  } else if (/^\d+$/.test(trimmed)) {
    ids.add(`gid://shopify/Product/${trimmed}`);
  }
  return Array.from(ids);
}

export function buildProductIdFilters(productId) {
  const ids = expandProductId(productId);
  if (!ids.length) return [];
  const paths = [
    ["product", "id"],
    ["productVariant", "product", "id"],
    ["productVariant", "id"],
    ["cartLine", "merchandise", "product", "id"],
    ["cartLine", "merchandise", "id"],
  ];
  const filters = [];
  ids.forEach((id) => {
    paths.forEach((path) => {
      filters.push({
        payload: {
          path,
          equals: id,
        },
      });
    });
  });
  return filters;
}

function normalizeProductId(value) {
  if (!value || typeof value !== "string") return null;
  if (value.startsWith("gid://shopify/Product/")) return value;
  if (/^\d+$/.test(value)) return `gid://shopify/Product/${value}`;
  return null;
}

export function extractProductIds(payload) {
  const ids = new Set();
  if (!payload || typeof payload !== "object") return ids;

  const add = (value) => {
    const normalized = normalizeProductId(value);
    if (normalized) ids.add(normalized);
  };

  add(payload.product?.id);
  add(payload.productVariant?.product?.id);
  add(payload.cartLine?.merchandise?.product?.id);

  if (Array.isArray(payload.products)) {
    payload.products.forEach((p) => {
      add(p?.id);
      add(p?.product?.id);
    });
  }

  if (Array.isArray(payload.items)) {
    payload.items.forEach((item) => {
      add(item?.product?.id);
      add(item?.productVariant?.product?.id);
    });
  }

  return ids;
}

export function extractProductTitle(payload) {
  return (
    payload?.product?.title ||
    payload?.productVariant?.product?.title ||
    payload?.cartLine?.merchandise?.product?.title ||
    null
  );
}

export function extractProductHandle(payload) {
  return (
    payload?.product?.handle ||
    payload?.productVariant?.product?.handle ||
    payload?.cartLine?.merchandise?.product?.handle ||
    null
  );
}
