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

先に `node scripts/build-tile-geojson.mjs` で `tiles/`（git に入れない）へタイル用の GeoJSON を作ります。地図に描くのに要る項目だけを持たせ、詳しい情報はサイトがタップ時に JSON で読みます。

- 航路: ズーム 5 までは `routeName`・`portName1`・`portName2` を除く
- `port`: ズーム 7 は `portId` だけ、8 からは `portName` も持つ
- `seaRoute_cruise`: ズーム 7 から。乗り場ごとに 1 点で、`portId`・`portName`・`cruiseIds`（カンマ区切り）を持つ

```
node scripts/build-tile-geojson.mjs

tippecanoe -zg -o searoute.pmtiles --force \
	-L seaRoute:tiles/seaRoute.geojson \
	-L seaRoute_limited:tiles/seaRoute_limited.geojson \
	-L seaRoute_international:tiles/seaRoute_international.geojson \
	-L seaRoute_overseas:tiles/seaRoute_overseas.geojson \
	-L seaRoute_KR:tiles/seaRoute_KR.geojson \
	-L seaRoute_cruise:tiles/seaRoute_cruise.geojson \
	-L port:tiles/port.geojson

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
	-L seaRoute:tiles/seaRoute.geojson \
	-L seaRoute_limited:tiles/seaRoute_limited.geojson \
	-L seaRoute_international:tiles/seaRoute_international.geojson \
	-L seaRoute_overseas:tiles/seaRoute_overseas.geojson \
	-L seaRoute_KR:tiles/seaRoute_KR.geojson \
	-L seaRoute_cruise:tiles/seaRoute_cruise.geojson \
	-L port:tiles/port.geojson
```

## 観光周遊船データ

同じ港に戻ってくる遊覧船・観光クルーズを、発着の乗り場 1 点で持ちます（線は引かない）。

- `details/seaRoute_cruise/<cruiseId>.json`: 1 事業者 × 1 発着乗り場ごとに 1 件。`cruiseId` は `CR` + 乗り場 ID と同じ地域コード（国内は `JP` + 都道府県コード 2 桁、海外は国コード + `00`）+ 連番 3 桁（例 `CRJP04001`、`CRKR00001`）。一度付けた ID は変えず、再利用しない
  - `businessName`・`cruiseName`（地図のラベル）・`portId`（`ports/ports.geojson`）・`water`（`sea` / `lake` / `river`）・`url`・`lastChecked` は必須
  - `season`（運航期間・月単位）・`courses`（`name`・`durationInfo`・`fare`・`spots`・`season` の配列。1 コースでも配列）・`shipName`・`info`・`wikipedia`・`color` は任意
  - 車・バイク・自転車・`freq` は持たない。廃止したら `status: "closed"` と `closedDate` を付ける（点から外れる）
- `geojson/seaRoute_cruise.geojson`: details と乗り場マスターから作る点（`cruiseId`・`businessName`・`cruiseName`・`portId`・`color` と、ドロワー用の `water`・`url`・`season`・`shipName`・`info`・`courses`・`wikipedia`。`courses`・`wikipedia` は JSON 文字列）。手で編集せず、details を直したら作り直す（データエディターで周遊船を保存したときも、点が変わるときだけ作り直す）

```
node scripts/build-cruise-geojson.mjs          # 点を作る（--check で検証だけ、--list で乗り場未登録を表示）
```

データエディターで保存したときも同じ処理が走ります。スクリプトもそのまま使えます。

PMTiles では点が低ズームで間引かれないよう `-r1` を付けています（線のレイヤーには影響しない）。

## 港（乗り場）データ

`ports/ports.geojson` は乗り場 1 件 1 地物の GeoJSON です。航路の details は次の 2 つでこれを参照します。

- `portIds`: 主な港（乗り降りできて行き先として探される港）の ID の並び。通過するだけの港や見どころは入れない
- `altPorts`: 条件付きで使う港 `[{ "portId": "…", "note": "荒天時はこちらに発着" }]`。条件は自由に書く（任意）

- `portId`: 乗り場 ID。国内は `JP` + 都道府県コード 2 桁 + 連番 3 桁（例 `JP23012`）、海外は国コード + `00` + 連番 3 桁（例 `KR00012`）。一度付けた ID は変えず、廃止しても再利用しない
- `name`: 乗り場名
- `placeId`: 所属する地名（`ports/places.json` の ID。港ページの単位）
- `source`: `own`（待合所の位置で自作）/ `draft`（航路線の端点から仮置き。待合所へ動かして `own` にする）
- `guide`: 乗り場の案内（分かりにくい乗り場だけ。港ページに出す）
- `info`: 補足（同名の乗り場の区別など、内部用）

