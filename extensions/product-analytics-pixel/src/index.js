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

  const shopDomainOf = (event) =>
    event.context?.shopDomain ||
    event.context?.shop?.myshopifyDomain ||
    event.context?.shop?.domain ||
    settings?.shopDomain ||
    null;

  const slimProduct = (p) =>
    p ? { id: p.id, title: p.title, url: p.url } : undefined;

  // Only the fields the server aggregates; never customer/checkout details.
  const slimData = (event) => {
    const d = event.data || {};
    const handle = getHandle(event);
    switch (event.name) {
      case "product_viewed":
        return {
          product: { handle },
          productVariant: { product: slimProduct(d.productVariant?.product) },
        };
      case "product_added_to_cart":
      case "product_removed_from_cart":
        return {
          product: { handle },
          cartLine: { merchandise: { product: slimProduct(d.cartLine?.merchandise?.product) } },
        };
      case "cart_viewed":
        return {
          cart: {
            lines: (d.cart?.lines || []).map((l) => ({
              merchandise: { product: { id: l?.merchandise?.product?.id } },
            })),
          },
        };
      default:
        return {};
    }
  };

  const send = (event) => {
    const payload = {
      type: event.name,
      occurredAt: event.timestamp,
      clientId: event.clientId,
      payload: slimData(event),
      shopId: event.context?.shopId,
      shopDomain: shopDomainOf(event),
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
  analytics.subscribe("product_removed_from_cart", send);
  analytics.subscribe("cart_viewed", send);
  analytics.subscribe("checkout_completed", send);
});
