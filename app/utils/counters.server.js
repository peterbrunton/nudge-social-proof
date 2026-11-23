/* eslint-env node */
/* global BigInt, globalThis */
// Bounded storage for social proof. Every write touches a fixed number of
// rows; every read scans at most (products x days) counter rows. Nothing
// stores raw pixel payloads.
import prisma from "../db.server";

export const STATS_RETENTION_DAYS = 15;
export const CART_RETENTION_HOURS = 72;
export const DEFAULT_CART_HOURS = 24;

const SHOP_RE = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;

export function normalizeShop(value) {
  const shop = String(value || "").trim().toLowerCase();
  return SHOP_RE.test(shop) ? shop : null;
}

export function toProductId(value) {
  if (value === null || value === undefined) return null;
  const raw = String(value).replace(/^gid:\/\/shopify\/Product\//, "");
  return /^\d{1,18}$/.test(raw) ? BigInt(raw) : null;
}

export function clampInt(value, min, max, fallback) {
  if (value === null || value === undefined || value === "") return fallback;
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(Math.max(n, min), max);
}

const handleFromUrl = (url) => {
  const m = typeof url === "string" ? url.match(/\/products\/([^/?#]+)/i) : null;
  return m ? decodeURIComponent(m[1]).toLowerCase() : null;
};

/** Pull {productId, handle, title} out of a product_viewed / cart line payload. */
export function productFromEvent(type, data) {
  const product =
    type === "product_viewed"
      ? data?.productVariant?.product || data?.product
      : data?.cartLine?.merchandise?.product;
  const productId = toProductId(product?.id ?? data?.product?.id);
  if (!productId) return null;
  return {
    productId,
    handle:
      (data?.product?.handle || product?.handle || handleFromUrl(product?.url) || null)?.toLowerCase() ??
      null,
    title: product?.title || null,
  };
}

const utcDay = (date = new Date()) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

async function bumpDaily(shop, { productId, handle, title }, field) {
  const day = utcDay();
  await prisma.productDailyStat.upsert({
    where: { shop_productId_day: { shop, productId, day } },
    create: { shop, productId, day, handle, title, [field]: 1 },
    update: {
      [field]: { increment: 1 },
      ...(handle ? { handle } : {}),
      ...(title ? { title } : {}),
    },
  });
}

/**
 * Apply one pixel event. Returns a short status string for logging/tests.
 * Accepts both the old pixel body (no clientId) and the new one.
 */
export async function ingestEvent({ type, shop: rawShop, clientId, data }) {
  const shop = normalizeShop(rawShop);
  if (!shop) return "ignored:shop";
  const client = typeof clientId === "string" && clientId.length <= 128 ? clientId : null;

  switch (type) {
    case "product_viewed": {
      const p = productFromEvent(type, data);
      if (!p) return "ignored:product";
      await bumpDaily(shop, p, "views");
      return "view";
    }
    case "product_added_to_cart": {
      const p = productFromEvent(type, data);
      if (!p) return "ignored:product";
      await bumpDaily(shop, p, "cartAdds");
      if (client) {
        const now = new Date();
        await prisma.cartPresence.upsert({
          where: { shop_clientId_productId: { shop, clientId: client, productId: p.productId } },
          create: { shop, clientId: client, productId: p.productId, updatedAt: now },
          update: { updatedAt: now },
        });
      }
      return "cart_add";
    }
    case "product_removed_from_cart": {
      const p = productFromEvent(type, data);
      if (!p || !client) return "ignored";
      await prisma.cartPresence.deleteMany({
        where: { shop, clientId: client, productId: p.productId },
      });
      return "cart_remove";
    }
    case "cart_viewed": {
      // Full snapshot of the visitor's cart: replace their rows with it.
      if (!client || !Array.isArray(data?.cart?.lines)) return "ignored";
      const ids = [
        ...new Set(
          data.cart.lines
            .map((l) => toProductId(l?.merchandise?.product?.id))
            .filter(Boolean)
            .map(String),
        ),
      ].map((id) => BigInt(id));
      const now = new Date();
      await prisma.$transaction([
        prisma.cartPresence.deleteMany({
          where: { shop, clientId: client, ...(ids.length ? { productId: { notIn: ids } } : {}) },
        }),
        ...ids.map((productId) =>
          prisma.cartPresence.upsert({
            where: { shop_clientId_productId: { shop, clientId: client, productId } },
            create: { shop, clientId: client, productId, updatedAt: now },
            update: { updatedAt: now },
          }),
        ),
      ]);
      return "cart_snapshot";
    }
    case "checkout_completed": {
      if (!client) return "ignored";
      await prisma.cartPresence.deleteMany({ where: { shop, clientId: client } });
      return "checkout";
    }
    default:
      return "ignored:type";
  }
}

// ---------------------------------------------------------------- reads

const daysAgo = (days) => {
  const d = utcDay();
  d.setUTCDate(d.getUTCDate() - (days - 1));
  return d;
};

const hoursAgo = (hours) => new Date(Date.now() - hours * 3600 * 1000);

async function inCartsByProduct(shop, productIds, hours) {
  if (!productIds.length) return new Map();
  const rows = await prisma.cartPresence.groupBy({
    by: ["productId"],
    where: { shop, productId: { in: productIds }, updatedAt: { gte: hoursAgo(hours) } },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [String(r.productId), r._count._all]));
}

export async function productStats(shop, productId, { days, cartHours }) {
  const [sum, meta, carts] = await Promise.all([
    prisma.productDailyStat.aggregate({
      where: { shop, productId, day: { gte: daysAgo(days) } },
      _sum: { views: true, cartAdds: true },
    }),
    prisma.productDailyStat.findFirst({
      where: { shop, productId },
      orderBy: { day: "desc" },
      select: { handle: true, title: true },
    }),
    inCartsByProduct(shop, [productId], cartHours),
  ]);
  return {
    views: sum._sum.views ?? 0,
    cartAdds: sum._sum.cartAdds ?? 0,
    inCarts: carts.get(String(productId)) ?? 0,
    handle: meta?.handle ?? null,
    title: meta?.title ?? null,
  };
}

export async function handlesStats(shop, handles, { days, cartHours }) {
  const rows = await prisma.productDailyStat.groupBy({
    by: ["handle", "productId"],
    where: { shop, handle: { in: handles }, day: { gte: daysAgo(days) } },
    _sum: { views: true, cartAdds: true },
    _max: { title: true },
  });
  const carts = await inCartsByProduct(
    shop,
    [...new Set(rows.map((r) => r.productId))],
    cartHours,
  );
  const byHandle = new Map();
  for (const r of rows) {
    const cur = byHandle.get(r.handle) || { views: 0, cartAdds: 0, inCarts: 0, title: null };
    cur.views += r._sum.views ?? 0;
    cur.cartAdds += r._sum.cartAdds ?? 0;
    cur.inCarts += carts.get(String(r.productId)) ?? 0;
    cur.title = cur.title || r._max.title;
    byHandle.set(r.handle, cur);
  }
  return byHandle;
}

/** Per-product totals for a shop over the window (bounded by catalogue size). */
export async function shopTotals(shop, { days }) {
  const rows = await prisma.productDailyStat.groupBy({
    by: ["productId"],
    where: { shop, day: { gte: daysAgo(days) } },
    _sum: { views: true, cartAdds: true },
    _max: { title: true, handle: true },
  });
  return rows.map((r) => ({
    id: `gid://shopify/Product/${r.productId}`,
    handle: r._max.handle,
    title: r._max.title,
    views: r._sum.views ?? 0,
    carts: r._sum.cartAdds ?? 0,
  }));
}

// ---------------------------------------------------------------- cache

const CACHE_TTL_MS = 60 * 1000;
const CACHE_MAX = 2000;
const cache = new Map();
const inflight = new Map();

/** Memoise an async read for 60s, collapsing concurrent identical requests. */
export async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  if (inflight.has(key)) return inflight.get(key);
  const p = fn()
    .then((value) => {
      if (cache.size >= CACHE_MAX) cache.clear();
      cache.set(key, { value, expires: Date.now() + CACHE_TTL_MS });
      return value;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// ---------------------------------------------------------------- pruning

export async function prune() {
  const [stats, carts] = await Promise.all([
    prisma.productDailyStat.deleteMany({ where: { day: { lt: daysAgo(STATS_RETENTION_DAYS) } } }),
    prisma.cartPresence.deleteMany({ where: { updatedAt: { lt: hoursAgo(CART_RETENTION_HOURS) } } }),
  ]);
  return { productDailyStat: stats.count, cartPresence: carts.count };
}

if (process.env.NODE_ENV === "production" && !globalThis.__spPruneTimer) {
  const run = () =>
    prune()
      .then((r) => console.log("[prune]", JSON.stringify(r)))
      .catch((err) => console.error("[prune] failed", err));
  globalThis.__spPruneTimer = setInterval(run, 60 * 60 * 1000);
  globalThis.__spPruneTimer.unref?.();
  setTimeout(run, 30 * 1000).unref?.();
}
