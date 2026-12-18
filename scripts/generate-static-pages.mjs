// 静的ページ生成スクリプト（杖剣攻略ガイド）
// data/timeline.json から events/<id>.html と events/index.html、sitemap.xml を生成する。
// 使い方: node scripts/generate-static-pages.mjs
// S7（未公開シーズン）はページ化しない。
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://freeyouline-ux.github.io/tsueken-guide';
const LABELS = ['ノーマル', 'ハード', 'ナイトメア', 'ヘル', 'アビス'];

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const powerText = v => typeof v === 'number'
  ? (v >= 1e9 ? +(v / 1e9).toFixed(3) + 'B' : v >= 1e6 ? +(v / 1e6).toFixed(3) + 'M' : v >= 1e3 ? +(v / 1e3).toFixed(3) + 'K' : String(v))
  : v === 'X' ? '対象外' : v === '－' ? '制限なし' : '未記載';

const timeline = JSON.parse(readFileSync(join(root, 'data', 'timeline.json'), 'utf8'));
const itemIcons = JSON.parse(readFileSync(join(root, 'data', 'item-icons.json'), 'utf8'));
const DUNGEON_ART = new Set([0,1,2,3,5,6,7,9,11,13,14,15,17,19,21,23,24,25,26,28,30,31,33,34,35,36,38,40,41,43,44,45,46,48,50,51,53,54,55,56,58,60,61,63,64]);
const MAP_ART = new Set([4,8]);
const BEAST_ART = new Set([12,20,251,252,253]);
function artwork(e) {
  const folder = e.type === 'ダンジョン' && DUNGEON_ART.has(e.id) ? 'dungeons'
    : e.type === 'マップ' && MAP_ART.has(e.id) ? 'maps'
    : e.type === '幻獣追加' && BEAST_ART.has(e.id) ? 'beasts' : '';
  return folder ? `assets/${folder}/${e.id}.jpg` : '';
}
const itemNames = Object.keys(itemIcons).sort((a, b) => b.length - a.length);
function itemText(text) {
  let out = esc(text);
  for (const name of itemNames) {
    if (!out.includes(esc(name))) continue;
    out = out.split(esc(name)).join(`<span class="inline-item"><img src="../${esc(itemIcons[name])}" alt="" loading="lazy">${esc(name)}</span>`);
  }
  return out;
}
const events = timeline.filter(e => e.name && e.season !== 'S7');
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo' }).format(new Date());

function description(e) {
  const parts = [`『杖と剣の伝説』の${e.type}「${e.name}」の攻略情報。`];
  parts.push(`${e.season}シーズン${e.day ? e.day + '日目' : ''}に登場。`);
  if (e.level) parts.push(`キャラクターレベルLv${e.level}。`);
  if (e.note) parts.push(e.note);
  return parts.join('').slice(0, 160);
}

const HEADER = `<script>(function(){function apply(){var h=parseInt(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Tokyo',hour:'numeric',hourCycle:'h23'}).format(new Date()),10);document.documentElement.dataset.daypart=(h>=5&&h<18)?'morning':'night';}apply();setInterval(apply,60000);})();</script>
<header class="site-header"><div class="site-masthead"><div class="site-header-inner"><a href="../" class="site-brand" aria-label="杖剣攻略ガイド トップページ"><img class="site-header-bg site-title-morning" src="../assets/site-header-morning.jpg" alt="" aria-hidden="true" width="1920" height="480"><img class="site-header-bg site-title-night" src="../assets/site-header-night.jpg" alt="" aria-hidden="true" width="1920" height="480"><img class="site-title-character" src="../assets/site-title-character.png" alt="杖剣攻略ガイド" width="1044" height="640"></a></div></div></header>
`;
const FOOTER = `<footer class="site-footer">
  <p><a href="index.html">イベント・ダンジョン一覧</a></p>
  <p>当サイトは『杖と剣の伝説』の非公式ファンサイトです。ゲームの運営会社および関係各社とは提携しておらず、公式に運営・監修されたものではありません。</p>
  <p>当サイトで使用しているゲーム画像、名称、ロゴ、キャラクター等の著作権・商標その他の権利は、各権利者に帰属します。ゲーム画像は、運営窓口に非商用での利用が可能であることを確認したうえで、情報紹介・解説のために使用しています。</p>
  <p>掲載情報は、アップデートなどによりゲーム内の内容と異なる場合があります。</p>
</footer>`;
function head(title, desc, url, image) {
  return `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="article">
<meta property="og:site_name" content="杖剣攻略ガイド">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${image || SITE + '/assets/ogp.jpg'}">
<meta name="twitter:card" content="summary_large_image">
<link rel="canonical" href="${url}">
<link rel="icon" type="image/png" sizes="96x96" href="../assets/favicon.png">
<link rel="stylesheet" href="../styles.css">
<style>a.site-brand{display:block}body{margin:0;color:#25394a}.static-page{max-width:880px;margin:24px auto;padding:24px 20px 48px;line-height:1.7;background:#fff;border:1px solid #d7e1ea;border-radius:12px;box-shadow:0 2px 10px rgba(37,57,74,.08)}.static-page .hero{width:100%;height:auto;border-radius:8px;display:block;margin:12px 0}.static-page .inline-item img{width:1.4em;height:1.4em;object-fit:contain;vertical-align:-.35em;margin-right:.15em}.static-page h1{font-size:1.6rem;margin:.4em 0}.static-page table{border-collapse:collapse;margin:8px 0}.static-page th,.static-page td{border:1px solid #c8d4de;padding:6px 14px;text-align:left}.static-page .crumbs{font-size:.9rem}.static-page ul{padding-left:1.2em}</style>
`;
}

