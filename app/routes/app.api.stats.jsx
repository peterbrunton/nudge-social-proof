/* eslint-env node */
import { authenticate } from "../shopify.server";
import {
  STATS_RETENTION_DAYS,
  productStats,
  shopTotals,
  toProductId,
} from "../utils/counters.server";

function parseDays(url) {
  const raw = url.searchParams.get("days");
  const n = raw ? Number(raw) : 7;
  if (Number.isNaN(n) || n < 1) return 7;
  return Math.min(Math.floor(n), STATS_RETENTION_DAYS - 1);
}

export async function loader({ request }) {
  const { session } = await authenticate.admin(request);
  const shop = session.shop;

  const url = new URL(request.url);
  const productId = url.searchParams.get("productId");
  const days = parseDays(url);

  const totals = await shopTotals(shop, { days });
  const pixelViewsTotal = totals.reduce((n, r) => n + r.views, 0);
  const pixelCartAddsTotal = totals.reduce((n, r) => n + r.carts, 0);
  const pid = toProductId(productId);
  const forProduct = pid ? await productStats(shop, pid, { days, cartHours: 24 }) : null;
  const pixelViewsForProduct = forProduct?.views ?? 0;
  const pixelCartAddsForProduct = forProduct?.cartAdds ?? 0;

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
