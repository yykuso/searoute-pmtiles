# 海外の国内航路レイヤーへの移行 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 韓国の国内航路 55 件を新しいレイヤー `seaRoute_overseas`（表示名「海外の国内航路」）へ、表示を途切れさせずに移し、世界の国を足せる状態にする。

**Architecture:** データを新旧両方の名前で先に配信し、次にサイトを新レイヤーへ切り替え、最後に `layer` の値を替える。旧名の読み替えは、サイトの `config` と `domain` の各 1 か所に置く。

**Tech Stack:** Node.js（`node --test`）、tippecanoe、TypeScript / React / vitest / Playwright

**Spec:** `docs/superpowers/specs/2026-12-24-asia-domestic-design.md`

## Global Constraints

- データのレイヤー名 `seaRoute_overseas`、サイトの ID `geojson_overseas_sea_route`、表示名「海外の国内航路」
- 韓国 55 件の `routeId`・details・線の中身は変えない
- 国は `routeId` の先頭 2 文字で分ける。details に国の項目を足さない
- 地域の並び: アジア・オセアニア・ヨーロッパ・北アメリカ・中南米・アフリカ。アジアの国の並び: KR TW HK TH PH ID VN MY CN、それ以外は後ろにコード順。ほかの地域はコード順
- 国を足すときにサイトのコードを直さない（国と地域の対応は全世界分を持つ）
- 韓国の見出しは `id="korea"`
- **コミット・PR・公開はユーザーの承認後だけ。** 各タスクの「コミット」は、承認がなければ変更を残したまま次へ進む
- コミットメッセージは日本語。Claude の署名行は付けない
- searoute は `origin/main` から切った専用の worktree で作業する。ほかの worktree のファイルは触らない

## Review Focus

1. 前の Cookie に `geojson_KR_sea_route` がある人が開く → 海外の国内航路が表示中になる（Task 4）
2. Cookie に新旧両方の ID がある → 1 つにまとまり、二重に追加されない（Task 4）
3. 前の共有 URL `?share=route&routeId=KR010101&sourceId=geojson_KR_sea_route` → 航路が開く（Task 4）
4. 一覧で「釜山」と検索 → 一致のない地域・国の見出しは出ない（Task 5）
5. 台湾を足したあとの旧レイヤーの配信 → 韓国だけが入り、台湾が混ざらない（Task 2）

## 公開の順番

| 公開 | 中身 | 次へ進む条件 |
|---|---|---|
| 1. データ | Task 1〜3 | `lightweight/seaRoute_overseas.json` が 55 件、`lightweight/overseasCountries.json` が韓国 1 件で読め、本番の `searoute.pmtiles` に `seaRoute_overseas` のレイヤーがある |
| 2. サイト | Task 4〜6 | 本番で韓国の地図・一覧・航路ページ・港ページが前と同じ |
| 3. データ | Task 7 | 韓国の航路ページが残っている。サイトを切り替え前に戻すときは、先にこの公開を戻す（前のサイトは新しい `layer` ではビルドできない） |

---

## searoute-pmtiles（ブランチ feature/asia-domestic）

### Task 1: 韓国のデータを新しいレイヤーへ移す

**Files:**
- Rename: `geojson/seaRoute_KR.geojson` → `geojson/seaRoute_overseas.geojson`（`"name"` も替える）、`details/seaRoute_KR/` → `details/seaRoute_overseas/`（`git mv`）
- Modify: `scripts/add-bbox-to-details.mjs:13`、`scripts/check-details-urls.mjs:24`、`editor/state.js:2`、`scripts/editor-test-kit.mjs:9`（`seaRoute_KR` → `seaRoute_overseas`）
- Modify: `scripts/core.test.mjs:322-323`、`scripts/editor-scripts.test.mjs:80`（同じ置き換え）

