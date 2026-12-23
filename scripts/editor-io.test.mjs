// editor/io.js の読み込み・保存のテスト。画面と地図は最小の代役、フォルダはメモリ上の代役で動かす
import { test } from "node:test";
import assert from "node:assert/strict";
import { CRUISE_DIR, CRUISE_GEOJSON, editor, json, named, opened, panelField, sampleFolder } from "./editor-test-kit.mjs";

// ---------------- 読み込み ----------------

test("load: 途中で失敗したら、前のフォルダの内容・未保存・更新時刻がそのまま残る", async () => {
  const { ed, folder } = await opened();
  ed.run(`setDetail("seaRoute/10", "info", "編集中")`);
  const cruises = ed.state.cruises;
  const broken = sampleFolder();
  broken.put(`${CRUISE_DIR}/CRJP04002.json`, "<<<<<<< HEAD\n");
  await assert.rejects(ed.load(broken.root));
  assert.equal(ed.state.root, folder.root);
  assert.equal(ed.state.details.get("seaRoute/10").info, "編集中");
  assert.equal(ed.state.cruises, cruises);
  assert.deepEqual([...ed.state.dirtyDetails], ["seaRoute/10"]);
  assert.equal(ed.run("dirtyCount()"), 1);
  // 更新時刻も残っているので、ほかでの変更に気付ける
  folder.put("details/seaRoute/10.json", json({ info: "ほかで変更" }));
  ed.ui.answer = false;
  await ed.save();
  assert.equal(ed.ui.confirms.length, 1);
  assert.match(ed.ui.confirms[0], /seaRoute\/10\.json/);
  assert.deepEqual(folder.writes, []);
  assert.deepEqual(broken.writes, []);
});

test("load: 周遊船のフォルダと geojson がなければ空として読み、保存もできる", async () => {
  const folder = sampleFolder();
  folder.rmdir(CRUISE_DIR);
  folder.files.delete(CRUISE_GEOJSON);
  const { ed } = await opened(folder);
  assert.equal(ed.state.cruises.size, 0);
  ed.run(`setDetail("seaRoute/10", "info", "a")`);
  await ed.save();
  assert.deepEqual(ed.ui.alerts, []);
  assert.deepEqual(folder.writes, ["details/seaRoute/10.json"], "空の周遊船 geojson は書かない");
  assert.equal(folder.dirs.has(CRUISE_DIR), false, "周遊船がなければフォルダも作らない");
  ed.run(`newCruise("JP04001")`);
  await ed.save();
  assert.deepEqual(ed.ui.alerts, []);
  assert.deepEqual(folder.writes.slice(1), [`${CRUISE_DIR}/CRJP04001.json`, CRUISE_GEOJSON]);
  assert.equal(ed.run("dirtyCount()"), 0);
});

test("load: ファイルがない以外の失敗は、空とみなさず失敗にする", async () => {
  for (const p of [CRUISE_GEOJSON, "ports/places.json"]) {
    const folder = sampleFolder();
    folder.failRead = { path: p, error: named("NotReadableError") };
    const ed = editor();
    await assert.rejects(ed.load(folder.root), { name: "NotReadableError" }, p);
    assert.equal(ed.state.root, null);
  }
});

test("load: 成功したら JSON 編集・追加モード・戻る先をやめ、なくなった項目を開いていても描ける", async () => {
  const { ed, folder } = await opened();
  const views = [
    [`{ kind: "route", layer: "seaRoute", routeId: "11", lineIndex: null }`, "詳細データがありません"],
    [`{ kind: "cruise", cruiseId: "CRJP04009" }`, "周遊船がありません"],
    [`{ kind: "port", portId: "JP04009" }`, "乗り場がありません"],
    [`{ kind: "place", placeId: "nai-miyagi" }`, "地名がありません"],
  ];
  folder.files.delete("details/seaRoute/11.json");
  for (const [view, message] of views) {
    ed.run(`state.view = ${view}; state.prevView = { kind: "port", portId: "JP04001" };
      state.jsonEdit = { id: "route:seaRoute/11", text: "{}", error: "" }; toggleAddMode("main", true);`);
    await ed.load(folder.root);
    assert.equal(ed.state.jsonEdit, null);
    assert.equal(ed.state.addMode, false);
    assert.equal(ed.$("mapHint").style.display, "none");
    assert.equal(ed.state.prevView, null);
    assert.ok(ed.$("panel").innerHTML.includes(message), message);
  }
});

test("フォルダを開く: 未保存の変更があれば確かめ、断ったら読み込まない", async () => {
  const { ed, folder } = await opened();
  const other = sampleFolder();
  ed.sandbox.showDirectoryPicker = async () => other.root;
  ed.run(`setDetail("seaRoute/10", "info", "a")`);
  ed.ui.answer = false;
  await ed.$("open").onclick();
  assert.equal(ed.ui.confirms.length, 1);
  assert.equal(ed.state.root, folder.root);
  assert.equal(ed.run("dirtyCount()"), 1);
  ed.ui.answer = true;
  await ed.$("open").onclick();
  assert.equal(ed.state.root, other.root);
  await ed.$("open").onclick();
  assert.equal(ed.ui.confirms.length, 2, "未保存がなければ聞かない");
});

