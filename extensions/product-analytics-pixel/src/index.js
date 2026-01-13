import { register } from "@shopify/web-pixels-extension";

register(({ analytics, settings }) => {
  const token = settings?.accountID;
  if (!token) {
    console.warn("Pixel settings missing accountID; events will not send");
    return;
  }

  const endpoint = settings?.endpoint;
  if (!endpoint) {
    console.warn("Pixel settings missing endpoint; events will not send");
    return;
  }

  const parseHandleFromUrl = (url) => {
    if (!url) return null;
    const match = url.match(/\/products\/([^/?#]+)/i);
    return match && match[1] ? match[1] : null;
  };

  const getHandle = (event) => {
    const data = event.data || {};
    const handleFromPayload =
      data?.product?.handle ||
      data?.productVariant?.product?.handle ||
      data?.cartLine?.merchandise?.product?.handle ||
      null;

    if (handleFromPayload) return handleFromPayload;

    // Fallback: parse from URLs/paths
    const urlHandle =
      parseHandleFromUrl(data?.product?.url) ||
      parseHandleFromUrl(data?.productVariant?.product?.url) ||
      null;
    if (urlHandle) return urlHandle;

    const pathHandle = parseHandleFromUrl(event.context?.page?.path || "");
    if (pathHandle) return pathHandle;

    return null;
  };

  const send = (event) => {
    const shopDomain =
      event.context?.shopDomain ||
      event.context?.shop?.myshopifyDomain ||
      event.context?.shop?.domain ||
      settings?.shopDomain ||
      null;

    const data = { ...event.data };
    const handle = getHandle(event);
    if (handle) {
      data.product = { ...(data.product || {}), handle };
    }

    const payload = {
      type: event.name,
      occurredAt: event.timestamp,
      payload: data,
      shopId: event.context?.shopId,
      shopDomain,
    };

    fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-pixel-token": token,
      },
      keepalive: true,
      body: JSON.stringify(payload),
    }).catch(() => {});
  };

  analytics.subscribe("product_viewed", send);
  analytics.subscribe("product_added_to_cart", send);
});
