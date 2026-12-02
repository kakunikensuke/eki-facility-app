# 住みやすさ駅前スコア（eki-facility-app）

駅名を入力すると周辺（徒歩5/10/15/20分圏内）のコンビニ・病院・スーパー・飲食店の店舗数がカテゴリ別にわかるアプリ。詳細は[要件定義書.md](./要件定義書.md)・[設計書.md](./設計書.md)参照。

## AdSenseと静的HTMLの鉄則（2回不承認になっている）

このアプリは「有用性の低いコンテンツ」で**2回**不承認になっており、原因は2回とも同じ形だった。
**React側には書いてあるのに、プリレンダした静的HTMLには出ていない。** JSを実行しない
クローラや審査ボットからは、存在しないのと同じになる。

- 1回目（2026-08-08）: `/guide`・`/privacy` の本文がJSXに直書きで、静的HTMLの本文が48文字
- 2回目（2026-08-22）: `components/Footer.jsx` のリンクが静的HTMLに1本も出ておらず、
  **駅ページ349枚（サイトの98%）から運営者情報・プライバシーポリシーへ到達できなかった。**
  1回目の対策でそれらのページの本文は充実させたが、そこへの経路を作らなかったため
  審査で読まれていなかったとみられる

したがって以下を守ること。

- **画面に足したものは、必ずプリレンダにも足す。** 本文は `src/content/pages.js`、
  フッターは `components/Footer.jsx` と `scripts/prerender.js` の `siteFooterHtml` が
  対になっている。片方だけ直すと「画面には出ているのにクローラには見えない」状態が生まれる
- **`npm run build` が生成物を自己点検してビルドを落とす**（`scripts/prerender.js` の
  `verifyOutput`）。全ページのフッター・`/about``/privacy``/contact` へのリンク・
  OpenStreetMapの出典表示・contactフォームの存在を検証する。**このチェックを外さないこと**
- **お問い合わせフォームは `/contact` の1ページに集約する。** 複数ページに同じフォームを
  置くと重複コンテンツになり、独立したページが無いと審査ボットが問い合わせ手段を見つけられない
- **送信完了ページ（`/contact-received`）は noindex にし、sitemapにも載せない。**
  検索から直接来ても意味がないページを検索対象に差し出すと、それ自体が薄いページとして数えられる
  （`pageMeta.js` の `noindex` / `hideFromNav` フラグ）
- **審査が終わるまで「広告枠（準備中）」のダミーを置かない。** 承認後に
  `components/AdSlot.jsx` を実タグに差し替えて `StationPage.jsx` に戻す

## 2026-12-02 本番を kakuni-lab.com（ルート）へ移した

AdSense の6回目（2026-11-07申込）も「有用性の低いコンテンツ」で不承認（12-02に通知）。審査はドメイン単位で、承認はルートで判断されるとの回答もあるため、ユーザーの判断で、ルートにあった別サイト（「角2ラボ」のデータ記事と海外発送の計算機）をやめ、**kakuni-lab.com そのものを駅前スコアにした**。今回は駅をしぼるスイッチ（下の節）は切のまま。ルートが原因かを切り分けるため。

- **配信**: kakuni-lab.com は Cloudflare Worker「kakuni-lab-hub」の静的配信。**ikebukuro-locker-app の `.github/workflows/deploy-site.yml` がこのリポジトリ（公開）を取ってきて `frontend` を組み立て、`frontend/dist` をそのまま配る**（毎日1回と、手動で動く）。このリポジトリに push しただけでは kakuni-lab.com は変わらない。急ぐときは locker リポジトリの Actions で deploy-site を手で動かす
- **eki.kakuni-lab.com（Cloudflare Pages）は転送だけ**: `npm run build`（`scripts/build.js`）は `CF_PAGES=1` のとき、サイトを作らず `/* https://kakuni-lab.com/:splat 301` の `_redirects` と案内の index.html だけを出す。手元と Actions ではいつもどおり組み立てる
- **本番URLの定義は `src/content/pages.js` の `SITE_URL` の1か所**（prerender.js も build.js もそこを読む）。`public/robots.txt` の Sitemap 行は手書きなので一緒に直す
- **ルートの旧サイトの記事20本**（駅前の店14・ロッカー6・データの話2のうち移したもの）は `frontend/content/articles/*.md` → `/article/<slug>`（`scripts/mdArticles.js`）。旧URL `/articles/<slug>/`・`/topics/<key>/`・`/about/`・`/privacy/` は `public/_redirects` で301。**海外発送の記事6本・計算機・ロッカー検索の振り返り・`/topics/shopping/` は移していないので404**（ユーザー「なくしていいよ」）
- 問い合わせフォーム（FormSubmit）は旧ルートサイトと同じエイリアスなので kakuni-lab.com でも有効化済みのはず
- 保存地点: タグ `pre-root-move`（移す前）・`root-move-p1`（記事を移した）・`root-move-p2`（kakuni-lab.com 用に直した）
- 次: Search Console で `https://kakuni-lab.com/sitemap.xml` を送る。7回目の申込は2〜3週間あけてから

