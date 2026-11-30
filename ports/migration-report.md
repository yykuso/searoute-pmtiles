# 港湾データ移行レポート

`node scripts/migrate-ports.mjs` の出力。確認が終わったら削除してよい。

## 集計

- 既存の乗り場：862 件（own 43 / ksj 819）
- 端点：既存に照合 1555 / 照合できず 785
- 新しく作った draft の乗り場：432 件
- 線の向きが港名と逆の地物：0 件
- 途中の寄港地として足した乗り場：11 件
- portIds を書き込んだ details：591 件
- どの航路からも使われていない既存の乗り場：119 件

## 照合の要確認

| レイヤー | routeId | 端点の港名 | 照合先 | 距離(m) | 理由 |
|---|---|---|---|---|---|
| seaRoute | 130701 | 浜離宮 | JP13002 東京 | 612 | 距離が遠く名前も違う |
| seaRoute | 130701 | 浜離宮 | JP13002 東京 | 540 | 距離が遠く名前も違う |
| seaRoute | 130701 | 日の出桟橋 | JP13002 東京 | 612 | 距離が遠く名前も違う |
| seaRoute | 130701 | 日の出桟橋 | JP13002 東京 | 667 | 距離が遠く名前も違う |
| seaRoute | 130703 | 日の出桟橋 | JP13002 東京 | 667 | 距離が遠く名前も違う |
| seaRoute | 130703 | 日の出桟橋 | JP13003 東京 | 772 | 距離が遠く名前も違う |
| seaRoute | 131001 | 晴海五丁目船着場 | JP13002 東京 | 811 | 距離が遠く名前も違う |
| seaRoute | 140401 | ハンマーヘッド | JP14001 横浜 | 604 | 距離が遠く名前も違う |
| seaRoute | 140401 | ピア赤レンガ | JP14001 横浜 | 604 | 距離が遠く名前も違う |
| seaRoute | 140401 | 山下公園 | JP14001 横浜 | 741 | 距離が遠く名前も違う |
| seaRoute | 140501 | ピア象の鼻 | JP14001 横浜 | 938 | 距離が遠く名前も違う |
| seaRoute | 140501 | ピア運河パーク | JP14001 横浜 | 938 | 距離が遠く名前も違う |
| seaRoute | 220202 | 江尻 | JP22006 江尻 | 2484 | 同名で 1km 超を照合 |
| seaRoute | 220202 | 日の出 | JP22007 日の出 | 2202 | 同名で 1km 超を照合 |
| seaRoute | 220701 | 我入道 | JP22002 沼津 | 602 | 距離が遠く名前も違う |
| seaRoute | 220701 | 我入道 | JP22002 沼津 | 602 | 距離が遠く名前も違う |
| seaRoute | 240302 | 答志 | JP24004 和具 | 999 | 距離が遠く名前も違う |
| seaRoute | 270408 | 船町 | JP27018 平林北 | 238 | 近くに同名の JP27016（781m） |
| seaRoute | 320101 | 別府 | JP32004 菱浦 | 930 | 距離が遠く名前も違う |
| seaRoute | 330101 | 日生 | JP33002 日生 | 1114 | 同名で 1km 超を照合 |
| seaRoute | 330101 | 鴻島 | JP33002 日生 | 725 | 距離が遠く名前も違う |
| seaRoute | 330101 | 日生 | JP33005 頭島 | 591 | 距離が遠く名前も違う |
| seaRoute | 330201 | 本浦 | JP33031 真鍋島 | 10 | 近くに同名の JP33032（11m） |
| seaRoute | 330201 | 白石島 | JP33027 楠 | 646 | 距離が遠く名前も違う |
| seaRoute | 330201 | 本浦 | JP33031 真鍋島 | 10 | 近くに同名の JP33032（11m） |
| seaRoute | 330201 | 本浦 | JP33030 岩坪 | 509 | 近くに同名の JP33032（529m）、距離が遠く名前も違う |
| seaRoute | 330202 | 岩坪 | JP33031 真鍋島 | 7 | 近くに同名の JP33030（832m） |
| seaRoute | 330203 | 前浦 | JP33036 湛江 | 353 | 近くに同名の JP33037（752m） |
| seaRoute | 330301 | 笠岡 | JP33014 笠岡（伏越） | 7 | 近くに同名の JP33013（671m） |
| seaRoute | 330301 | 白石島 | JP33025 白石島 | 1199 | 同名で 1km 超を照合 |
| seaRoute | 330401 | 笠岡 | JP33014 笠岡（伏越） | 1 | 近くに同名の JP33013（678m） |
| seaRoute | 330401 | 豊浦 | JP33026 豊浦 | 1308 | 同名で 1km 超を照合 |
| seaRoute | 340401 | 戸崎 | JP34016 満越 | 999 | 距離が遠く名前も違う |
| seaRoute | 340701 | 因島モール | JP34053 金山 | 869 | 距離が遠く名前も違う |
| seaRoute | 340701 | 因島モール | JP34053 金山 | 869 | 距離が遠く名前も違う |
| seaRoute | 340701 | 重井 | JP34053 金山 | 771 | 距離が遠く名前も違う |
| seaRoute | 340701 | 土生 | JP34053 金山 | 963 | 距離が遠く名前も違う |
| seaRoute | 340801 | 瀬戸田 | JP34041 向田 | 793 | 距離が遠く名前も違う |
| seaRoute | 340901 | 明石 | JP34083 小長 | 650 | 距離が遠く名前も違う |
| seaRoute | 341001 | 三原 | JP34041 向田 | 938 | 距離が遠く名前も違う |
| seaRoute | 341001 | 小佐木 | JP34041 向田 | 938 | 距離が遠く名前も違う |
| seaRoute | 341901 | 竹原（内港） | JP34040 竹原 | 282 | 近くに同名の JP34039（687m） |
| seaRoute | 342201 | 宇品 | JP34031 広島（呉港） | 22 | 近くに同名の JP34032（274m） |
| seaRoute | 342301 | 宮島 | JP34032 宇品 | 662 | 距離が遠く名前も違う |
| seaRoute | 342301 | 宇品 | JP34032 宇品 | 1765 | 同名で 1km 超を照合 |
| seaRoute | 342302 | プリンスホテル前 | JP34034 プリンスホテル前 | 1662 | 同名で 1km 超を照合 |
| seaRoute | 342302 | 宇品 | JP34058 切串 | 827 | 距離が遠く名前も違う |
| seaRoute | 342302 | 切串 | JP34058 切串 | 1627 | 同名で 1km 超を照合 |
| seaRoute | 342302 | 切串 | JP34058 切串 | 1912 | 同名で 1km 超を照合 |
| seaRoute | 342302 | 小用 | JP34058 切串 | 827 | 距離が遠く名前も違う |
| seaRoute | 342303 | 宇品 | JP34070 高田 | 756 | 距離が遠く名前も違う |
| seaRoute | 342901 | 宇品 | JP34032 宇品 | 1376 | 同名で 1km 超を照合 |
| seaRoute | 350201 | 柱島 | JP35012 柱島 | 1612 | 同名で 1km 超を照合 |
| seaRoute | 350701 | 室津 | JP35041 四代 | 812 | 距離が遠く名前も違う |
| seaRoute | 350701 | 祝島 | JP35038 上関 | 770 | 距離が遠く名前も違う |
| seaRoute | 370601 | 家浦 | JP37005 家浦 | 2565 | 同名で 1km 超を照合 |
| seaRoute | 371001 | ベイリゾートホテル小豆島桟橋 | JP37016 坂手 | 755 | 距離が遠く名前も違う |
| seaRoute | 371201 | 丸亀 | JP37025 牛島（里浦） | 991 | 距離が遠く名前も違う |
| seaRoute | 371301 | 江の浦 | JP37024 青木 | 612 | 距離が遠く名前も違う |
| seaRoute | 371301 | 江の浦 | JP37024 青木 | 612 | 距離が遠く名前も違う |
| seaRoute | 371301 | 小手島 | JP37023 小手島 | 2276 | 同名で 1km 超を照合 |
| seaRoute | 371401 | 佐柳長崎 | JP37038 本浦 | 784 | 距離が遠く名前も違う |
| seaRoute | 371801 | まるがめボート | JP37040 丸亀 | 839 | 距離が遠く名前も違う |
| seaRoute | 380701 | 弓削 | JP38008 弓削 | 2578 | 同名で 1km 超を照合 |
| seaRoute | 380801 | 宮窪 | JP38022 宮窪 | 1298 | 同名で 1km 超を照合 |
| seaRoute | 381501 | 宇品 | JP34031 広島（呉港） | 10 | 近くに同名の JP34032（261m） |
| seaRoute | 381601 | 大浦 | JP38047 睦月 | 802 | 距離が遠く名前も違う |
| seaRoute | 381601 | 睦月 | JP38053 松山観光港 | 561 | 距離が遠く名前も違う |
| seaRoute | 381601 | 三津浜 | JP38054 高浜 | 662 | 距離が遠く名前も違う |
| seaRoute | 381702 | 高浜 | JP38054 高浜 | 1793 | 同名で 1km 超を照合 |
| seaRoute | 382201 | 宮窪 | JP38022 宮窪 | 1118 | 同名で 1km 超を照合 |
| seaRoute | 382201 | 能島 | JP38022 宮窪 | 797 | 距離が遠く名前も違う |
| seaRoute | 382201 | 能島 | JP38022 宮窪 | 797 | 距離が遠く名前も違う |
| seaRoute | 382201 | 宮窪 | JP38022 宮窪 | 1114 | 同名で 1km 超を照合 |
| seaRoute | 400301 | 郷ノ浦 | JP42017 壱岐（郷ノ浦） | 0 | 近くに同名の JP42016（319m） |
| seaRoute | 400301 | 郷ノ浦 | JP42017 壱岐（郷ノ浦） | 0 | 近くに同名の JP42016（319m） |
| seaRoute | 400901 | 博多 | JP40026 ベイサイドプレイス | 39 | 近くに同名の JP40025（206m） |
| seaRoute | 400901 | 志賀島 | JP40023 西戸崎 | 580 | 距離が遠く名前も違う |
| seaRoute | 400902 | 博多 | JP40026 ベイサイドプレイス | 48 | 近くに同名の JP40025（178m） |
| seaRoute | 420301 | 長板浦 | JP42010 樽ヶ浜 | 855 | 距離が遠く名前も違う |
| seaRoute | 420301 | 佐志賀 | JP42005 佐志賀 | 1454 | 同名で 1km 超を照合 |
| seaRoute | 420301 | 嵯峨 | JP42006 嵯峨 | 1800 | 同名で 1km 超を照合 |
| seaRoute | 420701 | 田平 | JP42035 田平 | 2007 | 同名で 1km 超を照合 |
| seaRoute | 420901 | 福江 | JP42106 福江 | 2697 | 同名で 1km 超を照合 |
| seaRoute | 420904 | 宇久平 | JP42037 宇久平 | 1668 | 同名で 1km 超を照合 |
| seaRoute | 421901 | 奈留 | JP42087 奈留島 | 35 | 近くに同名の JP42085（46m） |
| seaRoute | 421901 | 奈留 | JP42087 奈留島 | 35 | 近くに同名の JP42085（46m） |
| seaRoute | 421901 | 若松 | JP42076 若松 | 1215 | 同名で 1km 超を照合 |
| seaRoute | 421901 | 奈留 | JP42076 若松 | 749 | 距離が遠く名前も違う |
| seaRoute | 422101 | 黄島 | JP42117 赤島 | 827 | 距離が遠く名前も違う |
| seaRoute | 422201 | 柳 | JP42042 柳 | 2971 | 同名で 1km 超を照合 |
| seaRoute | 422401 | 浦 | JP42085 奈留 | 36 | 近くに同名の JP42084（188m） |
| seaRoute | 430401 | 御所浦 | JP43028 御所浦 | 1944 | 同名で 1km 超を照合 |
| seaRoute | 430401 | 御所浦 | JP43028 御所浦 | 1944 | 同名で 1km 超を照合 |
| seaRoute | 430401 | 与一ヶ浦 | JP43023 横浦 | 894 | 近くに同名の JP43022（937m）、距離が遠く名前も違う |
| seaRoute | 430401 | 御所浦 | JP43028 御所浦 | 1944 | 同名で 1km 超を照合 |
| seaRoute | 430401 | 与一ヶ浦 | JP43023 横浦 | 894 | 近くに同名の JP43022（937m）、距離が遠く名前も違う |
| seaRoute | 430401 | 棚底 | JP43023 横浦 | 570 | 距離が遠く名前も違う |
| seaRoute | 430501 | 三角 | JP43004 三角港 | 46 | 近くに同名の JP43005（74m） |
| seaRoute | 440601 | 佐伯 | JP44024 大島地下 | 789 | 距離が遠く名前も違う |
| seaRoute | 440701 | 西大分ターミナル | JP44007 大分 | 535 | 距離が遠く名前も違う |
| seaRoute | 450202 | 島浦（宇治港） | JP45001 島浦 | 796 | 距離が遠く名前も違う |
| seaRoute | 460301 | 古仁屋 | JP46052 古仁屋港 | 84 | 近くに同名の JP46051（94m） |
| seaRoute | 460301 | 古仁屋 | JP46052 古仁屋港 | 84 | 近くに同名の JP46051（94m） |
| seaRoute | 460501 | 宮之浦 | JP46037 屋久島 | 204 | 近くに同名の JP46038（310m） |
| seaRoute | 460801 | 宮之浦 | JP46037 屋久島 | 30 | 近くに同名の JP46038（87m） |
| seaRoute | 460901 | 宮之浦 | JP46037 屋久島 | 54 | 近くに同名の JP46038（62m） |
| seaRoute | 460901 | 宮之浦 | JP46037 屋久島 | 54 | 近くに同名の JP46038（62m） |
| seaRoute | 461702 | 古仁屋 | JP46052 古仁屋港 | 31 | 近くに同名の JP46051（31m） |
| seaRoute | 470601 | 那覇（泊） | JP47021 泊 | 14 | 近くに同名の JP47019（124m） |
| seaRoute | 471703 | 大原 | JP47042 竹富 | 573 | 距離が遠く名前も違う |
| seaRoute | 160501 | 海王丸パーク | JP16001 越の潟 | 739 | 距離が遠く名前も違う |
| seaRoute | 160501 | 海王丸パーク | JP16001 越の潟 | 739 | 距離が遠く名前も違う |
| seaRoute_international | JP000101 | 下関 | JP35024 竹崎 | 722 | 距離が遠く名前も違う |
| seaRoute_international | KR000102 | 大阪南港 | JP27013 大阪南港 | 1088 | 同名で 1km 超を照合 |
| seaRoute_international | KR000401 | 境港 | JP31001 境港 | 2756 | 同名で 1km 超を照合 |
| seaRoute_international | CN000102 | 大阪 | JP27022 大阪 | 2839 | 同名で 1km 超を照合 |

