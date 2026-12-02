// ビルド後に dist へ「駅ごとの静的HTML」と「sitemap.xml」を生成するスクリプト
// （package.json の build から vite build に続けて実行される）
//
// なぜ必要か（2026-08-01時点で本番が抱えていた問題）:
// 1. CSRのSPAなので、どのURLでもサーバーが返すHTMLは同一（1,482バイト・title は
//    「住みやすさ駅前スコア」・`<div id="root"></div>` が空）だった。
// 2. さらにこのアプリは react-helmet 等を使っておらず、**JSが実行された後ですら**
//    全349駅ページの title が同一だった。
// 3. 駅の遷移が `<select>` + navigate() のみで、駅ページへの `<a href>` がアプリ内に
//    1つも存在しない。つまりJSを実行するクローラですら 1駅目以外を発見できない。
// 4. robots.txt も sitemap.xml も無かった。
//
// →「Googleが349駅ページの存在を知る手段が皆無」という状態だったため、
//   ビルド時に各駅の静的HTMLを吐き、トップに全駅への内部リンクを置き、
//   sitemap.xml も生成することで発見可能にする。
//
// ReactはcreateRootで#rootを丸ごと置き換えるため（hydrateRootではない）、ここで
// 埋め込んだ本文はマウント時に破棄される。hydration mismatchは発生しない。
//
// 出力先は `<パス>.html`（`<パス>/index.html` ではない）。後者だとCloudflare側の
// html_handling既定（auto-trailing-slash）で `/ikebukuro` → `/ikebukuro/` へ
// リダイレクトが挟まり、sitemap/canonicalが指すスラッシュなしURLと食い違うため。
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { findNearbyStations, formatDistance } from "../src/nearbyStations.js";
import {
  LIFE_ARTICLES,
  PEOPLE_METRICS,
  STATION_SOURCES,
  categoryReachText,
  childcareText,
  concentrationText,
  formatManYen,
  formatPeopleValue,
  landText,
  lineRankText,
  localRankHeading,
  nearbyFacilityRows,
  nearbySummaryText,
  nearestComparisonText,
  peopleHeading,
  peopleMetricSub,
  peopleSummaryText,
  photoCredit,
  photoSourceText,
  prefRankText,
  priceLevelLabel,
  rentText,
  ridershipText,
  similarStationText,
  summaryText,
  topShare,
} from "../src/stationProfileText.js";
import { DOMAINS, ITEMS, MAX_TOTAL } from "../src/livabilityDefs.js";
import {
  SEARCH_BLOCKS,
  GUIDE_BLOCKS,
  ABOUT_BLOCKS,
  PRIVACY_BLOCKS,
  COMPARE_BLOCKS,
  CONTACT_BLOCKS,
  CONTACT_RECEIVED_BLOCKS,
  CONTACT_FORM_ENDPOINT,
  CONTACT_FORM_FIELDS,
  CONTACT_FORM_HIDDEN,
  contactBlocks,
  SITE_URL as PROD_SITE_URL,
} from "../src/content/pages.js";
import {
  HAZARD_KINDS,
  HAZARD_NOTE_SHORT,
  hazardAtStationText,
  hazardKindText,
  hazardSummaryText,
} from "../src/hazardText.js";
import {
  CONTENT_SECTIONS,
  FAVORITES_META,
  SITE_NAME,
  topTitle,
  topDescription,
  stationTitle,
  stationDescription,
  STATIC_PAGES,
} from "../src/pageMeta.js";
import {
  PRESETS,
  DEFAULT_PRESET,
  buildTierTable,
  prefecturePath,
  presetWeights,
  resultReasons,
  searchStations,
} from "../src/stationSearch.js";
// 採点・順位・公的データ・写真・似ている駅は、APIのJSONと同じ物をここで作って使う
// （scripts/stationBundle.js。2026-09-29、画面と静的HTMLで中身がずれないよう1か所にまとめた）
import { loadData, buildAll } from "./stationBundle.js";
// 駅の周りの地図（画面の components/StationMap.jsx と同じ計算・同じクラス名）
import { MAP_TILE_CREDIT, mapCounts, mapLayout, mapSummaryText } from "../src/stationMap.js";
// 路線ページと記事。本文HTMLはここで作った物を画面（DocPage.jsx）も使う
import { buildDocs } from "./contentDocs.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// デプロイ先が1つしかないので既定値を本番URLにしている（Cloudflare Pages側の
// 環境変数設定を増やさずに済ませるため）。別ドメインで使う場合のみ環境変数で上書きする。
// 本番URLの定義は src/content/pages.js の1か所（2026-12-02 に kakuni-lab.com へ移した）。
const SITE_URL = process.env.VITE_SITE_URL || PROD_SITE_URL;
const DIST = path.join(__dirname, "..", "dist");

const DATA = loadData();
const { stations } = DATA;
const { bundles, matrix } = buildAll(DATA);
const { docs: DOCS, nav: DOC_NAV } = buildDocs(bundles, DATA.stationLines, matrix);