## 2026-11-11 検索に出す駅をしぼるスイッチ（用意しただけ。切のまま）

AdSense の6回目の審査（2026-11-07申込）の結果待ちのあいだに、また「有用性の低いコンテンツ」で落ちたときの手を用意した。**今は切で、出力は用意する前と全ファイル同じ**（4,193ファイルのハッシュで確認）。審査中は入れない。

- 場所: `frontend/scripts/prerender.js` の `INDEX_GATE_DEFAULT`（0＝切）。入れるときはこの数を書き換えて公開する（1行）。手元で試すときは環境変数 `EKI_INDEX_GATE=300` を付けて `npm run build`
- 入れると: 1日の乗降客数の多い順に指定の数の駅＋各都道府県の上位3駅＋各路線の上位2駅だけを検索に出す。300 なら出す453駅・出さない1,429駅、sitemap は 2,091 → 662件
- 出さない駅のページは消さない。静的HTMLに noindex を付け（広告のタグも外れる）、sitemap から外し、ほかのページの静的HTMLからのリンクを駅名の文字だけにする。画面（React）のリンクと検索・比較は全駅のまま
- `verifyOutput` はスイッチが入っているとき、出さない駅が sitemap とリンクに残っていないこと・noindex が付いていることも見る
- 試すときは必ず `npm run build`（vite build から）。`node scripts/prerender.js` だけを2回続けて回すと、1回目が書き換えた index.html を型紙に読んでしまい壊れる
- 入れたあと: Search Console でサイトマップを送り直す。戻すときは 0 に戻して公開（検索への戻りには数週間かかる）
- 根拠と限界: テンプレートのページを noindex にして sitemap とリンクから外した運営者の記録（`D:/ClaudeData/research/adsense-low-value-content/`）にならった。ただし、それで承認されたという記録は見つかっていない。確実な手ではない
- 保存地点: タグ `pre-index-gate`（用意する前）

## 2026-11-06 データの更新（ユーザー「駅前スコアの情報が古いから更新し直して」）と、行き止まりのページの広告タグ

- **国勢調査を2020年 → 2025年に**: 令和7年国勢調査 人口等基本集計（2026-09-29公表、原数値の一覧は e-Stat の lid=000001491012）の第1-1表 000040506423・第2-7表 000040506431・第8-1表 000040506453（`D:/ClaudeData/estat/census2025/`）。列の並びは2020年の表と同じ（武蔵野市の行で確かめた）。`importCensus.js` は `CENSUS_YEAR` と表のIDを持ち、5年前の人口の列は `population_prev`。浜松市の新しい区も2025年の表にあるので、全1,882駅が区・市町村の値になった。画面の年は `census_year` から出す（「2020年からの5年間」など）。**次の調査（2030年）で更新するときも、同じ市の行を並べて列を確かめてから ID を差し替える**
- **家賃の補正を9月分に**: アットホーム 2026年9月（PDFの画像 1363×893＝マンション・1436×874＝アパートを `D:/ClaudeData/estat/pdfimg.js` で取り出して読む）と全管協 2026年7〜9月（`https://www.pbn.jp/cms/wp-content/uploads/<公表月>/<調査月>.jpg`、`D:/ClaudeData/estat/pbn-<月>.json` に書き写した）。`rent-calibration-inputs.json` を直して `calibrateRent.js D:/ClaudeData/estat/n62.xlsx`（n62 が第122-4表）。一定倍率 1.53、県別 東京都1.39〜長崎県1.75、1つ抜き誤差7.8%。使い方のページ（pages.js）の月と倍率の幅は手書きなので一緒に直す
- **施設を取り直した**: Geofabrik の `japan-261104.osm.pbf`（2026-11-04、`D:/ClaudeData/osm/`）を `countFacilitiesFromPbf.js` → `mergeFacilityCounts.js`、続けて `buildNearbyFacilities.js` と `buildStationMap.js` を `eki-elements-japan-261104.json` で作り直した。徒歩10分圏の施設の合計は 347,863 → 351,198 件。9月の pbf（japan-260928）は消していない
- 地価（L01-26）・乗降客数（S12-25＝2024年度版、2026年4月公開）・待機児童（2026年4月）は確認した時点で最新だった
- **検索に出さないページ（noindex）には広告のタグを入れない**（`prerender.js` の `ADSENSE_TAG`）。Google パブリッシャー ポリシー（publisherpolicies/answer/11112688）が、お礼・終了・エラーのような行き止まりのページに広告を置かないよう求めている。`verifyOutput` が noindex のページにタグが残っていないかを点検する
- **404.html とお気に入りの静的HTMLを作った**。それまで 404.html が無く、Cloudflare Pages が知らないURLにも index.html を 200 で返していた（どんなURLでもページがあるように見えるソフト404）。お気に入り（/favorites）は静的HTMLが無かったので noindex の案内ページを作った（404.html を置くと、静的HTMLの無いURLは404になるため）