function eventPage(e, related) {
  const title = `${e.name}｜杖剣攻略ガイド`;
  const url = `${SITE}/events/${e.id}.html`;
  const rows = [];
  rows.push(`<tr><th>種別</th><td>${esc(e.type)}</td></tr>`);
  rows.push(`<tr><th>登場</th><td>${esc(e.season)}シーズン${e.day ? ' ' + e.day + '日目' : ''}</td></tr>`);
  if (e.level) rows.push(`<tr><th>キャラクターレベル</th><td>Lv${e.level}</td></tr>`);
  let powerTable = '';
  if (Array.isArray(e.power) && e.power.some(v => v != null)) {
    const trs = LABELS.map((label, i) => e.power[i] != null && e.power[i] !== 'X'
      ? `<tr><td>${label}</td><td>${esc(powerText(e.power[i]))}</td></tr>` : '').join('');
    if (trs) powerTable = `<h2>難易度別の戦力条件</h2><table><tr><th>難易度</th><th>戦力条件</th></tr>${trs}</table>`;
  }
  const note = e.note ? `<h2>備考</h2><p>${itemText(e.note)}</p>` : '';
  const art = artwork(e);
  const hero = art ? `<img class="hero" src="../${art}" alt="${esc(e.name)}">` : '';
  const official = e.officialPostId
    ? `<p><a href="https://x.com/tsueken_JP/status/${esc(e.officialPostId)}" rel="noopener">公式Xの投稿を見る</a></p>` : '';
  const rel = related.length
    ? `<h2>同じシーズンの項目</h2><ul>${related.map(r => `<li><a href="${r.id}.html">${esc(r.name)}</a>（${esc(r.type)}）</li>`).join('')}</ul>` : '';
  return head(title, description(e), url, art ? `${SITE}/${art}` : '') + `<body>${HEADER}<main class="static-page">
<p class="crumbs"><a href="../">杖剣攻略ガイド</a> › <a href="index.html">イベント・ダンジョン一覧</a> › ${esc(e.name)}</p>
<h1>${esc(e.name)}</h1>
${hero}
<p>『杖と剣の伝説』の${esc(e.type)}「${esc(e.name)}」の登場時期と条件をまとめたページです。サーバーごとの正確な日付は<a href="../">トップページのタイムライン</a>で確認できます。</p>
<table>${rows.join('')}</table>
${powerTable}${note}${official}${rel}
</main>${FOOTER}</body></html>
`;
}

function indexPage() {
  const title = 'イベント・ダンジョン一覧｜杖剣攻略ガイド';
  const desc = '『杖と剣の伝説』のダンジョン、イベント、ガチャ、マップ、幻獣追加、転職・解放の一覧。各項目の登場シーズンと条件を確認できます。';
  const seasons = [...new Set(events.map(e => e.season))].sort();
  const body = seasons.map(s => {
    const items = events.filter(e => e.season === s)
      .sort((a, b) => (a.day ?? 0) - (b.day ?? 0))
      .map(e => `<li><a href="${e.id}.html">${esc(e.name)}</a>（${esc(e.type)}${e.day ? '・' + e.day + '日目' : ''}）</li>`).join('');
    return `<h2>${esc(s)}シーズン</h2><ul>${items}</ul>`;
  }).join('');
  return head(title, desc, `${SITE}/events/`) + `<body>${HEADER}<main class="static-page">
<p class="crumbs"><a href="../">杖剣攻略ガイド</a> › イベント・ダンジョン一覧</p>
<h1>イベント・ダンジョン一覧</h1>
<p>『杖と剣の伝説』のダンジョンやイベントなどをシーズンごとにまとめた一覧です。</p>
${body}
</main>${FOOTER}</body></html>
`;
}

const outDir = join(root, 'events');
if (existsSync(outDir)) rmSync(outDir, { recursive: true });
mkdirSync(outDir, { recursive: true });

for (const e of events) {
  const related = events.filter(r => r.season === e.season && r.id !== e.id).slice(0, 10);
  writeFileSync(join(outDir, `${e.id}.html`), eventPage(e, related));
}
writeFileSync(join(outDir, 'index.html'), indexPage());

const urls = [`${SITE}/`, `${SITE}/events/`, `${SITE}/updates.html`, ...events.map(e => `${SITE}/events/${e.id}.html`)];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`
  + urls.map(u => `  <url><loc>${u}</loc><lastmod>${today}</lastmod></url>`).join('\n')
  + `\n</urlset>\n`;
writeFileSync(join(root, 'sitemap.xml'), sitemap);

console.log(`generated ${events.length} event pages + index, sitemap ${urls.length} urls`);
