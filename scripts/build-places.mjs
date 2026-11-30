// 地名マスターの下書きを作るスクリプト（一度だけ実行する想定）
// - 乗り場ごとに、含まれる島・市町村を OpenStreetMap（Overpass API）から調べる
// - 島にある乗り場は島単位、それ以外は市町村単位でまとめて ports/places.json を作る
// - 乗り場に placeId を付け、人が確認する項目を ports/places-report.md に書き出す
// 既に placeId が付いている乗り場は変えない。--force で places.json を作り直す。
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const core = require("../editor/port-review-core.js");

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

// 「島」としてまとめない大きな島（市町村単位にする）
export const MAINLAND_ISLANDS = new Set([
  "本州", "北海道", "九州", "四国", "沖縄島", "沖縄本島",
  "台湾", "臺灣", "台灣", "サハリン", "樺太", "Сахалин", "海南島", "海南岛",
]);

export const PREFECTURES = core.PREFECTURES;

// ---- ひらがな → ローマ字（ヘボン式を簡略化。長音は表記しない） ----

const KANA = {
  きゃ: "kya", きゅ: "kyu", きょ: "kyo", しゃ: "sha", しゅ: "shu", しょ: "sho", ちゃ: "cha", ちゅ: "chu", ちょ: "cho",
  にゃ: "nya", にゅ: "nyu", にょ: "nyo", ひゃ: "hya", ひゅ: "hyu", ひょ: "hyo", みゃ: "mya", みゅ: "myu", みょ: "myo",
  りゃ: "rya", りゅ: "ryu", りょ: "ryo", ぎゃ: "gya", ぎゅ: "gyu", ぎょ: "gyo", じゃ: "ja", じゅ: "ju", じょ: "jo",
  びゃ: "bya", びゅ: "byu", びょ: "byo", ぴゃ: "pya", ぴゅ: "pyu", ぴょ: "pyo", ぢゃ: "ja", ぢゅ: "ju", ぢょ: "jo",
  あ: "a", い: "i", う: "u", え: "e", お: "o", か: "ka", き: "ki", く: "ku", け: "ke", こ: "ko",
  さ: "sa", し: "shi", す: "su", せ: "se", そ: "so", た: "ta", ち: "chi", つ: "tsu", て: "te", と: "to",
  な: "na", に: "ni", ぬ: "nu", ね: "ne", の: "no", は: "ha", ひ: "hi", ふ: "fu", へ: "he", ほ: "ho",
  ま: "ma", み: "mi", む: "mu", め: "me", も: "mo", や: "ya", ゆ: "yu", よ: "yo",
  ら: "ra", り: "ri", る: "ru", れ: "re", ろ: "ro", わ: "wa", ゐ: "i", ゑ: "e", を: "o", ん: "n",
  が: "ga", ぎ: "gi", ぐ: "gu", げ: "ge", ご: "go", ざ: "za", じ: "ji", ず: "zu", ぜ: "ze", ぞ: "zo",
  だ: "da", ぢ: "ji", づ: "zu", で: "de", ど: "do", ば: "ba", び: "bi", ぶ: "bu", べ: "be", ぼ: "bo",
  ぱ: "pa", ぴ: "pi", ぷ: "pu", ぺ: "pe", ぽ: "po", ぁ: "a", ぃ: "i", ぅ: "u", ぇ: "e", ぉ: "o", ゔ: "vu",
};

