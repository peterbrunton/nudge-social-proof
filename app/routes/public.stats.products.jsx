/* eslint-env node */
import prisma from "../db.server";
import { extractProductHandle, extractProductIds } from "../utils/stats";

const DEFAULT_WINDOW_DAYS = 7;
const MIN_WINDOW_DAYS = 1;
const MAX_WINDOW_DAYS = 14;
const MAX_HANDLES = 150;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

export async function loader({ request }) {
  const url = new URL(request.url);
  const shop = (url.searchParams.get("shop") || "").toLowerCase();
  const handles = parseHandles(url.searchParams.get("handles"));
  const windowDays = parseWindowDays(url.searchParams.get("days"));

  if (!shop) {
    return Response.json({ ok: false, error: "missing shop" }, { status: 400, headers: corsHeaders });
  }

  if (!handles.length) {
    return Response.json({ ok: false, error: "missing handles" }, { status: 400, headers: corsHeaders });
  }

  const since = startOfUtcDay(new Date());
  since.setUTCDate(since.getUTCDate() - (windowDays - 1));

  const handleSet = new Set(handles);
  const counts = new Map();
  const idToHandle = new Map();

  const events = await prisma.pixelEvent.findMany({
    where: {
      occurredAt: { gte: since },
      type: { in: ["product_viewed", "product_added_to_cart"] },
      shopId: shop,
    },
    select: { type: true, payload: true },
  });

  const normalizedEvents = events.map((event) => {
    const handle = normalizeHandle(extractProductHandle(event.payload));
    const ids = Array.from(extractProductIds(event.payload));
    return { ...event, handle, ids };
  });

  normalizedEvents.forEach((event) => {
    if (!event.handle) return;
    event.ids.forEach((id) => {
      if (!idToHandle.has(id)) idToHandle.set(id, event.handle);
    });
  });

  normalizedEvents.forEach((event) => {
    let handle = event.handle && handleSet.has(event.handle) ? event.handle : null;
    if (!handle && event.ids.length) {
      handle =
        event.ids
          .map((id) => idToHandle.get(id))
          .find((mapped) => mapped && handleSet.has(mapped)) || null;
    }
    if (!handle) return;

    const current = counts.get(handle) || { handle, views: 0, cartAdds: 0, title: null };
    if (!current.title) current.title = event.payload?.product?.title || null;

    if (event.type === "product_viewed") current.views += 1;
    if (event.type === "product_added_to_cart") current.cartAdds += 1;
    counts.set(handle, current);
  });

  const products = handles.map((handle) => {
    const row = counts.get(handle);
    return {
      handle,
      views: row?.views || 0,
      cartAdds: row?.cartAdds || 0,
      title: row?.title || null,
    };
  });

  return Response.json(
    {
      ok: true,
      windowDays,
      products,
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

function parseHandles(raw) {
  if (!raw || typeof raw !== "string") return [];
  const deduped = new Set();
  raw
    .split(",")
    .map((handle) => normalizeHandle(handle))
    .filter(Boolean)
    .forEach((handle) => {
      if (deduped.size < MAX_HANDLES) deduped.add(handle);
    });
  return Array.from(deduped);
}

function normalizeHandle(value) {
  if (!value || typeof value !== "string") return null;
  return value.trim().toLowerCase() || null;
}

function startOfUtcDay(date) {
  const d = new Date(date);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}

function parseWindowDays(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return DEFAULT_WINDOW_DAYS;
  const whole = Math.floor(parsed);
  return Math.min(MAX_WINDOW_DAYS, Math.max(MIN_WINDOW_DAYS, whole));
}
