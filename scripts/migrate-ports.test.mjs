import test from "node:test";
import assert from "node:assert/strict";
import {
  convertLegacyPorts,
  matchEndpoint,
  clusterEndpoints,
  pickClusterName,
  createIdAllocator,
  regionFromAddress,
  buildPortIds,
  withPortIds,
  serializePorts,
  normalizeName,
  isReversed,
  similarName,
  addIntermediatePorts,
} from "./migrate-ports.mjs";

// 緯度 35 度付近で経度 0.001 度 ≒ 91m
const port = (portId, name, lon, lat = 35, source = "ksj") => ({ portId, name, source, coord: [lon, lat] });

test("convertLegacyPorts: JP 付きは own、数字 ID は JP を付けて ksj", () => {
  const legacy = {
    features: [
      { properties: { portId: "JP01014", portName: "函館", info: "津軽海峡フェリー" }, geometry: { coordinates: [1, 2] } },
      { properties: { portId: "04003", portName: "出島" }, geometry: { coordinates: [3, 4] } },
    ],
  };
  assert.deepEqual(convertLegacyPorts(legacy), [
    { portId: "JP01014", name: "函館", source: "own", coord: [1, 2], info: "津軽海峡フェリー" },
    { portId: "JP04003", name: "出島", source: "ksj", coord: [3, 4] },
  ]);
});

test("normalizeName: 括弧の全角・半角をそろえる", () => {
  assert.equal(normalizeName("日間賀島(東港)"), normalizeName("日間賀島（東港）"));
});

test("matchEndpoint: 名前が違っても 1km 以内の最寄りに照合する（線の向きの逆転に強い）", () => {
  const ports = [port("JP04001", "石浜", 140.0), port("JP04002", "野々島", 140.006)];
  const result = matchEndpoint([140.0002, 35], "野々島桟橋", ports);
  assert.equal(result.port.portId, "JP04001");
  assert.deepEqual(result.flags, []);
});

test("matchEndpoint: 最寄りと名前が違い、1km 以内に同名があれば要確認にする", () => {
  const ports = [port("JP12001", "柴又", 140.0), port("JP12002", "矢切", 140.0015)];
  const result = matchEndpoint([140.0001, 35], "矢切", ports);
  assert.equal(result.port.portId, "JP12001");
  assert.match(result.flags[0], /JP12002/);
});

test("matchEndpoint: 1km 超でも 3km 以内に同名があれば照合し、要確認にする", () => {
  const ports = [port("JP13002", "東京", 140.02)];
  const result = matchEndpoint([140.0, 35], "東京", ports);
  assert.equal(result.port.portId, "JP13002");
  assert.equal(result.flags.length, 1);
});

test("matchEndpoint: 遠ければ null", () => {
  assert.equal(matchEndpoint([140.0, 35], "東京", [port("JP13002", "東京", 140.1)]), null);
  assert.equal(matchEndpoint([140.0, 35], "大島", [port("JP13002", "東京", 140.015)]), null);
});

test("isReversed: 照合先の名前が反対側の港名と一致すれば逆", () => {
  const hit = (name) => ({ port: { name }, distance: 0, flags: [] });
  assert.equal(isReversed(["仁川", "煙台"], [null, hit("仁川")]), true);
  assert.equal(isReversed(["仁川", "煙台"], [hit("仁川"), null]), false);
  assert.equal(isReversed(["A", "B"], [null, null]), false);
  assert.equal(isReversed(["A", "B"], [hit("B"), hit("B")]), false);
});

test("similarName: 片方がもう片方を含めば同じとみなす", () => {
  assert.equal(similarName("野々島桟橋", "野々島"), true);
  assert.equal(similarName("日間賀島（東港）", "日間賀島(東港)"), true);
  assert.equal(similarName("中島", "駅前桟橋"), false);
  assert.equal(similarName("", "A"), false);
});