## 2026-11-06 駅ページの繰り返しを減らし、駅の周りの地図を足した（AdSense 5回目の不承認）

5回目（2026-11-01）も「有用性の低いコンテンツ」。測ると、駅ページ40本のうち32本以上に同じ文で出る文が本文の39%（出典・注意書き・点数の出し方など）、数字を伏せた本文の重なりは吉祥寺と荻窪で53%だった。アクセス解析（GA4 547942189）では検索からの訪問は月20件ほど。ユーザーの指示は「駅ページを有用になるようにする」。

- **欄ごとの出典と注意書きをやめ、末尾の1文にまとめた**（`STATION_SOURCES`、`src/stationProfileText.js`）。点数の出し方・家賃の倍率の作り方・近い施設の載せ方・同じ路線の大きな駅・似ている駅の説明は使い方のページ（/guide）にだけ置き、駅ページからリンクする。**駅ページに全駅共通の説明文を足さないこと**
- 災害リスクの注意は `HAZARD_NOTE_SHORT`（`src/hazardText.js`）の1文に縮めて駅ページに残す（内水氾濫を含まない・重要事項説明に使えない、は必ず出す）。区域が0%の種類は「〜はありません」の文を出さない（カードの0%で分かる）。4つの注意書き `HAZARD_NOTES` は使い方と都道府県ページで使う
- **駅の周りの地図**（`src/stationMap.js`・`components/StationMap.jsx`・prerender.js の `stationMapHtml`）: 地理院タイル（淡色地図、z15）を並べ、スーパー・コンビニ・ドラッグストア・病院・保育園・公園を駅から800m以内で種類ごとに近い順に最大6か所。位置はすべて枠に対する % なので、静的HTMLでも JavaScript なしで表示される。画面では印を押すと名前と距離が出る。地図の下の一文（`mapSummaryText`）は、載せた店が駅のどちら側に寄っているか（75%以上なら「〜側」）と徒歩5分以内の数
- 施設の位置は `backend/scripts/buildStationMap.js <eki-elements-*.json>` → `backend/data/station-map.json`（駅からのずれを1e-5度の整数で持つ。1,882駅・43,126か所・1.7MB）。施設数を取り直したら buildNearbyFacilities.js と一緒に作り直す。読み込みと近い順の探索は buildNearbyFacilities.js の `loadFacilityGrid`・`facilitiesNear` を共用
- 地理院タイルは出典の表示が条件（地図の下とページ末尾に「国土地理院（地理院タイル・淡色地図）」）。プライバシーポリシーに国土地理院のサーバーからの読み込みを書いた
- 結果: 32本以上に同じ文で出る文の割合 39% → 28%、吉祥寺と荻窪の重なり 53% → 約30%。静的HTMLの駅の写真が幅1280pxのまま画面からはみ出していたのも直した（`main figure img`）

## 2026-09-29の全面改造（スコア・デザイン・写真・公的データ）

ユーザーの依頼「ださい・スコアの要素が足りない」を受けて作り直した。**旧スコア（4カテゴリ・100点満点・target方式）はもう使っていない。**

- **スコア**: `backend/livability.js` が唯一の採点。19種類の施設 → 6分野（買い物・食事・医療・子育て/教育・生活/安全・自然/余暇）。施設ごとに全国パーセンタイル → 分野の平均（0〜100）→ 総合＝6分野の平均（0〜100、小数1桁。公開当初の1000点満点は同日に100点満点へ変更）。相対評価なので駅の増減で点が動く（頭打ちで順位が機能しない方を重く見た判断）。画面用の定義は `frontend/src/livabilityDefs.js` に複製し、ずれたらビルドが止まる（`stationBundle.js` の `assertDefsInSync`）
- **表示データ**: `frontend/scripts/stationBundle.js` が駅ごとの一式を作り、`generateApiData.js`（JSON）と `prerender.js`（静的HTML）の**両方が同じ物を使う**。文章は `src/stationProfileText.js` にだけ置く
- **施設の集計**: `backend/batch/updateFacilityCounts.js` は18カテゴリを1600m圏で1回に取り（キーごとに正規表現でまとめる）、距離は手元で数える。`restaurant` はカフェを含む従来の定義のまま、採点は `restaurant_only`（カフェを除く）。全駅を手元で取り直すときは `OVERPASS_ENDPOINT=https://maps.mail.ru/osm/tools/overpass/api/interpreter` と `--part k/n --out` で並行に流し、`backend/scripts/mergeFacilityCounts.js` でまとめる（公開サーバー1本だと429で1駅1分かかる）
- **地価・乗降客数**: `backend/scripts/importPublicData.js` が国土数値情報（L01地価公示・S12駅別乗降客数、CC BY 4.0）から `backend/data/station-public.json` を作る。元データはリポジトリに入れない。**年1回手動で更新**。点数には混ぜず並べて見せる。出典表示が必要（駅ページ・比較・使い方・運営者情報に記載済み）
- **写真**: `backend/scripts/fetchStationPhotos.js` が日本語版Wikipediaの駅記事の写真（Wikimedia Commons）を機械的に選んで `backend/data/station-photos.json` に保存。**目視確認はしない方針**（ユーザー指定）なので、混ざってはいけない写真はファイル名・説明文の除外語（`EXCLUDE`）で落とす。画像はWikimediaのサムネイルを直接読む。**撮影者とライセンスの表示を消さないこと**（CC BYの条件。ヒーロー右下と駅ページ下部）
- **デザイン**: `src/design.css`（App.cssの後に読む）。写真のスライドは `components/PhotoHero.jsx`。フォントはGoogle Fonts（Zen Kaku Gothic New / Outfit）で、プライバシーポリシーに記載済み
- `backend/server.js` と `backend/scoring.js`・`backend/stationTags.js` は旧スコアのまま残っている（本番では使っていない）

