/* eslint-env node */
import prisma from "../db.server";
import { authenticate } from "../shopify.server";

const CREATE_MUTATION = `#graphql
  mutation WebPixelCreate($settings: JSON!) {
    webPixelCreate(webPixel: { settings: $settings }) {
      webPixel { id }
      userErrors { field message }
    }
  }
`;

const UPDATE_MUTATION = `#graphql
  mutation WebPixelUpdate($id: ID!, $settings: JSON!) {
    webPixelUpdate(id: $id, webPixel: { settings: $settings }) {
      webPixel { id }
      userErrors { field message }
    }
  }
`;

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

export const action = async ({ request }) => {
  const { admin, session } = await authenticate.admin(request);
  const shop = session.shop.toLowerCase();

  const settings = buildSettings(shop);
  if (!settings) {
    return Response.json(
      { ok: false, error: "Missing PIXEL_ACCOUNT_ID or PIXEL_ENDPOINT" },
      { status: 400 },
    );
  }

  const existing = await prisma.webPixelConfig.findUnique({
    where: { shop },
  });

  const mutation = existing ? UPDATE_MUTATION : CREATE_MUTATION;
  const variables = existing
    ? { id: existing.webPixelId, settings }
    : { settings };

  const response = await admin.graphql(mutation, { variables });
  const payload = await response.json();

  const result = existing
    ? payload?.data?.webPixelUpdate
    : payload?.data?.webPixelCreate;

  const webPixelId = result?.webPixel?.id || null;
  const userErrors = result?.userErrors || [];

  if (webPixelId && (!existing || existing.webPixelId !== webPixelId)) {
    await prisma.webPixelConfig.upsert({
      where: { shop },
      update: { webPixelId },
      create: { shop, webPixelId },
    });
  }

  return Response.json({
    ok: userErrors.length === 0 && Boolean(webPixelId),
    mode: existing ? "updated" : "created",
    webPixelId,
    userErrors,
  });
};
