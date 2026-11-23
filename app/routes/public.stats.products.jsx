/* eslint-env node */
import {
  DEFAULT_CART_HOURS,
  CART_RETENTION_HOURS,
  STATS_RETENTION_DAYS,
  cached,
  clampInt,
  handlesStats,
  normalizeShop,
} from "../utils/counters.server";
import { corsHeaders, json } from "../utils/public-cors.server";

const MAX_HANDLES = 150;

// GET /public/stats/products?shop=x.myshopify.com&handles=a,b,c[&days=7][&cartHours=24]
export async function loader({ request }) {
  if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  const url = new URL(request.url);
  const shop = normalizeShop(url.searchParams.get("shop"));
  const handles = parseHandles(url.searchParams.get("handles"));
  if (!shop) return json({ ok: false, error: "missing shop" }, 400);
  if (!handles.length) return json({ ok: false, error: "missing handles" }, 400);

  const windowDays = clampInt(url.searchParams.get("days"), 1, STATS_RETENTION_DAYS - 1, 7);
  const cartHours = clampInt(url.searchParams.get("cartHours"), 1, CART_RETENTION_HOURS, DEFAULT_CART_HOURS);
  const sorted = [...handles].sort();

  try {
    const byHandle = await cached(
      `h|${shop}|${windowDays}|${cartHours}|${sorted.join(",")}`,
      () => handlesStats(shop, sorted, { days: windowDays, cartHours }),
    );
    const products = handles.map((handle) => {
      const row = byHandle.get(handle);
      return {
        handle,
        views: row?.views || 0,
        cartAdds: row?.cartAdds || 0,
        inCarts: row?.inCarts || 0,
        title: row?.title || null,
      };
    });
    return json({ ok: true, windowDays, cartHours, products });
  } catch (err) {
    console.error("[stats/products]", err);
    return json({ ok: false, error: "unavailable" }, 503);
  }
}

export function action() {
  return new Response(null, { status: 405, headers: corsHeaders });
}

function parseHandles(raw) {
  if (!raw || typeof raw !== "string") return [];
  const out = new Set();
  for (const part of raw.split(",")) {
    const h = part.trim().toLowerCase();
    if (h && h.length <= 255 && out.size < MAX_HANDLES) out.add(h);
  }
  return [...out];
}
