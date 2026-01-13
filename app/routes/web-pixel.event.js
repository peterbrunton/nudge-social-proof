/* eslint-env node */
import prisma from "../db.server";

const WEB_PIXEL_TOKEN = process.env.WEB_PIXEL_TOKEN;

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Access-Control-Allow-Headers": "content-type,x-pixel-token",
};

export async function loader({ request }) {
  // Handle CORS preflight and avoid GET errors from hitting a missing loader.
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsHeaders });
  }
  return new Response(null, { status: 405, headers: corsHeaders });
}

function unauthorized() {
  return Response.json({ ok: false }, { status: 401, headers: corsHeaders });
}

function badRequest() {
  return Response.json({ ok: false }, { status: 400, headers: corsHeaders });
}

export async function action({ request }) {
  if (!WEB_PIXEL_TOKEN) {
    console.error("WEB_PIXEL_TOKEN not set");
    return unauthorized();
  }

  const token = request.headers.get("x-pixel-token");
  if (token !== WEB_PIXEL_TOKEN) {
    return unauthorized();
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return badRequest();
  }

  const { type, occurredAt, payload, shopId, shopDomain } = body || {};
  if (
    !type ||
    typeof type !== "string" ||
    !payload ||
    typeof payload !== "object" ||
    !occurredAt
  ) {
    return badRequest();
  }

  await prisma.pixelEvent.create({
    data: {
      type,
      shopId: normalizeShop(shopId, shopDomain),
      occurredAt: new Date(occurredAt),
      payload,
    },
  });

  return Response.json({ ok: true }, { headers: corsHeaders });
}

function normalizeShop(id, domain) {
  if (typeof domain === "string" && domain.length > 0) {
    return domain.toLowerCase();
  }
  if (typeof id === "string" && id.startsWith("gid://shopify/Shop/")) {
    return id;
  }
  if (typeof id === "string" && id.length > 0) {
    return id;
  }
  return null;
}
