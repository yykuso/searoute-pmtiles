import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "editor");
const ORDER = ["core.js", "cruise-core.js", "state.js", "io.js", "map.js", "list.js", "panel.js", "route-form.js", "place.js", "line-edit.js", "main.js"];
// 後の Task で script を足すとき（cruise-form.js・wiki-field.js）は、この配列も直す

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
