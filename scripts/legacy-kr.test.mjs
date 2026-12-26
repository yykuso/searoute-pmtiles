import test from "node:test";
import assert from "node:assert/strict";
import { isKoreanRouteId, legacyKrFeatures } from "./legacy-kr.mjs";

test("isKoreanRouteId: 先頭が KR の文字列だけ", () => {
  assert.deepEqual(["KR010101", "TW010101", 10101, undefined, null].map(isKoreanRouteId), [true, false, false, false, false]);
});

test("legacyKrFeatures: 韓国だけを残す", () => {
  const f = (routeId) => ({ properties: { routeId } });
  assert.deepEqual(legacyKrFeatures([f("KR010101"), f("TW010101"), f(10101)]), [f("KR010101")]);
});
