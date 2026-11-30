# searoute-pmtiles

このリポジトリは、航路データを PMTiles 形式で配布するためのデータ一式を管理します。
GeoJSON からベクタタイルを生成し、各レイヤーに対応する詳細 JSON とあわせて Cloudflare R2 へ公開する前提の構成です。

## 含まれるデータ

- `geojson/`: PMTiles の元になる GeoJSON データ
- `searoute.pmtiles`: GeoJSON から生成した配布用 PMTiles
- `details/`: 各レイヤーに対応する詳細情報 JSON
- `ports/ports.geojson`: 乗り場マスター（港の位置）
- `.github/workflows/deploy-r2.yml`: `main` への push を契機に R2 へ差分アップロードする Workflow

## PMTiles の生成


```
tippecanoe -zg -o searoute.pmtiles --force \
	-L seaRoute:geojson/seaRoute.geojson \
	-L seaRoute_limited:geojson/seaRoute_limited.geojson \
	-L seaRoute_international:geojson/seaRoute_international.geojson \
	-L seaRoute_KR:geojson/seaRoute_KR.geojson

docker run --rm \
	-v "$PWD:/data" \
	protomaps/go-pmtiles@sha256:dcec7fe1bdd371e28289f2e7cef419a0a402289e02640c094570d54beb29fa8a \
	verify /data/searoute.pmtiles
```

補足:

- 基準は `tippecanoe 2.79.0` です。
- 必要なら固定ズームも使えます（例: `-Z0 -z12`）。

```
tippecanoe -Z0 -z12 -o searoute.pmtiles --force \
	-L seaRoute:geojson/seaRoute.geojson \
	-L seaRoute_limited:geojson/seaRoute_limited.geojson \
	-L seaRoute_international:geojson/seaRoute_international.geojson \
	-L seaRoute_KR:geojson/seaRoute_KR.geojson
```

## 港（乗り場）データ

`ports/ports.geojson` は乗り場 1 件 1 地物の GeoJSON です。航路の details は次の 2 つでこれを参照します。

- `portIds`: 主な港（乗り降りできて行き先として探される港）の ID の並び。通過するだけの港や見どころは入れない
- `altPorts`: 条件付きで使う港 `[{ "portId": "…", "note": "荒天時はこちらに発着" }]`。条件は自由に書く（任意）

- `portId`: 乗り場 ID。国内は `JP` + 都道府県コード 2 桁 + 連番 3 桁（例 `JP23012`）、海外は国コード + `00` + 連番 3 桁（例 `KR00012`）。一度付けた ID は変えず、廃止しても再利用しない
- `name`: 乗り場名
- `placeId`: 所属する地名（`ports/places.json` の ID。港ページの単位）
- `source`: `own`（待合所の位置で自作）/ `ksj`（国土数値情報（港湾データ）由来）/ `draft`（航路線の端点から仮置き。待合所へ動かして `own` にする）
- `guide`: 乗り場の案内（分かりにくい乗り場だけ。港ページに出す）
- `info`: 補足（同名の乗り場の区別など、内部用）

`ports/places.json` は地名マスターです。港ページは地名 1 件につき 1 ページで、同じ地名の乗り場をまとめて表示します。

- `placeId`: 地名 ID（港ページの URL `/port/<placeId>/`）。ローマ字 + 都道府県（海外は国コード）。例 `himakajima-aichi`、`hakodate-hokkaido`、`busan-kr`。公開後は変えない
- `name`: 地名（ページの見出し）
- `kind`: `island`（島）/ `town`（まち）
- `region`: 都道府県コード 2 桁、または国コード

`scripts/build-places.mjs` は OpenStreetMap（Overpass API）の島・市町村から地名の下書きを作る一度限りのスクリプトです（結果は `ports/places-report.md`）。

確認と修正は `editor/port-review.html`（港データ確認ツール）で行います。Chrome / Edge でファイルを開き、「フォルダを開く」でこのリポジトリを選ぶと、確認が必要な項目（照合の怪しい端点・draft・未使用の乗り場・乗り場 1 件の航路・ksj の位置）を一覧と地図で確認できます。

