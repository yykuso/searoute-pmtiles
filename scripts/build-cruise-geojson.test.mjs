import test from "node:test";
import assert from "node:assert/strict";
import { validateCruise, cruiseFeature, toGeojsonText } from "./build-cruise-geojson.mjs";

const port = { type: "Feature", properties: { portId: "JP04022" }, geometry: { type: "Point", coordinates: [141.06, 38.37] } };
const portsById = new Map([["JP04022", port]]);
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
  const f = cruiseFeature("CRJP04001", base, portsById);
  assert.deepEqual(f.geometry.coordinates, [141.06, 38.37]);
  assert.deepEqual(f.properties, {
    cruiseId: "CRJP04001", businessName: "丸文松島汽船", cruiseName: "松島湾遊覧船", portId: "JP04022",
    water: "sea", url: "https://example.jp/", season: "通年",
    courses: JSON.stringify([{ name: "仁王丸コース", durationInfo: "一周 約50分" }]),
  });
  const { portId, ...noPort } = base;
  assert.equal(cruiseFeature("CRJP04002", { ...noPort, port: { name: "〇〇桟橋" } }, portsById), null);
  assert.equal(cruiseFeature("CRJP04003", { ...base, status: "closed" }, portsById), null);
});

test("cruiseFeature: ドロワー用に詳細を点に持たせる（入れ子はベクタータイルに入らないので JSON 文字列）。確認日は入れない", () => {
  const wikipedia = [{ title: "松島", url: "https://ja.wikipedia.org/wiki/松島" }];
  const f = cruiseFeature("CRJP04001", { ...base, shipName: "仁王丸", info: "予約不要", wikipedia, color: "#123456" }, portsById);
  assert.equal(f.properties.shipName, "仁王丸");
  assert.equal(f.properties.info, "予約不要");
  assert.equal(f.properties.color, "#123456");
  assert.deepEqual(JSON.parse(f.properties.wikipedia), wikipedia);
  assert.equal(f.properties.lastChecked, undefined);
});

test("toGeojsonText: 1 地物 1 行の FeatureCollection", () => {
  const text = toGeojsonText([cruiseFeature("CRJP04001", base, portsById)]);
  const parsed = JSON.parse(text);
  assert.equal(parsed.name, "seaRoute_cruise");
  assert.equal(parsed.features.length, 1);
});