`ports/places.json` は地名マスターです。港ページは地名 1 件につき 1 ページで、同じ地名の乗り場をまとめて表示します。ページを作るのは、発着する航路（`seaRoute_limited` を除く）が 2 本以上の地名と `page: true` の地名です。

- `placeId`: 地名 ID（港ページの URL `/port/<placeId>/`）。ローマ字 + 都道府県（海外は国コード）。例 `himakajima-aichi`、`hakodate-hokkaido`、`busan-kr`。公開後は変えない
- `name`: 地名（ページの見出し）
- `kind`: `island`（島）/ `town`（まち）
- `region`: 都道府県コード 2 桁、または国コード
- `page`（任意）: `true` なら港の一覧に載せる（代表的な港・島。航路が 1 本でもページを作る）。それ以外の地名には書かない。データエディターの地名の画面で切り替える

`scripts/build-places.mjs` は OpenStreetMap（Overpass API）の島・市町村から地名の下書きを作る一度限りのスクリプトです（結果は `ports/places-report.md`）。

確認と修正は `editor/index.html`（データエディター）で行います。Chrome / Edge でファイルを開き、「フォルダを開く」でこのリポジトリを選びます。画面は「航路」「周遊船」「港」「地名」と「Claude確認」の 5 つのタブで、編集パネルには一度に 1 件だけ（航路は青・周遊船は赤・港は緑・地名は紫の色帯。「← … に戻る」で元の画面へ）を出します。

- 共通：「再読み込み」でデータ・URL チェックの結果・判定ルール（`core.js`・`cruise-core.js`）を読み込み直し、問題を調べ直す（QGIS やスクリプトでの変更を取り込む。問題の件数の変化を下に出す）。URL への接続は確かめ直さないので、先に `node scripts/check-details-urls.mjs` を実行する。画面そのものの変更はブラウザの再読み込み（F5）で取り込む。保存の前に、読み込んだあとでほかで変更されたファイルがないか確かめ、あれば上書きしてよいか聞く。左の列の幅と、一覧・編集欄の高さは境目のドラッグで変えられる（一覧と編集欄の境目はダブルクリックで一覧を最小にする・戻す）
- 共通：「JSON で編集」で details をそのまま書き換え、「複製」で航路・周遊船を写して新規にできる
- 共通：どのタブも「すべて」「問題あり」（航路と周遊船は「確認日が古い・なし」も）で絞り込む。上の検索欄は、名前・ID のほか、一覧の 2 行目に出ている内容でも探せる
- 共通：「メモ」（`memo`）に調査メモを書ける。サイトへは配信しないが、details は公開リポジトリにあるので、公開してよいことだけを書く
- 背景は「航空写真」「地図（地理院）」「地図（世界）」を切り替えられる。土台は OpenFreeMap（OSM データ・キー不要）の世界地図で、その上に日本周辺だけ国土地理院の航空写真・標準地図を重ねる（OSM 本家のタイルは `file://` から開くと Referer がなく 403 になるため使わない）

航路タブ:

- 「すべて」に全航路を確認日（`lastChecked`）の古い順に全件出す。レイヤーで絞り込める。「確認日が古い・なし」は、選んだ日数（180 日など）より古いものと、確認日のないもの
- 事業者名・航路名・URL・運航状態・便数・運航頻度・車／バイク／自転車・船名・紹介文・乗船時間・Wikipedia・廃止・確認日を編集できる。「確認日を今日にして次へ」で順に確認できる
- `portIds` の追加・削除・並べ替え、`altPorts` の追加・条件の記入、線の向きの反転（geojson は該当行だけ書き換える）
- 線の形：航路の「線」で「形を編集」を押すと、頂点のドラッグで移動（乗り場・ほかの線の端に吸着。Alt を押しながらだと吸着しない）、辺の中点のドラッグで頂点を追加、頂点の右クリックで削除ができる。Ctrl+Z（または「元に戻す」）で 1 手ずつ戻せる。geojson はその線の行の座標だけを書き換え（さわっていない頂点の数値はそのまま）、details の `bbox` も合わせて直す。Esc で編集を終わる
- 地図の表示（線の太さ・休止中・車などの絞り込み）は geojson の線の `businessName` / `routeName` / `freq` / `car` / `bike` / `bicycle` / `note` から作られるため、これらを変えると、その航路の全ての線にも同じ値を書く
- `freq` / `car` / `bike` / `bicycle` / `note` は線ごとに違ってよい（フェリーと高速船で通る区間が違う場合など）。「線」の欄で 1 本ずつ変えると、詳細は線のまとめに自動でそろう。まとめ方：便数・車・バイク・自転車は線の最大値（1 本でも可なら可。未記入の線は無視）、運航状態は通常の線が 1 本でもあれば通常、なければ季節運航、全部運休なら運休。線ごとに違う項目は、詳細側を変えても線は書き換えない。詳細が線のまとめと合わないときは「問題あり」に入れず、「確認」として航路の一覧と詳細欄に出す（どちらかに合わせるボタンあり）
- 地図上の航路の線をクリックすると、その航路を開いて移動する（線が重なっているときは候補から選ぶ）。乗り場（港）をクリックしても航路は開かず、その港を開く
- 「問題あり」の種類「端点の照合」：線の端の近くに、その航路の乗り場がない・港名が違うものを出す。主線から分かれるところだけを描いた枝線は、端が同じ航路のほかの線に乗っていて（1m 以内）、線をたどると港名どおりの乗り場（表記が違うときは、同じ港名の線の端が乗り場のそば）に着けば出さない。乗り場名は「笠岡（伏越）」「壱岐（郷ノ浦）」のように区別を添えてよく、かっこの外・中のどちらかが線の港名と同じなら合っているとみなす。ただし車・バイク・自転車で絞り込むと主線が消えて途切れる枝線は出すので、港から描き直す
- 「問題あり」：種類（URL に届かない・端点の照合・主な港が足りない・データの不足・食い違い）で絞り込める。詳細データや線がない、必須項目が空、主な港が 2 件ない、bbox が線と合わない（ボタンで作り直せる）、事業者名・航路名が線と違う、URL に届かない（`url-health-report.json` がある場合。`node scripts/check-details-urls.mjs` で作る）。URL が未チェックの航路は「すべて」に「確認：URL が未チェック」と出す（「未チェック」「404」などでも絞り込める）
- 廃止した航路は線を `geojson/<layer>_closed.geojson`（例 `seaRoute_closed.geojson`）に移し、details に `status: "closed"` と `closedDate` を付ける。`_closed` のファイルは PMTiles に入れないので地図には出ない。ツールでは灰色の破線で表示だけする

