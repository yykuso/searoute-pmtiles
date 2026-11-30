import test from "node:test";
import assert from "node:assert/strict";
import {
  hiraganaToRomaji,
  latinToSlug,
  stripMunicipalSuffix,
  placeCandidate,
  pickMunicipality,
  buildPlaces,
  parseBatch,
} from "./build-places.mjs";

test("hiraganaToRomaji: ヘボン式（長音は表記しない）", () => {
  assert.equal(hiraganaToRomaji("ひまかじま"), "himakajima");
  assert.equal(hiraganaToRomaji("しょうどしま"), "shodoshima");
  assert.equal(hiraganaToRomaji("とうきょう"), "tokyo");
  assert.equal(hiraganaToRomaji("おおしま"), "oshima");
  assert.equal(hiraganaToRomaji("べっぷ"), "beppu");
  assert.equal(hiraganaToRomaji("はっちょう"), "hatcho");
  assert.equal(hiraganaToRomaji("じんえもんじま"), "jinemonjima");
});

test("latinToSlug: マクロン・Island・-shi を外す", () => {
  assert.equal(latinToSlug("Shōdoshima Island"), "shodoshima");
  assert.equal(latinToSlug("Hakodate-shi"), "hakodate");
});

test("stripMunicipalSuffix: 市町村の字と読みを外す", () => {
  assert.deepEqual(stripMunicipalSuffix("函館市", "はこだてし"), { name: "函館", hira: "はこだて" });
  assert.deepEqual(stripMunicipalSuffix("南知多町", "みなみちたちょう"), { name: "南知多", hira: "みなみちた" });
  assert.deepEqual(stripMunicipalSuffix("津", "つ"), { name: "津", hira: "つ" });
});

const admin = (level, name, hira, extra = {}) => ({ admin_level: level, name, "name:ja-Hira": hira, ...extra });

test("placeCandidate: 島の上なら島、本州の上なら市町村（埋立地は島にしない）", () => {
  const hima = placeCandidate(
    { portId: "JP23010", name: "日間賀島(北港)" },
    { islands: [{ place: "island", name: "日間賀島", "name:ja-Hira": "ひまかじま" }], nearIslands: [], admins: [admin("7", "南知多町", "みなみちたちょう")] },
  );
  assert.equal(hima.kind, "island");
  assert.equal(hima.name, "日間賀島");
  assert.equal(hima.slug, "himakajima");
  assert.equal(hima.regionSlug, "aichi");

  const tokyo = placeCandidate(
    { portId: "JP13002", name: "東京" },
    { islands: [{ place: "island", name: "本州" }, { place: "island", name: "東京港1号埋立地" }], nearIslands: [], admins: [admin("7", "港区", "みなとく")] },
  );
  assert.deepEqual([tokyo.kind, tokyo.name, tokyo.slug], ["town", "東京", "tokyo"]);
});

test("placeCandidate: 海の上の点は 300m 以内の島を使う。陸の上なら近くの島は使わない", () => {
  const sea = placeCandidate(
    { portId: "JP34050", name: "宮島" },
    { islands: [], nearIslands: [{ place: "island", name: "厳島", "name:ja-Hira": "いつくしま" }], admins: [admin("7", "廿日市市", "はつかいちし")] },
  );
  assert.equal(sea.name, "厳島");
  const land = placeCandidate(
    { portId: "JP12003", name: "太海" },
    { islands: [{ place: "island", name: "本州" }], nearIslands: [{ place: "island", name: "仁右衛門島" }], admins: [admin("7", "鴨川市", "かもがわし")] },
  );
  assert.equal(land.name, "鴨川");
});

