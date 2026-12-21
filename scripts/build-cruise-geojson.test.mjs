import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const CruiseCore = require("../editor/cruise-core.js");
const { validateCruise, cruiseFeature: cruiseFeatureCore, toGeojsonText, buildCruiseGeojson, nextCruiseId, setCruiseField, sameText } = CruiseCore;
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const port = { type: "Feature", properties: { portId: "JP04022" }, geometry: { type: "Point", coordinates: [141.06, 38.37] } };
const portsById = new Map([["JP04022", port]]);
const coordOf = (id) => portsById.get(id)?.geometry.coordinates;
const cruiseFeature = (id, d) => cruiseFeatureCore(id, d, coordOf);
const base = {
  businessName: "丸文松島汽船",
  cruiseName: "松島湾遊覧船",
  portId: "JP04022",
  water: "sea",
  url: "https://example.jp/",
  season: "通年",
  courses: [{ name: "仁王丸コース", durationInfo: "一周 約50分" }],
  lastChecked: "2026-12-11",
};

test("validateCruise: 正しいデータは問題なし", () => {
  assert.deepEqual(validateCruise("CRJP04001", base, portsById), []);
});

test("validateCruise: cruiseId は CR + 地域コード（JP + 都道府県 2 桁 / 国コード + 00）+ 連番 3 桁", () => {
  const msg = "cruiseId の形式（CR + 地域コード + 連番 3 桁）";
  for (const ok of ["CRJP04001", "CRJP47123", "CRKR00001"]) assert.ok(!validateCruise(ok, base, portsById).includes(msg), ok);
  for (const ng of ["CR04001", "CRJP4001", "CRJP00001", "CRJP48001", "CRKR01001", "CRjp04001"]) assert.ok(validateCruise(ng, base, portsById).includes(msg), ng);
});

test("validateCruise: 乗り場・コース・項目の不備を見つける", () => {
  assert.ok(validateCruise("CR04001", base, portsById).includes("cruiseId の形式（CR + 地域コード + 連番 3 桁）"));
  assert.ok(validateCruise("CRJP04001", { ...base, portId: "JP99999" }, portsById).some((e) => e.includes("乗り場マスターにない")));
  assert.ok(validateCruise("CRJP04001", { ...base, portId: undefined }, portsById).includes("portId も port もない"));
  assert.ok(validateCruise("CRJP04001", { ...base, courses: [] }, portsById).includes("courses が空"));
  assert.ok(validateCruise("CRJP04001", { ...base, water: "pond" }, portsById).includes("water が不正 pond"));
  assert.ok(validateCruise("CRJP04001", { ...base, freq: 2 }, portsById).includes("未知の項目 freq"));
});

test("cruiseFeature: 乗り場の座標に点を置き、未登録・廃止は点にしない", () => {
  const f = cruiseFeature("CRJP04001", base);
  assert.deepEqual(f.geometry.coordinates, [141.06, 38.37]);
  assert.deepEqual(f.properties, {
    cruiseId: "CRJP04001", businessName: "丸文松島汽船", cruiseName: "松島湾遊覧船", portId: "JP04022",
    water: "sea", url: "https://example.jp/", season: "通年",
    courses: JSON.stringify([{ name: "仁王丸コース", durationInfo: "一周 約50分" }]),
  });
  const { portId, ...noPort } = base;
  assert.equal(cruiseFeature("CRJP04002", { ...noPort, port: { name: "〇〇桟橋" } }), null);
  assert.equal(cruiseFeature("CRJP04003", { ...base, status: "closed" }), null);
});

test("cruiseFeature: ドロワー用に詳細を点に持たせる（入れ子はベクタータイルに入らないので JSON 文字列）。確認日は入れない", () => {
  const wikipedia = [{ title: "松島", url: "https://ja.wikipedia.org/wiki/松島" }];
  const f = cruiseFeature("CRJP04001", { ...base, shipName: "仁王丸", info: "予約不要", wikipedia, color: "#123456" });
  assert.equal(f.properties.shipName, "仁王丸");
  assert.equal(f.properties.info, "予約不要");
  assert.equal(f.properties.color, "#123456");
  assert.deepEqual(JSON.parse(f.properties.wikipedia), wikipedia);
  assert.equal(f.properties.lastChecked, undefined);
});