## 路線ページ・記事・災害リスク（2026-09-29追加）

- **路線ページ** `/lines`・`/line/<slug>`: `backend/scripts/importLines.js` が国土数値情報S12（駅別乗降客数）の路線名から `backend/data/station-lines.json` を作る。S12の路線名は正式名（埼京線＝赤羽線、京浜東北線＝東北線）なので、ページにする路線と呼び名は `LINE_META` に手で書く（無い路線はページを作らない）。掲載駅5駅以上・新幹線は除外。事業者名付きの駅（「東急 渋谷駅」）はその事業者の路線にだけ載せる。`rail_stations` はS12に同名の駅がある駅の一覧で、鉄道駅でない掲載を記事の集計から外す安全網。**2026-09-29、ロッカーアプリ由来の鉄道駅でない掲載6件（鎌倉郵便局駅・イオンモール仙台上杉駅・ENEOS…SS駅・イオンレイクタウンmori駅・高崎オーパ駅・薬師寺駅）はユーザーの指示で駅一覧から外した**（349→343駅。控えは `削除用フォルダ/2026-09-29_鉄道駅でない掲載/`、旧URLは `frontend/public/_redirects` で301転送）。駅を足すときは importLines.js を実行し、「S12に同名の駅が無い」に出た駅を確かめること
- **記事** `/articles`・`/article/<slug>`（7本）と路線ページの本文は `frontend/scripts/contentDocs.js` が**ビルド時にHTMLとして1回だけ作る**。prerender.js（静的HTML）と generateApiData.js（`/api/docs/<kind>/<slug>.json` → `pages/DocPage.jsx` が差し込む）の両方がそれを使うので、画面とクローラの中身は構造的にずれない。文章はすべてデータから導き、結論の言葉も数字で切り替える（相関の強弱など）。データで確かめられない理由付けは書かない
- **災害リスク**: `backend/scripts/fetchHazard.js` がハザードマップポータルサイトの地図タイル（洪水L2・高潮・津波・土砂3種）の色を駅から半径800m・50m間隔で読み、`backend/data/station-hazard.json` を作る（PNGは標準ライブラリの zlib で読む。タイルは一時フォルダにキャッシュ）。**総合点には混ぜない**。出典「ハザードマップポータルサイト」を加工して作成・国が作ったように見せない・宅建の重要事項説明に使えない旨と、内水氾濫を含まない旨を必ず表示する（文言は `src/hazardText.js`）
- `verifyOutput` は下の階層（`dist/line/`・`dist/article/`）も点検し、`lines.html`・`articles.html` が無ければビルドを落とす

## 掲載駅を1,856駅に拡大・都道府県ページ（2026-09-30）

ユーザーの依頼「対象の駅数があまりに少ないからもっと増やして」で、343駅（22都道府県）→ **1,856駅（47都道府県）**。

