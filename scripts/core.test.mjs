import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const C = require("../editor/core.js");

const featureLine = (routeId, lineId, n1, n2, coords, comma = ",") =>
  `{ "type": "Feature", "properties": { "routeId": ${routeId}, "lineId": ${lineId}, "portName1": "${n1}", "portName2": "${n2}" }, "geometry": { "type": "MultiLineString", "coordinates": ${coords} } }${comma}`;

test("parseLayerText: 地物ごとに行番号を持ち、行を連結すると元に戻る", () => {
  const text = [
    "{",
    '"type": "FeatureCollection",',
    '"features": [',
    featureLine(1, 1, "A", "B", "[ [ [ 140.0, 35.0 ], [ 140.1, 35.0 ] ] ]"),
    featureLine(1, 2, "B", "C", "[ [ [ 140.1, 35.0 ], [ 140.2, 35.0 ] ] ]", ""),
    "]",
    "}",
    "",
  ].join("\r\n");
  const parsed = C.parseLayerText(text);
  assert.equal(parsed.eol, "\r\n");
  assert.deepEqual(parsed.features.map((f) => f.lineIndex), [3, 4]);
  assert.equal(parsed.lines.join(parsed.eol), text);
});

test("reverseFeatureLine: 部分と点の順を反転し、数値の表記と行末のカンマを保つ", () => {
  const line = featureLine(1, 1, "A", "B", "[ [ [ 140.000000000000001, 35.1 ], [ 140.5, 35.2 ] ], [ [ 140.6, 35.3 ], [ 141.0, 35.4 ] ] ]");
  const next = C.reverseFeatureLine(line);
  assert.ok(next.includes('"coordinates": [ [ [ 141.0, 35.4 ], [ 140.6, 35.3 ] ], [ [ 140.5, 35.2 ], [ 140.000000000000001, 35.1 ] ] ]'));
  assert.ok(next.endsWith(","));
  assert.equal(C.reverseFeatureLine(next), line);
});

test("serializePorts / parsePorts: 往復で変わらず、guide も残る", () => {
  const ports = [
    { portId: "JP13002", name: "東京", source: "own", coord: [139.7, 35.6] },
    { portId: "JP01001", name: "稚内", placeId: "wakkanai-hokkaido", source: "own", guide: "フェリーターミナル 2 階", info: "x", coord: [141.6, 45.4] },
  ];
  const text = C.serializePorts(ports);
  assert.equal(C.serializePorts(C.parsePorts(JSON.parse(text))), text);
  assert.deepEqual(Object.keys(JSON.parse(text).features[0].properties), ["portId", "name", "placeId", "source", "guide", "info"]);
});

test("地名：regionSlug / isValidPlaceId / serializePlaces", () => {
  assert.equal(C.regionSlug("23"), "aichi");
  assert.equal(C.regionSlug("KR"), "kr");
  assert.equal(C.isValidPlaceId("himakajima-aichi", "23"), true);
  assert.equal(C.isValidPlaceId("himakajima-mie", "23"), false);
  assert.equal(C.isValidPlaceId("Hima_kajima-aichi"), false);
  const text = C.serializePlaces([
    { placeId: "z-tokyo", name: "Z", kind: "town", region: "13", extra: 1 },
    { placeId: "a-tokyo", name: "A", kind: "island", region: "13" },
  ]);
  assert.deepEqual(JSON.parse(text).map((p) => Object.keys(p).join()), ["placeId,name,kind,region", "placeId,name,kind,region"]);
  assert.equal(JSON.parse(text)[0].placeId, "a-tokyo");
  // page は true のときだけ書く（港ページを作る地名の印）
  const withPage = JSON.parse(C.serializePlaces([
    { placeId: "a-tokyo", name: "A", kind: "island", region: "13", page: true },
    { placeId: "b-tokyo", name: "B", kind: "town", region: "13", page: false },
  ]));
  assert.deepEqual(withPage.map((p) => Object.keys(p).join()), ["placeId,name,kind,region,page", "placeId,name,kind,region"]);
  assert.equal(withPage[0].page, true);
});

