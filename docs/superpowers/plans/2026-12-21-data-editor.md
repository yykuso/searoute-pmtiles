# データエディター統合 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 港データ確認ツールを「データエディター」にし、航路・周遊船・港・地名を 1 画面で、1 件ずつ直せるようにする。

**Architecture:** `editor/port-review.html`（1 ファイル 1392 行）を役割ごとの通常 `<script>` に分ける。画面に依存しない処理は UMD の `core.js`・`cruise-core.js` に置き、node のテストと `scripts/build-cruise-geojson.mjs` からも使う。編集欄は `state.view` で常に 1 件だけを描く。

**Tech Stack:** 素の JavaScript（ビルドなし）、MapLibre GL 4.7.1、File System Access API、`node --test`。

**Spec:** `docs/superpowers/specs/2026-12-19-data-editor-design.md`

## Global Constraints

- データ形式（details・geojson・ports）は変えない。サイト（searoute リポジトリ）は変えない
- 手元の Chrome / Edge で `file://` から開いて動く。インストールもサーバーも要らない。ES モジュールは使わない（通常の `<script>` を順に読む）
- MapLibre は 4.7.1 のまま
- さわっていないファイル・行は書き換えない。項目の順番は、今あるキーは動かさず、新しいキーだけ決まった位置に入れる。空にした項目はキーごと消す
- `geojson/seaRoute_cruise.geojson` は `build-cruise-geojson.mjs` の出力と 1 文字も違わない（改行は LF。作業ツリーは autocrlf で CRLF のことがあるので、比べるときは `\r\n` を `\n` にそろえる）
- ID は一度付けたら変えず、再利用しない（乗り場・周遊船・航路）
- テストは `node --test scripts/` で全部通す（配信時にも実行される）
- コミットメッセージは日本語、`feat:` / `fix:` / `docs:` / `refactor:` / `test:` を付ける。Co-Authored-By 行は付けない

## Review Focus

1. **乗り場を動かしただけで周遊船の点が動く**：周遊船が使う乗り場をドラッグして保存すると、`seaRoute_cruise.geojson` の該当点だけが変わる（Task 5 のテスト `buildCruiseGeojson: 乗り場の座標の変更が点に反映される`）
2. **周遊船に関係ない保存で seaRoute_cruise.geojson を書かない**：CRLF の作業ツリーでも、中身が同じなら書かない（Task 5 のテスト `sameText: 改行の違いは同じとみなす`）
3. **周遊船だけが使う乗り場を消せない**：「未使用」に出ず、削除ボタンも出ない（Task 3 のテスト）
4. **JSON で編集に壊れた JSON を入れる**：反映されず、元の値が残る（Task 7 のテスト `parseDetailJson`）
5. **複製・新規の ID が既存と重なる**：航路はレイヤーをまたいで、周遊船は廃止分も含めて重ならない（Task 5・Task 7 のテスト）

---

## ファイル構成（Task 1 のあと）

```
editor/
  index.html        骨組み（今の port-review.html の body）。script を下の順に読む
  style.css         今の <style> の中身
  core.js           今の port-review-core.js（グローバル名は EditorCore）
  cruise-core.js    周遊船の検証・点の作成・ID の採番（Task 2 で作る。グローバル名 CruiseCore）
  state.js          定数（LAYERS・MAIN_TABS など）・state・小さな共通関数（$・esc・today・portById・status）
  io.js             読み込み・保存（readText〜save・dirtyCount・updateSaveButton・mark*Dirty）
  map.js            地図の初期化・refreshMap・背景・ラベル
  list.js           recompute・タブ・一覧（itemsForTab〜renderList・selectItem・portItems・routesUsing）
  panel.js          renderPanel・bindPanel・panelAction・追加モード・乗り場の欄
  route-form.js     航路の詳細データの欄（lineRows〜newDetail）
  place.js          地名の欄
  line-edit.js      線の形の編集
  main.js           起動時に実行するもの（イベントの登録・renderTabs() など）。最後に読む
```

読む順：maplibre → core.js → cruise-core.js（Task 2 から）→ state.js → io.js → map.js → list.js → panel.js → route-form.js → place.js → line-edit.js →（Task 5 で cruise-form.js）→ main.js。
通常の script のトップレベルの `const`/`let`/`function` は全 script で共有される。ただし**トップレベルで実行する呼び出しは、その関数を定義した script より後でしか動かない**ので、トップレベルの実行文はすべて `main.js` に集める。`map.on(...)` の登録も `mapReady.then` の中なら map.js に置いてよい（関数を呼ぶのは load 後）。

