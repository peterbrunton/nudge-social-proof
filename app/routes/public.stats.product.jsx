/* eslint-env node */
import {
  DEFAULT_CART_HOURS,
  CART_RETENTION_HOURS,
  STATS_RETENTION_DAYS,
  cached,
  clampInt,
  normalizeShop,
  productStats,
  toProductId,
} from "../utils/counters.server";
import { corsHeaders, json } from "../utils/public-cors.server";

// GET /public/stats/product?shop=x.myshopify.com&productId=123[&days=7][&cartHours=24]
export async function loader({ request }) {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const url = new URL(request.url);
  const shop = normalizeShop(url.searchParams.get("shop"));
  const productId = toProductId(url.searchParams.get("productId"));
  if (!shop) return json({ ok: false, error: "missing shop" }, 400);
  if (!productId) return json({ ok: false, error: "missing productId" }, 400);

  const windowDays = clampInt(url.searchParams.get("days"), 1, STATS_RETENTION_DAYS - 1, 7);
  const cartHours = clampInt(url.searchParams.get("cartHours"), 1, CART_RETENTION_HOURS, DEFAULT_CART_HOURS);

  try {
    const stats = await cached(`p|${shop}|${productId}|${windowDays}|${cartHours}`, () =>
      productStats(shop, productId, { days: windowDays, cartHours }),
    );
    return json({ ok: true, productId: String(productId), windowDays, cartHours, ...stats });
  } catch (err) {
    console.error("[stats/product]", err);
    return json({ ok: false, error: "unavailable" }, 503);
  }
}

export function action() {
  return new Response(null, { status: 405, headers: corsHeaders });
}