// --- 検索に出す駅をしぼるスイッチ（既定は切。2026-11-11に用意） ------------------
//
// AdSense の6回目の審査（2026-11-07申込）がまた「有用性の低いコンテンツ」で落ちたときに、
// すぐ入れられるように用意した。切のあいだは出力が1バイトも変わらない。
//
// 入れ方: 下の INDEX_GATE_DEFAULT を「検索に出す駅の数」に書き換えて公開する（1行）。
// 手元で試すときは環境変数 EKI_INDEX_GATE に同じ数を入れてビルドする（環境変数が優先）
// （例 EKI_INDEX_GATE=300 → 1日の乗降客数の多い順に300駅を検索に出す）。
// これに加えて、各都道府県の上位3駅と各路線の上位2駅は必ず出す。乗降客数だけで切ると
// 31県の都道府県ページと19本の路線ページで、リンクのある駅が0になったため（300駅で試した結果）。
// 残りの駅のページは消さない。URL も画面もそのままで、静的HTMLだけ次の4つを変える。
//   1. noindex,follow を付ける（renderPage が広告のタグも外す）
//   2. sitemap.xml に載せない
//   3. ほかのページの静的HTMLからリンクしない（駅名の文字だけ残す）
//   4. verifyOutput は「検索に出す駅が都道府県ページからたどれるか」だけを見る
// 3 まで入れる理由: noindex にしただけで全ページからリンクしたままの状態は、それで
// 不承認になった運営者の記録がある（D:/ClaudeData/research/adsense-low-value-content/ の
// smallwebapps PR18。AdSense は検索の決まりとは別にサイトの全ページを見うる）。
// 画面（React）のリンクは変えていない。検索や比較の道具として全駅を引けるままにするため。
// 戻し方: INDEX_GATE_DEFAULT を 0 に戻して公開する。
const INDEX_GATE_DEFAULT = 0;
const INDEX_GATE = Number(process.env.EKI_INDEX_GATE || INDEX_GATE_DEFAULT);
if (!Number.isInteger(INDEX_GATE) || INDEX_GATE < 0) {
  throw new Error(`EKI_INDEX_GATE は0以上の整数で指定してください: ${process.env.EKI_INDEX_GATE}`);
}
// 検索に出さない駅の slug。切のときは空
const GATED = new Set();
if (INDEX_GATE > 0) {
  const prefOf = new Map(stations.map((st) => [st.slug, st.prefecture]));
  const ranked = [...bundles.values()]
    .map((b) => ({
      slug: b.slug,
      daily: b.public.ridership?.daily ?? 0,
      groups: [[`pref:${prefOf.get(b.slug)}`, 3], ...b.lines.map((l) => [`line:${l.slug}`, 2])],
    }))
    .sort((x, y) => y.daily - x.daily || (x.slug < y.slug ? -1 : 1));
  // 多い順に見ていくので、seen がその都道府県・路線での順位になる
  const seen = new Map();
  ranked.forEach((r, i) => {
    let keep = i < INDEX_GATE;
    for (const [key, min] of r.groups) {
      const n = seen.get(key) ?? 0;
      if (n < min) keep = true;
      seen.set(key, n + 1);
    }
    if (!keep) GATED.add(r.slug);
  });
}
// 検索に出さない駅へのリンクを、駅名の文字だけにする
function unlinkGated(html) {
  if (GATED.size === 0) return html;
  return html.replace(/<a href="\/([^"/]+)">([\s\S]*?)<\/a>/g, (m, slug, inner) =>
    GATED.has(slug) ? `<span>${inner}</span>` : m
  );
}

const TEMPLATE_PATH = path.join(DIST, "index.html");
if (!fs.existsSync(TEMPLATE_PATH)) {
  throw new Error(`dist/index.html がありません。先に vite build を実行してください: ${TEMPLATE_PATH}`);
}
const TEMPLATE = fs.readFileSync(TEMPLATE_PATH, "utf-8");

// --- HTML組み立て -----------------------------------------------------------

function esc(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

function link(href, text) {
  return `<a href="${esc(href)}">${esc(text)}</a>`;
}

function metaTags({ title, description, canonicalPath, jsonLd, noindex }) {
  const url = `${SITE_URL}${canonicalPath}`;
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}" />`,
  ];
  // 検索に出しても意味がないページ（送信完了ページ、集計データが極端に乏しい駅）は
  // インデックスさせない。中身の薄いページを検索対象に差し出すと、サイト全体が
  // 「有用性の低いコンテンツ」と判定される要因になる。リンクは通常どおり辿らせるので
  // nofollow は付けない。
  if (noindex) {
    tags.push(`<meta name="robots" content="noindex,follow" />`);
  }
  tags.push(...[
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(description)}" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<link rel="canonical" href="${esc(url)}" />`,
  ]);
  // jsonLdは単体でも配列でも受ける（駅ページはPlaceとBreadcrumbListの2つを出す）
  for (const item of [].concat(jsonLd ?? [])) {
    tags.push(`<script type="application/ld+json">${JSON.stringify(item)}</script>`);
  }
  return tags.map((tag) => `    ${tag}`).join("\n");
}

// 全ページ共通のフッター。
//
// これが無かったことが、AdSenseで2回続けて「有用性の低いコンテンツ」と判定された
// 最大の原因と見ている（2026-08-29）。React側は components/Footer.jsx を全ページに
// 置いているが、それはJSを実行して初めて現れるもので、プリレンダした静的HTMLには
// 1本も入っていなかった。サイトの98%を占める駅ページの静的HTMLには
// 「駅一覧」と「駅を比較する」しかリンクが無く、JSを実行しないクローラや審査ボットからは
// 運営者情報・プライバシーポリシー・お問い合わせのどれにも到達できない状態だった。
// 2026-08-15の対策でそれらのページの本文は充実させたが、そこへの経路を作らなかったため
// 審査で読まれていなかった可能性が高い。
//
// components/Footer.jsx と同じリンク構成を保つこと（片方だけ足すとズレる）。
function siteFooterHtml(currentPath) {
  const items = [
    { path: "/", label: "駅一覧" },
    ...CONTENT_SECTIONS,
    ...STATIC_PAGES.filter((p) => !p.hideFromNav).map((p) => ({
      path: p.path,
      label: p.heading,
    })),
  ];
  const links = items
    .filter((item) => item.path !== currentPath)
    .map((item) => link(item.path, item.label))
    .join(" ／ ");

  return (
    `<footer>` +
    `<nav aria-label="サイト内リンク"><p>${links}</p></nav>` +
    // ODbLライセンスの要求により全ページに出典表示が必要（CLAUDE.md参照）
    `<p>店舗数の集計には <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> のデータを利用しています（地図データ: © OpenStreetMap contributors／ODbLライセンス）。</p>` +
    `<p>${esc(SITE_NAME)}（運営: kakuni-lab）</p>` +
    `</footer>`
  );
}

