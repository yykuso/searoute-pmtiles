import test from "node:test";
import assert from "node:assert/strict";
import { extractPorts, buildRoutePageRecords, portsFromMaster, parsePortMaster, buildPortData, buildPortPages } from "./generate-lightweight-json.mjs";

const multi = (portName1, portName2, a, b) => ({
  type: "Feature",
  properties: { routeId: 10101, portName1, portName2 },
  geometry: { type: "MultiLineString", coordinates: [[a, [0, 0]], [[1, 1], b]] },
});

test("extractPorts: 出現順・重複なし・小数第5位に丸める", () => {
  const features = [
    multi("稚内", "鴛泊", [141.682541234, 45.416171234], [141.2, 45.3]),
    multi("稚内", "香深", [141.1, 45.1], [141.3, 45.4]),
    {
      type: "Feature",
      properties: { routeId: 10101, portName1: "鴛泊", portName2: "香深" },
      geometry: { type: "LineString", coordinates: [[141.2, 45.3], [141.3, 45.4]] },
    },
  ];
  const ports = extractPorts(features);
  assert.deepEqual(ports.map((p) => p.name), ["稚内", "鴛泊", "香深"]);
  assert.deepEqual(ports[0], { name: "稚内", lon: 141.68254, lat: 45.41617 });
  assert.deepEqual(ports[1], { name: "鴛泊", lon: 141.2, lat: 45.3 });
  assert.deepEqual(ports[2], { name: "香深", lon: 141.3, lat: 45.4 });
});

test("extractPorts: portName2 がなければ終点を追加しない", () => {
  const features = [
    { properties: { portName1: "A" }, geometry: { type: "LineString", coordinates: [[1, 2], [3, 4]] } },
  ];
  assert.deepEqual(extractPorts(features), [{ name: "A", lon: 1, lat: 2 }]);
});

test("extractPorts: 0 件なら空配列", () => {
  assert.deepEqual(extractPorts([]), []);
});

test("buildRoutePageRecords: routeId 文字列化・layer・詳細 JSON を反映", () => {
  const datasets = [
    {
      layer: "seaRoute",
      features: [multi("稚内", "鴛泊", [141.1, 45.1], [141.2, 45.2]), { properties: { routeId: 20202, portName1: "X" }, geometry: { type: "LineString", coordinates: [[1, 2], [3, 4]] } }],
      detailsMap: new Map([["10101", { businessName: "H", freqInfo: "1日3往復", lastChecked: "2026-11-25", bbox: [1, 2, 3, 4] }]]),
    },
  ];
  const records = buildRoutePageRecords(datasets);
  assert.equal(records.length, 2);
  assert.equal(records[0].routeId, "10101");
  assert.equal(records[0].layer, "seaRoute");
  assert.equal(records[0].freqInfo, "1日3往復");
  assert.equal(records[0].lastChecked, "2026-11-25");
  assert.deepEqual(records[0].bbox, [1, 2, 3, 4]);
  assert.equal(records[0].ports.length, 2);
  assert.equal(records[1].routeId, "20202");
  assert.equal(records[1].businessName, undefined);
  assert.equal(records[1].ports.length, 1);
});

test("buildRoutePageRecords: description（紹介文）を改行のまま載せ、空なら載せない", () => {
  const f = (id) => ({ properties: { routeId: id, portName1: "A" }, geometry: { type: "LineString", coordinates: [[1, 2], [3, 4]] } });
  const records = buildRoutePageRecords([
    { layer: "seaRoute", features: [f(1), f(2)], detailsMap: new Map([["1", { description: "一段落目。\n\n二段落目。" }], ["2", { description: "" }]]) },
  ]);
  assert.equal(records[0].description, "一段落目。\n\n二段落目。");
  assert.equal("description" in records[1], false);
});

test("buildRoutePageRecords: durationInfo と wikipedia を載せ、空の wikipedia は載せない", () => {
  const f = (id) => ({ properties: { routeId: id, portName1: "A" }, geometry: { type: "LineString", coordinates: [[1, 2], [3, 4]] } });
  const wikipedia = [{ title: "利尻島", url: "https://ja.wikipedia.org/wiki/%E5%88%A9%E5%B0%BB%E5%B3%B6" }];
  const records = buildRoutePageRecords([
    {
      layer: "seaRoute",
      features: [f(1), f(2)],
      detailsMap: new Map([
        ["1", { durationInfo: "約1時間40分", wikipedia }],
        ["2", { durationInfo: "", wikipedia: [] }],
      ]),
    },
  ]);
  assert.equal(records[0].durationInfo, "約1時間40分");
  assert.deepEqual(records[0].wikipedia, wikipedia);
  assert.equal("durationInfo" in records[1], false);
  assert.equal("wikipedia" in records[1], false);
});