## 途中の寄港地として足した乗り場

港名が航路のどの乗り場とも合わず、線から 1km 以内に同名の乗り場があったもの（環状の線など）。

- seaRoute/10601（lineId 1）中島 → JP01018（線から 17m）
- seaRoute/220201（lineId 1）清水港 → JP22008（線から 828m）
- seaRoute/270408（lineId 1）船町 → JP27016（線から 781m）
- seaRoute/330201（lineId 3）本浦 → JP33032（線から 11m）
- seaRoute/330202（lineId 1）岩坪 → JP33030（線から 462m）
- seaRoute/340803（lineId 1）瀬戸田 → JP34093（線から 321m）
- seaRoute/400902（lineId 1）博多 → JP40025（線から 60m）
- seaRoute/420905（lineId 2）小値賀 → JP42126（線から 186m）
- seaRoute/422401（lineId 1）浦 → JP42084（線から 142m）
- seaRoute/460801（lineId 1）宮之浦 → JP46038（線から 87m）
- seaRoute/460901（lineId 1）宮之浦 → JP46038（線から 62m）

## 線の向きが港名と逆の地物

始点が `portName2`、終点が `portName1` に当たる線。draft の名前はこれを考慮して付けた。


## draft の乗り場

位置は線の端点。待合所へ動かして `own` にする。両端とも既存の乗り場がない線は向きを判定できないため、名前が反対側の港になっていることがある（「別名」欄を参照）。

