-- CreateTable
CREATE TABLE "ProductDailyStat" (
    "shop" TEXT NOT NULL,
    "productId" BIGINT NOT NULL,
    "day" DATE NOT NULL,
    "handle" TEXT,
    "title" TEXT,
    "views" INTEGER NOT NULL DEFAULT 0,
    "cartAdds" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ProductDailyStat_pkey" PRIMARY KEY ("shop","productId","day")
);

-- CreateTable
CREATE TABLE "CartPresence" (
    "shop" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "productId" BIGINT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartPresence_pkey" PRIMARY KEY ("shop","clientId","productId")
);

-- CreateIndex
CREATE INDEX "ProductDailyStat_shop_handle_day_idx" ON "ProductDailyStat"("shop", "handle", "day");

-- CreateIndex
CREATE INDEX "ProductDailyStat_shop_day_idx" ON "ProductDailyStat"("shop", "day");

-- CreateIndex
CREATE INDEX "ProductDailyStat_day_idx" ON "ProductDailyStat"("day");

-- CreateIndex
CREATE INDEX "CartPresence_shop_productId_updatedAt_idx" ON "CartPresence"("shop", "productId", "updatedAt");

-- CreateIndex
CREATE INDEX "CartPresence_updatedAt_idx" ON "CartPresence"("updatedAt");


-- Backfill: roll the last 15 days of raw PixelEvent rows into daily counters
-- so badges keep their history. PixelEvent itself is left untouched.
INSERT INTO "ProductDailyStat" ("shop", "productId", "day", "handle", "title", "views", "cartAdds")
SELECT shop, product_id, day, max(handle), max(title),
       count(*) FILTER (WHERE type = 'product_viewed'),
       count(*) FILTER (WHERE type = 'product_added_to_cart')
FROM (
  SELECT
    e."shopId" AS shop,
    e.type,
    (e."occurredAt" AT TIME ZONE 'UTC')::date AS day,
    regexp_replace(
      COALESCE(e.payload #>> '{productVariant,product,id}',
               e.payload #>> '{cartLine,merchandise,product,id}',
               e.payload #>> '{product,id}'),
      '^gid://shopify/Product/', '')::text AS raw_id,
    COALESCE(e.payload #>> '{product,handle}',
             substring(COALESCE(e.payload #>> '{productVariant,product,url}',
                                e.payload #>> '{cartLine,merchandise,product,url}') FROM '/products/([^/?#]+)')) AS handle,
    COALESCE(e.payload #>> '{productVariant,product,title}',
             e.payload #>> '{cartLine,merchandise,product,title}') AS title
  FROM "PixelEvent" e
  WHERE e."occurredAt" >= now() - interval '15 days'
    AND e.type IN ('product_viewed', 'product_added_to_cart')
    AND e."shopId" LIKE '%.myshopify.com'
) src
CROSS JOIN LATERAL (SELECT CASE WHEN src.raw_id ~ '^[0-9]{1,18}$' THEN src.raw_id::bigint END AS product_id) p
WHERE p.product_id IS NOT NULL
GROUP BY shop, product_id, day
ON CONFLICT ("shop", "productId", "day") DO NOTHING;
