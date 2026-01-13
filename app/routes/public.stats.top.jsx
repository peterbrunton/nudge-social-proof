/* eslint-env node */
import prisma from "../db.server";
import {
  extractProductHandle,
  extractProductIds,
  extractProductTitle,
  parseHours,
} from "../utils/stats";

const LIMIT = 5;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

export async function loader({ request }) {
  const url = new URL(request.url);
  const shop = (url.searchParams.get("shop") || "").toLowerCase();
  if (!shop) {
    return Response.json(
      { ok: false, error: "missing shop" },
      { status: 400, headers: corsHeaders },
    );
  }
  const windowHours = parseHours(url);

  const since = new Date(Date.now() - windowHours * 60 * 60 * 1000);

  const shopFilter = [];
  if (shop) shopFilter.push({ shopId: shop });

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
      windowHours,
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
