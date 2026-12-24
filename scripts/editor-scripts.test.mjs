import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "editor");
const ORDER = ["core.js", "cruise-core.js", "state.js", "io.js", "map.js", "list.js", "panel.js", "wiki-field.js", "route-form.js", "cruise-form.js", "place.js", "claude-review.js", "line-edit.js", "main.js"];
// script を足すときは、この配列も直す

function localScripts() {
  const html = fs.readFileSync(path.join(dir, "index.html"), "utf8");
  return [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]).filter((s) => !/^https?:/.test(s));
}

test("index.html: 読む script がすべてあり、構文が正しい", () => {
  const scripts = localScripts();
  assert.deepEqual(scripts, ORDER);
  for (const name of scripts) {
    const file = path.join(dir, name);
    assert.ok(fs.existsSync(file), `${name} がない`);
    assert.doesNotThrow(() => new vm.Script(fs.readFileSync(file, "utf8"), { filename: file }), name);
  }
});

test("editor の script: トップレベルの実行文は main.js だけ", () => {
  const ok = /^(function |async function |const |let |\/\/|\/\*|\}|\)|\]|\s*$|mapReady\.then\(|map\.on\()/;
  for (const name of ORDER) {
    if (name === "main.js" || name === "core.js" || name === "cruise-core.js") continue; // core.js・cruise-core.js は UMD で別扱い
    const lines = fs.readFileSync(path.join(dir, name), "utf8").split(/\r?\n/);
    lines.forEach((line, i) => {
      if (/^\s/.test(line) && line.trim()) return; // インデントあり＝上の文の続き
      assert.match(line, ok, `${name}:${i + 1} にトップレベルの実行文: ${line}`);
    });
  }
});

test("core.js と state.js を実際に読み込むと C が EditorCore になる", () => {
  const sandbox = { document: { getElementById: () => null } };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const name of ["core.js", "state.js"]) {
    const file = path.join(dir, name);
    new vm.Script(fs.readFileSync(file, "utf8"), { filename: file }).runInContext(ctx);
  }
  assert.ok(sandbox.EditorCore, "window.EditorCore がない");
  assert.equal(vm.runInContext("C", ctx), sandbox.EditorCore);
});

test("editor/ に旧名 PortReviewCore が残っていない", () => {
  for (const name of fs.readdirSync(dir)) {
    if (!/\.(js|html)$/.test(name)) continue;
    assert.ok(!fs.readFileSync(path.join(dir, name), "utf8").includes("PortReviewCore"), name);
  }
});

test("state.js: sameView と viewLabel（編集欄の切り替え・戻るの文言）", () => {
  const sandbox = { document: { getElementById: () => null } };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  const ctx = vm.createContext(sandbox);
  for (const name of ["core.js", "state.js"]) {
    const file = path.join(dir, name);
    new vm.Script(fs.readFileSync(file, "utf8"), { filename: file }).runInContext(ctx);
  }
  const run = (code) => vm.runInContext(code, ctx);
  run(`state.details.set("seaRoute/10", { businessName: "名門大洋フェリー", routeName: "大阪～新門司" });
    state.cruises.set("CRJP13001", { cruiseName: "東京湾クルーズ" });
    state.ports = [{ portId: "JP27019", name: "大阪南港" }];
    state.places = [{ placeId: "yokohama-kanagawa", name: "横浜" }];`);
  assert.equal(run(`viewLabel({ kind: "route", layer: "seaRoute", routeId: "10", lineIndex: 3 })`), "航路「大阪～新門司」");
  assert.equal(run(`viewLabel({ kind: "route", layer: "seaRoute", routeId: "99" })`), "航路「seaRoute / 99」");
  assert.equal(run(`viewLabel({ kind: "cruise", cruiseId: "CRJP13001" })`), "周遊船「東京湾クルーズ」");
  assert.equal(run(`viewLabel({ kind: "port", portId: "JP27019" })`), "乗り場「JP27019 大阪南港」");
  assert.equal(run(`viewLabel({ kind: "place", placeId: "yokohama-kanagawa" })`), "地名「横浜」");
  // 線の選択（lineIndex）が違っても同じ航路。routeId は文字列と数値を区別しない
  assert.equal(run(`sameView({ kind: "route", layer: "seaRoute", routeId: "10", lineIndex: 1 }, { kind: "route", layer: "seaRoute", routeId: 10, lineIndex: null })`), true);
  assert.equal(run(`sameView({ kind: "route", layer: "seaRoute", routeId: "10" }, { kind: "route", layer: "seaRoute_overseas", routeId: "10" })`), false);
  assert.equal(run(`sameView({ kind: "port", portId: "JP27019" }, { kind: "place", placeId: "JP27019" })`), false);
  assert.equal(run(`sameView(null, null)`), true);
  assert.equal(run(`sameView(null, { kind: "port", portId: "JP27019" })`), false);
});