test("buildRoutePageRecords: 線の色（color）を最初のフィーチャーから載せ、無ければ載せない", () => {
  const f = (id, color) => ({ properties: { routeId: id, portName1: "A", ...(color ? { color } : {}) }, geometry: { type: "LineString", coordinates: [[1, 2], [3, 4]] } });
  const records = buildRoutePageRecords([
    { layer: "seaRoute", features: [f(1, "#ff0000"), f(1, "#ff0000"), f(2)], detailsMap: new Map() },
  ]);
  assert.equal(records[0].color, "#ff0000");
  assert.equal("color" in records[1], false);
});

test("buildRoutePageRecords: 異なるレイヤーで routeId 重複なら throw", () => {
  const f = [{ properties: { routeId: 555 }, geometry: { type: "LineString", coordinates: [[1, 2], [3, 4]] } }];
  assert.throws(
    () =>
      buildRoutePageRecords([
        { layer: "seaRoute", features: f, detailsMap: new Map() },
        { layer: "seaRoute_KR", features: f, detailsMap: new Map() },
      ]),
    /555/
  );
});

const port = (portId, name, lon, lat, placeId) => [portId, { portId, name, placeId, coord: [lon, lat] }];

test("portsFromMaster: 線の端に近い順に並べ、名前と位置は乗り場マスタから取る", () => {
  const portById = new Map([port("A1", "日生", 134.0, 34.0), port("B1", "鴻島", 134.1, 34.0), port("C1", "頭島", 134.2, 34.0)]);
  const features = [
    // 線の端は乗り場から少しずれている。portName は表示に使わない
    { properties: { portName1: "日生港", portName2: "鴻島" }, geometry: { type: "LineString", coordinates: [[134.0001, 34.0001], [134.1002, 34.0]] } },
    // 海の途中で終わる支線の端（どの乗り場からも 1.5km 超）は並び順に使わない
    { properties: { portName1: "日生", portName2: "頭島" }, geometry: { type: "LineString", coordinates: [[134.05, 33.95], [134.06, 33.95]] } },
  ];
  const ports = portsFromMaster(features, ["C1", "B1", "A1"], portById);
  assert.deepEqual(ports, [
    { name: "日生", lon: 134, lat: 34 },
    { name: "鴻島", lon: 134.1, lat: 34 },
    // 線の端に出てこない乗り場は portIds の順で後ろに付ける
    { name: "頭島", lon: 134.2, lat: 34 },
  ]);
});

test("portsFromMaster: portIds がない・マスタにない ID があるときは null", () => {
  const portById = new Map([port("A1", "日生", 134.0, 34.0)]);
  assert.equal(portsFromMaster([], undefined, portById), null);
  assert.equal(portsFromMaster([], [], portById), null);
  assert.equal(portsFromMaster([], ["A1", "ZZ"], portById), null);
});

test("buildRoutePageRecords: portIds があれば乗り場マスタ、なければ線の portName から", () => {
  const portById = new Map([port("A1", "稚内港", 141.0, 45.0), port("B1", "鴛泊港", 141.2, 45.2)]);
  const records = buildRoutePageRecords(
    [
      {
        layer: "seaRoute",
        features: [
          multi("稚内", "鴛泊", [141.0, 45.0], [141.2, 45.2]),
          { properties: { routeId: 20202, portName1: "X" }, geometry: { type: "LineString", coordinates: [[1, 2], [3, 4]] } },
        ],
        detailsMap: new Map([["10101", { portIds: ["B1", "A1"] }]]),
      },
    ],
    portById
  );
  assert.deepEqual(records[0].ports.map((p) => p.name), ["稚内港", "鴛泊港"]);
  assert.equal(records[0].portIds, undefined);
  assert.deepEqual(records[1].ports, [{ name: "X", lon: 1, lat: 2 }]);
});