- **選び方**: `backend/scripts/addStations.js <S12のGeoJSON> [--min 10000] [--write]`。S12（駅別乗降客数）で1日1万人以上の駅＋県庁所在地の代表駅（`CAPITALS`）。同名で600m以内は1駅に合算、名前が違っても200m以内は同じ駅として乗降客数の多い方の名前に寄せる。既存駅と重なるものは足さない。`--write` なしは試運転（候補一覧を `D:/ClaudeData/eki/station-candidates.json` に出す）
- **読み・URL・座標**: Wikidataの駅の項目（日本語版Wikipediaの記事があるもの）を名前と距離で合わせる。読みは P1814、無ければ記事の書き出し「〇〇駅（〜えき）」。URLは英語名から。都道府県は国土地理院の逆ジオコーダ。**同名の駅は Wikipedia の記事名の括弧で区別**（「尼崎駅（阪神）」）。スクリプト側で駅名を照合するときは末尾の「（…）」を外すこと（importLines / importPublicData / fetchStationPhotos は対応済み）。既存駅の誤った読み24件（「しにょこはま」等）もこのとき直した
- **施設数は公開Overpassでは取れなかった**（mail.ru・overpass-api.de・kumi.systems とも504続きで15時間以上の見込み）。代わりに `backend/batch/countFacilitiesFromPbf.js` が Geofabrik の日本全体のファイル（`D:/ClaudeData/osm/japan-*.osm.pbf`、約2.5GB）を標準ライブラリだけで読み、全駅を同じ日のデータで数える。タグ・線の中心（外枠の中心）・4段階の数え方は updateFacilityCounts.js と同じ（`countByTier` を共用）。結果は `--out` に出し、`scripts/mergeFacilityCounts.js` で本体へ。**今後の全駅の取り直しもこの方式を使う**（区画ごとにまとめて問い合わせる版も試作したが、公開サーバーが混んでいて検証できず使っていない。控えは `削除用フォルダ/2026-09-30_未検証の区画取得スクリプト/`）
- **写真**: `fetchStationPhotos.js --missing --articles <station-candidates.json>` で、記事名が分かっている駅はWikidataへの問い合わせを省く。災害リスク・写真・施設数のスクリプトはどれも `--missing` で止まった所から再開できる
- **路線**: `LINE_META` を関西・東海・九州・北海道などに広げて139路線。2025年に名前が変わった路線（新京成線→京成松戸線、泉北高速鉄道→南海泉北線）は新しい名前で出し、注記を付けている。路線ページの「ほかの路線」は、乗り換えできる路線と同じ都道府県の路線だけ
- **都道府県ページ** `/prefectures`・`/pref/<slug>`（contentDocs.js の `prefPage`・`prefsIndex`）。3駅以上の都道府県だけページを作り（2026-09-30の追加で全都道府県が3駅以上になった）（`PREF_PAGE_MIN`、`src/stationSearch.js`）、それ未満は一覧と トップに駅を直接並べる。**トップページは全駅を並べるのをやめ、都道府県ページを経由する。** `verifyOutput` が「全駅にトップ・都道府県一覧・都道府県ページからたどれるか」を点検する
- 候補の点検で、実質同じ駅だった「三宮駅」（新規の三ノ宮駅と21m）と「関西空港駅」（既存の関西国際空港駅と同じ）を外し、ディズニーリゾートラインの駅名の「ステーション駅」を直した。addStations.js は「近くの駅を先にまとめてから掲載済みかを見る」「言い換え（関西国際空港→関西空港）は1kmまで同じ駅とみなす」「既存駅と同じWikidata項目に合う駅は足さない」ようにしたので、同じコマンドを再実行しても新規は0駅になる
- 元データ（S12・L01・OSM）と途中の生成物は `D:/ClaudeData/ksj`・`D:/ClaudeData/osm`・`D:/ClaudeData/eki` にある（リポジトリには入れない）

## 全都道府県3駅以上・駅から近い施設・県内順位（2026-09-30追加、1,882駅）

ユーザーの依頼「3駅未満の県も3駅にして、コンテンツの中身を充実させて戦おう」（AdSense対策）。

- **全都道府県を3駅以上に**: `addStations.js --pref-min 3` で、3駅未満の15県に県内で乗降客数の多い駅を足した（26駅追加、うち21駅がこの枠）。候補は「その県の県庁所在地が近い方から3番目までに入る駅」に絞ってから逆ジオコーダで県を確かめる。既存駅やほかに足す駅から800m以内の駅は選ばない（出雲市と電鉄出雲市のような実質同じ場所を避ける。島根の2駅目は乃木になった）。**路面電車の停留場も含める**（ユーザー指定。大街道停留場・はりまや橋停留場・広島の八丁堀停留場）。停留場はWikidataで駅と別の分類（Q2175765）なので `wikidata-jp-tramstops.json` を別に取り、名前は「〜停留場」、読みから「ていりゅうじょう」を外す。各スクリプトの名前照合は「駅」「停留場」の両方を外す
- 同時に、以前から1万人以上なのに見送っていた駅を拾った: 立花・大野城（Wikidataの座標がずれている → `WIKIDATA_OVERRIDES` でS12の座標を使う）、西院（ラベルが「阪急電鉄西院駅」）、下祇園（S12は「下祗園」。「祗」と「祇」を同じ字として照合）
- 全都道府県にページができたので、`/prefectures` の「3駅未満の都道府県」欄とトップの `#` 付きリンクは今は出ない（コードは残してある）
- **駅から近い施設**: `countFacilitiesFromPbf.js` が施設の `name`・`brand` も保存するようにした（一時ファイルの形式 version 2）。`backend/scripts/buildNearbyFacilities.js <eki-elements-*.json>` が15種類について、名前の分かる施設を駅に近い順に最大3件（直線距離、1.6km以内）と、名前の有無にかかわらず最も近い施設までの距離を `backend/data/station-nearby.json` に書く。同じ名前（片方がもう片方を含む名前も）で距離の差が150m未満のものは二重登録として1件にする。施設数を取り直したら、これも作り直すこと
- **県内・路線内の順位**: `stationBundle.js` の `addLocalRanks` が既定段階の総合点で県内順位（1位・2位・1つ上下の駅）と路線ごとの順位（掲載3駅以上の路線）を作る。「最も近い駅との比較」は5km以内の駅だけにした（地方で40km先の別の県の駅と比べていたため）
- 文言はすべて `src/stationProfileText.js`（`nearbySummaryText`・`nearbyFacilityRows`・`prefRankText`・`lineRankText`・`localRankHeading`）。画面とプリレンダの両方が使う
- 結果: 駅ページの本文の中央値 3,204字 → 4,228字。ページ数 2,086（駅1,882・都道府県47・路線139・記事7ほか）