// index.html の AdSense のタグ（async の script 1つ）
const ADSENSE_TAG = /\s*<script\s+async\s+src="https:\/\/pagead2\.googlesyndication\.com[^"]*"[^>]*>\s*<\/script>/;
if (!ADSENSE_TAG.test(TEMPLATE)) throw new Error("index.html に AdSense のタグが見つかりません（ADSENSE_TAG を直すこと）");

function renderPage(page) {
  let html = TEMPLATE;
  // テンプレート（index.html）が持つ既定のtitle/descriptionはページ固有のものに差し替える
  html = html.replace(/\s*<title>[\s\S]*?<\/title>/, "");
  html = html.replace(/\s*<meta\s+name="description"[\s\S]*?\/>/, "");
  html = html.replace("</head>", `${metaTags(page)}\n  </head>`);
  html = html.replace('<div id="root"></div>', `<div id="root">${unlinkGated(page.body)}</div>`);
  // 検索に出さないページ（送信完了・お気に入り・404）には広告のタグを入れない。
  // Google パブリッシャー ポリシーは、お礼・終了・エラーのような行き止まりのページに広告を置かないよう求めている
  // （https://support.google.com/publisherpolicies/answer/11112688。2026-11-06）
  if (page.noindex) html = html.replace(ADSENSE_TAG, "");
  return html;
}

function writePage(page) {
  const outPath =
    page.canonicalPath === "/"
      ? path.join(DIST, "index.html")
      : path.join(DIST, `${page.canonicalPath.replace(/^\//, "")}.html`);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, renderPage(page));
}

// --- 各ページ ---------------------------------------------------------------

const DEFAULT_WALK_MINUTES = matrix.default_walk_minutes;
const DEFAULT_TABLE = buildTierTable(matrix, DEFAULT_WALK_MINUTES);

// 件数は TopPage.jsx / SearchPage.jsx と揃える規約
const PURPOSE_LIMIT = 5;
const RANKING_LIMIT = 10;
// トップページに出す路線の数（駅の多い順）。残りは /lines から。TopPage.jsx と揃える規約
const TOP_LINES_LIMIT = 24;
// トップページに出す手で書いた記事の数（新しい順）。TopPage.jsx と揃える規約
const TOP_COLUMNS_LIMIT = 6;
const SEARCH_PAGE_SIZE = 30;

// 検索結果1行ぶん。画面（SearchPage.jsx / TopPage.jsx）と同じ根拠を文字で出す
function resultItemHtml(row, weights) {
  const reasons = resultReasons(row, weights)
    .map((r) => `${esc(r.label)} ${esc(r.score)}点`)
    .join("・");
  return `<li>${link(`/${row.station.slug}`, row.station.name_ja)}（${esc(row.station.prefecture)}・総合${esc(
    row.total
  )}点）: ${reasons}／適合度${esc(row.fit)}</li>`;
}

// /search の静的HTML。JSが動く前・動かないクローラにも、初期状態（バランス・徒歩10分・
// 絞り込みなし）の結果を見せる
function searchPageHtml() {
  const weights = presetWeights(DEFAULT_PRESET);
  const { results, total } = searchStations(DEFAULT_TABLE, { weights });
  const preset = PRESETS.find((p) => p.key === DEFAULT_PRESET);
  return `<p>駅名が決まっていなくても大丈夫です。暮らし方と、なくては困る施設の条件から、全国の対応駅を絞り込んで並べます。</p>
      <h2>全国で条件に合う駅：${results.length}駅（全${total}駅中）</h2>
      <p>並び順：${esc(preset.label)}・徒歩${DEFAULT_WALK_MINUTES}分圏内。適合度は選んだ分野の点の重み付き平均（0〜100）です。</p>
      <ol>${results.slice(0, SEARCH_PAGE_SIZE).map((row) => resultItemHtml(row, weights)).join("")}</ol>`;
}

