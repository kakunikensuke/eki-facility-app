// 手で書いた記事（content/articles/*.md）を、路線ページ・記事と同じ doc の形にする（2026-12-02追加）。
//
// もとは kakuni-lab.com のルートサイト（ikebukuro-locker-app/site）の記事で、AdSense の6回目の不承認の
// あと、kakuni-lab.com を駅前スコアにするときに駅とロッカーの記事20本をこちらへ移した。
// 海外発送の記事6本と、閉じたコインロッカー検索の振り返りは移していない。
//
// contentDocs.js の記事はデータから毎回組み立てるが、ここの記事は集計した時点の数字を本文に書いた読み物で、
// 自動では更新しない（データの時点は各記事の dataAsOf）。
//
// 書き方（ルートサイトと同じ）:
//   先頭の --- で囲んだ部分がメタ情報（title・description・finding・category・published・dataAsOf・sources）
//   ```bars     1行目が見出し、以降「ラベル | 数値 | 表示（省略可）」。横棒グラフ
//   ```tilemap  「データのキー | 見出し」。都道府県のタイル地図（content/pref-top.json）
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Marked } from "marked";
import { renderTilemap } from "./tilemap.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONTENT = path.join(__dirname, "..", "content");
const ARTICLE_DIR = path.join(CONTENT, "articles");

// 並び順もこの順。記事の category はここのキーのどれか
export const MD_CATEGORIES = {
  towns: {
    name: "駅前の店と暮らし",
    lead: "全国1,882駅の徒歩圏にある店や施設を、チェーンや地域ごとに数えた記事です。",
  },
  lockers: {
    name: "駅で荷物を預ける",
    lead: "2026年9月まで公開していたコインロッカー検索のために集めた、427駅・818か所のロッカーのデータから分かったことです。",
  },
  notes: {
    name: "作り方とデータの話",
    lead: "このサイトで使っている公開データの扱い方と、集計でつまずいたことです。",
  },
};

// 本文がこれより短い記事はビルドを落とす（ルートサイトと同じ決まり。薄い記事を出さない）
const MIN_CHARS = 2000;

function esc(value) {
  return String(value).replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]
  );
}

function renderBars(text) {
  const [caption, ...lines] = text.trim().split("\n");
  const rows = lines
    .map((l) => l.split("|").map((x) => x.trim()))
    .filter((r) => r.length >= 2)
    .map(([label, value, shown]) => ({ label, value: Number(value), shown: shown ?? value }));
  if (rows.some((r) => !Number.isFinite(r.value))) throw new Error(`bars: 数値でない値があります: ${caption}`);
  const max = Math.max(...rows.map((r) => r.value));
  const items = rows
    .map(
      (r) =>
        `<li><span class="bar-label">${esc(r.label)}</span><span class="bar-track"><span class="bar-fill" style="width:${((r.value / max) * 100).toFixed(1)}%"></span></span><span class="bar-value">${esc(r.shown)}</span></li>`
    )
    .join("");
  return `<figure class="bars"><figcaption>${esc(caption)}</figcaption><ul>${items}</ul></figure>\n`;
}

const PREF_TOP = JSON.parse(fs.readFileSync(path.join(CONTENT, "pref-top.json"), "utf-8"));

const md = new Marked({
  renderer: {
    code({ text, lang }) {
      if (lang === "bars") return renderBars(text);
      if (lang === "tilemap") {
        const [key, caption] = text.trim().split("|").map((x) => x.trim());
        return renderTilemap(PREF_TOP, key, caption);
      }
      return `<pre><code>${esc(text)}</code></pre>\n`;
    },
    // 表は路線ページ・記事と同じ入れ物（.doc-table）に入れる。スマホでは横にスクロールする
    table(token) {
      const cls = (c) => (c.align === "right" ? ' class="num"' : "");
      const head = token.header.map((c) => `<th${cls(c)}>${this.parser.parseInline(c.tokens)}</th>`).join("");
      const body = token.rows
        .map((row) => `<tr>${row.map((c) => `<td${cls(c)}>${this.parser.parseInline(c.tokens)}</td>`).join("")}</tr>`)
        .join("");
      return `<div class="doc-table"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>\n`;
    },
  },
});

function parseFile(file) {
  const raw = fs.readFileSync(file, "utf-8").replace(/\r\n/g, "\n");
  const m = raw.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!m) throw new Error(`${file}: 先頭のメタ情報（---）がありません`);
  const meta = {};
  for (const line of m[1].split("\n")) {
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    let value = line.slice(i + 1).trim();
    if (value.startsWith("[")) value = JSON.parse(value);
    meta[key] = value;
  }
  return { meta, body: m[2] };
}

function fmtDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return `${y}年${m}月${d}日`;
}

// doc の形（slug・heading・title・description・summary・html）に加えて、category・published を返す
export function loadMdArticles() {
  const list = fs
    .readdirSync(ARTICLE_DIR)
    .filter((f) => f.endsWith(".md"))
    .map((f) => {
      const slug = f.replace(/\.md$/, "");
      const { meta, body } = parseFile(path.join(ARTICLE_DIR, f));
      for (const key of ["title", "description", "finding", "category", "published", "dataAsOf", "sources"]) {
        if (!meta[key]) throw new Error(`${f}: ${key} がありません`);
      }
      if (!MD_CATEGORIES[meta.category]) throw new Error(`${f}: 知らないカテゴリ ${meta.category}`);
      const bodyHtml = md.parse(body);
      const chars = bodyHtml.replace(/<[^>]+>/g, "").replace(/\s+/g, "").length;
      if (chars < MIN_CHARS) throw new Error(`${f}: 本文が${chars}字しかありません（${MIN_CHARS}字以上にする）`);

      const sources = meta.sources
        .map((s) => {
          const [label, url] = s.split(" | ");
          const external = url && !url.startsWith("/");
          return `<li>${url ? `<a href="${esc(url)}"${external ? ' rel="noopener"' : ""}>${esc(label)}</a>` : esc(label)}</li>`;
        })
        .join("");
      // 「見出し｜補足」の形の題は、見出しをh1、補足をその下のリードにする
      const [heading, subtitle] = meta.title.split("｜");
      const html =
        `<p class="doc-note">公開 ${fmtDate(meta.published)}${meta.updated ? `（更新 ${fmtDate(meta.updated)}）` : ""}・データの時点: ${esc(meta.dataAsOf)}</p>` +
        bodyHtml +
        `<h2>使ったデータ</h2><ul>${sources}</ul>` +
        `<p class="doc-note">書いた人: kakuni-lab。公開データを集計するツールを個人で作っています。数字はすべて自分で集計したもので、集計の方法は本文に書いています。誤りに気づいたら<a href="/contact">お問い合わせ</a>から教えてください。</p>`;
      return {
        slug,
        heading,
        title: meta.title,
        description: meta.description,
        summary: meta.finding,
        lead: subtitle ?? meta.description,
        kicker: MD_CATEGORIES[meta.category].name,
        category: meta.category,
        published: meta.published,
        order: Number(meta.order ?? 99),
        html,
      };
    });
  // 新しい順。同じ日は order（小さいほど先）
  return list.sort((x, y) => y.published.localeCompare(x.published) || x.order - y.order);
}