---

### Task 1: ファイルの分割と名前の変更（動作は変えない）

**Files:**
- Rename: `editor/port-review.html` → `editor/index.html`、`editor/port-review-core.js` → `editor/core.js`
- Create: `editor/style.css`、`editor/state.js`、`editor/io.js`、`editor/map.js`、`editor/list.js`、`editor/panel.js`、`editor/route-form.js`、`editor/place.js`、`editor/line-edit.js`、`editor/main.js`
- Rename: `scripts/port-review-core.test.mjs` → `scripts/core.test.mjs`（`require("../editor/core.js")` に直す）
- Create: `scripts/editor-scripts.test.mjs`

**Interfaces:**
- Produces: `window.EditorCore`（今の `PortReviewCore` と同じ API）。各 script の関数名は今のまま

- [ ] **Step 1: 失敗するテストを書く** `scripts/editor-scripts.test.mjs`

```js
test("index.html: 読む script がすべてあり、構文が正しい", () => {
  // index.html の <script src="..."> のうち editor 内のものを順に取り出し、
  // 各ファイルが存在し new vm.Script(text, { filename }) で例外にならないこと
  // 順番が ["core.js","state.js","io.js","map.js","list.js","panel.js","route-form.js","place.js","line-edit.js","main.js"] であること
  // （後の Task で script を足すとき＝cruise-core.js・cruise-form.js・wiki-field.js は、この配列も直す）
});
test("editor の script: トップレベルの実行文は main.js だけ", () => {
  // main.js 以外の各ファイルを acorn なしで簡易に見る：行頭（インデントなし）が
  // `function` `async function` `const` `let` `//` `}` `)` 空行 `mapReady.then(` `map.on(` 以外で始まる行がないこと
});
```

- [ ] **Step 2: 失敗を確かめる** — `node --test scripts/editor-scripts.test.mjs` → FAIL（index.html がない）
- [ ] **Step 3: `git mv` で名前を変え、`<style>` と `<script>` の中身を上の構成どおりに移す。** core.js の UMD のグローバル名を `EditorCore` にし、state.js で `const C = window.EditorCore;`。コードの中身は移すだけで変えない。タイトルと `<h1>` は「データエディター」にする
- [ ] **Step 4: 通るのを確かめる** — `node --test scripts/` → 全件 PASS
- [ ] **Step 5: ブラウザで確かめる** — Chrome で `editor/index.html` を開き、コンソールにエラーがないこと。「フォルダを開く」でデータのコピー（`git worktree add ../spt-copy`）を開き、航路・乗り場・地名を 1 件ずつ選び、乗り場を 1 つドラッグして保存し、`git -C ../spt-copy diff --stat` に `ports/ports.geojson` だけが出ること
- [ ] **Step 6: コミット** — `refactor: 港データ確認ツールをデータエディターとしてファイルに分ける`

### Task 2: cruise-core.js（周遊船の検証・点・採番を 1 か所に）

**Files:**
- Create: `editor/cruise-core.js`（UMD、ブラウザでは `window.CruiseCore`）
- Modify: `scripts/build-cruise-geojson.mjs`（検証・点・出力は cruise-core.js を `createRequire` で使う。コマンドの使い方と出力は変えない）
- Modify: `scripts/build-cruise-geojson.test.mjs`、`editor/index.html`（core.js の次に読む）

**Interfaces:**
- Produces（`CruiseCore`）:
  - `KEY_ORDER: string[]` — 今の並びの `"closedDate"` と `"lastChecked"` の間に `"memo"` を足す
  - `COURSE_KEYS: string[]`、`WATER: Set`
  - `validateCruise(cruiseId: string, d: object, portIds: Set<string>|Map) => string[]` — 今と同じ判定
  - `cruiseFeature(cruiseId, d, coordOf: (portId) => [lon, lat] | undefined) => Feature | null` — 乗り場の引き方だけ関数にする（エディターの `{portId, coord}` と script の geojson の両方から使うため）。`memo` は点に入れない
  - `toGeojsonText(features) => string` — 今と同じ
  - `buildCruiseGeojson(cruises: Map<cruiseId, detail>, coordOf) => { text, features, unplaced: string[] }` — cruiseId の昇順で点を作る（script の `files.sort()` と同じ順）
  - `nextCruiseId(existingIds: Iterable<string>, portId: string) => string` — 乗り場 ID の地域コードで `CR` + `JP13`／`KR00` + 連番 3 桁。既存（廃止を含む全 details）の最大 + 1
  - `setCruiseField(detail, key, value) => object` — `KEY_ORDER` に従って新しいキーだけ差し込む。空（`undefined`・`null`・`""`・空配列）ならキーを消す
  - `sameText(a: string, b: string) => boolean` — `\r\n` を `\n` にそろえて比べる

- [ ] **Step 1: 失敗するテストを書く**（`scripts/build-cruise-geojson.test.mjs` に足す）

```js
test("buildCruiseGeojson: 今の details と乗り場から作ると seaRoute_cruise.geojson と一致する", () => {
  // details/seaRoute_cruise/*.json と ports/ports.geojson を読み、
  // assert.ok(CruiseCore.sameText(result.text, readFileSync("geojson/seaRoute_cruise.geojson","utf8")))
});
test("cruiseFeature: memo は点に入れない", () => {
  // d = {..., memo: "確認は公式の運航カレンダー"} → feature.properties.memo === undefined
});
test("nextCruiseId: 地域ごとの最大 + 1、海外は国コード + 00", () => {
  assert.equal(nextCruiseId(["CRJP13021", "CRJP13003", "CRJP14016"], "JP13062"), "CRJP13022");
  assert.equal(nextCruiseId([], "JP07005"), "CRJP07001");
  assert.equal(nextCruiseId(["CRKR00001"], "KR00012"), "CRKR00002");
});
test("setCruiseField: 新しいキーは KEY_ORDER の位置、既存は動かさない、空は消す", () => {
  const d = { businessName: "A", cruiseName: "B", portId: "JP13062", water: "sea", url: "u", courses: [{ name: "c" }], lastChecked: "2026-12-21" };
  assert.deepEqual(Object.keys(setCruiseField(d, "season", "通年")), ["businessName","cruiseName","portId","water","url","season","courses","lastChecked"]);
  assert.deepEqual(Object.keys(setCruiseField(d, "memo", "x")).slice(-2), ["memo", "lastChecked"]);
  assert.equal("url" in setCruiseField(d, "url", ""), false);
});
test("sameText: 改行の違いは同じとみなす", () => { assert.ok(sameText("a\r\nb\r\n", "a\nb\n")); assert.ok(!sameText("a\n", "b\n")); });
```

- [ ] **Step 2: 失敗を確かめる** — `node --test scripts/build-cruise-geojson.test.mjs` → FAIL（cruise-core.js がない）
- [ ] **Step 3: `editor/cruise-core.js` を作り、script の関数を移す。** script は `main()` だけ残し、`coordOf = (id) => portsById.get(id)?.geometry.coordinates` で呼ぶ
- [ ] **Step 4: 通るのを確かめる** — `node --test scripts/` → PASS。`node scripts/build-cruise-geojson.mjs` → `details 218 件 / 点 218 件 / 乗り場未登録 0 件 / 問題 0 件` かつ `git status` に geojson の変更なし
- [ ] **Step 5: コミット** — `refactor: 周遊船の検証と点の作成を cruise-core.js にまとめる`

### Task 3: 周遊船の読み込みと、乗り場の誤削除の防止・地図の表示

**Files:**
- Modify: `editor/core.js`（`computeIssues` の引数）、`editor/io.js`（読み込み）、`editor/list.js`（`routesUsing`・`portItems`）、`editor/panel.js`（乗り場の欄）、`editor/map.js`（色）、`editor/state.js`
- Test: `scripts/core.test.mjs`

**Interfaces:**
- Consumes: `CruiseCore.validateCruise`
- Produces:
  - `state.cruises: Map<cruiseId, detail>`、`state.cruiseDirty: Set<cruiseId>`、`state.cruiseGeojsonText: string`（読み込んだときの `geojson/seaRoute_cruise.geojson`）
  - `C.computeIssues({ layers, details, ports, reviewed, extraUsed })` — `extraUsed: Set<portId>`（省略時は空）。ここにある乗り場は `unused` に出さない
  - `cruisesUsing(portId) => [{ cruiseId, businessName, cruiseName }]`（list.js）。`status: "closed"` の周遊船も含める（乗り場を消すと details が壊れるため）

- [ ] **Step 1: 失敗するテストを書く**（`scripts/core.test.mjs`）

```js
test("computeIssues: extraUsed の乗り場は未使用に出さない", () => {
  // ports に JP13062（どの航路も使わない）を置き、extraUsed: new Set(["JP13062"]) で
  // issues.filter(i => i.type === "unused") に JP13062 がないこと。extraUsed なしなら出ること
});
```

- [ ] **Step 2: 失敗を確かめる** — `node --test scripts/core.test.mjs` → FAIL
- [ ] **Step 3: 実装する**
  - core.js：`extraUsed` を `used` に足す
  - io.js：`details/seaRoute_cruise/*.json` を `state.cruises` に、`geojson/seaRoute_cruise.geojson` を `state.cruiseGeojsonText` に読む（`readText` で更新時刻も記録）。ステータスに「周遊船 N 件」を足す
  - list.js：`recompute` で `extraUsed` に全周遊船の `portId` を渡す。`portItems` の「航路 N」を「航路 N・周遊船 M」に
  - panel.js：乗り場の欄の見出しを「使っている航路・周遊船（N）」にし、周遊船の行（「開く」は Task 5 までは出さない）を足す。航路も周遊船も 0 件のときだけ削除ボタンを出す
  - map.js：周遊船が使う乗り場は `circle-stroke-color` を `#dc2626`・幅 3 にする（航路の選択の青・紫が優先）。`draft` の塗りを `#dc2626` から `#f97316` に、style.css の `.src-draft` も同じ色に
- [ ] **Step 4: 通るのを確かめる** — `node --test scripts/` → PASS。ブラウザで「港 → 未使用」に JP13062 などが出ないこと、堂ヶ島（JP22035）の欄に「堂ヶ島洞くつめぐり」が出て削除ボタンがないこと
- [ ] **Step 5: コミット** — `feat: エディターで周遊船を読み、周遊船の乗り場を未使用に出さない`

### Task 4: 編集欄を 1 つずつにする（色帯・戻る）と、幅の調整

**Files:**
- Modify: `editor/state.js`、`editor/panel.js`、`editor/list.js`、`editor/map.js`、`editor/place.js`、`editor/style.css`、`editor/index.html`、`editor/main.js`

**Interfaces:**
- Produces:
  - `state.view: null | { kind: "route", layer, routeId, lineIndex } | { kind: "cruise", cruiseId } | { kind: "port", portId } | { kind: "place", placeId }`。`state.route`・`state.portId`・`state.placeId` は消し、読む側は `state.view` を見る（航路の線の編集・追加モードが `state.route` を見ている箇所も直す）
  - `state.prevView`（1 つ前。戻るで入れ替える）
  - `openView(view, { keepPrev = true } = {}) => boolean` — 線の形の編集中・追加モード中は切り替えずに `status("編集中です（Esc で抜けてから選んでください）")` を出して `false`。それ以外は `prevView = view`（いまのもの）にして切り替え、`renderList(); renderPanel(); refreshMap();`
  - `viewLabel(view) => string` — 戻るの文言用（航路「大阪～新門司」／周遊船「…」／乗り場「JP27019 大阪南港」／地名「横浜」）
  - `KIND_COLORS = { route: "#2563eb", cruise: "#dc2626", port: "#059669", place: "#7c3aed" }`

- [ ] **Step 1: 実装する**
  - `selectItem`・`selectPort`・`selectRoute`・`selectPlace` は `openView` を通す。港の一覧で乗り場を選んでも航路は開かない（今の `users.length === 1` の処理を消す）
  - 端点の照合（`endpoint`）は `{ kind: "route", lineIndex }` で開き、割り当てた乗り場は今と同じくラベルで示す
  - `renderPanel` は `state.view` の 1 件だけを描く。先頭に `<div class="kindBar" style="background:${色}">航路</div>` と名前、`prevView` があれば `<a id="back">← ${viewLabel(prevView)} に戻る</a>`
  - 一覧の選択行の左に 4px の色帯（種類の色）。地図の選択（ドラッグできる乗り場の印・航路の線）も種類の色にそろえる
  - 左の列の幅と、一覧・編集欄の境目をドラッグで変えられるようにする（境目は 6px の `div.splitter`。値は `localStorage` の `editor.sideWidth`・`editor.listRatio` に保存。左の列は 320〜800px）
- [ ] **Step 2: ブラウザで確かめる**
  - 航路を開いて地図の乗り場を押す → 欄は乗り場だけ、「← 航路 … に戻る」で航路に戻る
  - 追加モード中に一覧の別の航路を押す → 切り替わらずステータスに案内。地図の乗り場を押すと今どおり航路に足される
  - 線の形の編集中も同じく切り替わらない。Esc で抜けたあとは切り替わる
  - 港の一覧で乗り場を選ぶ → 航路は開かない
  - 境目を動かしてリロードしても幅が残る
- [ ] **Step 3: `node --test scripts/` が通るのを確かめてコミット** — `feat: 編集欄を 1 件ずつにし、種類の色と戻るを付ける`

### Task 5: 周遊船タブと、保存時の点の作り直し

**Files:**
- Create: `editor/cruise-form.js`（周遊船の欄）
- Modify: `editor/state.js`（`MAIN_TABS` に周遊船）、`editor/list.js`、`editor/panel.js`、`editor/io.js`、`editor/map.js`、`editor/index.html`
- Test: `scripts/build-cruise-geojson.test.mjs`

**Interfaces:**
- Consumes: `CruiseCore.*`（Task 2）、`openView`（Task 4）、`state.cruises`（Task 3）
- Produces:
  - `MAIN_TABS` の 2 番目に `{ id: "cruises", label: "周遊船", filters: [{ id: "cruiseAll", label: "すべて" }, { id: "cruiseStale", label: "確認日が古い" }, { id: "cruiseIssue", label: "問題あり" }, { id: "cruiseMemo", label: "メモあり" }] }`。並びは 航路・周遊船・港
  - 一覧の項目 `{ key: "cruise:<id>", type: "cruise", cruiseId, name: "<businessName> <cruiseName>", lastChecked, problems: validateCruise(...), reasons, reviewed }`。すべては確認日の古い順。確認日の古さは航路と同じ `#stale` の日数で判定
  - `state.newCruises: Set<cruiseId>`（読み込み後に作ったもの）

- [ ] **Step 1: 失敗するテストを書く**

```js
test("buildCruiseGeojson: 乗り場の座標の変更が点に反映される", () => {
  // cruises = Map([["CRJP13022", {..., portId: "JP13062"}]])、coordOf が [139.8, 35.6] → [139.81, 35.61] に変わると
  // features[0].geometry.coordinates がそれに変わり、text も変わる
});
test("buildCruiseGeojson: 廃止と乗り場未登録は点にせず、未登録は unplaced に出す", () => { /* status: "closed" / portId が coordOf で undefined */ });
```

- [ ] **Step 2: 失敗を確かめる → Task 2 の実装で通るならそのまま次へ**（`node --test scripts/build-cruise-geojson.test.mjs`）
- [ ] **Step 3: 周遊船の欄を作る**（cruise-form.js）
  - 項目：事業者名・周遊船名・乗り場（`<input list>` で `portId` を候補から選ぶ／「地図で選ぶ」で次に押した乗り場を入れる。追加モードと同じく Esc で抜ける）・水域（sea/lake/river）・URL・運航期間・船名・情報・Wikipedia（Task 6 の部品を使う。Task 6 より先なら title/url 2 欄の行の追加・削除・上下）・廃止（チェックで `status: "closed"` と `closedDate` に今日）・確認日・メモ（Task 7）
  - コース：追加・削除・上下。各コースは名前・所要時間・料金・見どころ（1 行 1 つの textarea → 配列。空なら `spots` を消す）・運航期間。コースの中のキーも `COURSE_KEYS` の順で差し込む
  - 値の変更は `setCruiseField` を通し、`state.cruiseDirty.add(id)`
  - 「確認日を今日にして次へ」を航路と同じく付ける。問題（`validateCruise`）があれば欄の上に出す
  - 乗り場の欄の周遊船の行に「開く」を出す（`openView({ kind: "cruise", cruiseId })`）
- [ ] **Step 4: 新規・削除・保存を作る**
  - 「新しい周遊船」：乗り場を選んでから ID を `nextCruiseId(state.cruises.keys(), portId)` で付ける（既存の全 details が対象）。最小の雛形 `{ businessName: "", cruiseName: "", portId, water: "sea", url: "", courses: [{ name: "" }], lastChecked: today() }`
  - 「この周遊船を削除」は `state.newCruises` にあるものだけ出す（間違えて作ったとき用。ID の再利用を避けるため既存は廃止で扱う）。保存済みなら `detailsDir.removeEntry` で消す
  - 保存（io.js）：周遊船の details を書く。さらに `buildCruiseGeojson(state.cruises, coordOf)` の `text` が `sameText(text, state.cruiseGeojsonText)` でなければ `geojson/seaRoute_cruise.geojson` も同じ保存で書き、`state.cruiseGeojsonText` を更新。ほかで変更されたかの確認（`changedOutside`）も同じく行う。問題のある周遊船があっても保存し、ステータスに「周遊船の問題 N 件」を出す
  - `dirtyCount` に周遊船の details と、点のファイルを書く必要があるか（1）を足す
- [ ] **Step 5: 確かめる** — `node --test scripts/` → PASS。データのコピーで：周遊船を 1 件直して保存 → `git diff --stat` にその details と `seaRoute_cruise.geojson` だけ。周遊船の乗り場をドラッグして保存 → `ports.geojson` と `seaRoute_cruise.geojson` だけ。航路だけ直して保存 → `seaRoute_cruise.geojson` が出ない。保存後に `node scripts/build-cruise-geojson.mjs` を実行しても `git diff` が増えない
- [ ] **Step 6: コミット** — `feat: 周遊船タブを足し、保存時に周遊船の点を作り直す`

### Task 6: 航路の項目の追加（紹介文・乗船時間・Wikipedia）

**Files:**
- Modify: `editor/core.js`（`DETAIL_FIELD_ORDER`）、`editor/route-form.js`
- Create: `editor/wiki-field.js`（Wikipedia の行の部品。航路と周遊船で使う。index.html で route-form.js の前に読む）
- Test: `scripts/core.test.mjs`

**Interfaces:**
- Produces:
  - `DETAIL_FIELD_ORDER` = `["businessName","routeName","portIds","altPorts","url","info","note","freq","freqInfo","car","bike","bicycle","shipName","durationInfo","description","wikipedia","status","closedDate","memo","bbox","lastChecked"]`
  - `wikiFieldHtml(idPrefix, list) => string`、`bindWikiField(idPrefix, list, onChange: (nextList) => void)` — 行は title と url の 2 欄、追加・削除・上下。title も url も空の行は捨てる。0 行ならキーを消す（`onChange([])` → 呼び出し側の setter が空配列を消す。`setDetailField` の空判定に空配列を足す）

- [ ] **Step 1: 失敗するテストを書く**

```js
test("setDetailField: description は shipName と bbox の間に入り、空配列の wikipedia は消える", () => {
  const d = { businessName: "A", routeName: "B", portIds: [], url: "u", freq: 2, shipName: "s", bbox: [1,2,3,4], lastChecked: "2026-12-21" };
  assert.deepEqual(Object.keys(setDetailField(d, "description", "紹介")), ["businessName","routeName","portIds","url","freq","shipName","description","bbox","lastChecked"]);
  assert.equal("wikipedia" in setDetailField({ ...d, wikipedia: [{ title: "t", url: "u" }] }, "wikipedia", []), false);
});
```

- [ ] **Step 2: 失敗を確かめる** — `node --test scripts/core.test.mjs` → FAIL
- [ ] **Step 3: 実装する** — 航路の欄に、紹介文（textarea 6 行。空行で段落）・乗船時間（textarea 3 行）・Wikipedia（部品）を船名の下に足す。周遊船の欄の Wikipedia も部品に差し替える
- [ ] **Step 4: 通るのを確かめる** — `node --test scripts/` → PASS。データのコピーで紹介文を 1 件直して保存し、`git diff` にその航路の `description` の行だけが出ること
- [ ] **Step 5: コミット** — `feat: 航路の紹介文・乗船時間・Wikipedia を編集できるようにする`

### Task 7: JSON で編集・複製・メモ

**Files:**
- Modify: `editor/core.js`、`editor/route-form.js`、`editor/cruise-form.js`、`editor/panel.js`
- Test: `scripts/core.test.mjs`、`scripts/generate-lightweight-json.test.mjs`、`scripts/build-cruise-geojson.test.mjs`

**Interfaces:**
- Produces（`EditorCore`）:
  - `parseDetailJson(text) => { ok: true, value: object } | { ok: false, error: string }` — オブジェクト以外（配列・null・数値）は `ok: false`
  - `nextRouteId(allRouteIds: Iterable<string>, baseId: string) => string` — `baseId` の末尾 2 桁を除いた接頭辞が同じ ID の、末尾 2 桁の最大 + 1（`131101` → `131102`、`JP000201` → `JP000202`）。99 を超えたら throw。数値の ID は文字列で受けて文字列で返す（details のファイル名と同じ）

- [ ] **Step 1: 失敗するテストを書く**

```js
test("parseDetailJson: 壊れた JSON とオブジェクト以外は ok: false", () => {
  assert.equal(parseDetailJson("{").ok, false);
  assert.equal(parseDetailJson("[1]").ok, false);
  assert.deepEqual(parseDetailJson('{"a":1}'), { ok: true, value: { a: 1 } });
});
test("nextRouteId: 同じ接頭辞の最大 + 1。全レイヤーの ID を見る", () => {
  assert.equal(nextRouteId(["131101", "131102", "131201"], "131101"), "131103");
  assert.equal(nextRouteId(["JP000201"], "JP000201"), "JP000202");
});
// generate-lightweight-json.test.mjs
test("buildRoutePageRecords: memo は載せない", () => { /* detailsMap に memo を入れても records[0].memo === undefined */ });
// build-cruise-geojson.test.mjs
test("validateCruise: memo は既知の項目", () => { /* errors に「未知の項目 memo」がない */ });
```

- [ ] **Step 2: 失敗を確かめる** — `node --test scripts/` → FAIL（parseDetailJson・nextRouteId がない）
- [ ] **Step 3: 実装する**
  - 航路・周遊船の欄の下に「JSON で編集」：押すと textarea（今の details を 2 スペースで整形）と「反映」「やめる」。反映は `parseDetailJson` が ok のときだけ置き換えて dirty にする。だめならエラーを赤で出し、値は変えない
  - 「複製」：航路は `nextRouteId(全レイヤーの routeId と details の ID, routeId)` で新しい details を同じレイヤーに作る（線は作らない。「問題あり」に線がないと出るのは想定どおり）。周遊船は `nextCruiseId(..., d.portId)`。複製は `lastChecked` を今日に、`status`・`closedDate` を外す。作ったら `openView` で開く。周遊船の複製は `state.newCruises` に入れる
  - メモ：航路・周遊船の欄の最後に textarea（`memo`）。下に「公開リポジトリに入るので、公開してよい内容だけ書く」と小さく出す。「メモあり」の絞り込み（周遊船）
- [ ] **Step 4: 通るのを確かめる** — `node --test scripts/` → PASS。データのコピーで JSON に `{` だけ入れて反映 → エラーで値が残る。航路を複製 → 新しい ID の details ができ、保存で 1 ファイル増える
- [ ] **Step 5: コミット** — `feat: JSON で編集・複製・メモを足す`

### Task 8: README の更新と、古い画面の廃止

**Files:**
- Modify: `README.md`（「港（乗り場）データ」の節の `port-review.html` の説明をデータエディター `editor/index.html` に書き直し、周遊船タブ・1 件ずつの表示・メモの公開に触れる。「観光周遊船データ」の節に「エディターで直すと点も作り直す」を足す）
- Delete: `editor/editor.html`
- 運営者に確かめてから（git 管理外。消すと戻せない）：`tools/line-editor/`。`tools/cruise-research/` の `PROGRESS.md` などの調査記録は消さない

- [ ] **Step 1: `tools/line-editor/` と `editor/` の差を `diff -r` で見て、移し漏れやメモがないかを運営者に見せ、消してよいか聞く**
- [ ] **Step 2: README を直し、`git rm editor/editor.html`。許可があれば `tools/line-editor/` を消す**
- [ ] **Step 3: `node --test scripts/` → PASS を確かめてコミット** — `docs: データエディターの使い方を README に書き、旧 JSON エディターを消す`