// ---------------- 保存 ----------------

test("save: 新しく作るファイルが既にあれば確かめ、断ったら書かない", async () => {
  const { ed, folder } = await opened();
  ed.run(`newCruise("JP04001")`);
  const p = `${CRUISE_DIR}/CRJP04002.json`;
  folder.put(p, "ほかで作ったもの");
  ed.ui.answer = false;
  await ed.save();
  assert.equal(ed.ui.confirms.length, 1);
  assert.match(ed.ui.confirms[0], /新しく作る[^]*CRJP04002\.json/);
  assert.doesNotMatch(ed.ui.confirms[0], /ほかで変更されたファイル/);
  assert.equal(folder.text(p), "ほかで作ったもの");
  assert.deepEqual(folder.writes, []);
  assert.ok(ed.state.cruiseDirty.has("CRJP04002"));
  // 断ったあとエディターで消しても、ほかで作られたファイルは消さない
  ed.ui.answer = true;
  await ed.run(`deleteCruise("CRJP04002")`);
  assert.equal(folder.text(p), "ほかで作ったもの");
});

test("save: 保存した周遊船を消して作り直しても、上書きの確認は出ない", async () => {
  const { ed, folder } = await opened();
  ed.run(`newCruise("JP04001")`);
  await ed.save();
  await ed.run(`deleteCruise("CRJP04002")`);
  assert.equal(folder.text(`${CRUISE_DIR}/CRJP04002.json`), undefined);
  ed.ui.confirms.length = 0;
  ed.run(`newCruise("JP04001")`);
  await ed.save();
  assert.deepEqual(ed.ui.confirms, []);
  assert.ok(folder.text(`${CRUISE_DIR}/CRJP04002.json`));
});

test("save: 読み込んだファイルは、どれも更新時刻が分かっている", async () => {
  const { ed, folder } = await opened();
  ed.run(`state.portsDirty = state.reviewDirty = state.retiredDirty = state.placesDirty = true;
    state.layers.forEach((l) => (l.dirty = true));
    for (const k of state.details.keys()) state.dirtyDetails.add(k);
    setCruise("CRJP04001", "cruiseName", "改名")`);
  await ed.save();
  assert.deepEqual(ed.ui.confirms, []);
  assert.equal(folder.writes.length, 4 + 4 + 2 + 2);
  assert.equal(ed.run("dirtyCount()"), 0);
});

test("save: 入力中の欄を確定してから書く（描き直す欄・描き直さない欄）", async () => {
  for (const field of ["info", "routeName"]) {
    const { ed, folder } = await opened();
    const el = panelField(ed, field, "入力中");
    ed.run(`openView({ kind: "route", layer: "seaRoute", routeId: "10", lineIndex: null })`);
    ed.document.activeElement = el;
    await ed.save();
    assert.equal(JSON.parse(folder.text("details/seaRoute/10.json"))[field], "入力中");
    assert.equal(ed.run("dirtyCount()"), 0);
  }
});

test("save: 保存中に変えた項目は未保存のまま残り、次の保存で書ける", async () => {
  const { ed, folder } = await opened();
  ed.run(`setDetail("seaRoute/10", "info", "1 回目"); setDetail("seaRoute/11", "info", "そのまま")`);
  folder.onWrite = (p) => {
    if (!p.endsWith("/10.json")) return;
    folder.onWrite = null;
    ed.run(`setDetail("seaRoute/10", "info", "2 回目"); setCruise("CRJP04001", "info", "保存中の変更")`);
  };
  await ed.save();
  assert.equal(JSON.parse(folder.text("details/seaRoute/10.json")).info, "1 回目");
  assert.deepEqual([...ed.state.dirtyDetails], ["seaRoute/10"]);
  assert.deepEqual([...ed.state.cruiseDirty], ["CRJP04001"]);
  assert.equal(ed.$("save").disabled, false);
  await ed.save();
  assert.equal(JSON.parse(folder.text("details/seaRoute/10.json")).info, "2 回目");
  assert.equal(ed.run("dirtyCount()"), 0);
  assert.deepEqual(ed.ui.confirms, []);
});

test("save: 保存中は、重ねて保存も読み込みもしない。失敗したあとはまた保存できる", async () => {
  const { ed, folder } = await opened();
  ed.run(`setDetail("seaRoute/10", "info", "a")`);
  const root = ed.state.root;
  await Promise.all([ed.save(), ed.save(), ed.load(sampleFolder().root)]);
  assert.deepEqual(folder.writes, ["details/seaRoute/10.json"]);
  assert.equal(ed.state.root, root);
  ed.run(`setDetail("seaRoute/10", "info", "b")`);
  folder.onWrite = () => { throw named("QuotaExceededError"); };
  await ed.save();
  assert.equal(ed.ui.alerts.length, 1);
  assert.equal(ed.run("dirtyCount()"), 1);
  folder.onWrite = null;
  await ed.save();
  assert.equal(ed.run("dirtyCount()"), 0);
  assert.equal(JSON.parse(folder.text("details/seaRoute/10.json")).info, "b");
});
