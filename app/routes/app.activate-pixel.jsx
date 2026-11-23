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

  let mode = existing ? "updated" : "created";
  let webPixelId = null;
  let userErrors = [];

  if (existing) {
    const updateResponse = await admin.graphql(UPDATE_MUTATION, {
      variables: { id: existing.webPixelId, settings },
    });
    const updatePayload = await updateResponse.json();
    const updateResult = updatePayload?.data?.webPixelUpdate;
    userErrors = updateResult?.userErrors || [];
    webPixelId = updateResult?.webPixel?.id || null;

    const missingId = userErrors.some((err) =>
      String(err?.message || "")
        .toLowerCase()
        .includes("couldn't be found"),
    );

    if (!webPixelId && missingId) {
      const createResponse = await admin.graphql(CREATE_MUTATION, {
        variables: { settings },
      });
      const createPayload = await createResponse.json();
      const createResult = createPayload?.data?.webPixelCreate;
      userErrors = createResult?.userErrors || [];
      webPixelId = createResult?.webPixel?.id || null;
      mode = "created";
    }
  } else {
    const createResponse = await admin.graphql(CREATE_MUTATION, {
      variables: { settings },
    });
    const createPayload = await createResponse.json();
    const createResult = createPayload?.data?.webPixelCreate;
    userErrors = createResult?.userErrors || [];
    webPixelId = createResult?.webPixel?.id || null;
  }

  if (webPixelId && (!existing || existing.webPixelId !== webPixelId)) {
    await prisma.webPixelConfig.upsert({
      where: { shop },
      update: { webPixelId },
      create: { shop, webPixelId },
    });
  }

  return Response.json({
    ok: userErrors.length === 0 && Boolean(webPixelId),
    mode,
    webPixelId,
    userErrors,
  });
};