export function hiraganaToRomaji(hira) {
  const text = String(hira).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
  let out = "";
  for (let i = 0; i < text.length; i++) {
    const two = text.slice(i, i + 2);
    if (KANA[two]) { out += KANA[two]; i++; continue; }
    const c = text[i];
    if (c === "っ") {
      const next = KANA[text.slice(i + 1, i + 3)] ?? KANA[text[i + 1]] ?? "";
      out += next.startsWith("ch") ? "t" : next[0] ?? "";
      continue;
    }
    if (c === "ー") continue;
    if (KANA[c]) { out += KANA[c]; continue; }
    if (/[a-z0-9]/i.test(c)) out += c.toLowerCase();
    else out += "-";
  }
  return out
    .replace(/ou/g, "o")
    .replace(/oo/g, "o")
    .replace(/uu/g, "u")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** 英字表記からスラッグを作る（マクロン除去・Island/City などを外す） */
export function latinToSlug(latin) {
  return String(latin)
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\b(island|islands|city|town|village|ward)\b/g, "")
    .replace(/-(shi|cho|machi|son|mura|ku)$/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const MUNICIPAL_SUFFIX = [
  ["市", ["し"]],
  ["町", ["ちょう", "まち"]],
  ["村", ["そん", "むら"]],
  ["区", ["く"]],
];

/** 「函館市 / はこだてし」→「函館 / はこだて」 */
export function stripMunicipalSuffix(name, hira) {
  for (const [kanji, readings] of MUNICIPAL_SUFFIX) {
    if (name.length > 1 && name.endsWith(kanji)) {
      const reading = readings.find((r) => hira?.endsWith(r));
      return { name: name.slice(0, -1), hira: reading ? hira.slice(0, -reading.length) : hira };
    }
  }
  return { name, hira };
}

export function slugFromTags(tags, hiraOverride) {
  const hira = hiraOverride ?? tags?.["name:ja-Hira"];
  if (hira) return hiraganaToRomaji(hira);
  const latin = tags?.["name:ja-Latn"] ?? tags?.["name:en"];
  return latin ? latinToSlug(latin) : "";
}

/**
 * 乗り場 1 件の OSM の結果から地名の候補を作る
 * @param {{ islands: object[], admins: object[] }} osm 島（is_in と近くの way）と行政区域のタグ
 */
export function placeCandidate(port, osm) {
  const region = core.regionOf(port.portId);
  const regionSlug = core.regionSlug(region);
  // 点を含む島を優先。大きな島（本州など）の上なら島扱いしない（埋立地などを拾わないため）。
  // 点がどの島にも入っていない（海の上）ときだけ、300m 以内の島を使う。
  const onMainland = osm.islands.some((t) => MAINLAND_ISLANDS.has(t.name));
  // 礁・瀬・岩や埋立地は地名にしない
  const usable = (t) => t.name && !MAINLAND_ISLANDS.has(t.name) && !/(礁|瀬|岩|埋立地)$/.test(t.name);
  const pickIsland = (list) => list.find((t) => usable(t) && t.place === "island") ?? list.find(usable);
  const island = onMainland ? null : pickIsland(osm.islands) ?? (osm.islands.length ? null : pickIsland(osm.nearIslands ?? []));
  const muni = pickMunicipality(osm.admins, region);
  if (island) {
    return {
      kind: "island",
      key: island.name,
      name: island["name:ja"] ?? island.name,
      slug: slugFromTags(island),
      wikidata: island.wikidata,
      region,
      regionSlug,
      municipality: muni,
    };
  }
  if (muni) {
    // 海外で日本語名がなければ乗り場名を地名にする（乗り場名は日本語で付けてある）
    return {
      kind: "town", key: muni.key, name: muni.name ?? port.name, slug: muni.slug, wikidata: muni.wikidata,
      region, regionSlug, municipality: muni,
    };
  }
  return null;
}

const FOREIGN_SUFFIX = /-(si|gun|gu|eup|myeon|shi|xian|qu)$/;

/** 行政区域から「まち」を選ぶ。東京 23 区は「東京」にまとめる。key はまとめる単位（OSM の名前） */
export function pickMunicipality(admins, region) {
  const named = admins.filter((t) => t.name);
  const level = (l) => named.find((t) => t.admin_level === l);
  if (/^\d{2}$/.test(region)) {
    const level7 = level("7");
    if (!level7) return null;
    if (region === "13" && level7.name.endsWith("区")) return { key: "東京23区", name: "東京", slug: "tokyo" };
    const { name, hira } = stripMunicipalSuffix(level7.name, level7["name:ja-Hira"]);
    return { key: level7.name, name, slug: slugFromTags(level7, hira), wikidata: level7.wikidata, rawName: level7.name };
  }
  // 海外：韓国は広域市・特別市か市・郡、中国は直轄市か地級市、台湾は県・市、ロシアは市
  let t;
  if (region === "KR") t = /(광역시|특별시|특별자치시)$/.test(level("4")?.name ?? "") ? level("4") : level("6");
  else if (region === "CN") t = /^(北京|上海|天津|重庆)市$/.test(level("4")?.name ?? "") ? level("4") : level("5");
  else if (region === "TW") t = level("4");
  else t = level("6") ?? level("5");
  if (!t) return null;
  const latin = t["name:en"] ?? t["name:ko-Latn"] ?? t["name:zh-Latn-pinyin"];
  const slug = latin ? latinToSlug(latin.replace(/\b(metropolitan|special|self-governing|province|county|district|urban okrug)\b/gi, "")).replace(FOREIGN_SUFFIX, "") : "";
  const jaName = t["name:ja"]?.replace(/(広域市|特別市|特別自治市|市|郡|縣|県)$/, "") || null;
  return { key: t.name, name: jaName, slug, wikidata: t.wikidata };
}

export const SAME_PLACE_KM = 30;

/**
 * 候補を地名にまとめ、placeId を決める。
 * - 同じ地域・同じ名前の候補を 1 つの地名にする（島「小豆島」と「小豆島町」など）。1 つでも島なら島
 * - 同じ名前でも 30km 以上離れたものは別の地名にする（長崎の「大島」が複数あるなど）
 * - ID が重なれば市町村名で区別する
 */
export function buildPlaces(entries) {
  const byName = new Map(); // `${region}|${name}` -> entries
  for (const entry of entries) {
    if (!entry.candidate) continue;
    const key = `${entry.candidate.region}|${entry.candidate.name}`;
    if (!byName.has(key)) byName.set(key, []);
    byName.get(key).push(entry);
  }
  const groups = [];
  for (const list of byName.values()) {
    // 単連結でまとめる（同じ市町村か 30km 以内でつながるものは同じ地名）
    const linked = (a, b) =>
      (a.candidate.municipality?.key && a.candidate.municipality.key === b.candidate.municipality?.key)
      || core.distanceMeters(a.port.coord, b.port.coord) <= SAME_PLACE_KM * 1000;
    const clusters = [];
    for (const entry of list) {
      const near = clusters.filter((c) => c.some((e) => linked(e, entry)));
      const merged = [entry, ...near.flat()];
      for (const c of near) clusters.splice(clusters.indexOf(c), 1);
      clusters.push(merged);
    }
    for (const cluster of clusters) {
      const candidates = cluster.map((e) => e.candidate);
      const candidate = candidates.find((c) => c.kind === "island" && c.slug)
        ?? candidates.find((c) => c.kind === "island")
        ?? candidates.find((c) => c.slug)
        ?? candidates[0];
      const ports = cluster.map((e) => e.port).sort((a, b) => a.portId.localeCompare(b.portId));
      groups.push({ candidate, ports });
    }
  }
  groups.sort((a, b) => a.ports[0].portId.localeCompare(b.ports[0].portId));
  const byId = new Map();
  const notes = [];
  for (const group of groups) {
    const c = group.candidate;
    const base = c.slug || `TODO-${group.ports[0].portId}`;
    let placeId = `${base}-${c.regionSlug}`;
    if (!c.slug) notes.push(`${placeId}（${c.name}）：読みが取れない。ID を付け直す`);
    if (byId.has(placeId)) {
      const muniSlug = c.municipality?.slug;
      const alt = muniSlug ? `${base}-${muniSlug}-${c.regionSlug}` : null;
      placeId = alt && !byId.has(alt) ? alt : `${placeId}-${group.ports[0].portId.toLowerCase()}`;
      notes.push(`${placeId}（${c.name}）：ID が重なったため市町村名などを付けた`);
    }
    byId.set(placeId, { placeId, name: c.name, kind: c.kind, region: c.region, ports: group.ports });
  }
  return { places: [...byId.values()], notes };
}

// ---- Overpass ----

const OVERPASS = "https://overpass-api.de/api/interpreter";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function batchQuery(points) {
  const parts = points.map(({ key, coord: [lon, lat] }) => [
    `make m key="${key}";out;`,
    `is_in(${lat},${lon})->.a;`,
    `(area.a[place~"^(island|islet)$"];area.a[admin_level~"^[4-7]$"];);out tags;`,
    `make s part="around";out;`,
    `way(around:300,${lat},${lon})[place~"^(island|islet)$"];out tags;`,
  ].join(""));
  return `[out:json][timeout:300];${parts.join("")}`;
}

/** 乗り場ごとに { islands: 点を含む島, nearIslands: 300m 以内の島, admins: 行政区域 } */
export function parseBatch(elements) {
  const result = {};
  let current = null;
  let around = false;
  for (const e of elements) {
    if (e.type === "m") { current = result[e.tags.key] = { islands: [], nearIslands: [], admins: [] }; around = false; continue; }
    if (e.type === "s") { around = true; continue; }
    if (!current) continue;
    if (e.tags?.place === "island" || e.tags?.place === "islet") {
      const list = around ? current.nearIslands : current.islands;
      if (!list.some((t) => t.name === e.tags.name)) list.push(e.tags);
    } else if (e.tags?.admin_level) current.admins.push(e.tags);
  }
  return result;
}

// 混雑時は別のサーバーと交互に試す
const OVERPASS_SERVERS = [OVERPASS, "https://overpass.private.coffee/api/interpreter"];

export async function fetchBatch(points) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const server = OVERPASS_SERVERS[attempt % OVERPASS_SERVERS.length];
    let response;
    try {
      response = await fetch(server, {
        method: "POST",
        headers: { "User-Agent": "searoute-port-migration/1.0", "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(batchQuery(points))}`,
      });
    } catch (error) {
      response = { ok: false, status: error.message };
    }
    if (response.ok) return parseBatch((await response.json()).elements);
    const wait = 15000 * Math.min(attempt + 1, 4);
    console.warn(`Overpass ${response.status}（${new URL(server).host}）、${wait / 1000} 秒後に再試行`);
    await sleep(wait);
  }
  throw new Error("Overpass に繋がらない");
}

export const toHiragana = (kana) => String(kana).replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Wikidata の P1814（仮名表記）を取る。なければ null */
async function fetchKana(qid) {
  const url = `https://www.wikidata.org/w/api.php?action=wbgetclaims&format=json&property=P1814&entity=${encodeURIComponent(qid)}`;
  try {
    const response = await fetch(url, { headers: { "User-Agent": "searoute-port-migration/1.0" } });
    if (!response.ok) return null;
    const body = await response.json();
    return body.claims?.P1814?.[0]?.mainsnak?.datavalue?.value ?? null;
  } catch {
    return null;
  }
}

async function exists(file) {
  try { await access(file); return true; } catch { return false; }
}

async function main() {
  const force = process.argv.includes("--force");
  const portsPath = path.join(repoRoot, "ports", "ports.geojson");
  const placesPath = path.join(repoRoot, "ports", "places.json");
  if ((await exists(placesPath)) && !force) throw new Error("ports/places.json が既にある。作り直すなら --force");

  const ports = core.parsePorts(JSON.parse(await readFile(portsPath, "utf8")));
  // 作り直すときは、このスクリプトが付けた地名をいったん外す（手で直した後に --force すると直した分も消える）
  if (force) for (const p of ports) delete p.placeId;
  const cachePath = path.join(repoRoot, "tools", "overpass-cache.json");
  const cache = (await exists(cachePath)) ? JSON.parse(await readFile(cachePath, "utf8")) : {};
  const keyOf = (p) => `${p.coord[0].toFixed(5)},${p.coord[1].toFixed(5)}`;

  const todo = ports.filter((p) => !(keyOf(p) in cache)).map((p) => ({ key: keyOf(p), coord: p.coord }));
  const unique = [...new Map(todo.map((t) => [t.key, t])).values()];
  for (let i = 0; i < unique.length; i += 50) {
    const batch = unique.slice(i, i + 50);
    console.log(`Overpass ${i + batch.length} / ${unique.length}`);
    Object.assign(cache, await fetchBatch(batch));
    for (const b of batch) cache[b.key] ??= { islands: [], admins: [] };
    await mkdir(path.dirname(cachePath), { recursive: true });
    await writeFile(cachePath, JSON.stringify(cache), "utf8");
    await sleep(5000);
  }

  // 候補を作る。取れなければ近くの乗り場（3km 以内）の候補を借りる
  const entries = ports.map((port) => ({ port, candidate: placeCandidate(port, cache[keyOf(port)]) }));
  const borrowed = [];
  for (const entry of entries.filter((e) => !e.candidate)) {
    const near = entries
      .filter((e) => e.candidate && e.port !== entry.port)
      .map((e) => ({ e, d: core.distanceMeters(entry.port.coord, e.port.coord) }))
      .sort((a, b) => a.d - b.d)[0];
    if (near && near.d <= 3000) {
      entry.candidate = near.e.candidate;
      borrowed.push(`${entry.port.portId} ${entry.port.name} → ${near.e.candidate.name}（${near.e.port.portId} から ${Math.round(near.d)}m）`);
    }
  }

  // 読みが取れない候補は、OSM に紐づく Wikidata の「仮名表記」（P1814）から作る
  const wikidataCachePath = path.join(repoRoot, "tools", "wikidata-cache.json");
  const wikidataCache = (await exists(wikidataCachePath)) ? JSON.parse(await readFile(wikidataCachePath, "utf8")) : {};
  const fromWikidata = [];
  for (const candidate of new Set(entries.map((e) => e.candidate).filter((c) => c && !c.slug && c.wikidata))) {
    if (!(candidate.wikidata in wikidataCache)) {
      wikidataCache[candidate.wikidata] = await fetchKana(candidate.wikidata);
      await sleep(500);
    }
    const kana = wikidataCache[candidate.wikidata];
    if (!kana) continue;
    const raw = candidate.municipality?.rawName;
    const hira = candidate.kind === "town" && raw ? stripMunicipalSuffix(raw, toHiragana(kana)).hira : toHiragana(kana);
    candidate.slug = hiraganaToRomaji(hira);
    fromWikidata.push(`${candidate.name}：${kana} → ${candidate.slug}`);
  }
  await writeFile(wikidataCachePath, JSON.stringify(wikidataCache), "utf8");

  const { places, notes } = buildPlaces(entries);
  const placeOf = new Map();
  for (const place of places) for (const p of place.ports) placeOf.set(p.portId, place.placeId);
  let assigned = 0;
  for (const p of ports) {
    if (!p.placeId && placeOf.has(p.portId)) { p.placeId = placeOf.get(p.portId); assigned++; }
  }
  const missing = ports.filter((p) => !p.placeId);

  const sorted = places.sort((a, b) => a.placeId.localeCompare(b.placeId));
  await writeFile(
    placesPath,
    core.serializePlaces(sorted),
    "utf8",
  );
  await writeFile(portsPath, core.serializePorts(ports), "utf8");

  const multi = sorted.filter((p) => p.ports.length >= 2);
  const lines = [
    "# 地名マスター下書きレポート",
    "",
    "`node scripts/build-places.mjs` の出力。地名の名前・ID・まとめ方を確認する。確認が終わったら削除してよい。",
    "",
    "## 集計",
    "",
    `- 地名：${sorted.length} 件（島 ${sorted.filter((p) => p.kind === "island").length} / まち ${sorted.filter((p) => p.kind === "town").length}）`,
    `- placeId を付けた乗り場：${assigned} 件`,
    `- 近くの乗り場から借りた：${borrowed.length} 件`,
    `- 地名が決まらなかった乗り場：${missing.length} 件`,
    "",
    "## 要確認",
    "",
    ...(notes.length ? notes.map((n) => `- ${n}`) : ["- なし"]),
    "",
    "## 読みを Wikidata から取ったもの",
    "",
    ...(fromWikidata.length ? fromWikidata.map((w) => `- ${w}`) : ["- なし"]),
    "",
    "## 近くの乗り場から借りたもの",
    "",
    ...(borrowed.length ? borrowed.map((b) => `- ${b}`) : ["- なし"]),
    "",
    "## 地名が決まらなかった乗り場",
    "",
    ...(missing.length ? missing.map((p) => `- ${p.portId} ${p.name}`) : ["- なし"]),
    "",
    "## 複数の乗り場をまとめた地名",
    "",
    ...multi.map((p) => `- ${p.placeId} ${p.name}（${p.kind}）：${p.ports.map((x) => x.name).join("、")}`),
    "",
  ];
  await writeFile(path.join(repoRoot, "ports", "places-report.md"), lines.join("\n"), "utf8");
  console.log(lines.slice(4, 11).join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
