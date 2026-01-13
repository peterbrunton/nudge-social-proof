/* eslint-env node */
/* eslint-disable react/prop-types */
import { useMemo } from "react";
import { useFetcher, useLoaderData } from "react-router";
import prisma from "../db.server";
import { authenticate } from "../shopify.server";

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

const TOP_N = 10;

export const loader = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const url = new URL(request.url);
  const days = parseDays(url);

  const since = startOfUtcDay(new Date());
  since.setUTCDate(since.getUTCDate() - (days - 1));

  const shopInfo = await fetchShopInfo(admin);
  const shopId = shopInfo?.id || null;
  const shopDomain = shopInfo?.myshopifyDomain
    ? shopInfo.myshopifyDomain.toLowerCase()
    : session.shop?.toLowerCase() || null;

  const shopFilter = [];
  if (shopId) shopFilter.push({ shopId });
  if (shopDomain) shopFilter.push({ shopId: shopDomain });

  const events = await prisma.pixelEvent.findMany({
    where: {
      ...(shopFilter.length ? { OR: shopFilter } : {}),
      type: { in: ["product_viewed", "product_added_to_cart"] },
      occurredAt: { gte: since },
    },
    select: { type: true, payload: true },
  });

  const counts = new Map();
  events.forEach((event) => {
    const ids = extractProductIds(event.payload);
    ids.forEach((id) => {
      const current = counts.get(id) || { id, views: 0, carts: 0 };
      if (event.type === "product_viewed") current.views += 1;
      if (event.type === "product_added_to_cart") current.carts += 1;
      counts.set(id, current);
    });
  });

  const all = Array.from(counts.values());
  const topViews = all
    .filter((r) => r.views > 0)
    .sort((a, b) => b.views - a.views)
    .slice(0, TOP_N);
  const topCarts = all
    .filter((r) => r.carts > 0)
    .sort((a, b) => b.carts - a.carts)
    .slice(0, TOP_N);

  const uniqueProductIds = Array.from(
    new Set([...topViews, ...topCarts].map((r) => r.id)),
  );

  const productGids = uniqueProductIds.filter(
    (id) => typeof id === "string" && id.startsWith("gid://shopify/Product/"),
  );

  const products = productGids.length
    ? await fetchProducts(admin, productGids)
    : {};

  const pixelConfig = await prisma.webPixelConfig.findUnique({
    where: { shop: session.shop.toLowerCase() },
  });

  return {
    days,
    shop: shopInfo?.name || shopId || "unknown",
    shopDomain,
    generatedAt: new Date().toISOString(),
    topViews,
    topCarts,
    products,
    pixelConfig,
  };
};

async function fetchProducts(admin, ids) {
  const query = `#graphql
    query ProductsById($ids: [ID!]!) {
      nodes(ids: $ids) {
        ... on Product {
          id
          title
          handle
        }
      }
    }
  `;

  const response = await admin.graphql(query, { variables: { ids } });
  const json = await response.json();
  const map = {};
  json?.data?.nodes?.forEach((node) => {
    if (node?.id) {
      map[node.id] = {
        title: node.title || "Untitled product",
        handle: node.handle || "",
      };
    }
  });
  return map;
}

function formatProduct(products, id) {
  const product = products[id];
  if (!product) return id;
  return product.title;
}

async function fetchShopInfo(admin) {
  try {
    const response = await admin.graphql(`#graphql
      query shopInfo {
        shop {
          id
          name
          myshopifyDomain
        }
      }
    `);
    const json = await response.json();
    return json?.data?.shop
      ? {
          id: json.data.shop.id,
          name: json.data.shop.name,
          myshopifyDomain: json.data.shop.myshopifyDomain,
        }
      : null;
  } catch {
    return null;
  }
}