function topPage() {
  const description = topDescription(stations.length);

  const ranking = [...DEFAULT_TABLE.rows].sort((a, b) => b.total - a.total).slice(0, RANKING_LIMIT);
  const rankingHtml = `<ol>${ranking
    .map(
      (row) =>
        `<li>${link(`/${row.station.slug}`, row.station.name_ja)}（${esc(row.station.prefecture)}）: ${esc(
          row.total
        )}点／${DOMAINS.map((d) => `${d.label}${row.domains[d.key]}`).join("・")}</li>`
    )
    .join("")}</ol>`;

  const purposeHtml = PRESETS.filter((p) => p.key !== "balance")
    .map((preset) => {
      const weights = presetWeights(preset.key);
      const rows = searchStations(DEFAULT_TABLE, { weights }).results.slice(0, PURPOSE_LIMIT);
      return `<h3>${esc(preset.label)}</h3>
      <p>${esc(preset.lead)}</p>
      <ol>${rows.map((row) => resultItemHtml(row, weights)).join("")}</ol>
      <p>${link(`/search?preset=${preset.key}`, "この条件で絞り込む")}</p>`;
    })
    .join("");

  // 全駅への入口。2026-09-30に1,856駅へ増やしたので、全駅を直接並べるのをやめ、都道府県ページを経由させる。
  // ページの無い（駅の少ない）都道府県は一覧の該当欄へ飛ばす。全駅にたどり着けるかは verifyOutput が点検する
  const prefectureHtml = `<ul>${DOC_NAV.prefectures
    .map(
      (g) => `<li>${link(g.page ? `/pref/${g.slug}` : `/prefectures#${g.slug}`, g.name)}（${esc(g.count)}駅）</li>`
    )
    .join("")}</ul>
      <p>${link("/prefectures", "都道府県ごとの一覧と比較")}</p>`;
  const topLines = [...DOC_NAV.lines].sort((x, y) => y.count - x.count).slice(0, TOP_LINES_LIMIT);

  return {
    title: topTitle(),
    description,
    canonicalPath: "/",
    jsonLd: {
      "@context": "https://schema.org",
      "@type": "WebSite",
      name: SITE_NAME,
      description,
      url: `${SITE_URL}/`,
    },
    body: `<main>
      <h1>駅の暮らしやすさを、${MAX_TOTAL}点で。</h1>
      <p>全国${stations.length}駅の徒歩5〜20分圏内にある${ITEMS.length}種類の施設を数え、買い物・食事・医療・子育て・生活・余暇の6分野で採点。住宅地の地価と乗降客数も並べて見られます。</p>
      <p>${link("/search", "駅名が決まっていない方は、条件から探す")}</p>
      <h2>総合点の高い駅（徒歩${DEFAULT_WALK_MINUTES}分圏内）</h2>
      <p>6分野の点の平均（小数1桁）。施設ごとに全国の対応駅の中での位置を出しているので、満点で頭打ちにならず上位の駅にも差がつきます。</p>
      ${rankingHtml}
      <h2>暮らし方から探す</h2>
      <p>目的に合う分野の点が高い駅の上位${PURPOSE_LIMIT}駅です（徒歩${DEFAULT_WALK_MINUTES}分圏内）。都道府県や最低軒数で絞り込むこともできます。</p>
      ${purposeHtml}
      <h2>データで見る駅選び</h2>
      <p>全国の駅の施設・地価・乗降客数・ハザードマップのデータから分かったことをまとめています。</p>
      <ul>${DOC_NAV.articles
        .map((x) => `<li>${link(`/article/${x.slug}`, x.heading)}: ${esc(x.summary)}</li>`)
        .join("")}</ul>
      <h2>駅前の店とロッカーを数えた記事</h2>
      <p>駅にいちばん近いコンビニのチェーンや、スーツケースが入るロッカーの場所など、駅のまわりを数えた記事です。</p>
      <ul>${DOC_NAV.columns
        .slice(0, TOP_COLUMNS_LIMIT)
        .map((x) => `<li>${link(`/article/${x.slug}`, x.heading)}: ${esc(x.summary)}</li>`)
        .join("")}</ul>
      <p>${link("/articles", `記事をすべて見る（${DOC_NAV.articles.length + DOC_NAV.columns.length}本）`)}</p>
      <h2>路線から探す</h2>
      <p>路線ごとに、このサイトで扱っている駅を住みやすさの順に並べています。</p>
      <ul>${topLines.map((l) => `<li>${link(`/line/${l.slug}`, l.name)}（${esc(l.count)}駅）</li>`).join("")}</ul>
      <p>${link("/lines", `すべての路線（${DOC_NAV.lines.length}路線）`)}</p>
      <h2>都道府県から探す（${stations.length}駅）</h2>
      ${prefectureHtml}
    </main>
    ${siteFooterHtml("/")}`,
  };
}

// 駅の周りの地図。JavaScript を実行しなくても見えるよう、地図の画像と印を % の位置で並べる
function stationMapHtml(station, rows) {
  const layout = mapLayout(station.lat, station.lon, rows);
  const box = (l, t, w) => `left:${l}%;top:${t}%${w != null ? `;width:${w}%;height:${w}%` : ""}`;
  return `<figure class="smap-figure">
      <div class="smap" role="img" aria-label="${esc(station.name_ja)}から徒歩10分圏内の施設の地図">${layout.tiles
        .map((t) => `<img class="smap-tile" src="${esc(t.src)}" alt="" loading="lazy" style="${box(t.left, t.top, t.size)}" />`)
        .join("")}${layout.rings
        .map((r) => `<span class="smap-ring" style="width:${r.size}%;height:${r.size}%"><em>${esc(r.label)}</em></span>`)
        .join("")}<span class="smap-station" title="${esc(station.name_ja)}"></span>${layout.markers
        .map((m) => `<span class="smap-dot" style="${box(m.left, m.top)};background:${m.color}" title="${esc(m.label)}"></span>`)
        .join("")}</div>
      <figcaption><ul class="smap-legend">${mapCounts(rows)
        .map((c) => `<li><i style="background:${c.color}"></i>${esc(c.label)} ${c.n}</li>`)
        .join("")}</ul>
      <p class="smap-credit">地図: <a href="${MAP_TILE_CREDIT.href}" target="_blank" rel="noreferrer">${esc(MAP_TILE_CREDIT.text)}</a>／施設: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a></p></figcaption>
    </figure>`;
}