test("toGeojsonText: 1 地物 1 行の FeatureCollection", () => {
  const text = toGeojsonText([cruiseFeature("CRJP04001", base)]);
  const parsed = JSON.parse(text);
  assert.equal(parsed.name, "seaRoute_cruise");
  assert.equal(parsed.features.length, 1);
});

test("buildCruiseGeojson: 今の details と乗り場から作ると seaRoute_cruise.geojson と一致する", () => {
  const ports = JSON.parse(readFileSync(path.join(repoRoot, "ports/ports.geojson"), "utf8"));
  const byId = new Map(ports.features.map((f) => [f.properties.portId, f]));
  const dir = path.join(repoRoot, "details/seaRoute_cruise");
  const cruises = new Map();
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    cruises.set(f.replace(/\.json$/, ""), JSON.parse(readFileSync(path.join(dir, f), "utf8")));
  }
  const result = buildCruiseGeojson(cruises, (id) => byId.get(id)?.geometry.coordinates);
  assert.ok(sameText(result.text, readFileSync(path.join(repoRoot, "geojson/seaRoute_cruise.geojson"), "utf8")));
  assert.equal(result.features.length, 218);
});

test("cruiseFeature: memo は点に入れない", () => {
  const f = cruiseFeature("CRJP04001", { ...base, memo: "確認は公式の運航カレンダー" });
  assert.equal(f.properties.memo, undefined);
  assert.deepEqual(validateCruise("CRJP04001", { ...base, memo: "x" }, portsById), []);
});

test("nextCruiseId: 地域ごとの最大 + 1、海外は国コード + 00", () => {
  assert.equal(nextCruiseId(["CRJP13021", "CRJP13003", "CRJP14016"], "JP13062"), "CRJP13022");
  assert.equal(nextCruiseId([], "JP07005"), "CRJP07001");
  assert.equal(nextCruiseId(["CRKR00001"], "KR00012"), "CRKR00002");
});

test("setCruiseField: 新しいキーは KEY_ORDER の位置、既存は動かさない、空は消す", () => {
  const d = { businessName: "A", cruiseName: "B", portId: "JP13062", water: "sea", url: "u", courses: [{ name: "c" }], lastChecked: "2026-12-21" };
  assert.deepEqual(Object.keys(setCruiseField(d, "season", "通年")), ["businessName", "cruiseName", "portId", "water", "url", "season", "courses", "lastChecked"]);
  assert.deepEqual(Object.keys(setCruiseField(d, "memo", "x")).slice(-2), ["memo", "lastChecked"]);
  assert.equal("url" in setCruiseField(d, "url", ""), false);
  assert.equal(setCruiseField(d, "url", "v").url, "v");
  assert.equal("url" in d, true);
});

test("sameText: 改行の違いは同じとみなす", () => {
  assert.ok(sameText("a\r\nb\r\n", "a\nb\n"));
  assert.ok(!sameText("a\n", "b\n"));
});

test("buildCruiseGeojson: 乗り場の座標の変更が点に反映される", () => {
  const cruises = new Map([["CRJP13022", { ...base, portId: "JP13062" }]]);
  const before = buildCruiseGeojson(cruises, (id) => (id === "JP13062" ? [139.8, 35.6] : undefined));
  const after = buildCruiseGeojson(cruises, (id) => (id === "JP13062" ? [139.81, 35.61] : undefined));
  assert.deepEqual(before.features[0].geometry.coordinates, [139.8, 35.6]);
  assert.deepEqual(after.features[0].geometry.coordinates, [139.81, 35.61]);
  assert.ok(!sameText(before.text, after.text));
});

