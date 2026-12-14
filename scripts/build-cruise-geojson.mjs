// details/seaRoute_cruise/*.json から観光周遊船の点（geojson/seaRoute_cruise.geojson）を作る。
// 点の座標は乗り場マスター（ports/ports.geojson）の portId から取る。portId のない details（乗り場が未登録）は点にせず一覧に出す。
// 使い方: node scripts/build-cruise-geojson.mjs [--check]（--check は書き込まずに検証だけ）
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DETAILS_DIR = "details/seaRoute_cruise";
const OUT = "geojson/seaRoute_cruise.geojson";

const KEY_ORDER = [
  "businessName", "cruiseName", "portId", "port", "water", "url", "season", "courses",
  "shipName", "info", "wikipedia", "color", "status", "closedDate", "lastChecked",
];
const COURSE_KEYS = ["name", "durationInfo", "fare", "spots", "season"];
const WATER = new Set(["sea", "lake", "river"]);
// CR + 乗り場 ID と同じ地域コード（国内 JP + 都道府県 2 桁、海外 国コード + 00）+ 連番 3 桁。例 CRJP04001、CRKR00001
const CRUISE_ID = /^CR(JP(0[1-9]|[1-3]\d|4[0-7])|(?!JP)[A-Z]{2}00)\d{3}$/;

/** details 1 件の問題点を文字列の配列で返す */
export function validateCruise(cruiseId, d, portIds) {
  const errors = [];
  if (!CRUISE_ID.test(cruiseId)) errors.push("cruiseId の形式（CR + 地域コード + 連番 3 桁）");
  for (const key of Object.keys(d)) if (!KEY_ORDER.includes(key)) errors.push(`未知の項目 ${key}`);
  for (const key of ["businessName", "cruiseName", "water", "url", "lastChecked"]) {
    if (typeof d[key] !== "string" || d[key] === "") errors.push(`${key} が空`);
  }
  if (d.water && !WATER.has(d.water)) errors.push(`water が不正 ${d.water}`);
  if (d.portId && d.port) errors.push("portId と port の両方がある");
  if (!d.portId && !d.port) errors.push("portId も port もない");
  if (d.portId && !portIds.has(d.portId)) errors.push(`portId ${d.portId} が乗り場マスターにない`);
  if (d.port && (typeof d.port.name !== "string" || !d.port.name)) errors.push("port.name が空");
  if (!Array.isArray(d.courses) || d.courses.length === 0) errors.push("courses が空");
  else d.courses.forEach((c, i) => {
    if (typeof c.name !== "string" || !c.name) errors.push(`courses[${i}].name が空`);
    for (const key of Object.keys(c)) if (!COURSE_KEYS.includes(key)) errors.push(`courses[${i}] に未知の項目 ${key}`);
    if (c.spots && (!Array.isArray(c.spots) || c.spots.length === 0)) errors.push(`courses[${i}].spots が空`);
  });
  if (d.lastChecked && !/^\d{4}-\d{2}-\d{2}$/.test(d.lastChecked)) errors.push("lastChecked の形式");
  return errors;
}

// 点に持たせる詳細（ピンを押したときに details を読みに行かずにドロワーを出すため）。入れ子はベクタータイルに入らないので JSON 文字列にする
const FEATURE_TEXT_KEYS = ["water", "url", "season", "shipName", "info"];
const FEATURE_JSON_KEYS = ["courses", "wikipedia"];

/** 点の地物を作る。乗り場が未登録・廃止なら null */
export function cruiseFeature(cruiseId, d, portsById) {
  if (d.status === "closed" || !d.portId) return null;
  const port = portsById.get(d.portId);
  if (!port) return null;
  const properties = { cruiseId, businessName: d.businessName, cruiseName: d.cruiseName, portId: d.portId };
  for (const key of FEATURE_TEXT_KEYS) if (d[key]) properties[key] = d[key];
  for (const key of FEATURE_JSON_KEYS) if (d[key]?.length) properties[key] = JSON.stringify(d[key]);
  if (d.color) properties.color = d.color;
  return { type: "Feature", properties, geometry: { type: "Point", coordinates: port.geometry.coordinates } };
}

export function toGeojsonText(features) {
  const lines = features.map((f) => JSON.stringify(f));
  return [
    "{",
    '"type": "FeatureCollection",',
    '"name": "seaRoute_cruise",',
    '"crs": { "type": "name", "properties": { "name": "urn:ogc:def:crs:OGC:1.3:CRS84" } },',
    '"features": [',
    lines.join(",\n"),
    "]",
    "}",
    "",
  ].join("\n");
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const ports = JSON.parse(await readFile(path.join(repoRoot, "ports/ports.geojson"), "utf8"));
  const portsById = new Map(ports.features.map((f) => [f.properties.portId, f]));
  const files = (await readdir(path.join(repoRoot, DETAILS_DIR))).filter((f) => f.endsWith(".json")).sort();

  const features = [];
  const unplaced = [];
  let errorCount = 0;
  for (const file of files) {
    const cruiseId = file.replace(/\.json$/, "");
    const d = JSON.parse(await readFile(path.join(repoRoot, DETAILS_DIR, file), "utf8"));
    const errors = validateCruise(cruiseId, d, portsById);
    if (errors.length) {
      errorCount += errors.length;
      console.error(`${cruiseId}: ${errors.join(" / ")}`);
    }
    const feature = cruiseFeature(cruiseId, d, portsById);
    if (feature) features.push(feature);
    else if (d.status !== "closed") unplaced.push(`${cruiseId} ${d.businessName} ${d.cruiseName}（${d.port?.name ?? d.portId}）`);
  }

  console.log(`details ${files.length} 件 / 点 ${features.length} 件 / 乗り場未登録 ${unplaced.length} 件 / 問題 ${errorCount} 件`);
  if (unplaced.length && process.argv.includes("--list")) for (const line of unplaced) console.log(`  未登録: ${line}`);
  if (!checkOnly) await writeFile(path.join(repoRoot, OUT), toGeojsonText(features));
  if (errorCount) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
