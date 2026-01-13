import assert from "node:assert/strict";
import test from "node:test";
import {
  buildProductIdFilters,
  expandProductId,
  parseHours,
} from "./stats.js";

test("parseHours uses defaults and caps values", () => {
  assert.equal(parseHours(new URL("https://example.com")), 24);
  assert.equal(parseHours(new URL("https://example.com?hours=0")), 24);
  assert.equal(parseHours(new URL("https://example.com?hours=12")), 12);
  assert.equal(parseHours(new URL("https://example.com?hours=999")), 168);
});

test("expandProductId returns numeric and GID variants", () => {
  const ids = new Set(expandProductId("12345"));
  assert.ok(ids.has("12345"));
  assert.ok(ids.has("gid://shopify/Product/12345"));

  const gidIds = new Set(expandProductId("gid://shopify/Product/999"));
  assert.ok(gidIds.has("gid://shopify/Product/999"));
  assert.ok(gidIds.has("999"));
});

test("buildProductIdFilters includes common payload paths", () => {
  const filters = buildProductIdFilters("123");
  const hasProductPath = filters.some(
    (entry) =>
      entry?.payload?.equals === "gid://shopify/Product/123" &&
      String(entry?.payload?.path) === String(["product", "id"]),
  );
  const hasVariantPath = filters.some(
    (entry) =>
      entry?.payload?.equals === "123" &&
      String(entry?.payload?.path) === String(["productVariant", "id"]),
  );
  assert.ok(hasProductPath);
  assert.ok(hasVariantPath);
});