test("computePlaceIssues: 地名なし・未登録の地名・乗り場のない地名", () => {
  const ports = [
    { portId: "JP01001", name: "a", placeId: "x-hokkaido", coord: [0, 0] },
    { portId: "JP01002", name: "b", coord: [0, 0] },
    { portId: "JP01003", name: "c", placeId: "typo-hokkaido", coord: [0, 0] },
  ];
  const places = [
    { placeId: "x-hokkaido", name: "X", kind: "town", region: "01" },
    { placeId: "empty-hokkaido", name: "E", kind: "town", region: "01" },
  ];
  assert.deepEqual(C.computePlaceIssues(ports, places).map((i) => i.key), [
    "noplace:JP01002",
    "noplace:JP01003",
    "emptyplace:empty-hokkaido",
  ]);
});

test("computePlaceIssues: TODO の ID と同じ地域の同名の地名", () => {
  const ports = [
    { portId: "JP42001", name: "a", placeId: "TODO-JP42001-nagasaki", coord: [0, 0] },
    { portId: "JP42002", name: "b", placeId: "oshima-nagasaki", coord: [0, 0] },
    { portId: "JP42003", name: "c", placeId: "oshima-hirado-nagasaki", coord: [0, 0] },
  ];
  const places = [
    { placeId: "TODO-JP42001-nagasaki", name: "高島", kind: "island", region: "42" },
    { placeId: "oshima-nagasaki", name: "大島", kind: "island", region: "42" },
    { placeId: "oshima-hirado-nagasaki", name: "大島", kind: "island", region: "42" },
  ];
  const issues = C.computePlaceIssues(ports, places);
  assert.deepEqual(issues.map((i) => i.key), [
    "badplace:TODO-JP42001-nagasaki",
    "badplace:oshima-nagasaki",
    "badplace:oshima-hirado-nagasaki",
  ]);
  assert.match(issues[0].reasons[0], /ID の形/);
  assert.match(issues[1].reasons[0], /oshima-hirado-nagasaki/);
});

test("routePortIds: portIds と altPorts の両方", () => {
  assert.deepEqual(C.routePortIds({ portIds: ["A", "B"], altPorts: [{ portId: "C", note: "荒天時" }] }), ["A", "B", "C"]);
  assert.deepEqual(C.routePortIds(undefined), []);
});

test("computeIssues: altPorts の乗り場は未使用にならず、端点の照合にも使う", () => {
  const ports = [
    { portId: "JP42001", name: "本港", source: "own", coord: [129.0, 33.0] },
    { portId: "JP42002", name: "荒天時の港", source: "own", coord: [129.1, 33.0] },
    { portId: "JP42003", name: "相手", source: "own", coord: [129.5, 33.0] },
  ];
  const layers = [{
    layer: "seaRoute",
    features: [{ properties: { routeId: 1, lineId: 1, portName1: "荒天時の港", portName2: "相手" }, geometry: { type: "LineString", coordinates: [[129.1, 33.0], [129.5, 33.0]] } }],
  }];
  const details = new Map([["seaRoute/1", { portIds: ["JP42001", "JP42003"], altPorts: [{ portId: "JP42002", note: "荒天時" }] }]]);
  assert.deepEqual(C.computeIssues({ layers, details, ports }), []);
});

test("nextPortId: 削除済みも含めた最大値の次。地域コードの誤りは弾く", () => {
  assert.equal(C.nextPortId(["JP13002", "JP13009", "JP01001"], "13"), "JP13010");
  assert.equal(C.nextPortId([], "kr"), "KR00001");
  assert.throws(() => C.nextPortId([], "1"));
  assert.equal(C.regionOf("JP13005"), "13");
  assert.equal(C.regionOf("KR00012"), "KR");
});