test("buildCruiseGeojson: 廃止と乗り場未登録は点にせず、未登録は unplaced に出す", () => {
  const cruises = new Map([
    ["CRJP04001", base],
    ["CRJP04002", { ...base, status: "closed", closedDate: "2026-12-01" }],
    ["CRJP04003", { ...base, portId: "JP04999" }],
  ]);
  const result = buildCruiseGeojson(cruises, coordOf);
  assert.deepEqual(result.features.map((f) => f.properties.cruiseId), ["CRJP04001"]);
  assert.equal(result.unplaced.length, 1);
  assert.ok(result.unplaced[0].startsWith("CRJP04003"));
});

test("cruiseItems: 一覧の項目。確認日の古い順、古さは staleDays で判定、廃止は確認済み扱い", () => {
  const { cruiseItems } = CruiseCore;
  const cruises = new Map([
    ["CRJP04001", { ...base, lastChecked: "2026-12-01" }],
    ["CRJP04002", { ...base, cruiseName: "古い", lastChecked: "2025-01-01" }],
    ["CRJP04003", { ...base, cruiseName: "廃止", status: "closed", closedDate: "2026-01-01", lastChecked: "2024-01-01" }],
    ["CRJP04004", { ...base, cruiseName: "問題", portId: "JP99999", memo: "申し送り" }],
  ]);
  const items = cruiseItems({ cruises, portIds: portsById, today: "2026-12-21", staleDays: 180 });
  assert.deepEqual(items.map((i) => i.cruiseId), ["CRJP04003", "CRJP04002", "CRJP04001", "CRJP04004"]);
  const byId = Object.fromEntries(items.map((i) => [i.cruiseId, i]));
  assert.equal(byId.CRJP04001.key, "cruise:CRJP04001");
  assert.equal(byId.CRJP04001.type, "cruise");
  assert.equal(byId.CRJP04001.name, "丸文松島汽船 松島湾遊覧船");
  assert.equal(byId.CRJP04001.reviewed, true);
  assert.equal(byId.CRJP04002.reviewed, false);
  assert.equal(byId.CRJP04003.reviewed, true);
  assert.equal(byId.CRJP04001.reasons[0], "確認日 2026-12-01（20 日前）");
  assert.ok(byId.CRJP04003.reasons[0].startsWith("廃止"));
  assert.ok(byId.CRJP04004.problems.some((p) => p.includes("乗り場マスターにない")));
  assert.equal(byId.CRJP04004.memo, true);
  assert.equal(byId.CRJP04001.memo, false);
});

test("setCourseField: コースの中も COURSE_KEYS の順で差し込み、空は消す", () => {
  const { setCourseField } = CruiseCore;
  const c = { name: "A", fare: "1000円" };
  assert.deepEqual(Object.keys(setCourseField(c, "durationInfo", "30分")), ["name", "durationInfo", "fare"]);
  assert.deepEqual(Object.keys(setCourseField(c, "spots", ["x"])), ["name", "fare", "spots"]);
  assert.equal("fare" in setCourseField(c, "fare", ""), false);
  assert.equal("spots" in setCourseField({ ...c, spots: ["x"] }, "spots", []), false);
  assert.equal(c.durationInfo, undefined);
});

test("spotsFromText: 1 行 1 つ。空行と前後の空白は除く", () => {
  const { spotsFromText } = CruiseCore;
  assert.deepEqual(spotsFromText(" 仁王島 \r\n\n 鐘島\n"), ["仁王島", "鐘島"]);
  assert.deepEqual(spotsFromText("  \n"), []);
});

test("validateCruise: courses が配列でない・要素がオブジェクトでなくても落ちず、問題として返す", () => {
  const ports = new Set(["JP04001"]);
  const ok = { businessName: "a", cruiseName: "b", portId: "JP04001", water: "sea", url: "u", lastChecked: "2026-01-01" };
  assert.ok(validateCruise("CRJP04001", { ...ok, courses: "x" }, ports).includes("courses が配列でない"));
  assert.ok(validateCruise("CRJP04001", { ...ok, courses: [null, 3] }, ports).includes("courses[0] がオブジェクトでない"));
  assert.notEqual(CruiseCore.shapeError({ courses: {} }), "");
  assert.equal(CruiseCore.shapeError({ courses: [{ name: "a" }] }), "");
});
