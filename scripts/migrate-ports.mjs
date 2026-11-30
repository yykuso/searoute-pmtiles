// 港湾データの移行スクリプト（一度だけ実行する想定）
// 1. 既存の portData.geojson を乗り場マスター ports/ports.geojson に変換する
// 2. 航路線の端点を座標で照合し、details/<layer>/<routeId>.json に portIds を書き込む
// 3. 照合できない端点から draft の乗り場を作る（地域は逆ジオコーディングで決める）
// 4. 人が確認する項目を ports/migration-report.md に書き出す
import { readFile, writeFile, mkdir, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const LAYERS = ["seaRoute", "seaRoute_limited", "seaRoute_international", "seaRoute_KR"];

export const MATCH_RADIUS_M = 1000;
export const SAME_NAME_RADIUS_M = 3000;
export const FAR_MATCH_M = 500;
export const CLUSTER_RADIUS_M = 300;

export function distanceMeters(a, b) {
  const rad = (x) => (x * Math.PI) / 180;
  const dLat = rad(b[1] - a[1]);
  const dLon = rad(b[0] - a[0]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

export function getEndpoints(geometry) {
  let lines = [];
  if (geometry?.type === "LineString") lines = [geometry.coordinates];
  else if (geometry?.type === "MultiLineString") lines = geometry.coordinates;
  lines = (lines ?? []).filter((line) => Array.isArray(line) && line.length > 0);
  if (lines.length === 0) return null;
  const last = lines[lines.length - 1];
  return [lines[0][0], last[last.length - 1]];
}

/** 括弧の全角・半角と空白をそろえる（比較用） */
export function normalizeName(name) {
  return String(name ?? "")
    .replace(/[（(]/g, "(")
    .replace(/[）)]/g, ")")
    .replace(/\s+/g, "");
}

/** 既存 portData.geojson → 乗り場マスター。JP 付きは自作、数字 ID は国土数値情報由来 */
export function convertLegacyPorts(legacy) {
  return legacy.features.map((feature) => {
    const { portId, portName, info } = feature.properties;
    const own = String(portId).startsWith("JP");
    const port = {
      portId: own ? String(portId) : `JP${portId}`,
      name: portName,
      source: own ? "own" : "ksj",
      coord: feature.geometry.coordinates,
    };
    if (info) port.info = info;
    return port;
  });
}

/**
 * 端点を乗り場に照合する。座標が主で、名前は確認用の手がかりにだけ使う。
 * @returns {{ port, distance, flags: string[] } | null}
 */
export function matchEndpoint(coord, endpointName, ports) {
  const name = normalizeName(endpointName);
  const ranked = ports
    .map((port) => ({ port, distance: distanceMeters(coord, port.coord) }))
    .sort((a, b) => a.distance - b.distance);
  const nearest = ranked[0];
  if (!nearest) return null;

  if (nearest.distance <= MATCH_RADIUS_M) {
    const flags = [];
    const sameName = normalizeName(nearest.port.name) === name;
    const rival = ranked.find(
      (r) => r !== nearest && r.distance <= MATCH_RADIUS_M && normalizeName(r.port.name) === name,
    );
    if (!sameName && rival) flags.push(`近くに同名の ${rival.port.portId}（${Math.round(rival.distance)}m）`);
    if (nearest.distance > FAR_MATCH_M && !sameName) flags.push("距離が遠く名前も違う");
    return { port: nearest.port, distance: nearest.distance, flags };
  }

  const byName = ranked.find((r) => r.distance <= SAME_NAME_RADIUS_M && normalizeName(r.port.name) === name);
  if (byName) return { port: byName.port, distance: byName.distance, flags: ["同名で 1km 超を照合"] };
  return null;
}

/**
 * 照合結果から線の向きが portName1/portName2 と逆かを判定する。
 * 照合できた端点の乗り場名が反対側の港名と一致し、同じ側とは一致しないとき逆とみなす。
 */
export function isReversed(names, results) {
  const same = (result, name) => Boolean(result) && normalizeName(result.port.name) === normalizeName(name);
  const forward = same(results[0], names[0]) || same(results[1], names[1]);
  const backward = same(results[0], names[1]) || same(results[1], names[0]);
  return backward && !forward;
}

/** 照合できなかった端点を半径内でまとめる（先頭の点を代表点にする） */
export function clusterEndpoints(endpoints, radius = CLUSTER_RADIUS_M) {
  const clusters = [];
  for (const endpoint of endpoints) {
    const cluster = clusters.find((c) => distanceMeters(c.coord, endpoint.coord) <= radius);
    if (cluster) cluster.members.push(endpoint);
    else clusters.push({ coord: endpoint.coord, members: [endpoint] });
  }
  return clusters;
}

/** 端点の港名で最多のもの（同数なら先に出たもの） */
export function pickClusterName(cluster) {
  const counts = new Map();
  for (const m of cluster.members) counts.set(m.name, (counts.get(m.name) ?? 0) + 1);
  let best = null;
  for (const [name, count] of counts) if (!best || count > best.count) best = { name, count };
  return { name: best.name, alternatives: [...counts.keys()].filter((n) => n !== best.name) };
}

/** 地域コード（都道府県 2 桁 or 国コード）から次の乗り場 ID を払い出す */
export function createIdAllocator(existingIds) {
  const maxByPrefix = new Map();
  for (const id of existingIds) {
    const prefix = id.slice(0, 4);
    const seq = Number(id.slice(4));
    maxByPrefix.set(prefix, Math.max(maxByPrefix.get(prefix) ?? 0, seq));
  }
  return (region) => {
    const prefix = /^\d{2}$/.test(region) ? `JP${region}` : `${region}00`;
    const next = (maxByPrefix.get(prefix) ?? 0) + 1;
    if (next > 999) throw new Error(`${prefix} の連番が 999 を超えた`);
    maxByPrefix.set(prefix, next);
    return `${prefix}${String(next).padStart(3, "0")}`;
  };
}

/** Nominatim の逆ジオコーディング結果 → 地域コード */
export function regionFromAddress(address) {
  if (!address?.country_code) return null;
  const country = address.country_code.toUpperCase();
  if (country !== "JP") return country;
  const iso = address["ISO3166-2-lvl4"];
  const match = /^JP-(\d{2})$/.exec(iso ?? "");
  return match ? match[1] : null;
}

/** 航路の地物ごとの [始点 ID, 終点 ID] から portIds（出現順・重複なし）を作る */
export function buildPortIds(features, endpointIds) {
  const ids = [];
  for (const feature of features) {
    for (const id of endpointIds.get(feature) ?? []) {
      if (id && !ids.includes(id)) ids.push(id);
    }
  }
  return ids;
}

/** 港名どうしが同じ乗り場を指していそうか（「野々島」と「野々島桟橋」など、片方がもう片方を含む） */
export function similarName(a, b) {
  const x = normalizeName(a);
  const y = normalizeName(b);
  return x !== "" && y !== "" && (x === y || x.includes(y) || y.includes(x));
}

/**
 * 港名が航路のどの乗り場とも合わないとき、線から radius 以内にある同名の乗り場を途中の寄港地として足す。
 * 環状の線（始点と終点が同じ桟橋）で中間の港が漏れるのを防ぐ。endpointIds の配列を [始点, …途中, 終点] に書き換える。
 * @returns 足した { feature, name, portId } の一覧
 */
export function addIntermediatePorts(routeFeatures, endpointIds, ports, radius = MATCH_RADIUS_M) {
  const byId = new Map(ports.map((p) => [p.portId, p]));
  const routePorts = () =>
    [...new Set(routeFeatures.flatMap((f) => endpointIds.get(f) ?? []))].map((id) => byId.get(id)).filter(Boolean);
  const added = [];
  for (const feature of routeFeatures) {
    const ids = endpointIds.get(feature);
    if (!ids) continue;
    const g = feature.geometry;
    const vertices = (g.type === "LineString" ? [g.coordinates] : g.coordinates).flat();
    const mids = [];
    for (const name of [feature.properties.portName1, feature.properties.portName2]) {
      if (!name || routePorts().some((p) => similarName(p.name, name))) continue;
      let best = null;
      for (const port of ports) {
        if (normalizeName(port.name) !== normalizeName(name)) continue;
        vertices.forEach((v, index) => {
          const d = distanceMeters(v, port.coord);
          if (d <= radius && (!best || d < best.d)) best = { port, d, index };
        });
      }
      if (best && !mids.some((m) => m.port === best.port)) {
        mids.push(best);
        added.push({ feature, name, portId: best.port.portId, distance: Math.round(best.d) });
      }
    }
    if (mids.length) {
      mids.sort((a, b) => a.index - b.index);
      endpointIds.set(feature, [ids[0], ...mids.map((m) => m.port.portId), ...ids.slice(1)]);
    }
  }
  return added;
}

/** details の既存キー順を保ったまま routeName の後に portIds を入れる */
export function withPortIds(detail, portIds) {
  const result = {};
  let inserted = false;
  for (const [key, value] of Object.entries(detail)) {
    if (key === "portIds") continue;
    result[key] = value;
    if (key === "routeName") {
      result.portIds = portIds;
      inserted = true;
    }
  }
  if (!inserted) result.portIds = portIds;
  return result;
}

/** QGIS の出力と同じく 1 地物 1 行で書く（差分を読みやすくする） */
export function serializePorts(ports) {
  const features = [...ports]
    .sort((a, b) => a.portId.localeCompare(b.portId))
    .map((p) => {
      const properties = { portId: p.portId, name: p.name };
      if (p.placeId) properties.placeId = p.placeId;
      properties.source = p.source;
      if (p.guide) properties.guide = p.guide;
      if (p.info) properties.info = p.info;
      return JSON.stringify({ type: "Feature", properties, geometry: { type: "Point", coordinates: p.coord } });
    });
  return [
    "{",
    '"type": "FeatureCollection",',
    '"name": "ports",',
    '"crs": { "type": "name", "properties": { "name": "urn:ogc:def:crs:OGC:1.3:CRS84" } },',
    '"features": [',
    features.join(",\n"),
    "]",
    "}",
    "",
  ].join("\n");
}

// ---- 実行部 ----

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

async function reverseGeocode(coord, cache) {
  const key = `${coord[0].toFixed(5)},${coord[1].toFixed(5)}`;
  if (key in cache) return cache[key];
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=8&accept-language=ja&lat=${coord[1]}&lon=${coord[0]}`;
  await sleep(1100); // 利用規約：1 秒に 1 件まで
  const response = await fetch(url, { headers: { "User-Agent": "searoute-port-migration/1.0" } });
  const body = response.ok ? await response.json() : null;
  cache[key] = body?.address ?? null;
  return cache[key];
}

async function main() {
  const args = process.argv.slice(2);
  const legacyIndex = args.indexOf("--legacy");
  const legacyPath = path.resolve(
    legacyIndex >= 0 ? args[legacyIndex + 1] : path.join(repoRoot, "../searoute/public/data/portData.geojson"),
  );
  const portsDir = path.join(repoRoot, "ports");
  const portsPath = path.join(portsDir, "ports.geojson");
  if ((await exists(portsPath)) && !args.includes("--force")) {
    throw new Error("ports/ports.geojson が既にある。作り直すなら --force");
  }

  const cachePath = path.join(repoRoot, "tools", "geocode-cache.json");
  const cache = (await exists(cachePath)) ? await readJson(cachePath) : {};

  const ports = convertLegacyPorts(await readJson(legacyPath));
  const layers = [];
  for (const layer of LAYERS) {
    layers.push({ layer, features: (await readJson(path.join(repoRoot, "geojson", `${layer}.geojson`))).features });
  }

  // 1 回目：既存乗り場と照合し、照合できない端点を集める
  const review = [];
  const unmatched = [];
  const reversedLines = [];
  const matched = new Map(); // feature -> [id|null, id|null]
  let matchedCount = 0;
  for (const { layer, features } of layers) {
    for (const feature of features) {
      const ends = getEndpoints(feature.geometry);
      if (!ends) continue;
      const names = [feature.properties.portName1, feature.properties.portName2];
      const results = ends.map((coord, i) => matchEndpoint(coord, names[i], ports));
      if (isReversed(names, results)) {
        names.reverse();
        reversedLines.push(`${layer}/${feature.properties.routeId}（lineId ${feature.properties.lineId ?? "-"}）`);
      }
      const ids = ends.map((coord, i) => {
        const result = results[i];
        if (!result) {
          unmatched.push({ layer, routeId: feature.properties.routeId, name: names[i], coord, feature, index: i });
          return null;
        }
        matchedCount += 1;
        if (result.flags.length > 0) {
          review.push({
            layer,
            routeId: feature.properties.routeId,
            endpoint: names[i],
            portId: result.port.portId,
            portName: result.port.name,
            distance: Math.round(result.distance),
            flags: result.flags.join("、"),
          });
        }
        return result.port.portId;
      });
      matched.set(feature, ids);
    }
  }

  // 2 回目：照合できない端点から draft の乗り場を作る
  const allocate = createIdAllocator(ports.map((p) => p.portId));
  const drafts = [];
  for (const cluster of clusterEndpoints(unmatched)) {
    const { name, alternatives } = pickClusterName(cluster);
    const address = await reverseGeocode(cluster.coord, cache);
    let region = regionFromAddress(address);
    let regionNote = "";
    if (!region) {
      const nearest = [...ports, ...drafts]
        .map((p) => ({ p, d: distanceMeters(cluster.coord, p.coord) }))
        .sort((a, b) => a.d - b.d)[0];
      region = nearest.p.portId.startsWith("JP") ? nearest.p.portId.slice(2, 4) : nearest.p.portId.slice(0, 2);
      regionNote = `逆ジオコーディング不可。最寄り ${nearest.p.portId}（${Math.round(nearest.d / 1000)}km）から推定`;
    }
    const layersOf = [...new Set(cluster.members.map((m) => m.layer))].join(", ");
    const routes = [...new Set(cluster.members.map((m) => m.routeId))].join(", ");
    const draft = { portId: allocate(region), name, source: "draft", coord: cluster.coord };
    draft.report = { alternatives, regionNote, layersOf, routes };
    drafts.push(draft);
    for (const m of cluster.members) matched.get(m.feature)[m.index] = draft.portId;
  }
  await mkdir(path.dirname(cachePath), { recursive: true });
  await writeFile(cachePath, JSON.stringify(cache), "utf8");

  const allPorts = [...ports, ...drafts.map(({ report, ...p }) => p)];

  // details に portIds を書き込む
  const missingDetails = [];
  const intermediates = [];
  let updatedDetails = 0;
  for (const { layer, features } of layers) {
    const byRoute = new Map();
    for (const f of features) {
      const id = f.properties.routeId;
      if (!byRoute.has(id)) byRoute.set(id, []);
      byRoute.get(id).push(f);
    }
    for (const [routeId, routeFeatures] of byRoute) {
      const detailPath = path.join(repoRoot, "details", layer, `${routeId}.json`);
      if (!(await exists(detailPath))) {
        missingDetails.push(`${layer}/${routeId}`);
        continue;
      }
      for (const a of addIntermediatePorts(routeFeatures, matched, allPorts)) {
        intermediates.push(`${layer}/${routeId}（lineId ${a.feature.properties.lineId ?? "-"}）${a.name} → ${a.portId}（線から ${a.distance}m）`);
      }
      const portIds = buildPortIds(routeFeatures, matched);
      const detail = await readJson(detailPath);
      await writeFile(detailPath, `${JSON.stringify(withPortIds(detail, portIds), null, 2)}\n`, "utf8");
      updatedDetails += 1;
    }
  }

  await mkdir(portsDir, { recursive: true });
  await writeFile(portsPath, serializePorts(allPorts), "utf8");

  // 使われていない乗り場
  const used = new Set();
  for (const ids of matched.values()) for (const id of ids) if (id) used.add(id);
  const unused = ports.filter((p) => !used.has(p.portId));

  const lines = [
    "# 港湾データ移行レポート",
    "",
    "`node scripts/migrate-ports.mjs` の出力。確認が終わったら削除してよい。",
    "",
    "## 集計",
    "",
    `- 既存の乗り場：${ports.length} 件（own ${ports.filter((p) => p.source === "own").length} / ksj ${ports.filter((p) => p.source === "ksj").length}）`,
    `- 端点：既存に照合 ${matchedCount} / 照合できず ${unmatched.length}`,
    `- 新しく作った draft の乗り場：${drafts.length} 件`,
    `- 線の向きが港名と逆の地物：${reversedLines.length} 件`,
    `- 途中の寄港地として足した乗り場：${intermediates.length} 件`,
    `- portIds を書き込んだ details：${updatedDetails} 件`,
    `- どの航路からも使われていない既存の乗り場：${unused.length} 件`,
    "",
    "## 照合の要確認",
    "",
    "| レイヤー | routeId | 端点の港名 | 照合先 | 距離(m) | 理由 |",
    "|---|---|---|---|---|---|",
    ...review.map((r) => `| ${r.layer} | ${r.routeId} | ${r.endpoint} | ${r.portId} ${r.portName} | ${r.distance} | ${r.flags} |`),
    "",
    "## 途中の寄港地として足した乗り場",
    "",
    "港名が航路のどの乗り場とも合わず、線から 1km 以内に同名の乗り場があったもの（環状の線など）。",
    "",
    ...intermediates.map((r) => `- ${r}`),
    "",
    "## 線の向きが港名と逆の地物",
    "",
    "始点が `portName2`、終点が `portName1` に当たる線。draft の名前はこれを考慮して付けた。",
    "",
    ...reversedLines.map((r) => `- ${r}`),
    "",
    "## draft の乗り場",
    "",
    "位置は線の端点。待合所へ動かして `own` にする。両端とも既存の乗り場がない線は向きを判定できないため、名前が反対側の港になっていることがある（「別名」欄を参照）。",
    "",
    "| portId | 名前 | 別名 | 航路 | 備考 |",
    "|---|---|---|---|---|",
    ...drafts.map(
      (d) =>
        `| ${d.portId} | ${d.name} | ${d.report.alternatives.join(" / ")} | ${d.report.layersOf}: ${d.report.routes} | ${d.report.regionNote} |`,
    ),
    "",
    "## どの航路からも使われていない既存の乗り場",
    "",
    ...unused.map((p) => `- ${p.portId} ${p.name}（${p.source}）`),
    "",
    "## details がない航路",
    "",
    ...(missingDetails.length ? missingDetails.map((m) => `- ${m}`) : ["- なし"]),
    "",
  ];
  await writeFile(path.join(portsDir, "migration-report.md"), lines.join("\n"), "utf8");

  console.log(lines.slice(4, 12).join("\n"));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
