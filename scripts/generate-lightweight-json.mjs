import { readdir, readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LEGACY_KR_LAYER, legacyKrFeatures, OVERSEAS_LAYER, publicLayerName } from "./legacy-kr.mjs";
import { buildOverseasCountries } from "./overseas-countries.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..");

// 詳細ページ用の集約 JSON に含めるレイヤー（seaRoute_limited は含めない）
const ROUTE_PAGE_LAYERS = ["seaRoute", "seaRoute_international", OVERSEAS_LAYER];
const ROUTE_PAGES_OUTPUT = "lightweight/routePages.json";
const PORTS_GEOJSON = "ports/ports.geojson";
const PORT_DATA_OUTPUT = "lightweight/portData.geojson";
const PLACES_JSON = "ports/places.json";
const PORT_PAGES_OUTPUT = "lightweight/portPages.json";
const COUNTRY_SHAPE_JSON = "scripts/country-shape.json";
const OVERSEAS_COUNTRIES_OUTPUT = "lightweight/overseasCountries.json";
// 線の端からこの距離（m）以内の乗り場だけを、発着港の並び順に使う（海の途中で終わる支線の端を除くため）
const ENDPOINT_MATCH_METERS = 1500;

const DATASETS = [
  {
    layer: "seaRoute",
    geojson: "geojson/seaRoute.geojson",
    detailsDir: "details/seaRoute",
    output: "lightweight/seaRoute.json",
  },
  {
    layer: "seaRoute_limited",
    geojson: "geojson/seaRoute_limited.geojson",
    detailsDir: "details/seaRoute_limited",
    output: null, // 港データの発着航路にだけ使う（一覧には出さない）
  },
  {
    layer: "seaRoute_international",
    geojson: "geojson/seaRoute_international.geojson",
    detailsDir: "details/seaRoute_international",
    output: "lightweight/seaRoute_international.json",
  },
  {
    layer: OVERSEAS_LAYER,
    geojson: "geojson/seaRoute_overseas.geojson",
    detailsDir: "details/seaRoute_overseas",
    output: "lightweight/seaRoute_overseas.json",
  },
];

async function readJson(jsonPath) {
  const raw = await readFile(jsonPath, "utf8");
  return JSON.parse(raw);
}

async function loadDetailsMap(detailsDirPath) {
  const detailsMap = new Map();
  const entries = await readdir(detailsDirPath, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".json")) {
      continue;
    }

    const routeId = path.parse(entry.name).name;
    const detailPath = path.join(detailsDirPath, entry.name);
    const detail = await readJson(detailPath);
    detailsMap.set(routeId, detail);
  }

  return detailsMap;
}

function buildLightweightRecords(features, detailsMap) {
  const routeIdSet = new Set();
  const routeIdValueMap = new Map();
  let missingDetailsCount = 0;
  let skippedFeaturesCount = 0;

  for (const feature of features) {
    const properties = feature?.properties ?? {};
    const routeId = properties.routeId;
    if (routeId === undefined || routeId === null) {
      skippedFeaturesCount += 1;
      continue;
    }

    const routeIdKey = String(routeId);
    routeIdSet.add(routeIdKey);
    if (!routeIdValueMap.has(routeIdKey)) {
      routeIdValueMap.set(routeIdKey, routeId);
    }
  }

  const records = Array.from(routeIdSet)
    .map((routeIdKey) => {
      const detail = detailsMap.has(routeIdKey) ? detailsMap.get(routeIdKey) : null;

      if (detail === null) {
        missingDetailsCount += 1;
      }

      const businessName = detail?.businessName;
      const routeName = detail?.routeName;
      const info = detail?.info;
      const shipName = detail?.shipName;
      // 運航状況（season: 季節運航 / suspend: 運休）。一覧画面の色分けに使う。url は容量を増やすので入れない
      const note = detail?.note;

      return {
        routeId: routeIdValueMap.get(routeIdKey),
        ...(businessName ? { businessName } : {}),
        ...(routeName ? { routeName } : {}),
        ...(info ? { info } : {}),
        ...(shipName ? { shipName } : {}),
        ...(note ? { note } : {}),
      };
    })
    .sort((a, b) => {
      const aNumber = Number(a.routeId);
      const bNumber = Number(b.routeId);

      if (Number.isFinite(aNumber) && Number.isFinite(bNumber)) {
        return aNumber - bNumber;
      }

      return String(a.routeId).localeCompare(String(b.routeId));
    });

  return { records, missingDetailsCount, skippedFeaturesCount };
}

