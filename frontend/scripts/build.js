// npm run build の入口（2026-12-02追加）。
//
// 2026-12-02 に駅前スコアの本番を eki.kakuni-lab.com（Cloudflare Pages）から kakuni-lab.com
// （Cloudflare Worker「kakuni-lab-hub」。ikebukuro-locker-app の .github/workflows/deploy-site.yml が
// このリポジトリを取ってきて組み立て、配信する）へ移した。
//
// Cloudflare Pages は master に push するたびにここを動かす。Pages の組み立て（CF_PAGES=1）では
// サイトを作らず、全ページを kakuni-lab.com の同じパスへ301で送る _redirects だけを出す。
// これで eki.kakuni-lab.com と *.pages.dev に同じ中身が残らない（重複URLを作らない）。
//
// それ以外（手元・kakuni-lab.com 用の Actions）では、いつもどおりサイトを組み立てる。
import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { fileURLToPath } from "url";
import { SITE_URL } from "../src/content/pages.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, "..", "dist");

if (process.env.CF_PAGES === "1") {
  fs.rmSync(DIST, { recursive: true, force: true });
  fs.mkdirSync(DIST, { recursive: true });
  fs.writeFileSync(path.join(DIST, "_redirects"), `/* ${SITE_URL}/:splat 301\n`);
  // 中身が _redirects だけだとデプロイが空と見なされるおそれがあるので、転送の案内を1枚だけ置く。
  // _redirects が先に効くので、ふつうはこのページは表示されない
  fs.writeFileSync(
    path.join(DIST, "index.html"),
    `<!doctype html><html lang="ja"><head><meta charset="utf-8"><meta name="robots" content="noindex">` +
      `<link rel="canonical" href="${SITE_URL}/"><meta http-equiv="refresh" content="0;url=${SITE_URL}/">` +
      `<title>住みやすさ駅前スコアは移転しました</title></head><body>` +
      `<p>住みやすさ駅前スコアは <a href="${SITE_URL}/">${SITE_URL.replace("https://", "")}</a> に移りました。</p></body></html>\n`
  );
  console.log(`Cloudflare Pages の組み立て: 全ページを ${SITE_URL} へ転送する _redirects だけを出しました`);
} else {
  const run = (cmd) => execSync(cmd, { stdio: "inherit", cwd: path.join(__dirname, "..") });
  run("node scripts/generateApiData.js");
  run("vite build");
  run("node scripts/prerender.js");
}
