// 配信する詳細 JSON を public-details/ に作る（git には入れない）。
// 地図のドロワーで使わない項目を除く。紹介文は航路の個別ページ用で、lightweight/routePages.json に入る。
// 使い方: node scripts/build-public-details.mjs
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isKoreanRouteId, LEGACY_KR_LAYER, OVERSEAS_LAYER } from "./legacy-kr.mjs";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function publicDetail({ description, memo, ...rest }) {
  return rest;
}

/** 書き出した元の件数を返す（前のレイヤー名でも書く韓国の分は数えない） */
export async function buildPublicDetails(srcDir, outDir) {
  await rm(outDir, { recursive: true, force: true });
  let count = 0;
  for (const folder of (await readdir(srcDir, { withFileTypes: true })).filter((entry) => entry.isDirectory())) {
    await mkdir(path.join(outDir, folder.name), { recursive: true });
    const files = (await readdir(path.join(srcDir, folder.name))).filter((file) => file.endsWith(".json"));
    const legacyDir = folder.name === OVERSEAS_LAYER ? path.join(outDir, LEGACY_KR_LAYER) : null;
    if (legacyDir) await mkdir(legacyDir, { recursive: true });
    await Promise.all(files.map(async (file) => {
      const detail = JSON.parse(await readFile(path.join(srcDir, folder.name, file), "utf8"));
      const json = JSON.stringify(publicDetail(detail));
      await writeFile(path.join(outDir, folder.name, file), json);
      if (legacyDir && isKoreanRouteId(file)) await writeFile(path.join(legacyDir, file), json);
    }));
    count += files.length;
  }
  return count;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const count = await buildPublicDetails(path.join(repoRoot, "details"), path.join(repoRoot, "public-details"));
  if (count === 0) throw new Error("details/ に JSON がありません");
  console.log(`[details] public-details/ (files=${count})`);
}
