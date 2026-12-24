import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { buildPublicDetails, publicDetail } from "./build-public-details.mjs";

test("publicDetail: 紹介文とメモだけを除き、元のデータは変えない", () => {
  const detail = { routeName: "A～B", description: "長い紹介文", memo: "確認方法", lastChecked: "2026-12-11", portIds: ["JP01001"] };
  assert.deepEqual(publicDetail(detail), { routeName: "A～B", lastChecked: "2026-12-11", portIds: ["JP01001"] });
  assert.equal(detail.memo, "確認方法");
});

test("buildPublicDetails: フォルダーごとに同じ名前で書き出し、前回の残りは消す", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "public-details-"));
  const [src, out] = [path.join(dir, "details"), path.join(dir, "public-details")];
  await mkdir(path.join(src, "seaRoute"), { recursive: true });
  await mkdir(path.join(out, "seaRoute"), { recursive: true });
  await writeFile(path.join(src, "seaRoute", "1.json"), JSON.stringify({ routeName: "A～B", memo: "x" }));
  await writeFile(path.join(out, "seaRoute", "old.json"), "{}");
  assert.equal(await buildPublicDetails(src, out), 1);
  assert.deepEqual(await readdir(path.join(out, "seaRoute")), ["1.json"]);
  assert.deepEqual(JSON.parse(await readFile(path.join(out, "seaRoute", "1.json"), "utf8")), { routeName: "A～B" });
});

test("buildPublicDetails: seaRoute_overseas の韓国だけを seaRoute_KR にも書く", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "public-details-"));
  const [src, out] = [path.join(dir, "details"), path.join(dir, "public-details")];
  await mkdir(path.join(src, "seaRoute_overseas"), { recursive: true });
  for (const id of ["KR010101", "TW010101"]) await writeFile(path.join(src, "seaRoute_overseas", `${id}.json`), JSON.stringify({ routeName: id, memo: "x" }));
  await buildPublicDetails(src, out);
  assert.deepEqual((await readdir(path.join(out, "seaRoute_overseas"))).sort(), ["KR010101.json", "TW010101.json"]);
  assert.deepEqual(await readdir(path.join(out, "seaRoute_KR")), ["KR010101.json"]);
  assert.deepEqual(JSON.parse(await readFile(path.join(out, "seaRoute_KR", "KR010101.json"), "utf8")), { routeName: "KR010101" });
});