### 同日の追加: 都道府県ページ・記事・全駅の写真

- **都道府県ページ**に「暮らし方別の上位駅」（`purposeSection`。条件検索と同じ `searchStations` で出し、`/search?preset=…&pref=…` へリンク。buildDocs に matrix を渡す）と「駅前（直線400m以内）で日常の用事が済む駅」（`dailyNeedsSection`。日常の5種類＝`DAILY_KEYS`）を足した。本文の中央値 1,556字 → 2,433字
- **記事**を2本追加: `daily-needs`（駅前に日常の5施設がそろう駅）・`capital-stations`（県庁所在地の駅を比べる。代表駅は `CAPITAL_NAMES`、addStations.js の CAPITALS と同じ）
- **写真の無い駅をなくす**（ユーザー「写真が無いのはセンスが悪い。全駅に、無料で」）: `fetchStationPhotos.js --fill` が写真0枚の駅だけを ①同じ記事で条件を緩める（ホーム等も可・幅800px以上）②Commonsで駅から500m以内・ファイル名か説明に駅名が入る写真 ③駅のある市区町村の記事の写真、の順に補う。自由ライセンス（CC BY / BY-SA / CC0 / PD / Copyrighted free use）だけ。出どころは `source`（`article` / `commons-geo` / `municipality`）に残し、`photoSourceText` が出典の文を切り替える（市区町村の写真は「駅そのものの写真ではありません」と明記）

### 同日の追加: 家賃の目安（1K・25m²）

ユーザー「地価だけでは家賃が分かりにくい。1K相場は出せる？」。駅ごとの1K相場は不動産サイトの持ち物で無料では無い（有料APIか規約違反の抜き出ししか無い）ので、**国の統計の市区町村の家賃**で代える。

- `backend/scripts/importRent.js <第122-4表のxlsx>`: 総務省「令和5年住宅・土地統計調査」第122-4表（e-Stat statInfId=000040210062）の「民営借家」の延べ面積1m²当たり家賃（0円を除く平均）を、駅のある市区町村に結ぶ → `backend/data/station-rent.json`。xlsxは標準ライブラリだけで読む（zip＋XML）。元ファイルは `D:/ClaudeData/estat/`
- 駅 → 市区町村は国土地理院の逆ジオコーダ（addStations.js のキャッシュも使う）。**2026-09-30は逆ジオコーダが応答しなくなった**ので、残り369駅は地価公示（L01）の近い5地点の行政区域コードの多数決で推定した（`muni_source: "l01"`。逆ジオコーダで分かる1,513駅での一致率94.8%、外れるのは市区町村の境目の駅）。**同日14:20に逆ジオコーダが復旧し、全1,882駅を逆ジオコーダの結果に置き換えた**（推定から変わったのは28駅。東京駅: 中央区→千代田区など）
- 表に無いときは政令市の区なら市全体（浜松市は2024年の区再編で2023年の統計と合わない）、人口の少ない町村なら都道府県全体の値（`level`）
- 画面: 駅ページの「暮らしのコスト」の先頭に「家賃の目安（1K・25m²）月◯万円」。1m²当たり家賃×25m²（`RENT_ROOM_M2`、`src/stationProfileText.js`）。全掲載駅の中で安い方から◯%と5段階の言葉（`priceLevelLabel`、地価にも同じものを付けた）。**「市区町村の平均で、募集中の物件より低めに出る」ことを必ず書く**（`rentText`）
- 都道府県・路線ページのランキング表に家賃の目安の列、都道府県ページに「家賃の目安の割に住みやすい駅」（`rentValueSection`）、記事 `rent-and-livability` を追加
- **募集家賃との検証と補正（同日、ユーザー「SUUMOとかと差異が無いか検証して係数も」）**: 統計×25m²はアットホームの全国13エリアの平均募集家賃（2026年7月、30m²以下、マンションとアパートの平均）より平均33.5%低かった（比1.29〜1.81・中央値1.52）。一定倍率で誤差8.2%（1つ抜き検証9.4%）、対数回帰でも8.0%（9.7%）で良くならないので **`RENT_MARKET_FACTOR = 1.5`**（`src/stationProfileText.js`）を掛けた値を「家賃の目安」として出し、統計そのままの値（`stock_monthly`）も本文に併記。SUUMOの相場ページは条件（新築・駅近など）ごとで、全駅分を読むのは規約上の抜き出しになるので使っていない。アットホームの数字はPDFの画像（`D:/ClaudeData/estat/athome-*.png`、`pdfimg.js` で取り出し）、計算は `D:/ClaudeData/estat/calib.js`。**大都市以外の地域では確かめられていない**。新しい月の発表で倍率を見直すときは同じ手順で
- **都道府県ごとの倍率に変更（同日、ユーザー「各都道府県で係数を計り直して」）**: `backend/scripts/calibrateRent.js <第122-4表のxlsx>` → `backend/data/rent-factors.json`。元データは `backend/data/rent-calibration-inputs.json`（アットホーム13エリアの募集家賃と、全国賃貸管理ビジネス協会「全国家賃動向」の都道府県別・1部屋の成約家賃2026年6〜8月。どちらも公表資料の画像から手で書き写した）。倍率＝0.5×一定倍率（1.52）＋0.5×k×（県の成約家賃÷県の統計×25m²）。13エリアの1つ抜き検証で、一定倍率10.0%・県の倍率だけ11.5%・半々7.9%だったので半々にした（成約の「1部屋」は1DK・1LDKを含み、地方ほど広い部屋が多いので県の倍率だけだと地方で高く出すぎる）。結果は東京都1.38〜長崎県1.74。`RENT_MARKET_FACTOR`（1.5）は倍率の無いときの控え。**地方の倍率は募集家賃では確かめられていない**。見直すときは新しい月の数字を inputs に書き足して calibrateRent.js を流し、ビルドする

