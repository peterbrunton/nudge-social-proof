/* eslint-env node */
import prisma from "../db.server";

const WINDOW_DAYS = 7;
const LIMIT = 5;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

export async function loader({ request }) {
  const url = new URL(request.url);
  const shop = (url.searchParams.get("shop") || "").toLowerCase();

  const windowDays = WINDOW_DAYS;
  const since = startOfUtcDay(new Date());
  since.setUTCDate(since.getUTCDate() - (windowDays - 1));

  const shopFilter = [];
  if (shop) shopFilter.push({ shopId: shop });
  shopFilter.push({ shopId: null });

  const events = await prisma.pixelEvent.findMany({
    where: {
      ...(shopFilter.length ? { OR: shopFilter } : {}),
      type: { in: ["product_viewed", "product_added_to_cart"] },
      occurredAt: { gte: since },
    },
    select: { type: true, payload: true, shopId: true },
  });

  const counts = new Map();
  events.forEach((event) => {
    const ids = extractProductIds(event.payload);
    ids.forEach((id) => {
      const current =
        counts.get(id) || {
          id,
          views: 0,
          carts: 0,
          title: extractProductTitle(event.payload),
          handle: extractProductHandle(event.payload),
        };
      if (!current.title) current.title = extractProductTitle(event.payload);
      if (!current.handle) current.handle = extractProductHandle(event.payload);
      if (event.type === "product_viewed") current.views += 1;
      if (event.type === "product_added_to_cart") current.carts += 1;
      counts.set(id, current);
    });
  });

  const all = Array.from(counts.values());
  const topViews = all
    .filter((r) => r.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, LIMIT);
  const topCarts = all
    .filter((r) => r.carts > 0)
    .sort((a, b) => b.carts - a.carts)
    .slice(0, LIMIT);

  return Response.json(
    {
      ok: true,
      windowDays,
      topViews,
      topCarts,
    },
    { headers: corsHeaders },
  );
}

export function action() {
  return new Response(null, { status: 405, headers: corsHeaders });
}

export function headers() {
  return corsHeaders;
}

function startOfUtcDay(date) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function normalizeProductId(value) {
  if (!value || typeof value !== "string") return null;
  if (value.startsWith("gid://shopify/Product/")) return value;
  if (/^\d+$/.test(value)) return `gid://shopify/Product/${value}`;
  return null;
}

function extractProductIds(payload) {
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

function extractProductTitle(payload) {
  return (
    payload?.product?.title ||
    payload?.productVariant?.product?.title ||
    payload?.cartLine?.merchandise?.product?.title ||
    null
  );
}

function extractProductHandle(payload) {
  return (
    payload?.product?.handle ||
    payload?.productVariant?.product?.handle ||
    payload?.cartLine?.merchandise?.product?.handle ||
    null
  );
}