- [ ] **Step 1:** 移す前の内容のハッシュを取る: `cat details/seaRoute_KR/*.json | sha256sum` と、`tail -n +3 geojson/seaRoute_KR.geojson | sha256sum`
- [ ] **Step 2:** `git mv` と置き換えをする。geojson は `"name"` の行だけを替え、改行コードを変えない
- [ ] **Step 3:** Step 1 と同じハッシュになること、details が 55 件あることを確かめる
- [ ] **Step 4:** `node --test scripts/core.test.mjs scripts/editor-scripts.test.mjs scripts/editor-io.test.mjs` → すべて通る
- [ ] **Step 5:** コミット「韓国の国内航路を seaRoute_overseas へ移す」

### Task 2: 旧レイヤーの名前でも配信する

**Files:**
- Create: `scripts/legacy-kr.mjs`
- Modify: `scripts/build-tile-geojson.mjs`、`scripts/generate-lightweight-json.mjs`、`scripts/build-public-details.mjs`
- Test: `scripts/legacy-kr.test.mjs`、`scripts/build-public-details.test.mjs`

**Interfaces:**
- Produces（`scripts/legacy-kr.mjs`）:
  - `LEGACY_KR_LAYER = "seaRoute_KR"`、`OVERSEAS_LAYER = "seaRoute_overseas"`
  - `isKoreanRouteId(routeId: unknown): boolean`
  - `legacyKrFeatures(features: Feature[]): Feature[]`
  - `publicLayerName(layer: string): string`（移行中は `seaRoute_overseas` → `seaRoute_KR`、ほかはそのまま）

- [ ] **Step 1: 失敗するテストを書く**

```js
test("legacyKrFeatures: 韓国だけを残す", () => {
  const f = (routeId) => ({ properties: { routeId } });
  assert.deepEqual(legacyKrFeatures([f("KR010101"), f("TW010101"), f(10101)]), [f("KR010101")]);
});
test("publicLayerName: 移行中は旧名で出す", () => {
  assert.equal(publicLayerName("seaRoute_overseas"), "seaRoute_KR");
  assert.equal(publicLayerName("seaRoute"), "seaRoute");
});
// build-public-details.test.mjs
test("buildPublicDetails: seaRoute_overseas の韓国だけを seaRoute_KR にも書く", async () => {
  // 一時フォルダに seaRoute_overseas/KR010101.json と TW010101.json を置いて実行する
  assert.deepEqual((await readdir(path.join(out, "seaRoute_overseas"))).sort(), ["KR010101.json", "TW010101.json"]);
  assert.deepEqual(await readdir(path.join(out, "seaRoute_KR")), ["KR010101.json"]);
});
```

- [ ] **Step 2:** `node --test scripts/legacy-kr.test.mjs scripts/build-public-details.test.mjs` → 失敗する
- [ ] **Step 3:** `legacy-kr.mjs` を実装する
- [ ] **Step 4:** `build-tile-geojson.mjs`: `ROUTE_LAYERS` を `seaRoute_overseas` に替え、`tiles/seaRoute_KR.geojson` を `legacyKrFeatures` から書く
- [ ] **Step 5:** `generate-lightweight-json.mjs`: `DATASETS` と `ROUTE_PAGE_LAYERS` を `seaRoute_overseas` に替え、`lightweight/seaRoute_KR.json` を韓国だけで書く。`routePages.json`・`portData.geojson` の `layer` は `publicLayerName(layer)` を通す
- [ ] **Step 6:** `build-public-details.mjs`: 韓国の details を `seaRoute_KR/` にも書く
- [ ] **Step 7:** `node --test scripts/*.test.mjs` → すべて通る
- [ ] **Step 8:** `main` の作業コピーと今のブランチで `node scripts/generate-lightweight-json.mjs` を実行して比べる → `routePages.json`・`portData.geojson`・`portPages.json`・`seaRoute_KR.json` が一致し、`seaRoute_overseas.json` は `seaRoute_KR.json` と同じ 55 件
- [ ] **Step 9:** コミット「旧レイヤー名でも韓国の航路を配信する」

