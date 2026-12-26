import test from "node:test";
import assert from "node:assert/strict";
import { buildOverseasCountries } from "./overseas-countries.mjs";

const route = (routeId, ...coordinates) => ({
  type: "Feature",
  properties: { routeId },
  geometry: { type: "LineString", coordinates },
});

test("buildOverseasCountries: 韓国・台湾などを先に、ほかはコード順に並べる", () => {
  const features = [route("ZZ010101", [0, 0], [1, 1]), route("AA010101", [0, 0], [1, 1]), route("TW010101", [0, 0], [1, 1]), route("KR010101", [0, 0], [1, 1])];
  assert.deepEqual(buildOverseasCountries(features).map((r) => r.country), ["KR", "TW", "AA", "ZZ"]);
});

test("buildOverseasCountries: 国の形がなければ航路の範囲（MultiLineString も）", () => {
  const multi = { properties: { routeId: "BQ010101" }, geometry: { type: "MultiLineString", coordinates: [[[1, 2], [3, 4]], [[5, 1], [4, 2]]] } };
  assert.deepEqual(buildOverseasCountries([multi]), [{ country: "BQ", bbox: [1, 1, 5, 4] }]);
});

test("buildOverseasCountries: いちばん広い陸と近くの島を入れ、航路のない遠い島は入れない", () => {
  const shapes = { AA: [[50, 0, 51, 1, 1], [0, 0, 10, 10, 100], [11, 0, 12, 1, 1], [13, 0, 14, 1, 1]] };
  assert.deepEqual(buildOverseasCountries([route("AA010101", [1, 1], [2, 2])], shapes), [{ country: "AA", bbox: [0, 0, 14, 10] }]);
});

test("buildOverseasCountries: 遠い島でも航路があれば入れる", () => {
  const shapes = { AA: [[0, 0, 10, 10, 100]] };
  assert.deepEqual(buildOverseasCountries([route("AA010101", [50, 5], [51, 6])], shapes), [{ country: "AA", bbox: [0, 0, 51, 10] }]);
});

test("buildOverseasCountries: 経度 180 度をまたぐ国は東が 180 を超える", () => {
  const features = [route("FJ010101", [177, -18], [179, -17]), route("FJ010102", [-179, -17], [-178, -16])];
  assert.deepEqual(buildOverseasCountries(features), [{ country: "FJ", bbox: [177, -18, 182, -16] }]);
});

test("buildOverseasCountries: 線のない航路だけなら空", () => {
  assert.deepEqual(buildOverseasCountries([{ properties: { routeId: "AA010101" }, geometry: null }, { properties: {}, geometry: null }]), []);
});
