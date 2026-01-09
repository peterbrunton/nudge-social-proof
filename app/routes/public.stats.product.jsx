/* eslint-env node */
import prisma from "../db.server";

const WINDOW_DAYS = 7;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

export async function loader({ request }) {
  const url = new URL(request.url);
  const productId = url.searchParams.get("productId");
  const shop = (url.searchParams.get("shop") || "").toLowerCase();
  if (!productId) {
    return Response.json({ ok: false, error: "missing productId" }, { status: 400, headers: corsHeaders });
  }

  const windowDays = WINDOW_DAYS;
  const since = startOfUtcDay(new Date());
  since.setUTCDate(since.getUTCDate() - (windowDays - 1));

  const shopFilter = [];
  if (shop) shopFilter.push({ shopId: shop });
  shopFilter.push({ shopId: null });

  const events = await prisma.pixelEvent.findMany({
    where: {
      occurredAt: { gte: since },
      ...(shopFilter.length ? { OR: shopFilter } : {}),
      payload: {
        path: ["product", "id"],
        equals: productId,
      },
      type: { in: ["product_viewed", "product_added_to_cart"] },
    },
    select: { type: true, payload: true },
  });

  let views = 0;
  let carts = 0;
  let title = null;
  let handle = null;

  events.forEach((event) => {
    if (event.type === "product_viewed") views += 1;
    if (event.type === "product_added_to_cart") carts += 1;
    if (!title) title = event.payload?.product?.title;
    if (!handle) handle = event.payload?.product?.handle;
  });

  return Response.json(
    {
      ok: true,
      productId,
      windowDays,
      views,
      cartAdds: carts,
      title,
      handle,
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