function stationPage(station) {
  const b = bundles.get(station.slug);
  if (!b) return null;
  const main = b.tiers[b.default_walk_minutes];
  const tiers = b.walk_minutes.map((m) => b.tiers[m]);

  // 4段階の総合点・分野の点・施設の数を表にする。段階の切り替えは画面ではボタンだが、
  // クローラにも全段階の数字が見えるようにしておく
  const head = tiers.map((t) => `<th>徒歩${esc(t.walk_minutes)}分</th>`).join("");
  const totalRow = `<tr><th>総合点（${MAX_TOTAL}点満点）</th>${tiers
    .map((t) => `<td>${esc(t.total)}点（${esc(t.rank)}位）</td>`)
    .join("")}</tr>`;
  const domainRows = DOMAINS.map(
    (d) =>
      `<tr><th>${esc(d.label)}</th>${tiers
        .map((t) => `<td>${esc(t.domains[d.key].score)}点（${esc(t.domains[d.key].rank)}位）</td>`)
        .join("")}</tr>`
  ).join("");
  const itemRows = ITEMS.map(
    (item) =>
      `<tr><th>${esc(item.label)}</th>${tiers
        .map((t) => {
          const it = t.items[item.key];
          // 0軒に「上位◯%」を付けても意味をなさないので出さない（StationPage.jsx と同じ）
          return `<td>${esc(it.count)}軒${it.count > 0 ? `（上位${esc(topShare(it.pct))}%）` : ""}</td>`;
        })
        .join("")}</tr>`
  ).join("");

  const publicHtml =
    b.rent || b.public.land || b.public.ridership
      ? `<h2>暮らしのコストと駅の規模</h2>
      ${b.rent ? `<p><strong>家賃の目安（1K・${esc(b.rent.room_m2)}m²）: 月${esc(formatManYen(b.rent.monthly))}</strong>（${esc(b.rent.area)}の平均・${esc(priceLevelLabel(b.rent.cheap_pct))}）</p>` : ""}
      ${[rentText(b.rent), landText(b.public.land), ridershipText(b.public.ridership)]
        .filter(Boolean)
        .map((t) => `<p>${esc(t)}</p>`)
        .join("")}
`
      : "";

  // 災害リスク（StationPage.jsx と同じ文言関数）
  const hz = b.hazard;
  const hazardHtml = hz
    ? `<h2>災害リスク（ハザードマップの想定）</h2>
      <p>${esc(hazardSummaryText(station.name_ja, hz))}</p>
      <ul>${HAZARD_KINDS.map(
        (kind) =>
          `<li><strong>${esc(kind.label)} ${esc(hz[kind.key].share_pct)}%</strong>（${esc(
            hazardAtStationText(kind, hz[kind.key])
          )}）${hz[kind.key].share_pct > 0 ? `: ${esc(hazardKindText(kind, hz[kind.key], hz.radius_m))}` : ""}</li>`
      ).join("")}</ul>
      <p>${esc(HAZARD_NOTE_SHORT)}</p>`
    : "";
  // 同じ路線の大きな駅（StationPage.jsx と同じ。2026-09-30追加）
  const hubsHtml =
    b.line_hubs.length > 0
      ? `<h3>同じ路線の大きな駅</h3>
      <dl>${b.line_hubs
        .map(
          (e) =>
            `<dt>${esc(e.name)}</dt><dd>${e.hubs.map((h) => `${link(`/${h.slug}`, h.name)}（約${esc(h.km)}km）`).join("・")}</dd>`
        )
        .join("")}</dl>`
      : "";
  const linesHtml =
    b.lines.length > 0
      ? `<h2>${esc(station.name_ja)}が乗っている路線</h2>
      <ul>${b.lines.map((l) => `<li>${link(`/line/${l.slug}`, l.name)}</li>`).join("")}</ul>
      ${hubsHtml}`
      : "";

  // 駅のある市区町村に住んでいる人（StationPage.jsx と同じ文言関数。2026-09-30追加）
  const pe = b.people;
  const peopleHtml = pe
    ? `<h2>${esc(peopleHeading(pe))}</h2>
      <p>${esc(peopleSummaryText(station.name_ja, pe))}</p>
      <ul>${PEOPLE_METRICS.map(
        (m) =>
          `<li><strong>${esc(m.label)}: ${esc(formatPeopleValue(m, pe[m.key]))}</strong>（${esc(m.of)}・${esc(peopleMetricSub(m, pe))}）</li>`
      ).join("")}${
        pe.childcare
          ? `<li><strong>保育園などの待機児童（2026年4月）: ${esc(pe.childcare.waiting)}人</strong>（${esc(pe.childcare.area)}・申込み${esc(
              pe.childcare.applicants.toLocaleString("ja-JP")
            )}人）</li>`
          : ""
      }</ul>
      <p>${esc(childcareText(pe))}</p>
      <p>暮らし方別の選び方: ${LIFE_ARTICLES.map((x) => link(`/article/${x.slug}`, x.label)).join("・")}</p>`
    : "";

  // 駅から近い施設（名前つき）と、県内・路線内の順位（StationPage.jsx と同じ文言関数。2026-09-30追加）
  const nearbyRows = nearbyFacilityRows(b.nearby_facilities);
  const nearbyFacilitiesHtml =
    nearbyRows.length > 0
      ? `<h2>${esc(station.name_ja)}から近い施設</h2>
      <p>${esc(nearbySummaryText(station.name_ja, b.nearby_facilities))}</p>
      <dl>${nearbyRows.map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.text)}</dd>`).join("")}</dl>`
      : "";
  const mapHtml =
    b.map_points.length > 0
      ? `<h2>${esc(station.name_ja)}の周りの地図（徒歩10分）</h2>
      <p>${esc(mapSummaryText(station.name_ja, b.map_points))}</p>
      ${stationMapHtml(station, b.map_points)}`
      : "";
  const localTexts = [
    prefRankText(station.name_ja, b.pref_rank, b.default_walk_minutes),
    lineRankText(station.name_ja, b.line_ranks),
  ].filter(Boolean);
  const localHtml =
    localTexts.length > 0
      ? `<h2>${esc(localRankHeading(station.prefecture, b.line_ranks))}</h2>
      ${localTexts.map((t) => `<p>${esc(t)}</p>`).join("")}
      <p>${link(prefecturePath(station.prefecture, stations), `${station.prefecture}の駅をすべて見る`)}</p>`
      : "";

  const readTexts = [
    categoryReachText(b.category_reach, b.default_walk_minutes),
    concentrationText(b.concentration),
    nearestComparisonText(station.name_ja, b.nearest, b.default_walk_minutes),
  ].filter(Boolean);
  const readHtml =
    readTexts.length > 0
      ? `<h2>${esc(station.name_ja)}のデータの読み方</h2>${readTexts.map((t) => `<p>${esc(t)}</p>`).join("")}`
      : "";

  const similarHtml =
    b.similar_stations.length > 0
      ? `<h2>${esc(station.name_ja)}と施設の揃い方が似ている駅</h2>
      <ul>${b.similar_stations
        .map(
          (item) =>
            `<li>${link(`/${item.slug}`, item.name_ja)}（${esc(item.prefecture ?? "")}）: ${esc(
              similarStationText(station.name_ja, item)
            )}</li>`
        )
        .join("")}</ul>`
      : "";

  // 駅同士を結ぶ内部リンク。トップの一覧しか経路が無い平たい構造を崩す狙い（nearbyStations.js参照）
  const nearby = findNearbyStations(station, stations);
  const nearbyHtml =
    nearby.length > 0
      ? `<h2>${esc(station.name_ja)}の近くの駅</h2>
      <ul>${nearby
        .map(({ station: s, km }) => `<li>${link(`/${s.slug}`, s.name_ja)}（約${esc(formatDistance(km))}）</li>`)
        .join("")}</ul>`
      : "";

  // 写真の1枚目と、全写真の帰属表示（CC BYの条件）
  const photo = b.photos[0];
  const photoHtml = photo
    ? `<figure><img src="${esc(photo.src)}" alt="${esc(photo.caption || station.name_ja)}" width="${esc(
        photo.width
      )}" height="${esc(photo.height)}" loading="lazy" /><figcaption>${esc(photo.caption)} ${esc(
        photoCredit(photo)
      )}</figcaption></figure>`
    : "";
  const creditHtml =
    b.photos.length > 0
      ? `<p>${esc(photoSourceText(b.photo_article, b.photo_source))}</p>
      <ul>${b.photos
        .map(
          (p) =>
            `<li><a href="${esc(p.page)}" target="_blank" rel="noreferrer">${esc(p.caption || "写真")}</a> — ${esc(
              photoCredit(p)
            )}</li>`
        )
        .join("")}</ul>`
      : "";

  return {
    title: stationTitle(station.name_ja),
    description: stationDescription(station.name_ja, main),
    canonicalPath: `/${station.slug}`,
    // 検索に出す駅をしぼるスイッチ（INDEX_GATE）が入っているときだけ true になる
    noindex: GATED.has(station.slug),
    jsonLd: [
      {
        "@context": "https://schema.org",
        "@type": "Place",
        name: station.name_ja,
        geo: { "@type": "GeoCoordinates", latitude: station.lat, longitude: station.lon },
        url: `${SITE_URL}/${station.slug}`,
        ...(photo ? { image: photo.src } : {}),
      },
      // 検索結果に「住みやすさ駅前スコア > 池袋駅」の形で階層が出るようにする
      {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_URL}/` },
          { "@type": "ListItem", position: 2, name: station.prefecture, item: `${SITE_URL}${prefecturePath(station.prefecture, stations)}` },
          { "@type": "ListItem", position: 3, name: station.name_ja },
        ],
      },
    ],
    body: `<main>
      <p>${link(prefecturePath(station.prefecture, stations), station.prefecture)}・${esc(station.kana ?? "")}</p>
      <h1>${esc(station.name_ja)}の住みやすさ駅前スコア</h1>
      ${photoHtml}
      <p>${esc(summaryText(station.name_ja, main))}</p>
      <h2>6分野の評価（徒歩分数別）</h2>
      <table>
        <thead><tr><th></th>${head}</tr></thead>
        <tbody>${totalRow}${domainRows}</tbody>
      </table>
      <h2>施設の数（徒歩分数別）</h2>
      <table>
        <thead><tr><th></th>${head}</tr></thead>
        <tbody>${itemRows}</tbody>
      </table>
      ${mapHtml}
      ${nearbyFacilitiesHtml}
      ${localHtml}
      ${publicHtml}
      ${peopleHtml}
      ${hazardHtml}
      ${linesHtml}
      ${readHtml}
      ${similarHtml}
      ${nearbyHtml}
      <h2>データと写真について</h2>
      <p>${esc(STATION_SOURCES)}。数字の出し方と注意点は${link("/guide", "使い方とデータの見方")}にまとめています。施設の数はOpenStreetMapのデータに基づく目安です（更新: ${esc(
        b.updated_at
      )}）。</p>
      ${creditHtml}
      <p>${link("/", `全${stations.length}駅の一覧を見る`)} ／ ${link("/search", "条件で駅を探す")} ／ ${link(
        "/compare",
        "他の駅と比較する"
      )}</p>
    </main>
    ${siteFooterHtml(`/${station.slug}`)}`,
  };
}