周遊船タブ:

- 事業者名・周遊船名・乗り場（「地図で選ぶ」で地図上の乗り場を選べる）・水域・URL・運航期間・コース（`courses`）・船名・情報（`info`）などを編集できる。新規追加と複製ができる
- 「廃止」で `status: "closed"` と `closedDate` が付く（点から外れる）。削除できるのは、読み込み後にエディターで作った周遊船だけ
- 保存すると details を書き、`geojson/seaRoute_cruise.geojson` は内容が変わるときだけ作り直す

Claude確認タブ:

- Claude が加えた変更・追加・質問・見送った候補を 1 件ずつ見て、返事を書く。項目ごとに前の値と今の値・メモ・根拠のリンクを出し、その下のいつもの編集欄でそのまま直せる（「今」には直した値が出る）
- 「OK にして次へ」、「元に戻す」（その項目の値をすぐ前の値に戻す。もう一度押すと変更後に戻る）、追加の項目は「いらない」（印だけ。データは消さない）、コメント。保存すると返事を書き出す
- 項目は `tools/review/items.json`（Claude が書く）、返事は `tools/review/replies.json`（エディターが書く）。`tools/` は git に入れないので、この PC だけで使う。ファイルがなければ 0 件

港タブ:

- 「問題あり」：仮置き（`draft`）の乗り場と、未使用の乗り場。種類で絞り込める
- 名前・出典・地名 ID の編集、ドラッグで待合所へ移動（`own` になる）、右クリックで追加、未使用なら削除。周遊船が使う乗り場は「未使用」に出さず、削除もできない
- 地図の乗り場の色：自作（`own`）は緑、仮置き（`draft`）はオレンジ。周遊船が使う乗り場は赤い輪で囲む
- 地名：乗り場の地名を候補から選ぶ・新しい地名を登録する
- 港ページは日本の島・まちが対象なので、港・地名の確認は既定で日本に関わる分だけを出す（日本の乗り場に発着しない航路と、その乗り場・地名は「国外完結も表示」で出る）。国外の乗り場・地名のデータは消さずに残す
- 確認済みの印は `ports/review-state.json`、削除した乗り場 ID は `ports/retired.json` に記録する（ID は再利用しない）

地名タブ:

- 「すべて」に地名を都道府県ごとに並べ、入っている乗り場の名前も出す（乗り場名でも絞り込める）。選ぶと名前・種別・ID・港一覧に載せるかを編集できる
- 「問題あり」：地名のない乗り場、未登録の地名 ID、乗り場のない地名など

