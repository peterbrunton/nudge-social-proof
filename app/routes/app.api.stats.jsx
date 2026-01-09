/* eslint-env node */
import { authenticate } from "../shopify.server";
import prisma from "../db.server";

function parseDays(url) {
  const raw = url.searchParams.get("days");
  const n = raw ? Number(raw) : 7;
  if (Number.isNaN(n) || n < 1) return 7;
  return Math.min(n, 90);
}

function startOfUtcDay(date) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function extractProductIds(payload) {
  const ids = new Set();
  if (!payload || typeof payload !== "object") return ids;

  const add = (value) => {
    if (typeof value === "string" && value.length > 0) ids.add(value);
  };

  // Common pixel payload shapes
  add(payload.product?.id);
  add(payload.productVariant?.product?.id);
  add(payload.productVariant?.id);
  add(payload.cartLine?.merchandise?.product?.id);
  add(payload.cartLine?.merchandise?.id);

  // Some events have arrays of products/variants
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
      add(item?.productVariant?.id);
    });
  }

  return ids;
}

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const url = new URL(request.url);
  const productId = url.searchParams.get("productId");
  const days = parseDays(url);

  const since = startOfUtcDay(new Date());
  since.setUTCDate(since.getUTCDate() - (days - 1));

  // Pixel events (product_viewed + product_added_to_cart)
  const pixelEvents = await prisma.pixelEvent.findMany({
    where: {
      shopId: shop,
      type: { in: ["product_viewed", "product_added_to_cart"] },
      occurredAt: { gte: since },
    },
    select: { type: true, payload: true },
  });

  let pixelViewsTotal = 0;
  let pixelCartAddsTotal = 0;
  let pixelViewsForProduct = 0;
  let pixelCartAddsForProduct = 0;

  pixelEvents.forEach((event) => {
    const ids = extractProductIds(event.payload);
    const matchesProduct =
      productId && ids.size > 0 ? ids.has(productId) : false;

    if (event.type === "product_viewed") {
      pixelViewsTotal += 1;
      if (matchesProduct) pixelViewsForProduct += 1;
    } else if (event.type === "product_added_to_cart") {
      pixelCartAddsTotal += 1;
      if (matchesProduct) pixelCartAddsForProduct += 1;
    }
  });

  return Response.json({
    shop,
    windowDays: days,
    productId: productId || null,
    pixelViews: {
      total: pixelViewsTotal,
      ...(productId ? { forProduct: pixelViewsForProduct } : {}),
    },
    cartAdds: {
      total: pixelCartAddsTotal,
      ...(productId ? { forProduct: pixelCartAddsForProduct } : {}),
    },
    generatedAt: new Date().toISOString(),
  });
}
