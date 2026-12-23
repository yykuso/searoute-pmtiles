# 港・周遊船を PMTiles に入れ、広域のタイルを軽くする（設計）

対象: searoute-pmtiles（タイル生成・配信）と searoute（地図・ドロワー）

## 目的

- 港と周遊船の丸を、GeoJSON の一括読み込みではなく `searoute.pmtiles` から描く
- 将来、港・周遊船を初期表示にしても、最初の表示が重くならないようにする
- 広域のタイルから、画面に出ない文字情報を除く

## しないこと

- 港・周遊船を初期表示に変えること（今回は初期設定オフのまま）
- 丸や線のデザイン、名前の出るズームの変更
- 航路・港の個別ページの地図の変更（港は HTML に入っている座標で描いており、タイルの港は使わない）

## 今の状態

- `seaRoute_cruise` レイヤーは詳細（コース・料金・Wikipedia など）を全部持ったままタイルに入っているが、サイトは使わず `geojson/seaRoute_cruise.geojson` を読んでいる
- 港は `lightweight/portData.geojson`（1,342 件・gzip 63KB）を一括で読む。周遊船をオンにすると、港のデータと周遊船の GeoJSON（44KB）の両方を読む
- 航路の線は、全ズームで事業者名・航路名・区間の港名を持っている

## 検討した案

| 案 | 内容 | 判断 |
|---|---|---|
| A | `searoute.pmtiles` に最小限の情報だけ入れる | **採用**。ズームで中身を分ければ、広域は航路だけのときと同じ重さになる |
| B | `points.pmtiles` に分ける | A で十分軽くなった。初期表示にするなら分ける利点もない |
| C | 詳細も全部タイルに入れる | 全国表示が 163KB に増える |

## タイルの中身

| レイヤー | ズーム 0〜5 | 6 | 7 | 8〜14 |
|---|---|---|---|---|
| 航路（全レイヤー） | `routeName`・`portName1`・`portName2` を除く | 全部 | 全部 | 全部 |
| `port`（新規） | なし | なし | `portId` | `portId`・`portName` |
| `seaRoute_cruise` | なし | なし | `portId`・`portName`・`cruiseIds` | 同じ |

- `businessName` はズーム 4 から線の名前に使うので残す。航路名はズーム 6 から
- 周遊船は乗り場ごとに 1 点にまとめ、`cruiseIds` はカンマ区切り（例 `CRJP04001,CRJP04002`）。座標と `portName` は乗り場マスターから取る
- 港の丸は今まで全ズームで出ていたが、周遊船と同じズーム 7 からになる

試作（スマホ 1 画面分のタイル、gzip 後。初期表示はズーム 5）:

| | z3 | z4 | z5 | z6 | z7 | 瀬戸内 z8 | 東京湾 z10 |
|---|---|---|---|---|---|---|---|
| 今 | 104KB | 103KB | 106KB | 84KB | 34KB | 33KB | 12KB |
| この設計 | 30KB | 33KB | 36KB | 45KB | 29KB | 30KB | 6KB |

## searoute-pmtiles の変更

- `scripts/build-tile-geojson.mjs` を新設し、`geojson/`・`ports/ports.geojson` から tippecanoe に渡す GeoJSON を `tiles/`（git に入れない）へ作る。ズームの出し分けは地物の `tippecanoe.minzoom` / `maxzoom` を使う。元の `geojson/` は変えない（エディター・配信中の GeoJSON もそのまま）
- `deploy-r2.yml`: tippecanoe の入力を `tiles/` に替え、`port` を足す。`ports/ports.geojson` と新しいスクリプトの変更でも PMTiles を作り直す
- `node --test`: 地物の数、ズームごとの属性、同じ乗り場の周遊船がまとまること、廃止した周遊船が入らないこと
- README のコマンドと説明を直す

## searoute の変更

- 港・周遊船のレイヤーを PMTiles のソースから描く。港は `minzoom: 7`
- **同じタイルを 1 回だけ取る**: 今は地図のレイヤーごとにソースがあり、同じタイルをそれぞれ取りに行く（pmtiles ライブラリはタイルを保存せず、Windows の Chrome ではブラウザのキャッシュも使わない）。港・周遊船を足すとさらに増えるので、PMTiles の読み込み口で取得中・直近のタイルを使い回す
- 港のタップ: 最初の 1 回だけ `portData.geojson` を読み、`portId` で引く。共有 URL の座標もここから取る（タイルの座標は広域で数百 m ずれる）
- 周遊船のタップ: `cruiseIds` の `details/seaRoute_cruise/<cruiseId>.json` を読む（1〜4 件）。一部が読めなければ、読めた分だけ出す
- 航路のドロワー: `routeName`・`businessName` は、タイルになければ詳細 JSON から取る。「近くの航路」の一覧も同じ
- 「選択部分」（区間の港名）は、タイルに港名がないとき（ズーム 5 以下で選んだとき）は出さない。広域では区間を狙って押せないため
- 使わなくなる `groupCruisesByPort`・`cruiseDetailsFromProperties`・GeoJSON の読み込みは消す

## 公開の順番

古い画面のまま新しいタイルを読んでも壊れないよう、3 回に分ける。

1. データ: `port` を足し、`seaRoute_cruise` をまとめた点に替える（今のサイトはどちらも読んでいない）
2. サイト: 上の変更をすべて入れる（航路名があってもなくても動く）
3. データ: 広域の航路から文字情報を除く

`portData.geojson` と `geojson/seaRoute_cruise.geojson` の配信は続ける。

## 確認

- 型チェック・lint・単体テスト・E2E（港と周遊船の表示、タップ、共有 URL、広域での航路のタップ）
- 各段階で、上の表と同じ方法でタイルの大きさを測る
- 港・周遊船をオンにしたとき、同じタイルを二重に取りに行かないこと
- 2 と 3 の前に、dev と実機で表示を確かめる
