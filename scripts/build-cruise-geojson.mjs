// details/seaRoute_cruise/*.json から観光周遊船の点（geojson/seaRoute_cruise.geojson）を作る。
// 点の座標は乗り場マスター（ports/ports.geojson）の portId から取る。portId のない details（乗り場が未登録）は点にせず一覧に出す。
// 使い方: node scripts/build-cruise-geojson.mjs [--check]（--check は書き込まずに検証だけ）
import { readdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DETAILS_DIR = "details/seaRoute_cruise";
const OUT = "geojson/seaRoute_cruise.geojson";

const { validateCruise, cruiseFeature, toGeojsonText } = createRequire(import.meta.url)("../editor/cruise-core.js");

async function main() {
  const checkOnly = process.argv.includes("--check");
  const ports = JSON.parse(await readFile(path.join(repoRoot, "ports/ports.geojson"), "utf8"));
  const portsById = new Map(ports.features.map((f) => [f.properties.portId, f]));
  const coordOf = (id) => portsById.get(id)?.geometry.coordinates;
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
    const feature = cruiseFeature(cruiseId, d, coordOf);
    if (feature) features.push(feature);
    else if (d.status !== "closed") unplaced.push(`${cruiseId} ${d.businessName} ${d.cruiseName}（${d.port?.name ?? d.portId}）`);
  }

  console.log(`details ${files.length} 件 / 点 ${features.length} 件 / 乗り場未登録 ${unplaced.length} 件 / 問題 ${errorCount} 件`);
  if (unplaced.length && process.argv.includes("--list")) for (const line of unplaced) console.log(`  未登録: ${line}`);
  if (!checkOnly) await writeFile(path.join(repoRoot, OUT), toGeojsonText(features));
  if (errorCount) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
