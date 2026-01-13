import prisma from "../app/db.server.js";

const CREATE_MUTATION = `
  mutation WebPixelCreate($settings: JSON!) {
    webPixelCreate(webPixel: { settings: $settings }) {
      webPixel { id }
      userErrors { field message }
    }
  }
`;

const UPDATE_MUTATION = `
  mutation WebPixelUpdate($id: ID!, $settings: JSON!) {
    webPixelUpdate(id: $id, webPixel: { settings: $settings }) {
      webPixel { id }
      userErrors { field message }
    }
  }
`;

function normalizeShop(input) {
  const raw = String(input || "").trim().toLowerCase();
  if (!raw) return null;
  if (raw.includes(".")) return raw;
  return `${raw}.myshopify.com`;
}

function buildSettings(shopDomain) {
  const accountID = process.env.PIXEL_ACCOUNT_ID;
  const endpoint = process.env.PIXEL_ENDPOINT;
  const badgeThreshold = process.env.PIXEL_BADGE_THRESHOLD || "10";

  if (!accountID || !endpoint) {
    return null;
  }

  return {
    accountID: String(accountID),
    endpoint: String(endpoint),
    badge_threshold: String(badgeThreshold),
    shopDomain: String(shopDomain || ""),
  };
}

async function findSession(shop) {
  const offline = await prisma.session.findFirst({
    where: { shop: { equals: shop, mode: "insensitive" }, isOnline: false },
  });
  if (offline) return offline;
  return prisma.session.findFirst({
    where: { shop: { equals: shop, mode: "insensitive" } },
  });
}

async function main() {
  const shopArg = process.argv[2];
  const shop = normalizeShop(shopArg);
  if (!shop) {
    console.error("Usage: node scripts/activate-pixel.js <shop-domain>");
    process.exitCode = 1;
    return;
  }

  const settings = buildSettings(shop);
  if (!settings) {
    console.error("Missing PIXEL_ACCOUNT_ID or PIXEL_ENDPOINT in env.");
    process.exitCode = 1;
    return;
  }

  const session = await findSession(shop);
  if (!session?.accessToken) {
    console.error(`No session found for shop: ${shop}`);
    process.exitCode = 1;
    return;
  }

  const existing = await prisma.webPixelConfig.findUnique({
    where: { shop },
  });

  const mutation = existing ? UPDATE_MUTATION : CREATE_MUTATION;
  const variables = existing
    ? { id: existing.webPixelId, settings }
    : { settings };

  const apiVersion = process.env.SHOPIFY_API_VERSION || "2025-10";
  const url = `https://${shop}/admin/api/${apiVersion}/graphql.json`;

  const resp = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Shopify-Access-Token": session.accessToken,
    },
    body: JSON.stringify({ query: mutation, variables }),
  });

  const json = await resp.json();
  const data = existing
    ? json?.data?.webPixelUpdate
    : json?.data?.webPixelCreate;
  const userErrors = data?.userErrors || [];
  const webPixelId = data?.webPixel?.id || null;
  const graphqlErrors = json?.errors || null;

  if (webPixelId && (!existing || existing.webPixelId !== webPixelId)) {
    await prisma.webPixelConfig.upsert({
      where: { shop },
      update: { webPixelId },
      create: { shop, webPixelId },
    });
  }

  console.log(
    JSON.stringify(
      {
        ok: userErrors.length === 0 && Boolean(webPixelId),
        mode: existing ? "updated" : "created",
        webPixelId,
        userErrors,
        graphqlErrors,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
