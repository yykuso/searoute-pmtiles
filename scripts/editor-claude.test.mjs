// Claude確認（editor/claude-review.js）のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { json, opened, sampleFolder } from "./editor-test-kit.mjs";

const ITEMS = "tools/review/items.json";
const REPLIES = "tools/review/replies.json";
const change = {
  id: "a", kind: "change", title: "A 汽船の便数", target: { kind: "route", layer: "seaRoute", routeId: "10" }, note: "公式の時刻表と違った",
  sources: [{ label: "公式", url: "https://example.com/" }, { label: "悪い", url: "javascript:alert(1)" }],
  before: { freq: 1, freqInfo: null }, after: { freq: 3, freqInfo: "1日4往復" },
};
const add = { id: "b", kind: "add", title: "追加", target: { kind: "cruise", cruiseId: "CRJP04001" } };
const ask = { id: "c", kind: "ask", title: "質問 <b>", target: null, note: "どうする？" };

async function withItems(items = [change, add, ask], replies) {
  const folder = sampleFolder();
  folder.put("details/seaRoute/10.json", json({ businessName: "A 汽船", routeName: "甲～乙", portIds: ["JP04001"], url: "", freq: 3, freqInfo: "1日4往復" }));
  folder.put(ITEMS, json(items));
  if (replies) folder.put(REPLIES, json(replies));
  const r = await opened(folder);
  r.ed.run(`state.main = "claude"; state.tab = "claudeOpen";`);
  r.open = (id) => r.ed.run(`selectItem(claudeItems("claudeAll").find((i) => i.claude.id === "${id}"))`);
  r.act = (id, act) => r.ed.run(`claudeAction(state.claudeItems.find((i) => i.id === "${id}"), "${act}")`);
  r.ids = (tab) => [...r.ed.run(`claudeItems("${tab}").map((i) => i.claude.id)`)];
  r.panel = () => r.ed.$("panel").innerHTML;
  return r;
}

test("Claude確認: ファイルがなければ 0 件。返事がなければ何も書かない", async () => {
  const { ed } = await opened();
  assert.equal(ed.run(`tabCount("claudeAll")`), 0);
  assert.equal(ed.run("dirtyCount()"), 0);
});

test("Claude確認: 前と今・メモ・根拠と、いつもの編集欄を出す。対象のない質問も開ける", async () => {
  const r = await withItems();
  r.open("a");
  assert.match(r.panel(), /1日4往復/);
  assert.match(r.panel(), /公式の時刻表と違った/);
  assert.match(r.panel(), /data-field="routeName"/);
  assert.doesNotMatch(r.panel(), /javascript:/);
  r.open("c");
  assert.match(r.panel(), /どうする？/);
  assert.match(r.panel(), /質問 &lt;b&gt;/);
  assert.doesNotMatch(r.panel(), /data-field="routeName"|data-claude="revert"/);
});

test("Claude確認: 自分で直した値が「今」に出る", async () => {
  const r = await withItems();
  r.open("a");
  r.ed.run(`setDetail("seaRoute/10", "freqInfo", "1日5往復")`);
  assert.match(r.panel(), /1日5往復<div class="muted">自分で直した値/);
});

test("Claude確認: OK で返事済みへ移り、次の項目へ進み、保存すると返事だけを書く", async () => {
  const r = await withItems();
  r.open("a");
  r.act("a", "ok");
  assert.deepEqual(r.ids("claudeOpen"), ["b", "c"]);
  assert.deepEqual(r.ids("claudeDone"), ["a"]);
  assert.equal(r.ed.state.selectedKey, "claude:b");
  await r.ed.save();
  assert.deepEqual(r.ed.ui.alerts, []);
  assert.deepEqual(r.folder.writes, [REPLIES]);
  assert.equal(JSON.parse(r.folder.text(REPLIES)).a.status, "ok");
  assert.equal(r.ed.run("dirtyCount()"), 0);
});

test("Claude確認: 元に戻すと前の値になり、取り消すと変更後に戻る", async () => {
  const r = await withItems();
  r.open("a");
  r.act("a", "revert");
  const d = () => r.ed.state.details.get("seaRoute/10");
  assert.equal(d().freq, 1);
  assert.equal("freqInfo" in d(), false);
  assert.ok(r.ed.state.dirtyDetails.has("seaRoute/10"));
  r.act("a", "revert");
  assert.equal(d().freq, 3);
  assert.equal(d().freqInfo, "1日4往復");
  assert.deepEqual(r.ids("claudeDone"), []);
  // 元に戻したあとで OK にしたら、変更後の値にする
  r.act("a", "revert");
  r.act("a", "ok");
  assert.equal(d().freq, 3);
});

test("Claude確認: 追加の「いらない」は印だけで、データは消さない", async () => {
  const r = await withItems();
  r.open("b");
  r.act("b", "revert");
  assert.ok(r.ed.state.cruises.has("CRJP04001"));
  assert.equal(r.ed.state.cruiseDirty.size, 0);
  assert.equal(r.ed.state.claudeReplies.b.status, "revert");
});

test("Claude確認: コメントだけでも返事済み。Claude が答えると未確認に戻る", async () => {
  const at = "2026-12-24T00:00:00.000Z";
  const r = await withItems([change, ask], { c: { comment: "このままで", at } });
  assert.deepEqual(r.ids("claudeDone"), ["c"]);
  const answered = await withItems([change, { ...ask, answeredAt: "2026-12-24T01:00:00.000Z", thread: [{ by: "you", text: "このままで" }, { by: "claude", text: "了解" }] }], { c: { comment: "このままで", at } });
  assert.deepEqual(answered.ids("claudeOpen"), ["a", "c"]);
  answered.open("c");
  assert.match(answered.panel(), /了解/);
});
