# 港・周遊船の PMTiles 化と広域タイルの軽量化 実装計画

> **For agentic workers:** superpowers:executing-plans で上から順に進める。

**Goal:** 港・周遊船を `searoute.pmtiles` から描き、広域のタイルから使わない文字情報を除く。

**Architecture:** データ側は `scripts/build-tile-geojson.mjs` が tippecanoe に渡す GeoJSON を `tiles/` に作る。サイト側は点をベクタータイルから描き、詳細はタップ時に JSON で読む。同じタイルの取得は PMTiles の読み込み口で 1 回にまとめる。

**Tech Stack:** Node（標準ライブラリのみ）・tippecanoe 2.79.0 / React・TypeScript・MapLibre・vitest・Playwright

**Spec:** `docs/superpowers/specs/2026-12-23-light-tiles-design.md`

## Global Constraints

- 港は `minzoom` 7、`portName` はズーム 8 から。周遊船はズーム 7 から（`portId`・`portName`・`cruiseIds` カンマ区切り）
- ズーム 0〜5 の航路から除くのは `routeName`・`portName1`・`portName2` だけ
- `geojson/` は変えない。`portData.geojson`・`geojson/seaRoute_cruise.geojson` の配信は続ける
- 公開は データ 1 → サイト → データ 2 の順。マージはそのつど確認を取る

## Review Focus

- 周遊船の詳細 JSON が 1 件も読めない → 乗り場の情報を開く（Task 4）
- 港データが読めないときのタップ → タイルの名前と座標で開く（Task 4）
- 同じタイルを取得中に片方の表示だけ消した → もう片方の取得は止まらない（Task 2）
- 航路名のないタイルで「近くの航路」を開く → 詳細 JSON の名前が出る（Task 5）
- 読み込み中に別のものをタップ → 後から選んだほうだけが出る（Task 4）

### Task 1: タイル用 GeoJSON（searoute-pmtiles・データ 1）

**Files:** Create `scripts/build-tile-geojson.mjs`・`scripts/build-tile-geojson.test.mjs` / Modify `.github/workflows/deploy-r2.yml`・`.gitignore`・`README.md`

**Produces:** `buildPortTiles(portsGeojson)`・`buildCruiseTiles(cruiseGeojson, portsGeojson)`（地物の配列を返す）。出力は `tiles/port.geojson`・`tiles/seaRoute_cruise.geojson`

- [ ] テスト（ズームごとの属性・同じ乗り場がまとまる・乗り場のない周遊船はエラー）→ 失敗を確認 → 実装 → 通過
- [ ] workflow: 点の生成を tippecanoe の前に置き、`ports/ports.geojson`・スクリプトの変更でもタイルを作り直す
- [ ] 実データで tippecanoe を通し、試作と同じ大きさになることを確認 → コミット

### Task 2: 同じタイルを 1 回だけ取る（searoute）

**Files:** Create `src/adapters/map/sharedTileLoader.ts`・`tests/adapters/map/sharedTileLoader.test.ts` / Modify `pmtilesLayerAdapter.ts`（`setupPmtilesProtocol`）

**Produces:** `shareTileRequests(load, { maxTiles = 64 } = {}): load`（`load(params, abortController) => Promise<{ data }>`）

- [ ] テスト: 同時・直後の同じ URL は 1 回だけ取る／返すデータは毎回別のコピー／片方を中止しても止まらず、全員が中止したら止める／失敗は残さない／`type: 'json'` は素通し → 実装

### Task 3: 点をベクタータイルから描く（searoute）

**Files:** Modify `geoJsonLayerAdapter.ts`・`src/config/routeLayers.ts`（`UNIFIED_PMTILES_PATH` を export）・`src/domain/seaRoute.ts`・`src/application/ports.ts` / Test `geoJsonLayerAdapter.test.ts`

**Produces:** `CruiseClickEvent = { portId: string; cruiseIds: string[]; portName: string; coordinates: LngLat }`、`parseCruiseIds(value: unknown): string[]`

- [ ] テスト: 両レイヤーのソースが `pmtiles://`、`source-layer`・`minzoom: 7` → 実装。`groupCruisesByPort`・`cruiseDetailsFromProperties` を消す

### Task 4: タップ時に詳細を読む（searoute）

**Files:** Create `src/adapters/data/cruiseDetailsRepository.ts` とテスト / Modify `ports.ts`・`drawerUseCases.ts`・`mapServices.ts`

**Produces:** `CruiseDetailsRepository { loadCruise(cruiseId: string): Promise<CruiseDetails | null> }`（失敗は残さず、次のタップで読み直す）

- [ ] テスト: 1 件・複数・一部失敗・全部失敗・座標は港データから・後から選んだほうが勝つ → 実装

### Task 5: 航路名を詳細 JSON で補う（searoute）

**Files:** Modify `drawerUseCases.ts`・`DrawerBody.tsx` / Test `drawerUseCases.test.ts`・`detailDrawer.test.tsx`

**Produces:** `fillRouteNames(properties: RouteProperties, details: RouteDetails): RouteProperties`（`src/domain/seaRoute.ts`）

- [ ] テスト: 名前がなければ詳細から・あればそのまま／近くの航路も補う／区間の港名がなければ「選択部分」を出さない → 実装
- [ ] 型チェック・lint・vitest・E2E、実画面で確認 → PR

### Task 6: 広域の航路から文字を除く（searoute-pmtiles・データ 2、サイト公開後）

- [ ] `buildRouteTiles(geojson)`: ズーム 0〜5 は 3 項目を除いた地物、6〜14 は元のまま。テスト → 実装 → workflow の入力を `tiles/` に替える → 大きさを測る → PR