| portId | 名前 | 別名 | 航路 | 備考 |
|---|---|---|---|---|
| JP01025 | トドワラ浮桟橋
 |  | seaRoute: 10801 |  |
| JP01026 | 野付半島先端 |  | seaRoute: 10802 |  |
| JP04019 | 石巻門脇 |  | seaRoute: 40201 |  |
| JP04020 | 鮎川 |  | seaRoute: 40201, 40301, 40401 |  |
| JP04021 | 金華山 |  | seaRoute: 40301, 40401, 40501 |  |
| JP04022 | 松島 |  | seaRoute: 40701, 40702, 40801 |  |
| JP04023 | 大高森 | 奥松島 | seaRoute: 40702, 40801 |  |
| JP08002 | 小堀 |  | seaRoute: 80101 |  |
| JP08003 | 取手緑地運動公園駐車場前 | 取手ふれあい桟橋 | seaRoute: 80101 |  |
| JP08004 | 取手緑地運動公園駐車場前 | 取手ふれあい桟橋 | seaRoute: 80101 |  |
| JP08005 | 土浦 |  | seaRoute: 80201 |  |
| JP08006 | 歩崎桟橋 |  | seaRoute: 80201 |  |
| JP08007 | 玉造桟橋 |  | seaRoute: 80201 |  |
| JP08008 | 潮来 |  | seaRoute: 80201 |  |
| JP09001 | 船の駅中禅寺 |  | seaRoute: 90101 |  |
| JP09002 | 菖蒲ヶ浜 |  | seaRoute: 90101, 90102 |  |
| JP09003 | 大使館別荘記念公園 |  | seaRoute: 90101 |  |
| JP09004 | 立木観音 |  | seaRoute: 90101 |  |
| JP09005 | 千手ヶ浜 |  | seaRoute: 90102 |  |
| JP12003 | 千葉県 | 鴨川市 | seaRoute: 120101 |  |
| JP13022 | 東京 |  | seaRoute: 130101 |  |
| JP12004 | 大島 |  | seaRoute: 130101 |  |
| JP22016 | 稲取 |  | seaRoute: 130105 |  |
| JP12005 | 館山 |  | seaRoute: 130106 |  |
| JP13023 | 浅草 | 墨田区役所前 / 浅草二天門 | seaRoute: 130701, 130702, 130801 |  |
| JP13024 | お台場海浜公園 | 豊洲 / ウォーターズ竹芝 / 羽田空港船着場 | seaRoute: 130701, 130702, 130801, 130802, 140601 |  |
| JP13025 | 豊洲 | お台場海浜公園 | seaRoute: 130702, 130901 |  |
| JP13026 | 両国リバーセンター |  | seaRoute: 130801 |  |
| JP13027 | 墨田区役所前 | 浅草二天門 / 神谷 | seaRoute: 130801, 130802 |  |
| JP13028 | 越中島 | 聖路加ガーデン前 | seaRoute: 130801 |  |
| JP13029 | 越中島 | 聖路加ガーデン前 | seaRoute: 130801 |  |
| JP13030 | 葛西臨海公園 | 小豆沢 | seaRoute: 130802 |  |
| JP13031 | 葛西臨海公園 | 小豆沢 | seaRoute: 130802 |  |
| JP13032 | 神谷 | 浅草二天門 | seaRoute: 130802 |  |
| JP13033 | 日本橋 |  | seaRoute: 130901 |  |
| JP13034 | 五反田 |  | seaRoute: 131101 |  |
| JP13035 | 天王洲アイル |  | seaRoute: 131101 |  |
| JP14003 | 三笠桟橋 |  | seaRoute: 140201, 140203 |  |
| JP14004 | 猿島 |  | seaRoute: 140201 |  |
| JP14005 | 西渡船場 | 東渡船場 | seaRoute: 140202 |  |
| JP12006 | 第二海堡 |  | seaRoute: 140203 |  |
| JP14006 | うらり |  | seaRoute: 140301 |  |
| JP14007 | 城ヶ島 |  | seaRoute: 140301 |  |
| JP14008 | 白秋 |  | seaRoute: 140301 |  |
| JP14009 | 横浜駅東口 |  | seaRoute: 140401 |  |
| JP14010 | ピア日本丸 | 横浜日ノ出町桟橋 | seaRoute: 140501 |  |
| JP14011 | ピア日本丸 |  | seaRoute: 140501 |  |
| JP14012 | 羽田空港船着場 |  | seaRoute: 140601 |  |
| JP13036 | みなとみらいぷかりさん橋 | お台場海浜公園 | seaRoute: 140601 |  |
| JP14013 | 江の島弁天橋 |  | seaRoute: 140701 |  |
| JP14014 | 稚児ヶ淵 |  | seaRoute: 140701 |  |
| JP14015 | 元箱根 | 箱根関所跡 | seaRoute: 140801, 140901 |  |
| JP14016 | 箱根関所跡 | 元箱根 / 箱根町 | seaRoute: 140801, 140901 |  |
| JP14017 | 箱根園 |  | seaRoute: 140801, 140802 |  |
| JP14018 | 湖尻 |  | seaRoute: 140801 |  |
| JP14019 | 神山桟橋 |  | seaRoute: 140802 |  |
| JP14020 | 桃源台 |  | seaRoute: 140901 |  |
| JP15010 | 朱鷺メッセ | 萬代橋西詰 | seaRoute: 150401 |  |
| JP15011 | 万代シティ | 県庁前 | seaRoute: 150401 |  |
| JP15012 | 万代シティ | 県庁前 | seaRoute: 150401 |  |
| JP15013 | ふるさと村 |  | seaRoute: 150401 |  |
| JP16003 | 平の小屋 |  | seaRoute: 160201 |  |
| JP16004 | 針の木谷 |  | seaRoute: 160201 |  |
| JP16005 | 富岩運河観水公園 |  | seaRoute: 160301 |  |
| JP16006 | 岩瀬カナル会館 |  | seaRoute: 160301 |  |
| JP16007 | 小牧 |  | seaRoute: 160401 |  |
| JP16008 | 大牧 |  | seaRoute: 160401 |  |
| JP19001 | 大石桟橋 |  | seaRoute: 190101 |  |
| JP19002 | 船津桟橋 |  | seaRoute: 190101 |  |
| JP20001 | 中央桟橋 | 琵琶島 | seaRoute: 200101 |  |
| JP20002 | 天龍峡温泉 |  | seaRoute: 200201 |  |
| JP20003 | 唐笠 |  | seaRoute: 200201 |  |
| JP21001 | 一日市場 | 鏡島 | seaRoute: 210101 |  |
| JP22017 | 井川ダム渡船場 |  | seaRoute: 220401 |  |
| JP22018 | 本村渡船場 | 宮向 | seaRoute: 220401, 220402 |  |
| JP22019 | 本村渡船場 |  | seaRoute: 220402 |  |
| JP22020 | かんざんじ港 |  | seaRoute: 220501 |  |
| JP22021 | フラワーパーク港 | みっかび瀬戸港 | seaRoute: 220501 |  |
| JP22022 | フラワーパーク港 |  | seaRoute: 220501 |  |
| JP22023 | 中木港 |  | seaRoute: 220601 |  |
| JP22024 | ヒリゾ浜 |  | seaRoute: 220601 |  |
| JP22025 | あゆみ橋 |  | seaRoute: 220701 |  |
| JP22026 | 重寺岸壁 | 離宮桟橋 | seaRoute: 220801 |  |
| JP23017 | ささしまライブ |  | seaRoute: 230501 |  |
| JP23018 | キャナルリゾート | みなとアクルス | seaRoute: 230501 |  |
| JP23019 | キャナルリゾート | みなとアクルス | seaRoute: 230501 |  |
| JP23020 | ガーデンふ頭 | 金城ふ頭 / ブルーボネット | seaRoute: 230501, 230502 |  |
| JP23021 | ガーデンふ頭 | ブルーボネット | seaRoute: 230501, 230502 |  |
| JP23022 | ガーデンふ頭 | 金城ふ頭 | seaRoute: 230502 |  |
| JP23023 | 吉良漁港 |  | seaRoute: 230701 |  |
| JP23024 | 梶島 |  | seaRoute: 230701 |  |
| JP23025 | 牛川町 | 大村町 | seaRoute: 230801 |  |
| JP24017 | 桃取 |  | seaRoute: 240303 |  |
| JP24018 | 鳥羽マリンターミナル | イルカ島 | seaRoute: 240401 |  |
| JP24019 | 賢島 | 横山島 | seaRoute: 240402, 240701 |  |
| JP24020 | 間崎 | 和具 | seaRoute: 240402 |  |
| JP24021 | 間崎 |  | seaRoute: 240402 |  |
| JP24022 | 賢島 |  | seaRoute: 240701 |  |
| JP24023 | 大杉乗船場 |  | seaRoute: 240801 |  |
| JP24024 | 第3乗船場 |  | seaRoute: 240801 |  |
| JP24025 | 下三瀬 | 多岐原 | seaRoute: 240901 |  |
| JP25001 | 沖島 | おごと温泉港 | seaRoute: 250101, 250303 |  |
| JP25002 | 堀切港 |  | seaRoute: 250101 |  |
| JP25003 | 竹生島 | 彦根 / 今津 / 多景島 | seaRoute: 250201, 250302, 250303 |  |
| JP25004 | 竹生島 | 多景島 / 海津大崎 | seaRoute: 250201, 250202, 250203 |  |
| JP25005 | 彦根 | 多景島 / 竹生島 | seaRoute: 250202, 250303 |  |
| JP25006 | 彦根 |  | seaRoute: 250203 |  |
| JP18002 | 色ヶ浜桟橋 | 浦底桟橋 | seaRoute: 250204 |  |
| JP18003 | 水島 |  | seaRoute: 250204 |  |
| JP18004 | 水島 |  | seaRoute: 250204 |  |
| JP25007 | 大津港 | におの浜観光港 / 大津 | seaRoute: 250301, 250303, 250401, 260301 |  |
| JP25008 | 柳が崎湖畔公園港 |  | seaRoute: 250301 |  |
| JP25009 | におの浜観光桟橋 | におの浜観光港 / 大津港 | seaRoute: 250301, 250401, 250402 |  |
| JP25010 | 長浜 |  | seaRoute: 250302 |  |
| JP25011 | 竹生島 |  | seaRoute: 250302 |  |
| JP25012 | おごと温泉港 | 沖島 | seaRoute: 250303, 250403 |  |
| JP25013 | 草津烏丸半島港 |  | seaRoute: 250402, 250403 |  |
| JP26002 | 一の宮桟橋 |  | seaRoute: 260101 |  |
| JP26003 | 天橋立桟橋 |  | seaRoute: 260101 |  |
| JP26004 | 宮津桟橋 |  | seaRoute: 260101 |  |
| JP27025 | 深日港 |  | seaRoute: 270501 |  |
| JP27026 | 大阪城港 |  | seaRoute: 270601, 270602 |  |
| JP27027 | 太左衛門橋船着場 |  | seaRoute: 270601 |  |
| JP27028 | 湊町船着場 |  | seaRoute: 270601, 270701 |  |
| JP28020 | 淡路島土生 |  | seaRoute: 280401 |  |
| JP28021 | 坊勢 |  | seaRoute: 280701 |  |
| JP28022 | 姫路 |  | seaRoute: 280701 |  |
| JP28023 | センター桟橋 |  | seaRoute: 280801 |  |
| JP28024 | 玄武洞駅 | 玄武洞 | seaRoute: 281101 |  |
| JP28025 | 生石 |  | seaRoute: 281201 |  |
| JP28026 | 由良支所北 | 成ヶ島 | seaRoute: 281201 |  |
| JP30004 | 安居 | 仏坂 | seaRoute: 300301 |  |
| JP30005 | 初島 |  | seaRoute: 300401 |  |
| JP30006 | 地ノ島 |  | seaRoute: 300401 |  |
| JP30007 | ホテル浦島 |  | seaRoute: 300501 |  |
| JP30008 | 勝浦観光桟橋 | 観光桟橋 | seaRoute: 300501, 300601 |  |
| JP32011 | 七類 | 別府 | seaRoute: 320101 |  |
| JP32012 | 別府 | 境港 | seaRoute: 320101 |  |
| JP32013 | 西郷 |  | seaRoute: 320101 |  |
| JP32014 | 来居 |  | seaRoute: 320101 |  |
| JP33038 | 大多府 |  | seaRoute: 330101 |  |
| JP33039 | 笠岡 |  | seaRoute: 330201, 330301, 330401 |  |
| JP33040 | 大浦 |  | seaRoute: 330201 |  |
| JP33041 | 笠岡 |  | seaRoute: 330203 |  |
| JP33042 | 笠岡 | 金風呂 | seaRoute: 330301, 330401 |  |
| JP33043 | 金風呂 | 笠岡 | seaRoute: 330301, 330401 |  |
| JP34091 | 三原 |  | seaRoute: 341001 |  |
| JP34092 | 向田 |  | seaRoute: 341001 |  |
| JP34093 | 瀬戸田 |  | seaRoute: 341001 |  |
| JP34094 | 瀬戸田 |  | seaRoute: 341001 |  |
| JP34095 | 宇品 |  | seaRoute: 342201, 381501 |  |
| JP34096 | 松山観光港 |  | seaRoute: 342201, 381501 |  |
| JP34097 | 阿賀 |  | seaRoute: 342401 |  |
| JP34098 | 情島 |  | seaRoute: 342401 |  |
| JP34099 | 平和公園 | 元安橋桟橋 | seaRoute: 343001, 343401 |  |
| JP34100 | マリーナホップ |  | seaRoute: 343002 |  |
| JP34101 | 大野桟橋 |  | seaRoute: 343004 |  |
| JP35045 | 岩国 |  | seaRoute: 350201 |  |
| JP35046 | 岩国 |  | seaRoute: 350201 |  |
| JP35047 | 小松 |  | seaRoute: 350504 |  |
| JP35048 | 笠佐島 |  | seaRoute: 350504 |  |
| JP35049 | 徳山 |  | seaRoute: 351101 |  |
| JP35050 | 徳山 |  | seaRoute: 351101 |  |
| JP35051 | 萩 |  | seaRoute: 351301 |  |
| JP35052 | 相島 |  | seaRoute: 351302 |  |
| JP35053 | 大島 |  | seaRoute: 351303 |  |
| JP36011 | 長原 | 米津 | seaRoute: 360301 |  |
| JP36012 | 堂浦 | 島田島 | seaRoute: 360403 |  |
| JP37052 | 高松 |  | seaRoute: 370601 |  |
| JP37053 | 大島港 |  | seaRoute: 370801 |  |
| JP37054 | 小江 | 沖之島 | seaRoute: 370901 |  |
| JP37055 | オリーブ・ナビ桟橋 |  | seaRoute: 371001 |  |
| JP37056 | 二十四の瞳映画村桟橋 |  | seaRoute: 371001 |  |
| JP33044 | 宇野港 |  | seaRoute: 371101 |  |
| JP33045 | 水島港フェリー桟橋 |  | seaRoute: 371801 |  |
| JP38073 | 鵜島 |  | seaRoute: 380801 |  |
| JP38074 | 今治 |  | seaRoute: 381002 |  |
| JP38075 | 今治 |  | seaRoute: 381002 |  |
| JP38076 | 高浜 |  | seaRoute: 381601 |  |
| JP38077 | 釣島 |  | seaRoute: 381602 |  |
| JP38078 | 西中 |  | seaRoute: 381602 |  |
| JP38079 | 高浜 |  | seaRoute: 381602 |  |
| JP38080 | 神浦 |  | seaRoute: 381602 |  |
| JP38081 | 矢ヶ浜 |  | seaRoute: 382001 |  |
| JP38082 | 大島 |  | seaRoute: 382001 |  |
| JP38083 | 蒋淵 |  | seaRoute: 382001 |  |
| JP38084 | 船越 |  | seaRoute: 382101 |  |
| JP38085 | 鹿島 |  | seaRoute: 382101 |  |
| JP14021 | 横須賀 |  | seaRoute: 400101 |  |
| JP40033 | 那の津 |  | seaRoute: 400401 |  |
| JP35054 | 巌流島 |  | seaRoute: 400502, 400503 |  |
| JP40034 | 博多 |  | seaRoute: 400901 |  |
| JP40035 | 小呂島 |  | seaRoute: 400904 |  |
| JP41013 | 松島 |  | seaRoute: 410501 |  |
| JP41014 | 星賀 |  | seaRoute: 410701 |  |
| JP41015 | 向島 |  | seaRoute: 410701 |  |
| JP42119 | 青方 |  | seaRoute: 420101 |  |
| JP42120 | 福江 |  | seaRoute: 420101 |  |
| JP42121 | 長板浦 |  | seaRoute: 420301 |  |
| JP42122 | 平戸 |  | seaRoute: 420801 |  |
| JP42123 | 奈良尾 |  | seaRoute: 420901 |  |
| JP42124 | 長崎 |  | seaRoute: 420901 |  |
| JP42125 | 佐世保 |  | seaRoute: 420904 |  |
| JP42126 | 小値賀 |  | seaRoute: 420904 |  |
| JP42127 | 有川 |  | seaRoute: 420904 |  |
| JP42128 | 前津吉 |  | seaRoute: 421101 |  |
| JP42129 | 佐世保 |  | seaRoute: 421101 |  |
| JP42130 | 佐世保 |  | seaRoute: 421501 |  |
| JP42131 | 福江 |  | seaRoute: 421901 |  |
| JP42132 | 土井浦 |  | seaRoute: 421901 |  |
| JP42133 | 福江 |  | seaRoute: 422002 |  |
| JP42134 | 福江 |  | seaRoute: 422101 |  |
| JP42135 | 笛吹 |  | seaRoute: 422303 |  |
| JP43032 | 本渡 |  | seaRoute: 430402 |  |
| JP44029 | 無垢島 |  | seaRoute: 440302 |  |
| JP44030 | 大島田浦 |  | seaRoute: 440601 |  |
| JP44031 | 大分空港 |  | seaRoute: 440701 |  |
| JP44032 | 黒島 | 佐志生 | seaRoute: 440801 |  |
| JP45007 | 串間 |  | seaRoute: 450401 |  |
| JP45008 | 幸島 |  | seaRoute: 450401 |  |
| JP46063 | 知名 |  | seaRoute: 460301 |  |
| JP46064 | 名瀬 |  | seaRoute: 460301 |  |
| JP46065 | 鹿児島 |  | seaRoute: 460501 |  |
| JP46066 | 山川 |  | seaRoute: 461201 |  |
| JP46067 | 根占 |  | seaRoute: 461201 |  |
| JP46068 | マリンポートかごしま |  | seaRoute: 461202 |  |
| JP46069 | 鹿屋港 |  | seaRoute: 461202 |  |
| JP46070 | 黒島片泊 |  | seaRoute: 461301 |  |
| JP46071 | 鹿児島 |  | seaRoute: 461301 |  |
| JP46072 | 川内 |  | seaRoute: 461402 |  |
| JP46073 | 古仁屋 |  | seaRoute: 461702 |  |
| JP46074 | 与路 |  | seaRoute: 461702 |  |
| JP47045 | 久米島（兼城） |  | seaRoute: 470701 |  |
| JP47046 | 那覇（泊） |  | seaRoute: 470701 |  |
| JP47047 | 阿波連 |  | seaRoute: 470803 |  |
| JP47048 | 那覇（泊ふ頭） | 名護（漁） | seaRoute: 471001 |  |
| JP47049 | 津堅 |  | seaRoute: 471201 |  |
| JP47050 | 小浜 |  | seaRoute: 471602, 471705 |  |
| JP47051 | 黒島 |  | seaRoute: 471603, 471702, 471703 |  |
| JP47052 | 上原 | 鳩間 | seaRoute: 471605, 471704 |  |
| JP47053 | 上原 | 鳩間 | seaRoute: 471605, 471704 |  |
| JP47054 | 石垣 |  | seaRoute: 471702 |  |
| JP47055 | 大原 |  | seaRoute: 471703 |  |
| JP47056 | 竹富 | 小浜 | seaRoute: 471703 |  |
| JP47057 | 小浜 |  | seaRoute: 471703 |  |
| JP47058 | 三重城 |  | seaRoute: 471901 |  |
| JP47059 | ナガンヌ |  | seaRoute: 471901 |  |
| JP47060 | 本部 |  | seaRoute: 472001 |  |
| JP03004 | 発着所 |  | seaRoute: 30201 |  |
| JP03005 | 三好ヶ丘 |  | seaRoute: 30201 |  |
| JP06003 | 古口港 |  | seaRoute: 60201 |  |
| JP06004 | 草薙港 |  | seaRoute: 60201 |  |
| JP15014 | 銀山平 |  | seaRoute: 150501 |  |
| JP15015 | 奥只見 |  | seaRoute: 150501, 150502 |  |
| JP07001 | 尾瀬口 |  | seaRoute: 150502 |  |
| JP26005 | 乗船場 |  | seaRoute: 260201 |  |
| JP26006 | 着船場 |  | seaRoute: 260201 |  |
| JP16009 | 川の駅 新湊 |  | seaRoute: 160501 |  |
| JP14022 | 葉山マリーナ |  | seaRoute: 220901 |  |
| JP14023 | 江の島 |  | seaRoute: 220901, 221001 |  |
| JP14024 | 大磯 |  | seaRoute: 221001, 221002 |  |
| JP14025 | 真鶴 |  | seaRoute: 221002 |  |
| JP26007 | 山科 |  | seaRoute: 260301, 260302 |  |
| JP26008 | 蹴上 |  | seaRoute: 260301, 260302 |  |
| JP25014 | 三井寺 |  | seaRoute: 260302 |  |
| JP30009 | 太地くじら浜公園 |  | seaRoute: 300601 |  |
| JP27029 | 淀屋橋港 |  | seaRoute: 270602 |  |
| JP27030 | 八軒家浜船着場 |  | seaRoute: 270602 |  |
| JP34102 | 広島駅前 |  | seaRoute: 343401 |  |
| JP28027 | 翼港 |  | seaRoute_limited: EX010101 |  |
| JP27031 | 夢洲桟橋 |  | seaRoute_limited: EX010101, EX010301, EX010302 |  |
| JP27032 | 夢洲 | 夢洲桟橋 | seaRoute_limited: EX010202, EX010303 |  |
| JP27033 | 中之島ノースゲート（中央卸売市場前港） |  | seaRoute_limited: EX010301 |  |
| JP27034 | 堺旧港船着場 |  | seaRoute_limited: EX010303 |  |
| JP33046 | 岡山京橋 |  | seaRoute_limited: EX020301 |  |
| KR00001 | 釜山 |  | seaRoute_international: JP000101, JP000201, KR000101, KR000102, KR000201, KR000301 |  |
| KR00002 | 東海 |  | seaRoute_international: KR000401 |  |
| RU00001 | ウラジオストク |  | seaRoute_international: KR000401 |  |
| KR00003 | 仁川 |  | seaRoute_international: KR000501, KR000801, KR000802, CN000201, CN000901 |  |
| CN00001 | 大連 |  | seaRoute_international: KR000501 |  |
| CN00002 | 威海 |  | seaRoute_international: KR000801, CN000601 |  |
| CN00003 | 青島 |  | seaRoute_international: KR000802 |  |
| KR00004 | 平沢 |  | seaRoute_international: KR000901, CN000601 |  |
| CN00004 | 栄成 |  | seaRoute_international: KR000901 |  |
| KR00005 | 群山 |  | seaRoute_international: KR001001 |  |
| CN00005 | 石島 |  | seaRoute_international: KR001001, CN000701 |  |
| CN00006 | 上海 |  | seaRoute_international: CN000101, CN000102 |  |
| CN00007 | 丹東 |  | seaRoute_international: CN000201 |  |
| KR00006 | 仁川 | 煙台 | seaRoute_international: CN000301, CN000401, CN000701 |  |
| CN00008 | 秦皇島 |  | seaRoute_international: CN000301 |  |
| CN00009 | 仁川 | 煙台 | seaRoute_international: CN000401, CN000501 |  |
| KR00007 | 平沢 |  | seaRoute_international: CN000501, CN000801, CN000902 |  |
| CN00010 | 日照 |  | seaRoute_international: CN000801 |  |
| CN00011 | 連雲 |  | seaRoute_international: CN000901 |  |
| CN00012 | 連雲 |  | seaRoute_international: CN000902 |  |
| TW00001 | 台中 |  | seaRoute_international: CN001001, CN001102 |  |
| CN00013 | 廈門 |  | seaRoute_international: CN001001 |  |
| TW00002 | 大麥嶼 | 廈門 | seaRoute_international: CN001001 |  |
| CN00014 | 大麥嶼 |  | seaRoute_international: CN001001 |  |
| CN00015 | 廈門（五通） |  | seaRoute_international: CN001002, CN001301, CN001401, CN001501, TW000201, TW000301, TW000401, TW000501 |  |
| TW00003 | 金門（水頭） |  | seaRoute_international: CN001002, CN001301, CN001401, CN001402, CN001501, TW000201, TW000301, TW000401, TW000501 |  |
| CN00016 | 平潭 |  | seaRoute_international: CN001101, CN001102 |  |
| TW00004 | 台北 |  | seaRoute_international: CN001101 |  |
| CN00017 | 黄岐 |  | seaRoute_international: CN001202, TW000102 |  |
| TW00005 | 北竿（白沙） |  | seaRoute_international: CN001202, TW000102 |  |
| CN00018 | 琅岐 |  | seaRoute_international: CN001201, TW000101 |  |
| TW00006 | 南竿（福澳） |  | seaRoute_international: CN001201, TW000101, TW000102 |  |
| CN00019 | 廈門（五通） |  | seaRoute_international: CN001402 |  |
| TW00007 | 基隆 |  | seaRoute_international: TW000601 |  |
| JP47061 | 石垣島 |  | seaRoute_international: TW000601 |  |
| RU00002 | コルサコフ |  | seaRoute_international: RU000201 |  |
| KR00008 | 江陵 |  | seaRoute_KR: KR010101 |  |
| KR00009 | 苧洞 |  | seaRoute_KR: KR010101 |  |
| KR00010 | 墨湖 |  | seaRoute_KR: KR010102 |  |
| KR00011 | 道洞 |  | seaRoute_KR: KR010102, KR010103, KR010601 |  |
| KR00012 | 独島 |  | seaRoute_KR: KR010103, KR010401, KR010502 |  |
| KR00013 | 厚浦 |  | seaRoute_KR: KR010201 |  |
| KR00014 | 沙洞 |  | seaRoute_KR: KR010201, KR010301, KR010401, KR010501, KR010502 |  |
| KR00015 | 浦項 |  | seaRoute_KR: KR010301 |  |
| KR00016 | 浦項 |  | seaRoute_KR: KR010501 |  |
| KR00017 | 竹島 |  | seaRoute_KR: KR010601 |  |
| KR00018 | 三千浦 |  | seaRoute_KR: KR010701 |  |
| KR00019 | 済州 |  | seaRoute_KR: KR010701 |  |
| KR00020 | 鹿洞 |  | seaRoute_KR: KR010801 |  |
| KR00021 | 済州 |  | seaRoute_KR: KR010801, KR011001, KR011102 |  |
| KR00022 | 莞島 |  | seaRoute_KR: KR010901, KR011001 |  |
| KR00023 | 済州 |  | seaRoute_KR: KR010901 |  |
| KR00024 | 楸子 |  | seaRoute_KR: KR011001 |  |
| KR00025 | 木浦 |  | seaRoute_KR: KR011101 |  |
| KR00026 | 済州 |  | seaRoute_KR: KR011101 |  |
| KR00027 | 珍島 |  | seaRoute_KR: KR011102 |  |
| KR00028 | 楸子 |  | seaRoute_KR: KR011102 |  |
| KR00029 | 天津 |  | seaRoute_KR: KR011201 |  |
| KR00030 | 城山 |  | seaRoute_KR: KR011201, KR011202 |  |
| KR00031 | 終達 |  | seaRoute_KR: KR011203 |  |
| KR00032 | 下牛木洞 |  | seaRoute_KR: KR011203, KR011202 |  |
| KR00033 | 松岳山 |  | seaRoute_KR: KR011401 |  |
| KR00034 | 馬羅 |  | seaRoute_KR: KR011401 |  |
| KR00035 | ウルジン |  | seaRoute_KR: KR011301, KR011302 |  |
| KR00036 | 馬羅 |  | seaRoute_KR: KR011301 |  |
| KR00037 | 加波 |  | seaRoute_KR: KR011302 |  |
| KR00038 | 高山 |  | seaRoute_KR: KR011501 |  |
| KR00039 | 遮帰 |  | seaRoute_KR: KR011501 |  |
| KR00040 | 翰林 |  | seaRoute_KR: KR011601, KR011701 |  |
| KR00041 | 飛揚 |  | seaRoute_KR: KR011601, KR011701 |  |
| KR00042 | 新樹島 |  | seaRoute_KR: KR011802 |  |
| KR00043 | 三千浦 | 猪島 / 委販場 | seaRoute_KR: KR011802, KR011801, KR011901, KR012201 |  |
| KR00044 | 馬島 |  | seaRoute_KR: KR011801 |  |
| KR00045 | 猪島 |  | seaRoute_KR: KR011801 |  |
| KR00046 | 新島 | 猪島 | seaRoute_KR: KR011801 |  |
| KR00047 | 樹牛島 |  | seaRoute_KR: KR011901 |  |
| KR00048 | ネジ |  | seaRoute_KR: KR011901, KR012101 |  |
| KR00049 | タプポ |  | seaRoute_KR: KR011901 |  |
| KR00050 | 大港 |  | seaRoute_KR: KR011901 |  |
| KR00051 | ムクバン |  | seaRoute_KR: KR011901 |  |
| KR00052 | 金坪 |  | seaRoute_KR: KR011901, KR012001 |  |
| KR00053 | トットン |  | seaRoute_KR: KR011901 |  |
| KR00054 | 玉洞 |  | seaRoute_KR: KR011901 |  |
| KR00055 | サグム |  | seaRoute_KR: KR011901 |  |
| KR00056 | 邑徳 |  | seaRoute_KR: KR011901 |  |
| KR00057 | ウェジ |  | seaRoute_KR: KR011901 |  |
| KR00058 | トンジ |  | seaRoute_KR: KR011901 |  |
| KR00059 | カオチ |  | seaRoute_KR: KR012001 |  |
| KR00060 | 龍岩浦 |  | seaRoute_KR: KR012101 |  |
| KR00061 | 統営 |  | seaRoute_KR: KR012201, KR012202, KR012203, KR012401, KR012701, KR012702 |  |
| KR00062 | タナン |  | seaRoute_KR: KR012201 |  |
| KR00063 | 下老大 | 上老大 | seaRoute_KR: KR012201 |  |
| KR00064 | サンドゥン |  | seaRoute_KR: KR012201 |  |
| KR00065 | 頭尾南区 |  | seaRoute_KR: KR012201 |  |
| KR00066 | 頭尾北区 |  | seaRoute_KR: KR012201 |  |
| KR00067 | 統営 |  | seaRoute_KR: KR012201 |  |
| KR00068 | 欲知 |  | seaRoute_KR: KR012201, KR012301, KR012401, KR012501 |  |
| KR00069 | タナン | 統営 | seaRoute_KR: KR012201 |  |
| KR00070 | 統営 |  | seaRoute_KR: KR012201 |  |
| KR00071 | ミジョ |  | seaRoute_KR: KR012202 |  |
| KR00072 | ハンモク |  | seaRoute_KR: KR012202 |  |
| KR00073 | 比珍内港 |  | seaRoute_KR: KR012203 |  |
| KR00074 | 比珍外港 |  | seaRoute_KR: KR012203 |  |
| KR00075 | 小毎勿島 |  | seaRoute_KR: KR012203, KR012801 |  |
| KR00076 | テハン |  | seaRoute_KR: KR012203, KR012801 |  |
| KR00077 | ダングム | タングム / テハン | seaRoute_KR: KR012203, KR012801 |  |
| KR00078 | ムノオポ |  | seaRoute_KR: KR012203 |  |
| KR00079 | 三徳 |  | seaRoute_KR: KR012301, KR012601, KR013201 |  |
| KR00080 | 牛島 |  | seaRoute_KR: KR012401 |  |
| KR00081 | 蓮花 | 統営 / 牛島 | seaRoute_KR: KR012401, KR012501 |  |
| KR00082 | 欲知 |  | seaRoute_KR: KR012401 |  |
| KR00083 | 中和 |  | seaRoute_KR: KR012501 |  |
| KR00084 | 国島 |  | seaRoute_KR: KR012601 |  |
| KR00085 | 龍草 |  | seaRoute_KR: KR012701 |  |
| KR00086 | ホドゥ |  | seaRoute_KR: KR012701 |  |
| KR00087 | 竹島 |  | seaRoute_KR: KR012701 |  |
| KR00088 | チンドゥ |  | seaRoute_KR: KR012701 |  |
| KR00089 | トンジャ |  | seaRoute_KR: KR012701 |  |
| KR00090 | 西佐 |  | seaRoute_KR: KR012701 |  |
| KR00091 | 飛山 |  | seaRoute_KR: KR012701 |  |
| KR00092 | 竹島 |  | seaRoute_KR: KR012701 |  |
| KR00093 | 統営 |  | seaRoute_KR: KR012701 |  |
| KR00094 | 制勝堂 |  | seaRoute_KR: KR012702 |  |
| KR00095 | イハン |  | seaRoute_KR: KR012702 |  |
| KR00096 | 統営 |  | seaRoute_KR: KR012702 |  |
| KR00097 | クァナム |  | seaRoute_KR: KR012702 |  |
| KR00098 | 制勝堂 |  | seaRoute_KR: KR012702 |  |
| KR00099 | 猪仇 |  | seaRoute_KR: KR012801 |  |
| KR00100 | 猪仇 |  | seaRoute_KR: KR012901 |  |
| KR00101 | 長蛇 |  | seaRoute_KR: KR012901, KR013001 |  |
| KR00102 | 統営 |  | seaRoute_KR: KR013001 |  |
| KR00103 | 豊知里 |  | seaRoute_KR: KR013101 |  |
| KR00104 | テソウンポ |  | seaRoute_KR: KR013101 |  |
| KR00105 | サダンゲ |  | seaRoute_KR: KR013101 |  |
| KR00106 | ハンポ |  | seaRoute_KR: KR013101 |  |
| KR00107 | 昆里島 |  | seaRoute_KR: KR013201 |  |
| KR00108 | 達牙 |  | seaRoute_KR: KR013301, KR013302 |  |
| KR00109 | 鶴林 |  | seaRoute_KR: KR013301 |  |
| KR00110 | 松島 |  | seaRoute_KR: KR013301 |  |
| KR00111 | 楮島 |  | seaRoute_KR: KR013301 |  |
| KR00112 | 烟台 |  | seaRoute_KR: KR013301, KR013302 |  |
| KR00113 | 晩地 |  | seaRoute_KR: KR013301, KR013401 |  |
| KR00114 | ミョンヨン |  | seaRoute_KR: KR013401 |  |
| KR00115 | オ |  | seaRoute_KR: KR013501 |  |
| KR00116 | ヨンマッポ |  | seaRoute_KR: KR013501 |  |
| KR00117 | 紙島 |  | seaRoute_KR: KR013601 |  |
| KR00118 | 元坪 |  | seaRoute_KR: KR013601 |  |
| KR00119 | 城浦 |  | seaRoute_KR: KR013701 |  |
| KR00120 | 於義島 | 於義 | seaRoute_KR: KR013701 |  |
| KR00121 | 水島 |  | seaRoute_KR: KR013701 |  |
| KR00122 | 知世浦 |  | seaRoute_KR: KR013801 |  |
| KR00123 | 外島ボタニア |  | seaRoute_KR: KR013801, KR013901, KR014001, KR014101, KR014201, KR014301 |  |
| KR00124 | 長承浦 |  | seaRoute_KR: KR013901 |  |
| KR00125 | 臥峴 |  | seaRoute_KR: KR014001 |  |
| KR00126 | 旧助羅 |  | seaRoute_KR: KR014101 |  |
| KR00127 | 道場浦 |  | seaRoute_KR: KR014201 |  |
| KR00128 | 海金剛 |  | seaRoute_KR: KR014301 |  |