test("addIntermediatePorts: 環状の線で漏れた途中の港を線沿いの順に足す", () => {
  const ports = [
    port("JP01017", "駅前桟橋", 140.818, 42.566, "own"),
    port("JP01018", "中島", 140.8456, 42.5951, "own"),
    port("JP01099", "中島", 141.5, 43.0), // 同名でも線から遠いものは使わない
  ];
  const loop = {
    properties: { lineId: 1, portName1: "駅前桟橋", portName2: "中島" },
    geometry: { type: "LineString", coordinates: [[140.818, 42.566], [140.84, 42.59], [140.8457, 42.5952], [140.818, 42.5661]] },
  };
  const ids = new Map([[loop, ["JP01017", "JP01017"]]]);
  const added = addIntermediatePorts([loop], ids, ports);
  assert.deepEqual(ids.get(loop), ["JP01017", "JP01018", "JP01017"]);
  assert.deepEqual(added.map((a) => a.portId), ["JP01018"]);
  // もう一度実行しても増えない
  assert.equal(addIntermediatePorts([loop], ids, ports).length, 0);
});

test("clusterEndpoints / pickClusterName: 300m 以内をまとめ、最多の名前を採る", () => {
  const clusters = clusterEndpoints([
    { name: "A桟橋", coord: [140.0, 35] },
    { name: "A", coord: [140.001, 35] },
    { name: "A", coord: [140.002, 35] },
    { name: "B", coord: [140.01, 35] },
  ]);
  assert.equal(clusters.length, 2);
  assert.deepEqual(pickClusterName(clusters[0]), { name: "A", alternatives: ["A桟橋"] });
});

test("createIdAllocator: 地域ごとに既存の最大値の次から振る", () => {
  const allocate = createIdAllocator(["JP13005", "JP13002", "JP01024"]);
  assert.equal(allocate("13"), "JP13006");
  assert.equal(allocate("13"), "JP13007");
  assert.equal(allocate("47"), "JP47001");
  assert.equal(allocate("KR"), "KR00001");
});

test("regionFromAddress: 国内は都道府県コード、海外は国コード", () => {
  assert.equal(regionFromAddress({ country_code: "jp", "ISO3166-2-lvl4": "JP-13" }), "13");
  assert.equal(regionFromAddress({ country_code: "kr" }), "KR");
  assert.equal(regionFromAddress({ country_code: "jp" }), null);
  assert.equal(regionFromAddress(null), null);
});

test("buildPortIds: 出現順・重複なし、未照合は飛ばす", () => {
  const f1 = {};
  const f2 = {};
  const ids = new Map([
    [f1, ["JP01001", "JP01003"]],
    [f2, ["JP01001", null]],
  ]);
  assert.deepEqual(buildPortIds([f1, f2], ids), ["JP01001", "JP01003"]);
});

test("withPortIds: routeName の直後に入れ、既存の portIds は置き換える", () => {
  const detail = { businessName: "X", routeName: "Y", portIds: ["old"], bbox: [0, 0, 1, 1] };
  const result = withPortIds(detail, ["JP01001"]);
  assert.deepEqual(Object.keys(result), ["businessName", "routeName", "portIds", "bbox"]);
  assert.deepEqual(result.portIds, ["JP01001"]);
  assert.deepEqual(Object.keys(withPortIds({ businessName: "X" }, [])), ["businessName", "portIds"]);
});

test("serializePorts: ID 順・1 地物 1 行の GeoJSON", () => {
  const text = serializePorts([port("JP13002", "東京", 139.7), { ...port("JP01001", "稚内", 141.6, 45, "own"), info: "i" }]);
  const parsed = JSON.parse(text);
  assert.deepEqual(
    parsed.features.map((f) => f.properties),
    [
      { portId: "JP01001", name: "稚内", source: "own", info: "i" },
      { portId: "JP13002", name: "東京", source: "ksj" },
    ],
  );
  assert.equal(text.split("\n").filter((l) => l.startsWith('{"type":"Feature"')).length, 2);
});