test("computeIssues: 端点・draft・未使用を拾う", () => {
  const feature = (routeId, lineId, n1, n2, a, b) => ({
    properties: { routeId, lineId, portName1: n1, portName2: n2 },
    geometry: { type: "LineString", coordinates: [a, b] },
  });
  const ports = [
    { portId: "JP23001", name: "師崎", source: "own", coord: [137.0, 34.7] },
    { portId: "JP23002", name: "西港", source: "own", coord: [137.0, 34.72] },
    { portId: "JP23003", name: "東港", source: "own", coord: [137.0005, 34.7] }, // 師崎の近くの同名
    { portId: "JP23004", name: "仮", source: "draft", coord: [137.1, 34.8] },
    { portId: "JP23005", name: "使われない", source: "own", coord: [138, 35] },
  ];
  const layers = [
    {
      layer: "seaRoute",
      features: [
        feature(1, 1, "東港", "西港", [137.0, 34.7], [137.0, 34.72]), // 始点は師崎に照合されているが近くに同名の東港
        feature(2, 1, "仮名", "仮", [137.1, 34.8], [137.1, 34.8]),
      ],
    },
  ];
  const details = new Map([
    ["seaRoute/1", { routeName: "r1", portIds: ["JP23001", "JP23002"] }],
    ["seaRoute/2", { routeName: "r2", portIds: ["JP23004"] }],
  ]);
  const issues = C.computeIssues({ layers, details, ports, reviewed: { "unused:JP23003": "2026-11-29" } });
  const keys = issues.map((i) => i.key);
  assert.deepEqual(keys, [
    "endpoint:seaRoute/1/1/0",
    "draft:JP23004",
    "unused:JP23003",
    "unused:JP23005",
  ]);
  const byKey = (k) => issues.find((i) => i.key === k);
  assert.match(byKey("endpoint:seaRoute/1/1/0").reasons[0], /JP23003/);
  assert.match(byKey("draft:JP23004").reasons[0], /仮名/);
  assert.equal(byKey("draft:JP23004").priority, 0);
  assert.equal(issues.find((i) => i.key === "unused:JP23003").reviewed, true);
});

test("computeIssues: 主線から分かれる枝線の端は、たどって港名どおりの港に着けば出さない", () => {
  const port = (portId, name, coord) => ({ portId, name, source: "own", coord });
  const ports = [port("A", "甲", [133, 34]), port("B", "乙", [133.2, 34]), port("C", "丙", [133.1, 34.1])];
  const line = (lineId, portName1, portName2, coordinates, props = {}) => ({ properties: { routeId: 1, lineId, portName1, portName2, ...props }, geometry: { type: "MultiLineString", coordinates: [coordinates] } });
  const run = (features, portIds = ["A", "B", "C"]) => C.computeIssues({ layers: [{ layer: "seaRoute", features }], details: new Map([["seaRoute/1", { portIds }]]), ports })
    .filter((i) => i.type === "endpoint").map((i) => [i.lineId, i.end, i.reasons]);
  const trunk = (props) => line(1, "甲", "乙", [[133, 34], [133.2, 34]], props);
  const branch = (name, props) => line(2, name, "丙", [[133.1, 34], [133.1, 34.1]], props); // 主線の辺の途中から分かれる
  const far = ["端点の近く（1km 以内）に航路の乗り場がない"];

  assert.deepEqual(run([trunk(), branch("甲")]), []);
  // 枝線からさらに分かれる線も、順にたどる
  assert.deepEqual(run([trunk(), branch("甲"), line(3, "甲", "乙", [[133.1, 34.05], [133.2, 34]])]), []);
  // 港名が航路の乗り場にない・ほかの線に乗っていない・たどっても着かない
  assert.deepEqual(run([trunk(), branch("丁")]), [[2, 0, far]]);
  assert.deepEqual(run([trunk(), line(2, "甲", "丙", [[133.1, 34.001], [133.1, 34.1]])]), [[2, 0, far]]);
  assert.deepEqual(run([line(1, "乙", "乙", [[133.05, 34], [133.2, 34]]), branch("甲")]), [[1, 0, far], [2, 0, far]]);
  // 主線だけが絞り込みで消えると、枝線が海の途中から始まって見える
  assert.deepEqual(run([trunk({ car: 0, bike: 1 }), branch("甲", { car: 1, bike: 1 })]), [[2, 0, ["車で絞り込むと「甲」まで線がつながらない（港から描く）"]]]);
  assert.deepEqual(run([trunk({ car: 1 }), branch("甲", { car: 0 })]), []);
});

test("matchesPortName: 乗り場名のかっこの外・中のどちらかと同じなら同じ港とみなす", () => {
  assert.ok(C.matchesPortName("笠岡（伏越）", "笠岡"));
  assert.ok(C.matchesPortName("壱岐(郷ノ浦)", "郷ノ浦"));
  assert.ok(C.matchesPortName("宇品", "宇品"));
  // 線の側に区別が添えてある場合
  assert.ok(C.matchesPortName("来居", "来居（知夫村）"));
  assert.ok(!C.matchesPortName("来居（海士町）", "来居（知夫村）"));
  assert.ok(!C.matchesPortName("大多府島", "大多府"));
  assert.ok(!C.matchesPortName("宇品", ""));
});