## どの航路からも使われていない既存の乗り場

- JP02008 鯛島（own）
- JP04003 出島（ksj）
- JP04005 寺間（ksj）
- JP13009 新島（ksj）
- JP13011 式根島（ksj）
- JP13018 八丈島（ksj）
- JP15006 赤泊（ksj）
- JP15008 寺泊（ksj）
- JP22009 貝島（ksj）
- JP22011 戸田（ksj）
- JP22013 土肥（ksj）
- JP24002 松阪港（ksj）
- JP24009 中之郷（ksj）
- JP24010 的矢新港（ksj）
- JP24012 渡鹿野（赤崎）（ksj）
- JP27020 大阪南港（ksj）
- JP27021 大阪（ksj）
- JP28001 姫路（ksj）
- JP28004 姫路（ksj）
- JP28005 神戸（ksj）
- JP28008 神戸（ksj）
- JP32009 朝酌町矢田（ksj）
- JP32010 矢田（ksj）
- JP33003 鹿久居島（ksj）
- JP33012 笠岡（ksj）
- JP33016 宇野（ksj）
- JP33018 宇野（ksj）
- JP33020 宇野（ksj）
- JP34003 尾道（土堂）（ksj）
- JP34007 向島（小歌島）（ksj）
- JP34012 三原（ksj）
- JP34028 宇品港（ksj）
- JP34074 秋月（ksj）
- JP34075 能美ロッジ（ksj）
- JP34079 警固屋（ksj）
- JP34080 音戸（ksj）
- JP34088 立花（ksj）
- JP34089 大浜（ksj）
- JP35008 徳山港（ksj）
- JP37001 大部（ksj）
- JP37003 屏風島（ksj）
- JP37007 土庄（ksj）
- JP37009 豊島(家浦)（ksj）
- JP37011 草壁（ksj）
- JP37013 土庄東（ksj）
- JP37020 茂浦（ksj）
- JP37022 市井（ksj）
- JP37027 甲路（ksj）
- JP37028 高松（ksj）
- JP37032 高松（ksj）
- JP37034 高松（ksj）
- JP37035 高松（ksj）
- JP37036 高松（ksj）
- JP38005 長江（ksj）
- JP38007 船越（ksj）
- JP38010 海原（ksj）
- JP38011 宮浦（ksj）
- JP38026 下田水（ksj）
- JP38033 今治（ksj）
- JP38034 今治（ksj）
- JP38052 松山（ksj）
- JP38063 蛤（ksj）
- JP38064 百之浦（ksj）
- JP38065 本九島（ksj）
- JP38068 津ノ浦（ksj）
- JP39003 塩間（ksj）
- JP39006 長崎（ksj）
- JP39007 下中山（ksj）
- JP39015 宿毛（ksj）
- JP40009 小倉（ksj）
- JP40017 小呂島（ksj）
- JP40022 大岳（ksj）
- JP40029 天神中央公園（ksj）
- JP42004 貝口（ksj）
- JP42023 神浦（ksj）
- JP42052 寄船（ksj）
- JP42054 横瀬東（ksj）
- JP42056 面高（ksj）
- JP42071 瀬戸（ksj）
- JP42075 大村（ksj）
- JP42081 長与（ksj）
- JP42095 長崎（ksj）
- JP42100 神の島（ksj）
- JP42108 長浜（ksj）
- JP42110 荒川（ksj）
- JP42112 西有家（ksj）
- JP42113 玉之浦（ksj）
- JP42114 富江（ksj）
- JP42116 黒島（ksj）
- JP43003 三角（ksj）
- JP43005 三角（ksj）
- JP43006 野崎（ksj）
- JP43012 松島合津港（ksj）
- JP43013 八代港（ksj）
- JP43016 高戸（ksj）
- JP43017 樋島（ksj）
- JP43019 赤崎（ksj）
- JP43025 牧島港（ksj）
- JP43026 長浦港（ksj）
- JP43027 本郷港（ksj）
- JP44009 臼杵（ksj）
- JP44017 竹ヶ谷（ksj）
- JP44022 佐伯（ksj）
- JP44025 丹賀（ksj）
- JP46001 御所浦（ksj）
- JP46009 鹿島（ksj）
- JP46024 志布志（ksj）
- JP46026 枕崎漁港（ksj）
- JP46027 指宿（ksj）
- JP46048 名瀬（ksj）
- JP46051 古仁屋（ksj）
- JP47013 平敷屋港（ksj）
- JP47015 那覇（ksj）
- JP47017 泊（ksj）
- JP47031 佐良浜（ksj）
- JP47032 佐良浜（ksj）
- JP47033 平良（ksj）
- JP47034 平良（ksj）
- JP47036 長山（ksj）

## details がない航路

- なし