QGIS で `ports/ports.geojson` を直接編集してもかまいません。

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
- `lightweight/seaRoute_overseas.json`（海外の国内航路。国は routeId の先頭 2 文字で分ける）
- `lightweight/seaRoute_KR.json`（移行中だけ。`seaRoute_overseas` の韓国の分を前のレイヤー名でも配信する。詳細 JSON とタイルも同じ。処理は `scripts/legacy-kr.mjs`）
- `lightweight/routePages.json`（航路詳細ページ用の集約 JSON。`seaRoute` / `seaRoute_international` / `seaRoute_overseas` の全航路を routeId 昇順で収録し、details の全項目と発着港 `ports`（名称・座標）を含む。`ports` は details の `portIds` と `ports/ports.geojson` から作り、線の端（1.5km 以内）に近い乗り場から順に並べる。`portIds` がない、またはマスタにない ID がある航路だけ、線の `portName1` / `portName2` と端の座標から作る。`seaRoute_limited` は含まない。移行中は `seaRoute_overseas` の `layer` を `seaRoute_KR` と書く。routeId がレイヤーをまたいで重複すると生成を失敗させる）
- `lightweight/overseasCountries.json`（地図の移動ボタン用。海外の国内航路がある国と、選んだときに映す範囲 `bbox`。国の形は `scripts/country-shape.json`（OpenStreetMap の国境から作成。韓国の範囲に竹島は入れない）、計算は `scripts/overseas-countries.mjs`。形のない国は航路の範囲）
- `lightweight/portData.geojson`（サイトの港マーカー用。`ports/ports.geojson` から `portId`・`portName`（乗り場名）・座標だけを残したもの）
- `lightweight/portPages.json`（港ページ用。`places`：航路のある地名すべて（`hasPage`・`featured`＝港一覧に載せる・`routeIds`）、`pages`：ページを作る地名（航路 2 本以上か `page: true`）ごとの乗り場・発着する航路（その地名の乗り場 `portIds`・行き先の地名 `dests`）・行き先の乗り場 `destPorts`。航路名などは `routePages.json` を routeId で引く）

## 詳細 JSON への bbox 付与

以下のコマンドで、GeoJSON の各レイヤーから `routeId` 単位に座標の bounding box（矩形範囲）を算出し、
`details/<layer>/<routeId>.json` に `bbox: [minLon, minLat, maxLon, maxLat]` として追記・更新します。

```
node scripts/add-bbox-to-details.mjs
```

GeoJSON 側に対応する `routeId` が存在しない details ファイルは更新されず、実行ログに件数が表示されます。

## 詳細 JSON の URL 健全性チェック

以下のコマンドで、全 `details/**/*.json` の `url` フィールドに HTTP リクエスト（HEAD、失敗時は GET でやり直す。中間証明書を送らないサーバーもブラウザと同じく開けるよう、OS の証明書ストアも使う）を送り、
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
- `details/`（`scripts/build-public-details.mjs` で、地図で使わない `description`・`memo` を除いたもの）
- `lightweight/`

認証には GitHub Secrets に登録した R2 のアクセス情報を使用します。

### サイトの再ビルド

R2 への同期後（`geojson/` または `details/` に変更があった場合）、Cloudflare Workers Builds の Deploy Hook を呼び出してサイトを再ビルドします。

配信ファイルには `Cache-Control: public, max-age=600` を付け、ブラウザに 10 分だけ保存させます。Windows の Chrome・Edge では、pmtiles ライブラリの仕様により `searoute.pmtiles` は保存されません。
サイトはビルド時に `lightweight/*.json` を取得するため、この再ビルドで新しいデータが反映されます。

1. Cloudflare ダッシュボードで Worker `searoute` を開く
2. 「設定」の「ビルド」にあるデプロイ フックで「追加」を選び、ブランチに `main`（本番ブランチ）を指定して発行する
3. 発行された URL を、このリポジトリの GitHub Actions Secret `CF_PAGES_DEPLOY_HOOK` に登録する（名前は Pages の頃のまま。Settings > Secrets and variables > Actions）

Secret が未設定の場合は警告を出して再ビルドをスキップします（ワークフローは失敗しません）。

## ライセンス

- データ（`geojson/`・`details/`・`ports/`、生成した軽量 JSON・`searoute.pmtiles`）：[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)（全文は [LICENSE-ODbL.txt](LICENSE-ODbL.txt)）
- コード（`scripts/`・`editor/`・`.github/` など）：MIT License

航路の線・港の位置・地名の一部は、OpenStreetMap のデータをもとに作成しています（[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)、ODbL）。紹介文など、データの中身も同じ条件で利用できます。

データを使うときは、次の条件を守ってください。

- クレジット「@yy_kuso」「© OpenStreetMap contributors」と、ODbL であることを表示する
- データを改変して公開するとき、または改変したデータを使ったサービスなどを公開するときは、改変したデータも ODbL で提供する

例：航路データ: [@yy_kuso](https://x.com/yy_kuso)、[© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)（[ODbL](https://opendatacommons.org/licenses/odbl/1-0/)）を加工して作成

Copyright (c) 2026 [@yy_kuso](https://x.com/yy_kuso)