test("computeIssues: かっこ付きの乗り場は近くに同名の別港があっても出さず、枝線は航路内の同じ港名の端をたどる", () => {
  const port = (portId, name, coord) => ({ portId, name, source: "own", coord });
  const ports = [port("A", "甲（東）", [133, 34]), port("A2", "甲", [133.005, 34]), port("B", "乙島", [133.2, 34]), port("C", "丙", [133.1, 34.1])];
  const line = (lineId, portName1, portName2, coordinates) => ({ properties: { routeId: 1, lineId, portName1, portName2 }, geometry: { type: "LineString", coordinates } });
  const run = (features) => C.computeIssues({ layers: [{ layer: "seaRoute", features }], details: new Map([["seaRoute/1", { portIds: ["A", "B", "C"] }]]), ports })
    .filter((i) => i.type === "endpoint").map((i) => [i.lineId, i.end]);
  const trunk = line(1, "甲", "乙", [[133, 34], [133.2, 34]]);
  assert.deepEqual(run([trunk]), []);
  // 線の「乙」は乗り場「乙島」と表記が違うが、主線の「乙」の端が乗り場のそばにあるのでよい
  assert.deepEqual(run([trunk, line(2, "丙", "乙", [[133.1, 34.1], [133.1, 34]])]), []);
  // 同じ港名の端が、乗り場から離れている（500m 超）ならよしとしない
  assert.deepEqual(run([line(1, "甲", "乙", [[133, 34], [133.193, 34]]), line(2, "丙", "乙", [[133.1, 34.1], [133.1, 34]])]), [[1, 1], [2, 1]]);
});

test("setDetailField: 既存の項目は位置を保ち、新しい項目は決まった位置に入れ、空なら消す", () => {
  const d = { businessName: "A", routeName: "B", portIds: [], url: "u", freq: 2, bbox: [0, 0, 1, 1], lastChecked: "2026-01-01" };
  assert.deepEqual(Object.keys(C.setDetailField(d, "freqInfo", "1日3便")), ["businessName", "routeName", "portIds", "url", "freq", "freqInfo", "bbox", "lastChecked"]);
  assert.deepEqual(Object.keys(C.setDetailField(d, "info", "x")), ["businessName", "routeName", "portIds", "url", "info", "freq", "bbox", "lastChecked"]);
  assert.equal(C.setDetailField(d, "freq", 3).freq, 3);
  assert.equal("url" in C.setDetailField(d, "url", ""), false);
  assert.equal(d.freqInfo, undefined); // 元は変えない
});

test("computeRouteItems: 確認日が古い順に並べ、問題点を拾う", () => {
  const f = (routeId, coords, props = {}) => ({ properties: { routeId, portName1: "a", portName2: "b", ...props }, geometry: { type: "LineString", coordinates: coords } });
  const layers = [{ layer: "seaRoute", features: [
    f(1, [[130, 33], [131, 34]], { businessName: "A", routeName: "r1", freq: 3 }),
    f(2, [[130, 33], [130.5, 33.5]], { businessName: "B", routeName: "r2", freq: 1 }),
    f(3, [[1, 1], [2, 2]]),
  ] }];
  const details = new Map([
    ["seaRoute/1", { businessName: "A", routeName: "r1", portIds: ["X", "Z"], url: "https://a", freq: 3, bbox: [130, 33, 131, 34], lastChecked: "2026-11-01" }],
    ["seaRoute/2", { businessName: "B", routeName: "r2", portIds: [], url: "https://b", freq: 1, bbox: [130, 33, 131, 34], lastChecked: "2025-01-01" }],
    ["seaRoute/9", { businessName: "C", routeName: "r9", portIds: ["Y"], url: "", freq: 1 }],
  ]);
  const urlReport = { results: [{ layer: "details/seaRoute", routeId: "2", url: "https://b", ok: false, status: 404 }] };
  const items = C.computeRouteItems({ layers, details, urlReport, today: "2026-11-30", staleDays: 180 });
  assert.deepEqual(items.map((i) => i.routeId), ["3", "9", "2", "1"]);
  const by = (id) => items.find((i) => i.routeId === id);
  assert.deepEqual(by("1").problems, []);
  assert.equal(by("1").reviewed, true);
  assert.equal(by("2").reviewed, false);
  assert.deepEqual(by("2").problems, ["主な港がない", "bbox が線と合わない", "URL に届かない（404）"]);
  assert.deepEqual(by("3").problems, ["詳細データがない"]);
  assert.deepEqual(by("9").problems, ["線がない", "空の項目：url", "主な港が 1 件だけ"]);
  // 確認日がないのは「確認日が古い」の側で扱い、問題には入れない
  assert.ok(by("9").reasons.includes("確認日なし"));
  assert.equal(by("9").reviewed, false);
  // URL チェックの結果がない・古い航路は確認事項にする
  assert.deepEqual(by("1").hints, ["確認：URL が未チェック"]);
  // 廃止した航路は線がなくても問題にしない
  details.set("seaRoute/8", { businessName: "D", routeName: "r8", url: "", freq: 1, status: "closed", closedDate: "2023-10-15" });
  const closed = C.computeRouteItems({ layers, details, today: "2026-11-30" }).find((i) => i.routeId === "8");
  assert.deepEqual([closed.problems, closed.reviewed, closed.reasons], [[], true, ["廃止 2023-10-15"]]);
});