test("pickMunicipality: 韓国の広域市は市全体、それ以外は市・郡", () => {
  const busan = pickMunicipality([admin("4", "부산광역시", undefined, { "name:en": "Busan", "name:ja": "釜山広域市" }), admin("6", "중구", undefined, { "name:en": "Jung-gu" })], "KR");
  assert.deepEqual([busan.key, busan.name, busan.slug], ["부산광역시", "釜山", "busan"]);
  const mokpo = pickMunicipality([admin("4", "전라남도", undefined), admin("6", "목포시", undefined, { "name:en": "Mokpo-si" })], "KR");
  assert.equal(mokpo.slug, "mokpo");
});

const cand = (kind, name, slug, muniSlug, region = "42", regionSlug = "nagasaki") => ({
  kind, key: name, name, slug, region, regionSlug, municipality: { key: muniSlug, slug: muniSlug },
});

test("buildPlaces: 同じ市町村なら 30km 以上離れていても 1 つにまとめる（対馬の北と南など）", () => {
  const { places } = buildPlaces([
    { port: { portId: "JP42050", coord: [129.29, 34.2] }, candidate: cand("island", "対馬", "tsushima", "tsushima") },
    { port: { portId: "JP42051", coord: [129.35, 34.65] }, candidate: cand("island", "対馬", "tsushima", "tsushima") },
  ]);
  assert.deepEqual(places.map((p) => [p.placeId, p.ports.length]), [["tsushima-nagasaki", 2]]);
});

test("buildPlaces: 同じ名前でも 30km 以上離れていれば別の地名、ID は市町村名で区別する", () => {
  const { places, notes } = buildPlaces([
    { port: { portId: "JP42001", coord: [129.7, 33.0] }, candidate: cand("island", "大島", "oshima", "saikai") },
    { port: { portId: "JP42002", coord: [129.71, 33.01] }, candidate: cand("island", "大島", "oshima", "saikai") },
    { port: { portId: "JP42003", coord: [129.5, 33.4] }, candidate: cand("island", "大島", "oshima", "hirado") },
  ]);
  assert.deepEqual(places.map((p) => [p.placeId, p.ports.length]), [["oshima-nagasaki", 2], ["oshima-hirado-nagasaki", 1]]);
  assert.equal(notes.length, 1);
});

test("buildPlaces: 島と同名のまち（小豆島と小豆島町）は 1 つの島にまとめる", () => {
  const { places } = buildPlaces([
    { port: { portId: "JP37001", coord: [134.18, 34.48] }, candidate: cand("island", "小豆島", "shodoshima", "tonosho", "37", "kagawa") },
    { port: { portId: "JP37002", coord: [134.3, 34.47] }, candidate: cand("town", "小豆島", "shodoshima", "shodoshima", "37", "kagawa") },
  ]);
  assert.deepEqual(places.map((p) => [p.placeId, p.kind, p.ports.length]), [["shodoshima-kagawa", "island", 2]]);
});

test("placeCandidate: 礁・瀬は島にしない", () => {
  const c = placeCandidate(
    { portId: "JP37014", name: "高松" },
    { islands: [], nearIslands: [{ place: "island", name: "足海礁" }], admins: [admin("7", "高松市", "たかまつし")] },
  );
  assert.deepEqual([c.kind, c.name], ["town", "高松"]);
});

test("parseBatch: 目印で乗り場ごとに分け、is_in と近くの島を区別する", () => {
  const r = parseBatch([
    { type: "m", tags: { key: "a" } },
    { type: "area", tags: { place: "island", name: "本州" } },
    { type: "area", tags: { admin_level: "7", name: "鴨川市" } },
    { type: "s", tags: { part: "around" } },
    { type: "way", tags: { place: "island", name: "仁右衛門島" } },
    { type: "m", tags: { key: "b" } },
  ]);
  assert.deepEqual(r.a.islands.map((t) => t.name), ["本州"]);
  assert.deepEqual(r.a.nearIslands.map((t) => t.name), ["仁右衛門島"]);
  assert.equal(r.a.admins.length, 1);
  assert.deepEqual(r.b, { islands: [], nearIslands: [], admins: [] });
});