function Table({ title, rows, cartFirst = false }) {
  const totals = rows.reduce(
    (acc, row) => {
      acc.views += row.views || 0;
      acc.carts += row.carts || 0;
      return acc;
    },
    { views: 0, carts: 0 },
  );

  return (
    <s-card style={{ background: "#fff" }}>
      <s-text variant="headingMd" as="h3" tone="subdued">
        {title}
      </s-text>
      {rows.length === 0 ? (
        <s-empty-state
          heading="No data yet"
          description="Activate the web pixel and visit a few product pages to generate activity."
        />
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={{ textAlign: "left", padding: "8px" }}>Product</th>
              {cartFirst ? (
                <>
                  <th style={{ textAlign: "right", padding: "8px" }}>
                    Cart adds
                  </th>
                  <th style={{ textAlign: "right", padding: "8px" }}>Views</th>
                </>
              ) : (
                <>
                  <th style={{ textAlign: "right", padding: "8px" }}>Views</th>
                  <th style={{ textAlign: "right", padding: "8px" }}>
                    Cart adds
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr
                key={row.id}
                style={{
                  background: index % 2 === 0 ? "#fafafa" : "transparent",
                }}
              >
                <td style={{ padding: "8px" }}>{row.label}</td>
                {cartFirst ? (
                  <>
                    <td style={{ padding: "8px", textAlign: "right" }}>
                      {row.carts.toLocaleString()}
                    </td>
                    <td style={{ padding: "8px", textAlign: "right" }}>
                      {row.views.toLocaleString()}
                    </td>
                  </>
                ) : (
                  <>
                    <td style={{ padding: "8px", textAlign: "right" }}>
                      {row.views.toLocaleString()}
                    </td>
                    <td style={{ padding: "8px", textAlign: "right" }}>
                      {row.carts.toLocaleString()}
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td style={{ padding: "8px", fontWeight: 600 }}>Total</td>
              {cartFirst ? (
                <>
                  <td style={{ padding: "8px", textAlign: "right" }}>
                    {totals.carts.toLocaleString()}
                  </td>
                  <td style={{ padding: "8px", textAlign: "right" }}>
                    {totals.views.toLocaleString()}
                  </td>
                </>
              ) : (
                <>
                  <td style={{ padding: "8px", textAlign: "right" }}>
                    {totals.views.toLocaleString()}
                  </td>
                  <td style={{ padding: "8px", textAlign: "right" }}>
                    {totals.carts.toLocaleString()}
                  </td>
                </>
              )}
            </tr>
          </tfoot>
        </table>
      )}
    </s-card>
  );
}

export default function Index() {
  const {
    days,
    shop,
    shopDomain,
    topViews,
    topCarts,
    products,
    pixelConfig,
    generatedAt,
  } = useLoaderData();
  const fetcher = useFetcher();
  const isSubmitting = fetcher.state !== "idle";
  const actionResult = fetcher.data;
  const pixelStatus =
    actionResult?.webPixelId || pixelConfig?.webPixelId
      ? "Activated"
      : "Not activated";
  const pixelTone = pixelStatus === "Activated" ? "#0b6e4f" : "#9c2f2f";
  const pixelBg = pixelStatus === "Activated" ? "#e7f7ef" : "#fdeceb";

  const rows = useMemo(() => {
    const byId = new Map();
    topViews.forEach((r) => {
      byId.set(r.id, { ...r, carts: 0 });
    });
    topCarts.forEach((r) => {
      const current = byId.get(r.id) || { id: r.id, views: 0, carts: 0 };
      current.carts = r.carts;
      current.views = Math.max(current.views, r.views || 0);
      byId.set(r.id, current);
    });

    return Array.from(byId.values()).map((r) => ({
      ...r,
      label: formatProduct(products, r.id),
    }));
  }, [products, topCarts, topViews]);

  return (
    <s-page heading="Nudge | Social Proof">
      <s-section>
        <s-card style={{ background: "#fff" }}>
          <s-text variant="headingSm">Web pixel</s-text>
          <div style={{ marginTop: "6px", marginBottom: "6px" }}>
            <span
              style={{
                display: "inline-block",
                padding: "4px 10px",
                borderRadius: "999px",
                fontSize: "12px",
                fontWeight: 600,
                background: pixelBg,
                color: pixelTone,
              }}
            >
              {pixelStatus}
            </span>
          </div>
          <s-text variant="bodySm" tone="subdued">
            Shop: {shop}
          </s-text>
          <fetcher.Form
            method="post"
            action={
              shopDomain
                ? `/app/activate-pixel?shop=${encodeURIComponent(shopDomain)}`
                : "/app/activate-pixel"
            }
          >
            <s-button
              type="submit"
              disabled={isSubmitting}
              variant="primary"
            >
              {isSubmitting ? "Activating..." : "Activate pixel"}
            </s-button>
          </fetcher.Form>
          <s-text variant="bodySm" tone="subdued">
            Updates the pixel settings for this store.
          </s-text>
          {actionResult?.userErrors?.length ? (
            <s-text variant="bodySm" tone="critical">
              {actionResult.userErrors
                .map((err) => err.message)
                .join(", ")}
            </s-text>
          ) : null}
        </s-card>
        <s-text variant="headingMd" as="h2">
          Top products (last {days} day{days === 1 ? "" : "s"})
        </s-text>
        <s-text variant="bodySm" tone="subdued">
          Last updated: {new Date(generatedAt).toLocaleString()}
        </s-text>
      </s-section>

      <s-grid columns="2" gap="base" columns-small="1">
        <Table
          title="Leading product views"
          rows={rows
            .filter((r) => r.views > 0)
            .sort((a, b) => b.views - a.views)
            .slice(0, 10)}
        />
        <Table
          title="Leading add to carts"
          cartFirst
          rows={rows
            .filter((r) => r.carts > 0)
            .sort((a, b) => b.carts - a.carts)
            .slice(0, 10)}
        />
      </s-grid>
    </s-page>
  );
}