test("computeRouteItems: 車などが線のまとめと合わないのは確認、名前の違いは問題", () => {
  const f = (props) => ({ properties: { routeId: 1, businessName: "A", routeName: "r", freq: 2, ...props }, geometry: { type: "LineString", coordinates: [[130, 33], [131, 34]] } });
  const d = { businessName: "A", routeName: "r", portIds: ["X", "Z"], url: "https://a", freq: 2, bbox: [130, 33, 131, 34], lastChecked: "2026-11-01" };
  const run = (features, detail) => C.computeRouteItems({ layers: [{ layer: "seaRoute", features }], details: new Map([["seaRoute/1", detail]]), today: "2026-11-30" })[0];
  const car = run([f({ car: 0 }), f({ car: 0 })], { ...d, car: 1 });
  assert.deepEqual([car.problems, car.hints], [[], ["確認：詳細が線のまとめと合わない（car）"]]);
  assert.ok(car.reasons.includes(car.hints[0]));
  assert.deepEqual(run([f({ car: 1 }), f({ car: 0 })], { ...d, car: 1 }).hints, []);
  const name = run([f({})], { ...d, routeName: "x" });
  assert.deepEqual([name.problems, name.hints], [["名前が線と違う：routeName"], []]);
});

test("setLineProperty: properties の 1 項目だけ変え、座標の表記は保つ", () => {
  const line = featureLine(1, 1, "A{", "B", "[ [ [ 140.000000000000001, 35.1 ], [ 140.5, 35.2 ] ] ]");
  const withNote = C.setLineProperty(line, "note", "suspend");
  assert.ok(withNote.includes('"portName2": "B", "note": "suspend" }'));
  assert.ok(withNote.includes("140.000000000000001"));
  assert.equal(C.setLineProperty(withNote, "note", ""), line);
  assert.ok(C.setLineProperty(line, "lineId", 7).includes('"lineId": 7,'));
});

test("lineDiffs: 線と details で違う項目（空と未設定は同じ扱い）", () => {
  const f = (props) => ({ properties: props });
  const features = [f({ routeName: "r", freq: 2, note: "suspend" }), f({ routeName: "r", freq: 3, note: "suspend" })];
  // freq は区間ごとに違ってよい。details は最大値と比べる
  assert.deepEqual(C.lineDiffs(features, { routeName: "r", freq: 3, note: "suspend" }), []);
  assert.deepEqual(C.lineDiffs(features, { routeName: "r", freq: 2, note: "suspend" }), [{ field: "freq", detail: 2, lines: [2, 3], expected: 3 }]);
  assert.deepEqual(C.lineDiffs([f({ routeName: "r", freq: 2 })], { routeName: "r", freq: 1 }), [{ field: "freq", detail: 1, lines: [2], expected: 2 }]);
  assert.deepEqual(C.lineDiffs([f({ routeName: "r", car: "" })], { routeName: "r" }).map((x) => x.field), []);
  assert.deepEqual(C.lineDiffs([f({ routeName: "r" })], { routeName: "r", note: "season" }).map((x) => x.field), ["note"]);
});