function round5(value) {
  return Math.round(value * 1e5) / 1e5;
}

function compareRouteId(a, b) {
  const aNumber = Number(a);
  const bNumber = Number(b);
  if (Number.isFinite(aNumber) && Number.isFinite(bNumber)) {
    return aNumber - bNumber;
  }
  return String(a).localeCompare(String(b));
}

// フィーチャーの始点（最初の線の最初の座標）と終点（最後の線の最後の座標）
function getEndpoints(geometry) {
  let lines = [];
  if (geometry?.type === "LineString") {
    lines = [geometry.coordinates];
  } else if (geometry?.type === "MultiLineString") {
    lines = geometry.coordinates;
  }
  lines = (lines ?? []).filter((line) => Array.isArray(line) && line.length > 0);
  if (lines.length === 0) {
    return { start: null, end: null };
  }
  const firstLine = lines[0];
  const lastLine = lines[lines.length - 1];
  return { start: firstLine[0], end: lastLine[lastLine.length - 1] };
}

// 発着港を出現順・港名で重複なしに取り出す（座標は最初に出た位置を小数第5位に丸める）
export function extractPorts(features) {
  const ports = [];
  const seen = new Set();
  const add = (name, coord) => {
    if (!name || seen.has(name) || !Array.isArray(coord)) {
      return;
    }
    seen.add(name);
    ports.push({ name, lon: round5(coord[0]), lat: round5(coord[1]) });
  };

  for (const feature of features ?? []) {
    const properties = feature?.properties ?? {};
    const { start, end } = getEndpoints(feature?.geometry);
    add(properties.portName1, start);
    add(properties.portName2, end);
  }
  return ports;
}

// ports.geojson から portId → { portId, name, placeId, coord } を作る
export function parsePortMaster(geojson) {
  const map = new Map();
  for (const feature of geojson?.features ?? []) {
    const { portId, name, placeId } = feature?.properties ?? {};
    const coord = feature?.geometry?.coordinates;
    if (portId && name && Array.isArray(coord)) {
      map.set(portId, { portId, name, placeId, coord });
    }
  }
  return map;
}

/**
 * サイトの港マーカーと港ドロワー用。ports.geojson の乗り場ごとに
 * portId・portName・座標・placeId・guide と、発着する航路（routeId・layer・routeName・行き先の placeId）を載せる
 * - 航路は全レイヤー（期間限定を含む）で、details の portIds がある・closed でない航路
 * - places：自分と行き先で参照される地名（placeId → name・港ページの有無）
 */
export function buildPortData(geojson, { datasets = [], places = [], pagePlaceIds = new Set() } = {}) {
  const placeIdByPort = new Map();
  for (const feature of geojson?.features ?? []) {
    const { portId, placeId } = feature?.properties ?? {};
    if (portId) placeIdByPort.set(portId, placeId);
  }

  const routesByPort = new Map();
  for (const { layer, features, detailsMap } of datasets) {
    const routeIds = new Set(features.map((f) => f?.properties?.routeId).filter((id) => id !== undefined && id !== null).map(String));
    for (const routeId of [...routeIds].sort(compareRouteId)) {
      const detail = detailsMap?.get(routeId) ?? {};
      if (detail.status === "closed") continue;
      const portIds = [...new Set(detail.portIds ?? [])];
      for (const portId of portIds) {
        const own = placeIdByPort.get(portId);
        const dests = [...new Set(portIds.map((id) => placeIdByPort.get(id)).filter((id) => id && id !== own))];
        if (!routesByPort.has(portId)) routesByPort.set(portId, []);
        routesByPort.get(portId).push({ routeId, layer, ...(detail.routeName ? { routeName: detail.routeName } : {}), dests });
      }
    }
  }

  const placeById = new Map(places.map((place) => [place.placeId, place]));
  const usedPlaceIds = new Set();
  const features = [];
  for (const feature of geojson?.features ?? []) {
    const { portId, name, placeId, guide } = feature?.properties ?? {};
    const coord = feature?.geometry?.coordinates;
    if (!portId || !name || !Array.isArray(coord)) continue;
    const routes = routesByPort.get(portId);
    if (placeId) usedPlaceIds.add(placeId);
    routes?.forEach((route) => route.dests.forEach((id) => usedPlaceIds.add(id)));
    features.push({
      type: "Feature",
      properties: {
        portId,
        portName: name,
        ...(placeId ? { placeId } : {}),
        ...(guide ? { guide } : {}),
        ...(routes ? { routes } : {}),
      },
      geometry: { type: "Point", coordinates: [round6(coord[0]), round6(coord[1])] },
    });
  }

  const placeMap = {};
  for (const placeId of usedPlaceIds) {
    const place = placeById.get(placeId);
    if (!place) continue;
    placeMap[placeId] = { name: place.name, ...(pagePlaceIds.has(placeId) ? { hasPage: true } : {}) };
  }
  return { type: "FeatureCollection", name: "portData", places: placeMap, features };
}