// --- sitemap ----------------------------------------------------------------

function writeSitemap(paths) {
  const body = paths
    .map((p) => `  <url>\n    <loc>${SITE_URL}${p}</loc>\n  </url>`)
    .join("\n");
  const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
  fs.writeFileSync(path.join(DIST, "sitemap.xml"), xml);
}

// --- 生成 -------------------------------------------------------------------

const sitemapPaths = ["/"];

writePage(topPage());

let stationCount = 0;
let skipped = 0;
for (const station of stations) {
  const page = stationPage(station);
  // 集計データがまだ無い駅はページとして成立しないのでsitemapにも載せない
  if (!page) {
    skipped++;
    continue;
  }
  writePage(page);
  if (!page.noindex) sitemapPaths.push(page.canonicalPath);
  stationCount++;
}

// 固定ページ。
//
// 以前はtitle/canonicalと説明文1行しか出しておらず、GuidePage.jsx等に書いた本文が
// 静的HTMLに1文字も含まれていなかった（/guideの本文は48文字）。JSを実行しない
// クローラや審査ボットからは読み物が皆無のサイトに見えるため、
// content/pages.js のブロックからReact側と同じ本文を組む。
const STATIC_PAGE_BLOCKS = {
  "/search": () => SEARCH_BLOCKS,
  "/guide": () => GUIDE_BLOCKS,
  "/compare": () => COMPARE_BLOCKS,
  "/contact": () => CONTACT_BLOCKS,
  "/contact-received": () => CONTACT_RECEIVED_BLOCKS,
  "/about": () => [...ABOUT_BLOCKS, ...contactBlocks()],
  "/privacy": () => [...PRIVACY_BLOCKS, ...contactBlocks()],
};

const STATIC_PAGE_LEAD = {
  "/search": searchPageHtml,
};