test("lineDiffs: 車・バイク・自転車・運航状態は線ごとに違ってよく、詳細は線のまとめと比べる", () => {
  const f = (props) => ({ properties: { routeName: "r", ...props } });
  // フェリーの線と高速船の線
  const mixed = [f({ car: 1, bike: 1, bicycle: 1 }), f({ car: 0, bicycle: 1 })];
  assert.deepEqual(C.lineDiffs(mixed, { routeName: "r", car: 1, bike: 1, bicycle: 1 }), []);
  assert.deepEqual(C.lineDiffs(mixed, { routeName: "r", car: 0, bike: 1, bicycle: 1 }), [{ field: "car", detail: 0, lines: [1, 0], expected: 1 }]);
  // 全部の線が未記入なら、詳細だけに値があるのは違い
  assert.deepEqual(C.lineDiffs([f({}), f({})], { routeName: "r", car: 1 }).map((x) => x.field), ["car"]);
  // 一部の区間だけ運休なら、航路は通常
  const part = [f({}), f({ note: "suspend" })];
  assert.deepEqual(C.lineDiffs(part, { routeName: "r" }), []);
  assert.deepEqual(C.lineDiffs(part, { routeName: "r", note: "suspend" }), [{ field: "note", detail: "suspend", lines: [null, "suspend"], expected: null }]);
  // 名前は線ごとに違ってはいけない
  assert.deepEqual(C.lineDiffs([f({}), { properties: { routeName: "x" } }], { routeName: "r" }).map((x) => x.field), ["routeName"]);
});

test("summarizeLines: 線の値を詳細用にまとめる", () => {
  const s = (field, ...values) => C.summarizeLines(values.map((v) => ({ properties: { [field]: v } })), field);
  assert.equal(s("car", 0, undefined), 0);
  assert.equal(s("car", undefined, ""), null);
  assert.equal(s("freq", 1, 3, 2), 3);
  assert.equal(s("note", "season", "suspend"), "season");
  assert.equal(s("note", "suspend", "suspend"), "suspend");
  assert.equal(s("note", "season", undefined), null);
});

test("createForeignOnly: 日本国外で完結する航路・乗り場・地名を見分ける", () => {
  const details = new Map([
    ["seaRoute_international/1", { portIds: ["JP40001", "KR00001"] }], // 博多～釜山
    ["seaRoute_overseas/2", { portIds: ["KR00001", "KR00002"] }], // 釜山～巨済（国内）
    ["seaRoute_overseas/3", { portIds: ["KR00003"] }],
    ["seaRoute/4", { status: "closed" }],
  ]);
  const ports = [
    { portId: "KR00001", placeId: "busan-kr" },
    { portId: "KR00002", placeId: "geoje-kr" },
    { portId: "KR00003", placeId: "busan-kr" },
  ];
  const f = C.createForeignOnly({ details, ports });
  assert.deepEqual([...details.values()].map((d) => f.route(d)), [false, true, true, false]);
  assert.deepEqual(["JP40001", "KR00001", "KR00002"].map(f.port), [false, false, true]);
  assert.deepEqual(["busan-kr", "geoje-kr", "none-kr"].map(f.place), [false, true, false]);
});

test("readCoordTexts / writeCoordTexts: 座標を文字列のまま読み、書き戻すと元の行に戻る", () => {
  const line = featureLine(1, 1, "A", "B", "[ [ [ 140.000000000000001, 35.1 ], [ 140.5, 35.2 ] ] ]");
  const coords = C.readCoordTexts(line);
  assert.deepEqual(coords, [[["140.000000000000001", "35.1"], ["140.5", "35.2"]]]);
  assert.equal(C.writeCoordTexts(line, coords), line);
});

test("writeCoordTexts: 動かした点だけ新しい値になり、ほかの点の表記と行末のカンマは保つ", () => {
  const line = featureLine(1, 1, "A", "B", "[ [ [ 140.000000000000001, 35.1 ], [ 140.5, 35.2 ] ] ]");
  const coords = C.readCoordTexts(line);
  coords[0].splice(1, 0, [140.25, 35.15]);
  const next = C.writeCoordTexts(line, coords);
  assert.ok(next.includes('"coordinates": [ [ [ 140.000000000000001, 35.1 ], [ 140.25, 35.15 ], [ 140.5, 35.2 ] ] ]'));
  assert.ok(next.endsWith(","));
  assert.deepEqual(JSON.parse(next.slice(0, -1)).geometry.coordinates[0][1], [140.25, 35.15]);
});