test("parsePortMaster: ports.geojson から portId → 乗り場", () => {
  const map = parsePortMaster({
    type: "FeatureCollection",
    features: [{ type: "Feature", properties: { portId: "A1", name: "日生" }, geometry: { type: "Point", coordinates: [134, 34] } }],
  });
  assert.deepEqual(map.get("A1"), { portId: "A1", name: "日生", placeId: undefined, coord: [134, 34] });
});

test("portsFromMaster: 線の端に出てこない乗り場は同じ地名の乗り場の直後に入れる", () => {
  const portById = new Map([
    port("T", "竹芝", 139.76, 35.65, "takeshiba"),
    port("OK", "大島（岡田）", 139.39, 34.79, "oshima"),
    port("MO", "大島（元町）", 139.35, 34.75, "oshima"),
    port("TO", "利島", 139.28, 34.53, "toshima"),
  ]);
  const features = [
    { properties: {}, geometry: { type: "LineString", coordinates: [[139.76, 35.65], [139.39, 34.79]] } },
    { properties: {}, geometry: { type: "LineString", coordinates: [[139.39, 34.79], [139.28, 34.53]] } },
  ];
  const names = portsFromMaster(features, ["T", "OK", "TO", "MO"], portById).map((p) => p.name);
  assert.deepEqual(names, ["竹芝", "大島（岡田）", "大島（元町）", "利島"]);
});

test("buildPortData: portId・portName・座標だけを残し、不完全な乗り場は除く", () => {
  const geojson = {
    type: "FeatureCollection",
    features: [
      { type: "Feature", properties: { portId: "JP01001", name: "稚内", placeId: "wakkanai-hokkaido", source: "own" }, geometry: { type: "Point", coordinates: [141.682986190987, 45.415403545360512] } },
      { type: "Feature", properties: { portId: "JP01002" }, geometry: { type: "Point", coordinates: [141, 45] } },
    ],
  };
  assert.deepEqual(buildPortData(geojson), {
    type: "FeatureCollection",
    name: "portData",
    places: {},
    features: [
      { type: "Feature", properties: { portId: "JP01001", portName: "稚内", placeId: "wakkanai-hokkaido" }, geometry: { type: "Point", coordinates: [141.682986, 45.415404] } },
    ],
  });
});

test("buildPortData: placeId・guide・発着航路と行き先、places を載せる", () => {
  const pt = (portId, name, placeId, extra = {}) => ({ type: "Feature", properties: { portId, name, ...(placeId ? { placeId } : {}), ...extra }, geometry: { type: "Point", coordinates: [1, 34] } });
  const portsGeojson = { features: [
    pt("JP01", "A港", "a", { guide: "待合所の横" }),
    pt("JP02", "B港", "b"),
    pt("JP04", "A東", "a"),
    pt("JP05", "X港", null),
  ] };
  const places = [
    { placeId: "a", name: "A", kind: "town", region: "01" },
    { placeId: "b", name: "B", kind: "island", region: "01" },
    { placeId: "z", name: "Z", kind: "island", region: "01" },
  ];
  const line = (routeId) => ({ properties: { routeId } });
  const datasets = [
    {
      layer: "seaRoute",
      features: [line(1), line(3), line(5)],
      detailsMap: new Map([
        ["1", { routeName: "A～B", portIds: ["JP01", "JP02"] }],
        ["3", { routeName: "閉", portIds: ["JP01", "JP02"], status: "closed" }],
        ["5", { routeName: "X～A", portIds: ["JP05", "JP01"] }],
      ]),
    },
    { layer: "seaRoute_limited", features: [line(2)], detailsMap: new Map([["2", { portIds: ["JP04", "JP02"] }]]) },
  ];
  const result = buildPortData(portsGeojson, { datasets, places, pagePlaceIds: new Set(["a"]) });
  const props = Object.fromEntries(result.features.map((f) => [f.properties.portId, f.properties]));
  assert.deepEqual(props.JP01, {
    portId: "JP01", portName: "A港", placeId: "a", guide: "待合所の横",
    routes: [
      { routeId: "1", layer: "seaRoute", routeName: "A～B", dests: ["b"] },
      { routeId: "5", layer: "seaRoute", routeName: "X～A", dests: [] },
    ],
  });
  assert.deepEqual(props.JP04.routes, [{ routeId: "2", layer: "seaRoute_limited", dests: ["b"] }]);
  assert.deepEqual(props.JP02.routes.map((r) => [r.routeId, r.dests]), [["1", ["a"]], ["2", ["a"]]]);
  assert.deepEqual(props.JP05, { portId: "JP05", portName: "X港", routes: [{ routeId: "5", layer: "seaRoute", routeName: "X～A", dests: ["a"] }] });
  assert.deepEqual(result.places, { a: { name: "A", hasPage: true }, b: { name: "B" } });
});

