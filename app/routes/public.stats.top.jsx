/* eslint-env node */
import { cached, clampInt, normalizeShop, shopTotals } from "../utils/counters.server";
import { corsHeaders, json } from "../utils/public-cors.server";

const LIMIT = 5;

// GET /public/stats/top?shop=x.myshopify.com[&hours=24]  (day granularity)
export async function loader({ request }) {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const url = new URL(request.url);
  const shop = normalizeShop(url.searchParams.get("shop"));
  if (!shop) return json({ ok: false, error: "missing shop" }, 400);
  const windowHours = clampInt(url.searchParams.get("hours"), 1, 168, 24);
  const days = Math.ceil(windowHours / 24);

  try {
    const all = await cached(`t|${shop}|${days}`, () => shopTotals(shop, { days }));
    const topViews = all.filter((r) => r.views > 0).sort((a, b) => b.views - a.views).slice(0, LIMIT);
    const topCarts = all.filter((r) => r.carts > 0).sort((a, b) => b.carts - a.carts).slice(0, LIMIT);
    return json({ ok: true, windowHours, topViews, topCarts });
  } catch (err) {
    console.error("[stats/top]", err);
    return json({ ok: false, error: "unavailable" }, 503);
  }
}

export function action() {
  return new Response(null, { status: 405, headers: corsHeaders });
}