test("nearestPoint: 最大距離以内でいちばん近い点の番号。なければ -1", () => {
  const pts = [[0, 0], [10, 0], [3, 4]];
  assert.equal(C.nearestPoint(pts, [2, 3], 5), 2);
  assert.equal(C.nearestPoint(pts, [9, 1], 5), 1);
  assert.equal(C.nearestPoint(pts, [50, 50], 5), -1);
  assert.equal(C.nearestPoint([], [0, 0], 5), -1);
});

test("computeIssues: extraUsed の乗り場は未使用に出さない", () => {
  const ports = [
    { portId: "JP13062", name: "周遊船の乗り場", source: "own", coord: [139.0, 35.0] },
    { portId: "JP13063", name: "どこも使わない", source: "own", coord: [139.5, 35.0] },
  ];
  const unused = (extra) => C.computeIssues({ layers: [], details: new Map(), ports, extraUsed: extra })
    .filter((i) => i.type === "unused").map((i) => i.portId);
  assert.deepEqual(unused(), ["JP13062", "JP13063"]);
  assert.deepEqual(unused(new Set(["JP13062"])), ["JP13063"]);
});

test("setDetailField: description は shipName と bbox の間に入り、空配列の wikipedia は消える", () => {
  const d = { businessName: "A", routeName: "B", portIds: [], url: "u", freq: 2, shipName: "s", bbox: [1,2,3,4], lastChecked: "2026-12-21" };
  assert.deepEqual(Object.keys(C.setDetailField(d, "description", "紹介")), ["businessName","routeName","portIds","url","freq","shipName","description","bbox","lastChecked"]);
  assert.equal("wikipedia" in C.setDetailField({ ...d, wikipedia: [{ title: "t", url: "u" }] }, "wikipedia", []), false);
  // portIds だけは空配列でもキーを残す
  assert.deepEqual(C.setDetailField(d, "portIds", []).portIds, []);
});

test("setDetailField: durationInfo と wikipedia は決まった位置に入る", () => {
  const d = { shipName: "s", description: "x", bbox: [1,2,3,4] };
  assert.deepEqual(Object.keys(C.setDetailField(d, "durationInfo", "30分")), ["shipName", "durationInfo", "description", "bbox"]);
  assert.deepEqual(Object.keys(C.setDetailField(d, "wikipedia", [{ title: "t" }])), ["shipName", "description", "wikipedia", "bbox"]);
});

test("normalizeWikiList: 空の行を捨て、title・url の順にそろえる", () => {
  assert.deepEqual(C.normalizeWikiList([{ title: " A ", url: "" }, { title: "", url: "" }, { url: "u", title: "B" }, {}]), [{ title: "A" }, { title: "B", url: "u" }]);
  assert.deepEqual(C.normalizeWikiList([{ title: "", url: " " }]), []);
});

test("parseDetailJson: 壊れた JSON とオブジェクト以外は ok: false", () => {
  assert.equal(C.parseDetailJson("{").ok, false);
  assert.equal(C.parseDetailJson("[1]").ok, false);
  assert.equal(C.parseDetailJson("null").ok, false);
  assert.equal(C.parseDetailJson("3").ok, false);
  assert.deepEqual(C.parseDetailJson('{"a":1}'), { ok: true, value: { a: 1 } });
});

test("nextRouteId: 同じ接頭辞の最大 + 1。全レイヤーの ID を見る", () => {
  assert.equal(C.nextRouteId(["131101", "131102", "131201"], "131101"), "131103");
  assert.equal(C.nextRouteId(["JP000201"], "JP000201"), "JP000202");
  assert.equal(C.nextRouteId(new Set(["10101"]), 10101), "10102");
  assert.throws(() => C.nextRouteId(["10199"], "10101"));
});

test("routePortIds: portIds / altPorts が配列でなくても落ちない", () => {
  assert.deepEqual(C.routePortIds({ portIds: "x", altPorts: { a: 1 } }), []);
  assert.deepEqual(C.routePortIds({ portIds: ["A"], altPorts: [null, { portId: "B" }] }), ["A", undefined, "B"]);
});

test("detailShapeError: 壊れる形を見つける", () => {
  assert.equal(C.detailShapeError({ portIds: [], altPorts: [{ portId: "A" }], wikipedia: [] }), "");
  assert.notEqual(C.detailShapeError({ portIds: "A" }), "");
  assert.notEqual(C.detailShapeError({ altPorts: [null] }), "");
  assert.notEqual(C.detailShapeError({ wikipedia: "x" }), "");
});