function round6(value) {
  return Math.round(value * 1e6) / 1e6;
}

function distanceMeters([lon1, lat1], [lon2, lat2]) {
  const x = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  const y = lat2 - lat1;
  return Math.hypot(x, y) * 111_320;
}

// 詳細 JSON の portIds から発着港を作る。名前と位置は乗り場マスタから取り、
// 並びは線の端に近い乗り場の出現順。端に出てこない乗り場（出帆港が日によって変わる島の別の港など）は、
// 同じ地名の乗り場の直後に、なければ後ろに portIds の順で入れる。
// portIds がない、またはマスタにない ID があるときは null（呼び出し側で線の portName から作る）
export function portsFromMaster(features, portIds, portById) {
  if (!Array.isArray(portIds) || portIds.length === 0) {
    return null;
  }
  const routePorts = portIds.map((id) => portById.get(id));
  if (routePorts.some((p) => !p)) {
    return null;
  }
  const ordered = [];
  const add = (p) => {
    if (!ordered.includes(p)) {
      ordered.push(p);
    }
  };
  for (const feature of features ?? []) {
    const { start, end } = getEndpoints(feature?.geometry);
    for (const coord of [start, end]) {
      if (!Array.isArray(coord)) {
        continue;
      }
      let best = null;
      let bestDistance = Infinity;
      for (const p of routePorts) {
        const d = distanceMeters(coord, p.coord);
        if (d < bestDistance) {
          best = p;
          bestDistance = d;
        }
      }
      if (best && bestDistance <= ENDPOINT_MATCH_METERS) {
        add(best);
      }
    }
  }
  for (const p of routePorts) {
    if (ordered.includes(p)) {
      continue;
    }
    const sameIndex = p.placeId ? ordered.findLastIndex((q) => q.placeId === p.placeId) : -1;
    ordered.splice(sameIndex >= 0 ? sameIndex + 1 : ordered.length, 0, p);
  }
  return ordered.map((p) => ({ name: p.name, lon: round5(p.coord[0]), lat: round5(p.coord[1]) }));
}

const DETAIL_KEYS = [
  "businessName",
  "routeName",
  "url",
  "info",
  "freq",
  "freqInfo",
  "car",
  "bike",
  "bicycle",
  "shipName",
  "durationInfo",
  "description",
  "wikipedia",
  "note",
  "bbox",
  "lastChecked",
];

export function buildRoutePageRecords(datasets, portById = new Map()) {
  const records = [];
  const layerByRouteId = new Map();

  for (const { layer, features, detailsMap } of datasets) {
    const featuresByRouteId = new Map();
    for (const feature of features) {
      const routeId = feature?.properties?.routeId;
      if (routeId === undefined || routeId === null) {
        continue;
      }
      const key = String(routeId);
      if (!featuresByRouteId.has(key)) {
        featuresByRouteId.set(key, []);
      }
      featuresByRouteId.get(key).push(feature);
    }

    for (const [routeId, routeFeatures] of featuresByRouteId) {
      if (layerByRouteId.has(routeId)) {
        throw new Error(
          `routeId ${routeId} が重複しています（${layerByRouteId.get(routeId)} と ${layer}）`
        );
      }
      layerByRouteId.set(routeId, layer);

      const detail = detailsMap?.get(routeId) ?? {};
      const picked = {};
      for (const key of DETAIL_KEYS) {
        const value = detail[key];
        const isEmptyArray = Array.isArray(value) && value.length === 0;
        if (value !== undefined && value !== null && value !== "" && !isEmptyArray) {
          picked[key] = value;
        }
      }
      const ports = portsFromMaster(routeFeatures, detail.portIds, portById) ?? extractPorts(routeFeatures);
      const color = routeFeatures.find((feature) => feature.properties?.color)?.properties.color;
      records.push({ routeId, layer, ...picked, ...(color ? { color } : {}), ports });
    }
  }

  return records.sort((a, b) => compareRouteId(a.routeId, b.routeId));
}