### Task 3: タイルの生成と説明を合わせる

**Files:**
- Modify: `.github/workflows/deploy-r2.yml`（`Build PMTiles` に `-L seaRoute_overseas:tiles/seaRoute_overseas.geojson` を足す。`seaRoute_KR` は残す）
- Modify: `README.md`（tippecanoe の例 2 つ、軽量 JSON の生成先、`routePages.json` の説明、移行中は旧名でも配信すること）

- [ ] **Step 1:** 上の 2 ファイルを直す
- [ ] **Step 2:** `node scripts/build-tile-geojson.mjs` を実行し、`tiles/seaRoute_overseas.geojson` と `tiles/seaRoute_KR.geojson` の地物が同じ数であることを確かめる
- [ ] **Step 3:** データエディターで `KR010101` が開き、「問題あり」の件数が移行前と同じことを確かめる
- [ ] **Step 4:** コミット「海外の国内航路レイヤーをタイルに加える」→ **公開 1**（承認後）

---

## searoute（`origin/main` から worktree `searoute-overseas`、ブランチ feature/overseas-domestic）

### Task 4: レイヤーを切り替え、前の名前を読み替える

**Files:**
- Modify: `src/config/routeLayers.ts`、`src/config/layerConfig.ts:89`、`src/presentation/map/layerTiles.tsx:132`、`src/domain/routePage.ts`、`src/domain/shareContext.ts`、`src/domain/portPage.ts:138`、`src/application/portDrawerInfo.ts:45`、`src/application/viewModels/mapViewModel.ts`
- Test: `tests/domain/routePage.test.ts`、`tests/domain/shareContext.test.ts`、`tests/domain/portPage.test.ts`、`tests/application/viewModels/mapViewModel.test.ts`（なければ今ある mapViewModel のテストへ）

**Interfaces:**
- Produces（`src/domain/routePage.ts`）:
  - `RoutePageLayer = 'seaRoute' | 'seaRoute_international' | 'seaRoute_overseas'`
  - `normalizeRouteLayer(layer: string): string`（`seaRoute_KR` → `seaRoute_overseas`）
  - `normalizeRouteSourceId(sourceId: string): string`（`geojson_KR_sea_route` → `geojson_overseas_sea_route`）
  - `ROUTE_PAGE_LAYERS.seaRoute_overseas = { sourceId: 'geojson_overseas_sea_route', label: '海外の国内航路', anchorId: 'overseas' }`

設定値: `sourceLayer: 'seaRoute_overseas'`、`datasetName: 'seaRouteOverseas'`、`outlineColor: '#FFFFFF'`、`freqDefault: 1`、`freqMultZ3: 0.75`、`shareOverview: { center: [115, 15], zoom: 2 }`、一覧は `lightweight/seaRoute_overseas.json`

- [ ] **Step 1: 失敗するテストを書く**

```ts
it('旧レイヤー名の航路を新しいレイヤーとして読む', () => {
    const [record] = normalizeRoutePages({ records: [{ routeId: 'KR010101', layer: 'seaRoute_KR' }] });
    expect(record.layer).toBe('seaRoute_overseas');
});
it('前の共有 URL の sourceId を読み替える', () => {
    expect(parseShareContext('?share=route&routeId=KR010101&sourceId=geojson_KR_sea_route'))
        .toMatchObject({ routeId: 'KR010101', sourceId: 'geojson_overseas_sea_route' });
});
it('Cookie の前のレイヤー名を読み替え、重複はまとめる', () => {
    const vm = createMapViewModel({ getCookieImpl: (name) => (name === 'currentLayer' ? 'geojson_KR_sea_route,geojson_overseas_sea_route,geojson_port' : null) });
    expect(vm.getState().enabledLayers).toEqual(['geojson_overseas_sea_route', 'geojson_port']);
});
```

  港ページと港のドロワーも、`layer: 'seaRoute_KR'` の航路が `seaRoute_overseas` / `geojson_overseas_sea_route` になることを 1 件ずつ確かめる。

