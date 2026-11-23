export const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,OPTIONS",
  "Access-Control-Allow-Headers": "content-type",
};

export const cacheHeaders = {
  ...corsHeaders,
  // Browsers/CDN may reuse for 60s; the server also memoises for 60s.
  "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
};

export const json = (body, status = 200, headers = cacheHeaders) =>
  Response.json(body, { status, headers: status === 200 ? headers : corsHeaders });
