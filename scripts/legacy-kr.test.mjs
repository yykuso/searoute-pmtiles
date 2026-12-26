import test from "node:test";
import assert from "node:assert/strict";
import { isKoreanRouteId, legacyKrFeatures, publicLayerName } from "./legacy-kr.mjs";

test("isKoreanRouteId: 先頭が KR の文字列だけ", () => {
  assert.deepEqual(["KR010101", "TW010101", 10101, undefined, null].map(isKoreanRouteId), [true, false, false, false, false]);
});

test("legacyKrFeatures: 韓国だけを残す", () => {
  const f = (routeId) => ({ properties: { routeId } });
  assert.deepEqual(legacyKrFeatures([f("KR010101"), f("TW010101"), f(10101)]), [f("KR010101")]);
});

test("publicLayerName: 移行中は旧名で出す", () => {
  assert.equal(publicLayerName("seaRoute_overseas"), "seaRoute_KR");
  assert.equal(publicLayerName("seaRoute"), "seaRoute");
});