- [ ] **Step 2:** `npx vitest run tests/domain tests/application` → 新しいテストが失敗する
- [ ] **Step 3:** 上の設定と読み替えを実装する。Cookie は読むときに替え、次の保存から新しい名前になる
- [ ] **Step 4:** レイヤーのボタンは「海外の航路」とし、絵は韓国の図から、大陸と島と航路の簡単な世界の図に描き直す（ほかのボタンと同じ部品 `fill`・`landmass`・`voyage` を使う）
- [ ] **Step 5:** `npx vitest run` と `npm run typecheck` と `npm run lint` → すべて通る
- [ ] **Step 6:** コミット「韓国の航路を海外の国内航路レイヤーに切り替える」

### Task 5: 航路一覧を地域と国の見出しで区切る

**Files:**
- Create: `src/domain/worldRegion.ts`（国コード → 地域。ISO 3166-1 の全コード）
- Modify: `src/domain/route.ts`（`groupRowsByRegion`）、`src/domain/portPage.ts`（`regionLabel` に `Intl.DisplayNames` の予備）、`src/presentation/routeList/RouteListPage.tsx`、`src/entrypoints/routeListServices.ts:13`、`src/application/routeListPublication.ts:12`、`src/styles/tailwind.css`（見出し行。スマホのカード表示も）
- Test: `tests/domain/worldRegion.test.ts`、`tests/domain/portPage.test.ts`、`tests/domain/route.test.ts`、`tests/entrypoints/prerender.test.tsx`、`tests/e2e/route-list.spec.ts`、`tests/e2e/prerender.spec.ts:37`

**Interfaces:**
- Produces（`src/domain/worldRegion.ts`）: `WorldRegion = 'asia' | 'oceania' | 'europe' | 'north-america' | 'latin-america' | 'africa' | 'other'`、`WORLD_REGION_LABELS: Record<WorldRegion, string>`、`worldRegionOf(country: string): WorldRegion`（知らないコードは `other`）
- Produces（`src/domain/route.ts`）: `groupRowsByRegion<T extends { routeId: string }>(rows: T[]): Array<{ region: WorldRegion; countries: Array<{ country: string; rows: T[] }> }>`
- `regionLabel(region: string): string` は、`COUNTRIES` に無い国を `Intl.DisplayNames('ja', { type: 'region' })` で出す。国の形でない値はそのまま返す

表: `{ title: '海外の国内航路', shortLabel: '海外', anchorId: 'overseas', tableClassName: 'overseas-sea-route-table', infoClassName: 'information' }`

- [ ] **Step 1: 失敗するテストを書く**

```ts
it('groupRowsByRegion: 地域、国の順に並べる', () => {
    const rows = ['NZ010101', 'MO010101', 'GR010101', 'TW010101', 'AU010101', 'BN010101', 'KR010102', 'KR010101'].map((routeId) => ({ routeId }));
    const groups = groupRowsByRegion(rows);
    expect(groups.map(({ region, countries }) => [region, countries.map(({ country }) => country)])).toEqual([
        ['asia', ['KR', 'TW', 'BN', 'MO']], ['oceania', ['AU', 'NZ']], ['europe', ['GR']],
    ]);
    expect(groups[0].countries[0].rows.map(({ routeId }) => routeId)).toEqual(['KR010102', 'KR010101']);
});
it('worldRegionOf: 迷う国と領土', () => {
    expect(['TR', 'RU', 'CY', 'NC', 'GL', 'PR', 'RE', 'ZZ'].map(worldRegionOf))
        .toEqual(['asia', 'asia', 'europe', 'oceania', 'north-america', 'latin-america', 'africa', 'other']);
});
it('regionLabel: 表に無い国も日本語で出す', () => {
    expect(regionLabel('FJ')).toBe('フィジー');
    expect(regionLabel('KR')).toBe('韓国');
});
```

  prerender のテスト: 海外の表に、地域の見出し `アジア（N）`（`id="asia"`）と国の見出し `韓国（N）`（`id="korea"`）があること。e2e: 「釜山」で検索するとアジアと韓国の見出しだけが見えること。