### 同日の追加: 住んでいる人・待機児童・同じ路線の大きな駅・暮らし方別の記事

ユーザー「コンテンツの充実」の続き。中身が施設・地価・家賃・災害だけで「どんな人が住む街か」が無かった。

- `backend/scripts/importCensus.js <国勢調査のフォルダ> <保育所等の定員・申込者の状況のxlsx>` → `backend/data/station-people.json`。国勢調査2020 人口等基本集計の第1-1表（人口・5年の増減）・第2-7表（年齢5歳階級・65歳以上）・第8-1表（1人世帯・18歳未満/6歳未満の世帯員のいる世帯）を e-Stat の `file-download?statInfId=<ID>&fileKind=0` で取得（`D:/ClaudeData/estat/census/<ID>.xlsx`）。待機児童はこども家庭庁「保育所等関連状況取りまとめ（令和8年4月1日）」の（参考）定員・申込者の状況の2枚目のシート（`D:/ClaudeData/estat/hoiku_r8_02.xlsx`。合計2,435人・待機児童のいる市区町村189で公表と一致）。**政令市は市全体の値しか無い**
- 駅 → 市区町村は importRent.js が保存した逆ジオコーダの結果を読むだけ（先に importRent.js を流す）。区が表に無いとき（浜松市の新しい区）は市全体（`designatedCityOf`、`rentTable.js`。政令市のコードは末尾0で区はその後ろ、という規則で探す）。**以前の `code.slice(0,4)+"0"` は横浜市・大阪市などの区で間違った市を引いていた**ので importRent.js も同じ関数に直した（今のデータでは結果は変わらない）
- **xlsxの共有文字列は読み仮名（`<rPh>`）を除いて読む**（`rentTable.js`）。除かないと「八王子市ハチオウジ」になり名前で引けない
- 画面: 駅ページの「〇〇に住んでいる人」（一人暮らしの世帯・20〜39歳・子どものいる世帯・65歳以上・人口の増減・待機児童のカードと要約）。文は `peopleSummaryText`・`childcareText`（`src/stationProfileText.js`）。「若い一人暮らしの人が多い街」などの言葉（`peopleTypes`）は**全掲載駅で多い方の4分の1、かつ全国の1.1倍以上**のときだけ。掲載駅は都市に偏っているので、駅の中の位置だけで決めると地方の平均的な町（敦賀）が「子育て世帯が多い」になり、本文の「全国平均並み」と食い違った
- 駅ページの「乗っている路線」に**同じ路線の大きな駅**（`line_hubs`、stationBundle.js の `addLineHubs`。路線ごとに乗降客数の多い駅を3駅、直線距離つき）。路線は正式な路線名でまとめている（東北本線に京浜東北線・宇都宮線）ので**「乗り換えなしで行ける」とは書かない**
- 都道府県ページに `peopleSection`（市区町村ごとの表と待機児童）。記事を3本追加し一覧の先頭に置いた: `single-life`・`family-life`・`senior-life`（暮らし方別の駅の選び方。4分位の表・条件で絞った候補・確かめたいこと）。駅ページの「住んでいる人」から3本へリンク（`LIFE_ARTICLES`）
- 駅ページの本文の中央値 4,228字 → 5,541字、都道府県ページ 2,433字 → 3,524字、記事13本

## 条件検索・目的別ランキング・似ている駅（2026-09-29追加）

