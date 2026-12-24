// tippecanoe に渡す航路の線と点（港・観光周遊船）の GeoJSON を tiles/ に作る（git には入れない）。
// 地図に描くのに要る項目だけにして、ズームごとに中身を変える。詳しい情報はサイトがタップ時に JSON で読む。
// 使い方: node scripts/build-tile-geojson.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { LEGACY_KR_LAYER, legacyKrFeatures, OVERSEAS_LAYER } from "./legacy-kr.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = "tiles";

const ROUTE_LAYERS = ["seaRoute", "seaRoute_limited", "seaRoute_international", OVERSEAS_LAYER];
/** 航路名を出し始めるズーム（サイトの text-field と同じ。事業者名はズーム 4 から出すので広域でも残す） */
const ROUTE_NAME_MIN_ZOOM = 6;

/** 点を出し始めるズーム（サイトのレイヤーの minzoom と同じ） */
const POINT_MIN_ZOOM = 7;
/** 名前を出し始めるズーム（サイトの text-field と同じ） */
const NAME_MIN_ZOOM = 8;

/** 航路の線。航路名の出ない広域では、航路名と区間の港名を除く（タップ時の名前は詳細 JSON から出す） */
export function buildRouteTiles(routeGeojson) {
  return routeGeojson.features.flatMap(({ properties, geometry }) => {
    const { routeName, portName1, portName2, ...wide } = properties;
    return [
      { type: "Feature", tippecanoe: { maxzoom: ROUTE_NAME_MIN_ZOOM - 1 }, properties: wide, geometry },
      { type: "Feature", tippecanoe: { minzoom: ROUTE_NAME_MIN_ZOOM }, properties, geometry },
    ];
  });
}

function point(tippecanoe, properties, coordinates) {
  return { type: "Feature", tippecanoe, properties, geometry: { type: "Point", coordinates } };
}

function validPorts(portsGeojson) {
  return portsGeojson.features.filter(({ properties, geometry }) => properties?.portId && properties.name && Array.isArray(geometry?.coordinates));
}

/** 港。名前の出ないズームでは ID だけにする */
export function buildPortTiles(portsGeojson) {
  return validPorts(portsGeojson).flatMap(({ properties: { portId, name }, geometry: { coordinates } }) => [
    point({ minzoom: POINT_MIN_ZOOM, maxzoom: NAME_MIN_ZOOM - 1 }, { portId }, coordinates),
    point({ minzoom: NAME_MIN_ZOOM }, { portId, portName: name }, coordinates),
  ]);
}

/** 観光周遊船。同じ乗り場の周遊船は 1 点にまとめる（座標が同じで、重なると 1 件しか押せないため） */
export function buildCruiseTiles(cruiseGeojson, portsGeojson) {
  const portsById = new Map(validPorts(portsGeojson).map((port) => [port.properties.portId, port]));
  const idsByPort = new Map();
  for (const { properties: { cruiseId, portId } } of cruiseGeojson.features) {
    if (!portsById.has(portId)) throw new Error(`${cruiseId}: 乗り場 ${portId} が ports/ports.geojson にありません`);
    if (!idsByPort.has(portId)) idsByPort.set(portId, []);
    idsByPort.get(portId).push(cruiseId);
  }
  return [...idsByPort.keys()].sort().map((portId) => {
    const { properties, geometry } = portsById.get(portId);
    return point({ minzoom: POINT_MIN_ZOOM }, { portId, portName: properties.name, cruiseIds: idsByPort.get(portId).sort().join(",") }, geometry.coordinates);
  });
}

async function readJson(file) {
  return JSON.parse(await readFile(path.join(repoRoot, file), "utf8"));
}

async function writeTiles(name, features) {
  await writeFile(path.join(repoRoot, OUT_DIR, `${name}.geojson`), JSON.stringify({ type: "FeatureCollection", name, features }));
  console.log(`[tiles] ${OUT_DIR}/${name}.geojson (features=${features.length})`);
}

async function main() {
  const ports = await readJson("ports/ports.geojson");
  const cruises = await readJson("geojson/seaRoute_cruise.geojson");
  await mkdir(path.join(repoRoot, OUT_DIR), { recursive: true });
  for (const layer of ROUTE_LAYERS) {
    const features = buildRouteTiles(await readJson(`geojson/${layer}.geojson`));
    await writeTiles(layer, features);
    if (layer === OVERSEAS_LAYER) await writeTiles(LEGACY_KR_LAYER, legacyKrFeatures(features));
  }
  await writeTiles("port", buildPortTiles(ports));
  await writeTiles("seaRoute_cruise", buildCruiseTiles(cruises, ports));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
