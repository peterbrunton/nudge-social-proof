# Release: stable stats + "X people have this in their cart" (2026-11-23)

## Why the DB/app ran out of memory
- Every `product_viewed` / `product_added_to_cart` pixel event was stored as a full JSON row in `PixelEvent`, never pruned (~482k rows, 505 MB on a 256 MB Postgres VM).
- `/public/stats/products` (collection badges) loaded up to 14 days of raw rows (~190k JSON objects at EU volume) into a 256 MB Node process **per request**; `/public/stats/product` filtered on JSON paths with no usable index.

## What changed
- Ingest writes only aggregates: `ProductDailyStat` (shop/product/day counters) and `CartPresence` (shop/clientId/product). No raw payloads.
- Stats read a handful of counter rows, memoised 60 s in-process + `Cache-Control: public, max-age=60`.
- Hourly prune: counters > 15 days, cart presence > 72 h.
- Migration backfills the last 15 days from `PixelEvent` so badges keep history. `PixelEvent` is **not** dropped (separate, confirmed step later).
- Pixel sends `clientId`, `product_removed_from_cart`, `cart_viewed` (cart snapshot), `checkout_completed` (no customer data), slim payloads. Server accepts the old pixel shape too, so order of deploys doesn't matter.
- New app block **Cart count** (product template): "[[count]] people have this in their cart"; en/de/fr/nl/es/it defaults, merchant override text, min count (default 2), window (default 24 h).
- Card badge embed: default text no longer says "PURCHASED" for add-to-cart counts; `[[in_carts]]` placeholder added.
- Fly: `release_command = "npx prisma migrate deploy"`, `/healthz` check.

## Deploy order
1. `fly deploy -a nudge-sp` — runs the migration + backfill, then the new server.
2. `shopify app deploy` — new pixel + theme extension version (cart-count block).
3. Theme editor (unpublished copy first): add **Cart count** app block to the product information section; check text/threshold; publish.
4. Watch: `fly logs -a nudge-sp` (look for `[prune]`), DB size, `fly machine status`.

## Recommended infra (not applied)
- Postgres `nudge-sp-db-457d3e`: 256 MB -> 512 MB/1 GB (`fly machine update <id> --vm-memory 1024 -a nudge-sp-db-457d3e`).
- App runs in `iad`, DB in `lhr`: move app to `lhr` (EU traffic, same region as DB).

## Later
- Once happy: migration to `DROP TABLE "PixelEvent"` (frees ~500 MB; irreversible).
- Unused Fly apps: `nudge-social-proof` (suspended), `nudge-social-proof-db` (no machines), `nudge-social` (Postgres, 47 MB, apparently unused).

## BFCM-safe rollout (added 2026-11-23)
Facts checked on 2026-11-23:
- Live EU storefront loads only the **pixel**; the badges embed and PDP badge block are **not enabled**. Releasing the extension changes nothing visible until the embed is switched on.
- Backfill query on real data (replica, EXPLAIN ANALYZE): 8.2 s, ~156k events -> 2,063 counter rows.
- Current server image (rollback target): `registry.fly.io/nudge-sp:deployment-01KJAJF5Z2EF5AT9TSSCE1QS4A`.

Steps, each independently reversible:
1. **Server only**: `fly deploy -a nudge-sp`. Backward compatible (old pixel payloads accepted, same response shapes). Smoke test:
   `curl "https://nudge-sp.fly.dev/healthz"`, `.../public/stats/product?shop=spotlight-oral-care.myshopify.com&productId=8697593200965`, `fly logs -a nudge-sp` (no `[pixel] ingest failed`, `[prune]` within the hour), `fly machine status` memory.
   Rollback: `fly deploy -a nudge-sp --image registry.fly.io/nudge-sp:deployment-01KJAJF5Z2EF5AT9TSSCE1QS4A` (migration is additive; PixelEvent untouched).
2. **Extension + pixel, not released**: `shopify app deploy --no-release` -> creates a version, live unchanged.
3. **Dev store test** (`shopify app dev` on the dev store): add to cart / remove / checkout with test gateway, check pills + cart-count line, ✕ behaviour, mobile.
4. **Release** after BFCM (or when signed off): `shopify app release --version <v>`. Pixel starts sending clientId/cart events. Rollback: `shopify app release --version <previous>`.
5. **Enable embed** on an unpublished theme copy, screenshot old vs new, then on live. Kill switch: untick the app embed in the theme editor (instant).

## Status 2026-11-23 (end of day)
- Server v59 live on Fly (counters + cart presence). Rollback image in section above.
- App version `cart-count-pills-2026-11-23b` created, **not released** (includes PDP positioning fix from dev store test). Active: `nudge-sp-45`.
- Dev store test passed on Horizon: card pills, PDP gallery pills, close + session persistence, mobile. Cart count block not yet tested on Horizon.
- Release: `shopify app release --version=cart-count-pills-2026-11-23b`; rollback `--version=nudge-sp-45`.