test("buildPortPages: 航路 2 本以上か page: true の地名にページを作り、行き先の地名と乗り場をまとめる", () => {
  const pt = (portId, name, placeId, lon, extra = {}) => ({ type: "Feature", properties: { portId, name, placeId, ...extra }, geometry: { type: "Point", coordinates: [lon, 34] } });
  const portsGeojson = { features: [
    pt("JP01", "A港", "a", 1, { guide: "待合所の横" }),
    pt("JP02", "B港", "b", 2),
    pt("JP03", "C港", "c", 3),
    pt("JP04", "A東", "a", 1.1),
  ] };
  const places = [
    { placeId: "a", name: "A", kind: "town", region: "01" },
    { placeId: "b", name: "B", kind: "island", region: "01" },
    { placeId: "c", name: "C", kind: "island", region: "01", page: true },
  ];
  const line = (routeId) => ({ properties: { routeId } });
  const datasets = [{
    layer: "seaRoute",
    features: [line(1), line(2), line(3), line(4)],
    detailsMap: new Map([
      ["1", { portIds: ["JP01", "JP02"] }],
      ["2", { portIds: ["JP04", "JP02", "JP03"] }],
      ["3", { portIds: ["JP01", "JP03"], status: "closed" }],
      ["4", {}],
    ]),
  }];
  const { places: list, pages } = buildPortPages(datasets, portsGeojson, places);
  assert.deepEqual(list, [
    { placeId: "a", name: "A", kind: "town", region: "01", hasPage: true, routeIds: ["1", "2"] },
    { placeId: "b", name: "B", kind: "island", region: "01", hasPage: true, routeIds: ["1", "2"] },
    { placeId: "c", name: "C", kind: "island", region: "01", featured: true, hasPage: true, routeIds: ["2"] },
  ]);
  const a = pages.find((p) => p.placeId === "a");
  assert.deepEqual(a.ports.map((p) => p.portId), ["JP01", "JP04"]);
  assert.equal(a.ports[0].guide, "待合所の横");
  assert.deepEqual(a.routes, [
    { routeId: "1", layer: "seaRoute", portIds: ["JP01"], dests: ["b"] },
    { routeId: "2", layer: "seaRoute", portIds: ["JP04"], dests: ["b", "c"] },
  ]);
  assert.deepEqual(a.destPorts.map((p) => p.portId), ["JP02", "JP03"]);
});

test("buildPortPages: 航路が 1 本だけで page: true でもない地名はページを作らない", () => {
  const portsGeojson = { features: [
    { properties: { portId: "JP01", name: "A港", placeId: "a" }, geometry: { coordinates: [1, 34] } },
    { properties: { portId: "JP02", name: "B港", placeId: "b" }, geometry: { coordinates: [2, 34] } },
  ] };
  const places = [{ placeId: "a", name: "A", kind: "town", region: "01" }, { placeId: "b", name: "B", kind: "town", region: "01" }];
  const datasets = [{ layer: "seaRoute", features: [{ properties: { routeId: 1 } }], detailsMap: new Map([["1", { portIds: ["JP01", "JP02"] }]]) }];
  const { places: list, pages } = buildPortPages(datasets, portsGeojson, places);
  assert.deepEqual(list.map((p) => p.hasPage), [false, false]);
  assert.deepEqual(pages, []);
});

test("buildRoutePageRecords: memo は載せない", () => {
  const f = { properties: { routeId: 1, portName1: "A" }, geometry: { type: "LineString", coordinates: [[1, 2], [3, 4]] } };
  const records = buildRoutePageRecords([{ layer: "seaRoute", features: [f], detailsMap: new Map([["1", { businessName: "H", memo: "内部メモ" }]]) }]);
  assert.equal(records[0].memo, undefined);
  assert.equal(records[0].businessName, "H");
});