- [ ] **Step 2:** `npx vitest run tests/domain/route.test.ts tests/domain/worldRegion.test.ts tests/domain/portPage.test.ts tests/entrypoints/prerender.test.tsx` → 失敗する
- [ ] **Step 3:** 実装する。見出しは海外の表だけに付け、地域は `<tr class="region-row">`、国は `<tr class="country-row">`、中はどちらも `<th colSpan={表示列の数} scope="rowgroup">` とする。`id` は地域が `WorldRegion` の値、韓国が `korea`、ほかの国は `country-` + 国コードの小文字。地域が 2 つ以上あるときだけ、地域へ飛ぶチップを件数付きで出す
- [ ] **Step 4:** `npx vitest run` → すべて通る。`npx playwright test tests/e2e/route-list.spec.ts tests/e2e/prerender.spec.ts --trace off` → 通る
- [ ] **Step 5:** PC とスマホの幅で画面を撮り、見出しとカード表示を確かめる
- [ ] **Step 6:** 仮の海外航路 3,000 件で一覧を作り、HTML の大きさ（gzip 後）と、スマホ相当の速さで検索 1 文字ごとの反応を測って記録する。500KB か 200 ミリ秒を超えたら、国を足す前に別ページ案を出す（移行そのものは続けてよい）
- [ ] **Step 7:** コミット「航路一覧の海外の国内航路を地域と国で区切る」

### Task 6: 文言をそろえる

**Files:**
- Modify: `src/presentation/infoPages/DataPage.tsx:12`、`src/presentation/infoPages/GuidePage.tsx:39`、`public/llms.txt:5,10`、`docs/searoute-spec.md`（99・175・294・473・533・544・684・873 行の韓国の記述）
- Test: `tests/e2e/info-pages.spec.ts:23`

- [ ] **Step 1:** 「韓国の航路」「韓国国内航路」を「海外の国内航路」に替える。台湾の公開までは「海外の国内航路（韓国）」とし、まだない国があるように読ませない
- [ ] **Step 2:** `git grep -nE "KR_sea_route|seaRoute_KR|sea-route-KR|韓国国内航路"` → 残るのは読み替えとそのテストだけ
- [ ] **Step 3:** `npm run build` と `npx vitest run` → 通る。`/route/KR010101/` のページができ、地図へのリンクが `sourceId=geojson_overseas_sea_route` になっている
- [ ] **Step 4:** コミット「海外の国内航路に合わせて文言を直す」→ **公開 2**（承認後）

---

## searoute-pmtiles（公開 2 の確認後）

### Task 7: layer の名前を切り替える

**Files:**
- Modify: `scripts/legacy-kr.mjs`・`scripts/generate-lightweight-json.mjs`（`publicLayerName` とその呼び出しを消す）
- Test: `scripts/legacy-kr.test.mjs`

- [ ] **Step 1:** `publicLayerName` とそのテストを消す
- [ ] **Step 2:** `node --test scripts/*.test.mjs` → 通る。`routePages.json` の韓国 55 件の `layer` が `seaRoute_overseas` になっている
- [ ] **Step 3:** コミット「航路ページのレイヤー名を seaRoute_overseas に切り替える」→ **公開 3**（承認後）。台湾のデータはここから足せる

旧レイヤーの配信（`legacy-kr.mjs` とタイルの `-L seaRoute_KR`）は、公開 2 から 30 日以上たってから別の変更で消す。