/**
 * 港ページ（地名単位）のデータ。サイトは航路名などを routePages.json から routeId で引く
 * - 航路は航路詳細ページのあるレイヤーで、details の portIds がある航路だけ（線のない航路は数えない）
 * - ページを作るのは、発着する航路が 2 本以上の地名と、places.json で page: true（港一覧に載せる）の地名
 * - places：航路のある地名すべて（「行ける場所」のリンク先を決めるため）。pages：ページを作る地名の中身
 */
export function buildPortPages(datasets, portsGeojson, places) {
  const portById = new Map();
  for (const feature of portsGeojson?.features ?? []) {
    const { portId, name, placeId, guide } = feature?.properties ?? {};
    const coord = feature?.geometry?.coordinates;
    if (portId && name && placeId && Array.isArray(coord)) {
      portById.set(portId, { portId, name, placeId, guide, lon: round6(coord[0]), lat: round6(coord[1]) });
    }
  }

  // 地名 → 発着する航路（routeId → その地名の乗り場 ID）
  const routesByPlace = new Map();
  const routes = [];
  for (const { layer, features, detailsMap } of datasets) {
    const routeIds = new Set(features.map((f) => f?.properties?.routeId).filter((id) => id !== undefined && id !== null).map(String));
    for (const routeId of [...routeIds].sort(compareRouteId)) {
      const detail = detailsMap?.get(routeId) ?? {};
      if (detail.status === "closed") continue;
      const piers = [...new Set(detail.portIds ?? [])].map((id) => portById.get(id)).filter(Boolean);
      if (piers.length === 0) continue;
      routes.push({ routeId, layer, piers });
      for (const pier of piers) {
        if (!routesByPlace.has(pier.placeId)) routesByPlace.set(pier.placeId, new Map());
        const byRoute = routesByPlace.get(pier.placeId);
        if (!byRoute.has(routeId)) byRoute.set(routeId, []);
        byRoute.get(routeId).push(pier.portId);
      }
    }
  }

  const routeById = new Map(routes.map((route) => [route.routeId, route]));
  const placeList = [];
  const pages = [];
  for (const place of places) {
    const byRoute = routesByPlace.get(place.placeId);
    if (!byRoute) continue;
    const featured = place.page === true;
    const hasPage = featured || byRoute.size >= 2;
    placeList.push({
      placeId: place.placeId,
      name: place.name,
      kind: place.kind,
      region: place.region,
      ...(featured ? { featured: true } : {}),
      hasPage,
      routeIds: [...byRoute.keys()],
    });
    if (!hasPage) continue;

    const pageRoutes = [...byRoute].map(([routeId, portIds]) => {
      const route = routeById.get(routeId);
      const dests = [...new Set(route.piers.map((pier) => pier.placeId).filter((id) => id !== place.placeId))];
      return { routeId, layer: route.layer, portIds, dests };
    });
    const destPortIds = new Set(pageRoutes.flatMap(({ routeId }) => routeById.get(routeId).piers)
      .filter((pier) => pier.placeId !== place.placeId).map((pier) => pier.portId));
    const toPort = ({ portId, name, lon, lat, guide }) => ({ portId, name, lon, lat, ...(guide ? { guide } : {}) });
    pages.push({
      placeId: place.placeId,
      ports: [...portById.values()].filter((pier) => pier.placeId === place.placeId && pageRoutes.some((r) => r.portIds.includes(pier.portId))).map(toPort),
      routes: pageRoutes,
      destPorts: [...destPortIds].map((id) => toPort(portById.get(id))),
    });
  }
  return { places: placeList, pages };
}