- 乗り場：名前・出典・地名 ID の編集、ドラッグで待合所へ移動（`own` になる）、右クリックで追加、未使用なら削除
- 航路：`portIds` の追加・削除・並べ替え、`altPorts` の追加・条件の記入、線の向きの反転（geojson は該当行だけ書き換える）
- 地名：乗り場の地名を候補から選ぶ・新しい地名を登録、「地名」タブで名前・種別・ID を編集
- 確認済みの印は `ports/review-state.json`、削除した乗り場 ID は `ports/retired.json` に記録する（ID は再利用しない）

背景は国土地理院の航空写真と OSM を切り替えられます。QGIS で `ports/ports.geojson` を直接編集してもかまいません。

`scripts/migrate-ports.mjs` は旧 `portData.geojson` からの一度限りの移行スクリプトです（結果は `ports/migration-report.md`）。

## 軽量 JSON の生成

以下のコマンドで、GeoJSON の各レイヤーを `routeId` 単位で 1 件に集約した軽量 JSON を生成します。
`details/<layer>/<routeId>.json` を `routeId` で左結合し、座標データは含みません。

レコードは次の項目のみを出力します。

- GeoJSON 由来: `routeId`
- details 由来: `businessName`, `routeName`, `info`, `shipName`, `note`（存在する場合のみ。`note` は `season`: 季節運航 / `suspend`: 運休）

`url` は容量を抑えるため含めません。生成スクリプトを変更して main に push すると、GitHub Actions が軽量 JSON を作り直して R2 に反映します。

```
node scripts/generate-lightweight-json.mjs
```

生成先:

- `lightweight/seaRoute.json`
- `lightweight/seaRoute_limited.json`
- `lightweight/seaRoute_international.json`
- `lightweight/seaRoute_KR.json`
- `lightweight/routePages.json`（航路詳細ページ用の集約 JSON。`seaRoute` / `seaRoute_international` / `seaRoute_KR` の全航路を routeId 昇順で収録し、details の全項目と発着港 `ports`（名称・座標）を含む。`seaRoute_limited` は含まない。routeId がレイヤーをまたいで重複すると生成を失敗させる）

## 詳細 JSON への bbox 付与

以下のコマンドで、GeoJSON の各レイヤーから `routeId` 単位に座標の bounding box（矩形範囲）を算出し、
`details/<layer>/<routeId>.json` に `bbox: [minLon, minLat, maxLon, maxLat]` として追記・更新します。

```
node scripts/add-bbox-to-details.mjs
```

GeoJSON 側に対応する `routeId` が存在しない details ファイルは更新されず、実行ログに件数が表示されます。

## 詳細 JSON の URL 健全性チェック

以下のコマンドで、全 `details/**/*.json` の `url` フィールドに HTTP リクエスト（HEAD、失敗時は GET にフォールバック）を送り、
到達可否をまとめてチェックします。

```
node scripts/check-details-urls.mjs
```

結果はコンソールに一覧表示されるほか、`url-health-report.json` に詳細（layer, routeId, url, status, error）を出力します。
1件でも失敗があれば終了コードが非0になります。
既定では進捗ログも NG のみ表示します。OK も含めて表示したい場合は `--verbose` を付けてください。

```
node scripts/check-details-urls.mjs --verbose
```

## デプロイ

GitHub Actions で `main` ブランチへの push 時に以下を Cloudflare R2 へ同期します。

- `searoute.pmtiles`
- `details/`
- `geojson/`
- `lightweight/`

認証には GitHub Secrets に登録した R2 のアクセス情報を使用します。

### Cloudflare Pages の再ビルド

R2 への同期後（`geojson/` または `details/` に変更があった場合）、Cloudflare Pages の Deploy Hook を呼び出してサイトを再ビルドします。
サイトはビルド時に `lightweight/*.json` を取得するため、この再ビルドで新しいデータが反映されます。

1. Cloudflare ダッシュボードで対象の Pages プロジェクトを開く
2. Settings > Builds & deployments > Deploy hooks で「Add deploy hook」を選び、ブランチに `main`（本番ブランチ）を指定して発行する
3. 発行された URL を、このリポジトリの GitHub Actions Secret `CF_PAGES_DEPLOY_HOOK` に登録する（Settings > Secrets and variables > Actions）

Secret が未設定の場合は警告を出して再ビルドをスキップします（ワークフローは失敗しません）。
