import test from "node:test";
import assert from "node:assert/strict";
import { buildCruiseTiles, buildPortTiles, buildRouteTiles } from "./build-tile-geojson.mjs";

const port = (portId, name, coordinates) => ({ type: "Feature", properties: { portId, name, placeId: "x", source: "own" }, geometry: { type: "Point", coordinates } });
const cruise = (cruiseId, portId) => ({ type: "Feature", properties: { cruiseId, cruiseName: "遊覧船", portId, info: "長い説明" }, geometry: { type: "Point", coordinates: [0, 0] } });
const ports = { features: [port("JP01001", "稚内", [141.68, 45.41]), port("JP13001", "日本橋", [139.77, 35.68])] };

test("buildPortTiles: ズーム 7 は ID だけ、8 からは名前も持つ。ほかの項目は入れない", () => {
  assert.deepEqual(buildPortTiles({ features: [ports.features[0]] }), [
    { type: "Feature", tippecanoe: { minzoom: 7, maxzoom: 7 }, properties: { portId: "JP01001" }, geometry: { type: "Point", coordinates: [141.68, 45.41] } },
    { type: "Feature", tippecanoe: { minzoom: 8 }, properties: { portId: "JP01001", portName: "稚内" }, geometry: { type: "Point", coordinates: [141.68, 45.41] } },
  ]);
});

test("buildPortTiles: ID・名前・座標のない乗り場は入れない（portData.geojson と同じ）", () => {
  const broken = [port("", "a", [1, 1]), port("JP01002", "", [1, 1]), { type: "Feature", properties: { portId: "JP01003", name: "b" }, geometry: null }];
  assert.deepEqual(buildPortTiles({ features: broken }), []);
});

test("buildCruiseTiles: 同じ乗り場の周遊船を 1 点にまとめ、乗り場の名前と座標を使う", () => {
  const tiles = buildCruiseTiles({ features: [cruise("CRJP13002", "JP13001"), cruise("CRJP01001", "JP01001"), cruise("CRJP13001", "JP13001")] }, ports);
  assert.deepEqual(tiles, [
    { type: "Feature", tippecanoe: { minzoom: 7 }, properties: { portId: "JP01001", portName: "稚内", cruiseIds: "CRJP01001" }, geometry: { type: "Point", coordinates: [141.68, 45.41] } },
    { type: "Feature", tippecanoe: { minzoom: 7 }, properties: { portId: "JP13001", portName: "日本橋", cruiseIds: "CRJP13001,CRJP13002" }, geometry: { type: "Point", coordinates: [139.77, 35.68] } },
  ]);
});

test("buildCruiseTiles: 乗り場マスターにない portId は止める（黙って地図から消さない）", () => {
  assert.throws(() => buildCruiseTiles({ features: [cruise("CRJP99001", "JP99999")] }, ports), /CRJP99001.*JP99999/);
});

test("buildRouteTiles: ズーム 5 までは航路名と区間の港名を除き、6 からは元のまま。線の形は同じ", () => {
  const geometry = { type: "LineString", coordinates: [[130, 33], [131, 34]] };
  const properties = { routeId: 1, lineId: 2, businessName: "船社", routeName: "A～B", portName1: "A", portName2: "B", color: "#fff", freq: 3, car: 1, note: "season" };
  assert.deepEqual(buildRouteTiles({ features: [{ type: "Feature", properties, geometry }] }), [
    { type: "Feature", tippecanoe: { maxzoom: 5 }, properties: { routeId: 1, lineId: 2, businessName: "船社", color: "#fff", freq: 3, car: 1, note: "season" }, geometry },
    { type: "Feature", tippecanoe: { minzoom: 6 }, properties, geometry },
  ]);
});