// お問い合わせフォーム。項目の定義は content/pages.js が持ち、
// components/ContentBlocks.jsx の ContactForm と同じ内容を文字列で組む。
function contactFormHtml() {
  const hidden = CONTACT_FORM_HIDDEN.map(
    (h) => `<input type="hidden" name="${esc(h.name)}" value="${esc(h.value)}" />`
  ).join("");

  const fields = CONTACT_FORM_FIELDS.map((field) => {
    const required = field.required ? " required" : "";
    const placeholder = field.placeholder ? ` placeholder="${esc(field.placeholder)}"` : "";
    let control;
    if (field.kind === "select") {
      const options = field.options
        .map((o) => `<option value="${esc(o)}">${esc(o)}</option>`)
        .join("");
      control = `<select name="${esc(field.name)}"${required}>${options}</select>`;
    } else if (field.kind === "textarea") {
      control = `<textarea name="${esc(field.name)}" rows="${esc(field.rows)}"${required}${placeholder}></textarea>`;
    } else {
      control = `<input type="${esc(field.kind)}" name="${esc(field.name)}"${required}${placeholder} />`;
    }
    const hint = field.hint ? `<em>${esc(field.hint)}</em>` : "";
    return `<label><span>${esc(field.label)}${hint}</span>${control}</label>`;
  }).join("");

  return (
    `<form class="contact-form" action="${esc(CONTACT_FORM_ENDPOINT)}" method="POST">` +
    hidden +
    // ボット除け。人間には見えない欄で、埋まっていたら送信を捨てる
    `<input type="text" name="_honey" style="display:none" tabindex="-1" autocomplete="off" />` +
    fields +
    `<button type="submit">送信する</button>` +
    `</form>`
  );
}

// content/pages.js のブロックをHTMLにする。
// components/ContentBlocks.jsx と同じ型を扱うこと（片方だけ足すと中身がズレる）
function blocksToHtml(blocks) {
  return blocks
    .map((block) => {
      switch (block.type) {
        case "h2":
          return `<h2>${esc(block.text)}</h2>`;
        case "p":
          return `<p>${esc(block.text)}</p>`;
        case "ul":
          return `<ul>${block.items.map((item) => `<li>${esc(item)}</li>`).join("")}</ul>`;
        case "qa":
          return `<p><strong>${esc(block.q)}</strong><br />${esc(block.a)}</p>`;
        case "link":
          return `<p>${block.note ? `${esc(block.note)} ` : ""}<a href="${esc(block.href)}" target="_blank" rel="noreferrer">${esc(block.text)}</a></p>`;
        // サイト内リンク。target="_blank" を付けないこと（同じタブで遷移させる）
        case "internalLink":
          return `<p>${link(block.href, block.text)}</p>`;
        case "contactForm":
          return contactFormHtml();
        default:
          return "";
      }
    })
    .join("");
}

for (const p of STATIC_PAGES) {
  const blocks = STATIC_PAGE_BLOCKS[p.path]?.() ?? [];
  const bodyHtml = blocks.length > 0 ? blocksToHtml(blocks) : `<p>${esc(p.description)}</p>`;
  // 解説の前に置く、そのページ固有の中身（データから組むもの）
  const leadHtml = STATIC_PAGE_LEAD[p.path]?.() ?? "";
  writePage({
    title: p.title,
    description: p.description,
    canonicalPath: p.path,
    noindex: p.noindex,
    body: `<main><h1>${esc(p.heading)}</h1>${leadHtml}${bodyHtml}</main>
    ${siteFooterHtml(p.path)}`,
  });
  // noindex のページは sitemap にも載せない（載せておいて検索避けするのは矛盾している）
  if (!p.noindex) sitemapPaths.push(p.path);
}

// お気に入り（中身はブラウザの localStorage 次第なので静的HTMLは案内だけ。検索に出さない）と、
// 存在しないURLの 404 ページ。404.html があると Cloudflare Pages は知らないURLに 404 を返す
// （無いと index.html を 200 で返していて、どんなURLでもページがあるように見えていた。2026-11-06）
writePage({
  title: FAVORITES_META.title,
  description: FAVORITES_META.description,
  canonicalPath: "/favorites",
  noindex: true,
  body: `<main><h1>お気に入り駅</h1><p>${esc(FAVORITES_META.description)}お気に入りはこのブラウザの中にだけ保存されます。</p><p>${link("/", "駅の一覧から探す")}</p></main>
    ${siteFooterHtml("/favorites")}`,
});
writePage({
  title: `ページが見つかりません｜${SITE_NAME}`,
  description: "お探しのページは見つかりませんでした。駅名や都道府県から探し直せます。",
  canonicalPath: "/404",
  noindex: true,
  body: `<main><h1>ページが見つかりません</h1><p>URLが変わったか、ページが無くなった可能性があります。</p><p>${link("/", "駅の一覧")} ／ ${link("/prefectures", "都道府県から探す")} ／ ${link("/search", "条件で駅を探す")}</p></main>
    ${siteFooterHtml("/404")}`,
});

// 路線ページ・記事とその一覧（scripts/contentDocs.js）
for (const doc of DOCS) {
  const breadcrumb = [{ "@type": "ListItem", position: 1, name: SITE_NAME, item: `${SITE_URL}/` }];
  if (doc.kind !== "index") {
    const parent = { line: "/lines", article: "/articles", pref: "/prefectures" }[doc.kind];
    breadcrumb.push({ "@type": "ListItem", position: 2, name: doc.kicker, item: `${SITE_URL}${parent}` });
  }
  breadcrumb.push({ "@type": "ListItem", position: breadcrumb.length + 1, name: doc.heading });
  writePage({
    title: doc.title,
    description: doc.description,
    canonicalPath: doc.path,
    jsonLd: [
      doc.kind === "article"
        ? { "@context": "https://schema.org", "@type": "Article", headline: doc.heading, description: doc.description }
        : { "@context": "https://schema.org", "@type": "WebPage", name: doc.heading, description: doc.description },
      { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: breadcrumb },
    ],
    body: `<main><p>${esc(doc.kicker)}</p><h1>${esc(doc.heading)}</h1><p>${esc(doc.lead)}</p>${doc.html}</main>
    ${siteFooterHtml(doc.path)}`,
  });
  sitemapPaths.push(doc.path);
}

writeSitemap(sitemapPaths);