4回目の不承認（9/15）を受けて、見た目の手直しより先に「駅名を知らない人が使える機能」を足した。

- `/search`（`pages/SearchPage.jsx`）: 徒歩段階・都道府県・7カテゴリの最低軒数で絞り、目的別または項目ごとの重視度で並べる。条件はURLのクエリに持つ
- 並び順は**カテゴリごとの全国パーセンタイルの重み付き平均**（`src/stationSearch.js`）。スコアは100点で頭打ちになり上位の駅に差がつかないため使わない
- データは `/api/station-matrix.json`（`scripts/stationMatrix.js`。全駅×4段階×7カテゴリ）。プリレンダも同じ表から目的別の上位駅を組む
- 似ている駅は `backend/stationSimilarity.js`（log＋標準化した7カテゴリの距離。1.6km以内と同じ場所の別事業者の駅は除く）
- 駅の `kana`・`prefecture` は `backend/data/stations.json` にある（ロッカーアプリの駅データから転記）
- 駅ページの一言コメント（`stationComment.js`）は、駅名ハッシュで言い回しを選ぶ方式をやめた。**言い回しの入れ替えで駅ごとの差を作らないこと**（テンプレート量産に当たる）

## 残っている作業

- **Googleフォーム本体の削除**（ユーザー作業）。サイト内フォームへの移行自体は2026-08-15に完了済み（`858fa4a`）だが、Googleフォームはロッカーアプリ（`ikebukuro-locker-app`）と共用しているため、**ロッカーアプリ側の移行が終わるまで消さないこと**。手順は[お問い合わせフォーム移行_引き継ぎ.md](./お問い合わせフォーム移行_引き継ぎ.md)の§6

## 技術スタック（2026-07-16確定）

- フロントエンド: React + Vite（ロッカーアプリ`ikebukuro-locker-app`と共通、ノウハウ再利用のため）
- バックエンド: Node.js + Express
- データ取得元: OpenStreetMap Overpass API（無料・商用利用可、ODbLライセンスにより出典表示必須）
- データ保存: JSONファイル（`backend/data/stations.json`, `backend/data/facility-counts.json`）
- 地図表示ライブラリは導入しない。駅ページの地図（2026-11-06〜）は地理院タイルの画像を並べて印を置くだけの自前の仕組み（`src/stationMap.js`）

## 集計方式

ユーザーの検索リクエストのたびにOverpass APIを叩くのではなく、**バッチで事前集計しJSONにキャッシュ**し、APIはキャッシュを返すだけにする（Overpass APIのレート制限対策、ロッカーアプリの`updateLockers.js`と同じ設計思想）。バッチ本体は`backend/batch/updateFacilityCounts.js`。

## 確定済みパラメータ

- 集計範囲: **徒歩5/10/15/20分の4段階**（半径400/800/1200/1600m、`半径=徒歩分数×80m/分`で換算）。2026-08-07に徒歩10分のみから拡張。既定の表示段階は徒歩10分（`frontend/src/walkTiers.js`の`DEFAULT_WALK_MINUTES`）。4段階は1回のOverpassクエリでまとめて取得しており、リクエスト数は段階を増やしても駅あたり1回のまま
- 対象駅: 初期は池袋・新宿・渋谷・東京・品川・上野・横浜の7駅（ロッカーアプリと同じ）。**2026-07-17、ロッカーアプリの349駅（23都道府県）全件に拡大**（座標データ流用）。目的は住みやすさスコアのtarget値を実データ分布から決め直すこと（下記参照）。
- カテゴリ範囲: 病院はクリニック含む、飲食店はカフェ・ファストフード含む
- 追加カテゴリ（2026-07-16追加）: ドラッグストア・公園・保育園/幼稚園（OSMで区別できないため統合）。**2026-09-29からは他の施設と同じく採点に含む**（上の「全面改造」参照）
- ~~住みやすさスコアのtarget値（75パーセンタイルで満点）~~ **2026-09-29に廃止**。今の採点は backend/livability.js（全国パーセンタイル方式、100点満点）。旧方式は約1割の駅が100点で並び順位が機能しなかった

## プラットフォーム方針

- **当面はWEBアプリのみでリリースし、iOSアプリ化は保留する。**
- 理由: 収益化モデル（広告＋アフィリエイト）は「駅名×カテゴリ」の検索キーワードからのSEO流入を軸にするため、インストールが必要なiOSよりWebの方が効率的。ロッカーアプリと同じ判断。
- ルートCLAUDE.mdの「Web版とiOS版でコア機能・仕様の整合性を保つ」方針は、iOS版着手まで本プロジェクトでは一時適用対象外とする。

## ライセンス・法務上の注意

- OpenStreetMapのデータ利用条件（ODbL）に基づき、**全ページに「地図データ: © OpenStreetMap contributors」の出典表示が必須**。
- Overpass APIは無料の共同利用インフラのため、fair use policyに従い過度なリクエスト頻度を避ける（バッチ実行時のインターバル、User-Agent明示等）。