async function generateDataset(dataset) {
  const geojsonPath = path.join(repoRoot, dataset.geojson);
  const detailsDirPath = path.join(repoRoot, dataset.detailsDir);
  const geojson = await readJson(geojsonPath);
  const features = Array.isArray(geojson.features) ? geojson.features : [];
  const detailsMap = await loadDetailsMap(detailsDirPath);
  const loaded = { layer: dataset.layer, features, detailsMap };
  if (dataset.output) await writeRouteList(dataset.layer, dataset.output, features, detailsMap);
  if (dataset.layer === OVERSEAS_LAYER) {
    await writeRouteList(LEGACY_KR_LAYER, `lightweight/${LEGACY_KR_LAYER}.json`, legacyKrFeatures(features), detailsMap);
    await generateOverseasCountries(features);
  }
  return loaded;
}

// 地図の移動ボタンで選べる国と、選んだときに映す範囲を書く
async function generateOverseasCountries(features) {
  const records = buildOverseasCountries(features, await readJson(path.join(repoRoot, COUNTRY_SHAPE_JSON)));
  const outputPath = path.join(repoRoot, OVERSEAS_COUNTRIES_OUTPUT);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify({ records })}\n`, "utf8");
  console.log(`[overseasCountries] generated ${OVERSEAS_COUNTRIES_OUTPUT} (records=${records.length})`);
}

// 一覧と検索に使う軽量 JSON を書く
async function writeRouteList(layer, outputFile, features, detailsMap) {
  const outputPath = path.join(repoRoot, outputFile);
  const { records, missingDetailsCount, skippedFeaturesCount } = buildLightweightRecords(features, detailsMap);

  const output = {
    layer,
    generatedAt: new Date().toISOString(),
    totalRecords: records.length,
    totalFeatures: features.length,
    missingDetailsCount,
    skippedFeaturesCount,
    records,
  };

  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, "utf8");

  console.log(
    `[${layer}] generated ${outputFile} (records=${records.length}, features=${features.length}, missingDetails=${missingDetailsCount})`
  );
}

async function generatePortData(loadedDatasets, portsGeojson, places, pagePlaceIds) {
  const output = buildPortData(portsGeojson, { datasets: loadedDatasets, places, pagePlaceIds });
  const outputPath = path.join(repoRoot, PORT_DATA_OUTPUT);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(output)}\n`, "utf8");
  console.log(`[portData] generated ${PORT_DATA_OUTPUT} (features=${output.features.length})`);
}

async function generateRoutePages(targets, portsGeojson) {
  const portById = parsePortMaster(portsGeojson);
  const records = buildRoutePageRecords(targets, portById);
  const output = {
    generatedAt: new Date().toISOString(),
    totalRecords: records.length,
    records,
  };
  const outputPath = path.join(repoRoot, ROUTE_PAGES_OUTPUT);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(output)}
`, "utf8");
  console.log(`[routePages] generated ${ROUTE_PAGES_OUTPUT} (records=${records.length})`);
}

async function generatePortPages(targets, portsGeojson) {
  const places = await readJson(path.join(repoRoot, PLACES_JSON));
  const { places: placeList, pages } = buildPortPages(targets, portsGeojson, places);
  const output = { generatedAt: new Date().toISOString(), places: placeList, pages };
  const outputPath = path.join(repoRoot, PORT_PAGES_OUTPUT);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, `${JSON.stringify(output)}
`, "utf8");
  console.log(`[portPages] generated ${PORT_PAGES_OUTPUT} (places=${placeList.length}, pages=${pages.length})`);
  return { places, pagePlaceIds: new Set(placeList.filter((place) => place.hasPage).map((place) => place.placeId)) };
}

async function main() {
  const loaded = [];
  for (const dataset of DATASETS) {
    loaded.push(await generateDataset(dataset));
  }
  const portsGeojson = await readJson(path.join(repoRoot, PORTS_GEOJSON));
  const publicDatasets = loaded.map((dataset) => ({ ...dataset, layer: publicLayerName(dataset.layer) }));
  const pageDatasets = publicDatasets.filter((_, index) => ROUTE_PAGE_LAYERS.includes(loaded[index].layer));
  await generateRoutePages(pageDatasets, portsGeojson);
  const { places, pagePlaceIds } = await generatePortPages(pageDatasets, portsGeojson);
  await generatePortData(publicDatasets, portsGeojson, places, pagePlaceIds);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