// --- 生成物の自己点検 -------------------------------------------------------
//
// このアプリはAdSenseの「有用性の低いコンテンツ」で2回不承認になっている。
// どちらも原因は同じ形だった: React側には書いてあるのに、プリレンダした静的HTMLには
// 出ていない。JSを実行しないクローラや審査ボットからは存在しないのと同じになる。
//
//   1回目（2026-08-08）: /guide・/privacy の本文がJSXに直書きで、静的HTMLの本文が48文字
//   2回目（2026-08-22）: components/Footer.jsx のリンクが静的HTMLに1本も出ておらず、
//                        駅ページ349枚から運営者情報・プライバシーポリシーへ到達できなかった
//
// 人が毎回目視するのは続かないので、ビルドを落とす形で機械に見張らせる。
// チェックを外さないこと。
function verifyOutput() {
  const errors = [];
  // 路線ページ・記事は dist/line/・dist/article/ の下にあるので、下の階層まで見る
  const files = fs
    .readdirSync(DIST, { recursive: true })
    .map((f) => f.replace(/\\/g, "/"))
    .filter((f) => f.endsWith(".html") && !f.startsWith("api/"));

  // 審査でもクロールでも、この3つへ到達できることが要件になる
  const REQUIRED_LINKS = ["/about", "/privacy", "/contact"];

  for (const file of files) {
    const html = fs.readFileSync(path.join(DIST, file), "utf-8");
    // dist/index.html はViteが吐いた素のテンプレートではなくトップページに差し替え済み
    const isPrerendered = html.includes("<main>");
    if (!isPrerendered) continue;

    const currentPath = file === "index.html" ? "/" : `/${file.replace(/.html$/, "")}`;

    if (html.includes('name="robots" content="noindex') && html.includes("adsbygoogle")) {
      errors.push(`${file}: 検索に出さないページに広告のタグが入っている`);
    }
    if (!html.includes("<footer>")) {
      errors.push(`${file}: 共通フッターが出力されていない`);
      continue;
    }
    for (const required of REQUIRED_LINKS) {
      // 自分自身へのリンクはフッターから外しているので、そのページだけは免除する
      if (currentPath === required) continue;
      if (!html.includes(`href="${required}"`)) {
        errors.push(`${file}: ${required} へのリンクが無い`);
      }
    }
    // ODbLライセンスが全ページでの出典表示を要求している（CLAUDE.md参照）
    if (!html.includes("OpenStreetMap contributors")) {
      errors.push(`${file}: OpenStreetMapの出典表示が無い`);
    }
  }

  // お問い合わせフォームは1ページに集約している。無くなっていたら問い合わせ手段が消える
  const contactHtml = path.join(DIST, "contact.html");
  if (!fs.existsSync(contactHtml)) {
    errors.push("contact.html が生成されていない");
  } else if (!fs.readFileSync(contactHtml, "utf-8").includes("<form")) {
    errors.push("contact.html にフォームが出力されていない");
  }

  // 路線ページ・記事の一覧が無ければ、データ（station-lines.json）の読み込みに失敗している
  for (const required of ["lines.html", "articles.html", "prefectures.html", "404.html", "favorites.html"]) {
    if (!files.includes(required)) errors.push(`${required} が生成されていない`);
  }

  // 全駅のページに、トップ → 都道府県の一覧 → 都道府県ページ の順でたどり着けること（2026-09-30追加）。
  // 1,856駅に増やしたときにトップから全駅へ直接張るのをやめたので、道が途切れていないかを見張る
  const hubHtml = files
    .filter((f) => f === "index.html" || f === "prefectures.html" || f.startsWith("pref/"))
    .map((f) => fs.readFileSync(path.join(DIST, f), "utf-8"))
    .join("");
  // スイッチ（INDEX_GATE）で検索に出さない駅は、静的HTMLからリンクしない決まりなので見ない
  const unreachable = [...bundles.keys()].filter((slug) => !GATED.has(slug) && !hubHtml.includes(`href="/${slug}"`));
  if (unreachable.length > 0) {
    errors.push(`都道府県ページからたどれない駅が${unreachable.length}駅ある: ${unreachable.slice(0, 10).join(", ")}`);
  }

  // スイッチが入っているとき: 検索に出さない駅が sitemap と静的HTMLのリンクに残っていないこと、
  // そのページに noindex が付いていること
  if (GATED.size > 0) {
    const sitemap = fs.readFileSync(path.join(DIST, "sitemap.xml"), "utf-8");
    const linked = new Set();
    for (const file of files) {
      const html = fs.readFileSync(path.join(DIST, file), "utf-8");
      if (!html.includes("<main>")) continue;
      for (const m of html.matchAll(/href="\/([^"/]+)"/g)) if (GATED.has(m[1])) linked.add(m[1]);
    }
    if (linked.size > 0) {
      errors.push(`検索に出さない駅へのリンクが静的HTMLに残っている: ${linked.size}駅（${[...linked].slice(0, 10).join(", ")}）`);
    }
    for (const slug of GATED) {
      if (sitemap.includes(`<loc>${SITE_URL}/${slug}</loc>`)) errors.push(`${slug}: 検索に出さない駅が sitemap に載っている`);
      if (!fs.readFileSync(path.join(DIST, `${slug}.html`), "utf-8").includes('name="robots" content="noindex')) {
        errors.push(`${slug}.html: 検索に出さない駅なのに noindex が付いていない`);
      }
    }
  }

  if (errors.length > 0) {
    console.error(`
生成物の点検で ${errors.length} 件の問題が見つかりました:`);
    for (const e of errors.slice(0, 20)) console.error(`  - ${e}`);
    if (errors.length > 20) console.error(`  ... 他 ${errors.length - 20} 件`);
    process.exit(1);
  }
  console.log(`生成物を点検しました（${files.length}ファイル、問題なし）`);
}

verifyOutput();

console.log(
  `静的HTMLを生成しました（駅${stationCount}ページ + 路線・記事${DOCS.length}ページ + 固定${STATIC_PAGES.length + 1}ページ / データ未整備でスキップ ${skipped}駅、SITE_URL=${SITE_URL}）`
);
console.log(`sitemap.xml を生成しました（${sitemapPaths.length}件のURL）`);
if (INDEX_GATE > 0) {
  console.log(`検索に出す駅をしぼっています（EKI_INDEX_GATE=${INDEX_GATE}: 出す ${bundles.size - GATED.size}駅・出さない ${GATED.size}駅）`);
}
