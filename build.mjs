// Builds the whole site into dist/.   Run:  node build.mjs
import { readFile, writeFile, mkdir, rm, cp } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import config from './site.config.mjs';
const pretty = (n) => String(n || '').replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
const canDedicate = Boolean(config.zelle || config.stripe);
import {
  PARSHIYOS, SEFARIM, GENERAL, topicFromText, topicFromHebcal, stripTopicPrefix,
} from './lib/parsha.mjs';

const OUT = 'dist';
// Changes whenever the styles or script change, so browsers never show an old copy.
const VERSION = createHash('sha1').update(await readFile('src/styles.css')).update(await readFile('src/app.js')).digest('hex').slice(0, 8);
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* ---------- 1. Load episodes (RSS feed if set, otherwise the saved list) ---------- */

const decode = (s) => (s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/<[^>]+>/g, ' ')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();
const lines = (s) => (s || '')
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/<\/p>|<br\s*\/?>|<\/li>|<\/div>/gi, '\n')
  .split('\n').map(decode).filter(Boolean).join('\n');
const tag = (xml, name) => (xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`)) || [])[1] || '';

function durationToMs(v) {
  v = decode(v);
  if (!v) return 0;
  if (!v.includes(':')) return Number(v) * 1000;
  return v.split(':').reduce((a, n) => a * 60 + Number(n), 0) * 1000;
}

async function fromFeed(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`Feed returned ${res.status}`);
  const xml = await res.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => ({
    title: decode(tag(item, 'title')),
    description: lines(tag(item, 'description')),
    date: new Date(decode(tag(item, 'pubDate'))).toISOString(),
    durationMs: durationToMs(tag(item, 'itunes:duration')),
    audioUrl: (item.match(/<enclosure[^>]*url="([^"]+)"/) || [])[1]?.replace(/&amp;/g, '&') || '',
    link: decode(tag(item, 'link')),
  }));
}

const squash = (t) => t.replace(/\s+/g, ' ').trim();
let raw;
if (config.feedUrl) {
  try {
    raw = await fromFeed(config.feedUrl);
    // Keep Spotify links for episodes we already knew about.
    const saved = JSON.parse(await readFile('data/episodes.json', 'utf8'));
    for (const e of raw) e.spotifyId = saved.find((s) => squash(s.title) === squash(e.title))?.spotifyId || '';
    console.log(`Feed: ${raw.length} episodes`);
  } catch (err) {
    // On the live site, keep yesterday's version rather than publish an out-of-date list.
    if (process.env.CI) { console.error(`Could not read the feed: ${err.message}`); process.exit(1); }
    console.error(`Could not read the feed (${err.message}); using saved list.`);
  }
}
raw ??= JSON.parse(await readFile('data/episodes.json', 'utf8'));

/* ---------- 2. Tidy up each episode ---------- */

const dayFmt = new Intl.DateTimeFormat('en-US', { timeZone: config.timezone, weekday: 'short', month: 'short', day: 'numeric' });
const longFmt = new Intl.DateTimeFormat('en-US', { timeZone: config.timezone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const ymdFmt = new Intl.DateTimeFormat('en-CA', { timeZone: config.timezone });
const hebYearFmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { timeZone: config.timezone, year: 'numeric' });

function niceTitle(t) {
  t = t.replace(/\s+/g, ' ').trim().replace(/\bi\b/g, 'I').replace(/\b(dont|doesnt|cant|wont|isnt)\b/gi, (w) => `${w.slice(0, -1)}'t`);
  return t.charAt(0).toUpperCase() + t.slice(1);
}
const clock = (ms) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const slugify = (s) => s.toLowerCase().normalize('NFKD').replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64).replace(/-$/, '');

// A line in the episode description that starts like a dedication is shown on the site.
const DEDICATION = /^(?:(?:this|today[’']?s) (?:vort|shiur|episode) (?:is|was|has been) )?(?:dedicated|sponsored|l[’']?[ie]lu[iy]|l[’']?zechus|lizchus|l[’']?zecher|l[’']?refuah|lirefuah|in (?:loving )?memory|in honou?r|לעילוי|לע["״]נ|לזכות|לזכר|לרפואת|לרפואה|מוקדש|הוקדש|נתרם|בחסות)/i;
const findDedication = (desc) =>
  ((desc || '').split('\n').map((l) => l.trim()).find((l) => DEDICATION.test(l)) || '').slice(0, 220);
const dedicationHtml = (text, cls = '') =>
  text ? `<p class="dedication ${cls}" dir="auto">${ICON.flame}<span>${esc(text)}</span></p>` : '';

const episodes = [];
const usedSlugs = new Set();
for (const r of [...raw].sort((a, b) => a.date.localeCompare(b.date))) {
  const d = new Date(r.date);
  const ymd = ymdFmt.format(d);
  const topic = topicFromText(r.title, r.description) || (await topicFromHebcal(ymd)) || GENERAL;
  const title = niceTitle(stripTopicPrefix(r.title, topic));
  let slug = slugify(title) || `vort-${ymd}`;
  if (usedSlugs.has(slug)) slug = `${slug}-${ymd}`;
  while (usedSlugs.has(slug)) slug += '-2';
  usedSlugs.add(slug);
  episodes.push({
    ...r, title, topic, slug, ymd,
    dedication: findDedication(r.description),
    id: r.spotifyId || slug,
    day: dayFmt.format(d), longDay: longFmt.format(d),
    year: hebYearFmt.format(d).replace(/\D/g, ''),
    length: r.durationMs ? clock(r.durationMs) : '',
    path: `/vort/${slug}/`,
    spotifyUrl: r.spotifyId ? `https://open.spotify.com/episode/${r.spotifyId}` : config.links.spotify,
  });
}
episodes.reverse(); // newest first

// Group into "Vayigash 5787", "Chanukah 5787", … in order of the newest vort in each.
const groups = [];
for (const e of episodes) {
  const key = `${e.topic.id}-${e.year}`;
  let g = groups.find((x) => x.key === key);
  if (!g) groups.push((g = { key, topic: e.topic, year: e.year, episodes: [] }));
  g.episodes.push(e);
}

/* ---------- 3. HTML pieces ---------- */

const ICON = {
  play: '<svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.86l11.2-6.86a1 1 0 0 0 0-1.72L9.52 4.28A1 1 0 0 0 8 5.14Z"/></svg>',
  pause: '<svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.2"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.2"/></svg>',
  share: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3.5m0 0L7.5 8M12 3.5 16.500 8"/><path d="M5 12.500v6A1.500 1.500 0 0 0 6.500 20h11a1.500 1.500 0 0 0 1.500-1.500v-6"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14m-5-5 5 5-5 5"/></svg>',
  spotify: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm4.59 14.42a.62.62 0 0 1-.86.21c-2.35-1.44-5.3-1.76-8.79-.97a.62.62 0 1 1-.28-1.21c3.81-.87 7.08-.5 9.72 1.11.3.18.39.57.21.86Zm1.22-2.72a.78.78 0 0 1-1.07.26c-2.69-1.65-6.79-2.13-9.97-1.17a.78.78 0 1 1-.45-1.49c3.63-1.1 8.15-.57 11.24 1.33.36.22.48.7.25 1.07Zm.11-2.84C14.700 8.940 9.380 8.770 6.300 9.700a.94.94 0 1 1-.54-1.79c3.530-1.070 9.400-.860 13.110 1.340a.94.94 0 0 1-.95 1.610Z"/></svg>',
  whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12.04 2a9.900 9.900 0 0 0-8.480 15.020L2 22l5.130-1.500A9.900 9.900 0 1 0 12.040 2Zm0 1.800a8.100 8.100 0 1 1-4.130 15.070l-.300-.180-3.040.890.910-2.960-.200-.310A8.100 8.100 0 0 1 12.040 3.800Zm-3.300 3.900c-.180 0-.470.070-.720.340-.250.270-.940.920-.940 2.240s.960 2.600 1.100 2.780c.130.180 1.870 2.980 4.600 4.060 2.280.900 2.740.720 3.230.670.500-.040 1.600-.650 1.820-1.280.230-.630.230-1.170.160-1.280-.070-.110-.250-.180-.520-.320-.270-.130-1.600-.790-1.850-.880-.250-.090-.430-.130-.610.140-.180.270-.700.880-.860 1.060-.160.180-.320.200-.590.070-.270-.140-1.140-.420-2.170-1.340-.800-.720-1.340-1.600-1.500-1.870-.160-.270-.020-.420.120-.550.120-.120.270-.320.400-.470.140-.160.180-.270.270-.450.090-.180.050-.340-.020-.470-.070-.140-.600-1.480-.840-2.020-.220-.520-.440-.450-.610-.460l-.470-.010Z"/></svg>',
  flame: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3c.6 2.6 3.5 4.3 3.5 7.2a3.500 3.500 0 0 1-7 0C8.500 8.400 10.600 6.800 12 3Z"/><path d="M9 14.500h6V21H9z"/></svg>',
  phone: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.500 1.500a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg>',
  note: '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5.500l10-2V16"/><circle cx="6.500" cy="18" r="2.500"/><circle cx="16.500" cy="16" r="2.500"/></svg>',
};

const epAttrs = (e) =>
  `data-ep="${esc(e.id)}" data-title="${esc(e.title)}" data-sub="${esc(e.topic.label)} · ${esc(e.day)}" data-url="${esc(e.path)}"` +
  (e.audioUrl ? ` data-audio="${esc(e.audioUrl)}"` : '') +
  (e.spotifyId ? ` data-spotify="${esc(e.spotifyId)}"` : '');

const playBtn = (e, cls = '') =>
  `<button class="play ${cls}" type="button" data-play aria-label="Play: ${esc(e.title)}">${ICON.play}${ICON.pause}</button>`;

const row = (e, withTopic = false) => `
  <article class="ep" ${epAttrs(e)}>
    ${playBtn(e)}
    <a class="ep-main" href="${e.path}">
      <h3>${esc(e.title)}</h3>
      <p class="meta">${withTopic ? `<span class="tag">${esc(e.topic.label)}</span>` : ''}<span>${esc(e.day)}</span>${e.length ? `<span>${e.length}</span>` : ''}</p>
      ${dedicationHtml(e.dedication)}
    </a>
    <button class="icon-btn" type="button" data-share aria-label="Share: ${esc(e.title)}">${ICON.share}</button>
  </article>`;

const groupBlock = (g) => `
  <section class="group" id="${esc(g.key)}">
    <header class="group-head">
      <h2>${g.topic.he ? `<span class="he" lang="he" dir="rtl">${esc(g.topic.he)}</span>` : ''}<span>${esc(g.topic.label)}</span></h2>
      <p>${g.topic.kind === 'general' ? '' : `${g.year} · `}${g.episodes.length} ${g.episodes.length === 1 ? 'vort' : 'vorts'}</p>
    </header>
    <div class="ep-list">${g.episodes.map((e) => row(e)).join('')}</div>
  </section>`;

const followLinks = (cls = '') => [
  config.links.whatsapp && `<a class="btn ${cls}" href="${esc(config.links.whatsapp)}" target="_blank" rel="noopener">${ICON.whatsapp}<span>Join on WhatsApp</span></a>`,
  config.links.spotify && `<a class="btn ${cls}" href="${esc(config.links.spotify)}" target="_blank" rel="noopener">${ICON.spotify}<span>Follow on Spotify</span></a>`,
  config.links.twentyFourSix && `<a class="btn ${cls}" href="${esc(config.links.twentyFourSix)}" target="_blank" rel="noopener">${ICON.note}<span>Listen on 24Six</span></a>`,
  config.phone && `<a class="btn ${cls}" href="tel:+1${esc(config.phone)}">${ICON.phone}<span>Call ${esc(config.phoneVanity || config.phone)}</span></a>`,
].filter(Boolean).join('');

const page = ({ title, description, path, body, ogTitle }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${config.url}${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(config.name)}">
<meta property="og:title" content="${esc(ogTitle || title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${config.url}${path}">
<meta property="og:image" content="${config.url}/assets/logo-square.jpg">
<meta name="twitter:card" content="summary">
<meta name="theme-color" content="#ffffff">
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;500;700&family=Fraunces:opsz,wght@9..144,500;9..144,600&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/styles.css?v=${VERSION}">
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header class="site-head">
  <div class="wrap">
    <a class="brand" href="/" aria-label="${esc(config.name)} – home"><img src="/assets/logo.jpg" alt="${esc(config.nameHe)}" width="624" height="200"></a>
    <nav aria-label="Main">
      <a href="/#latest">Latest</a>
      <a href="/archive/">All vorts</a>
      ${canDedicate ? '<a href="/dedicate/">Dedicate</a>' : ''}
      <a class="nav-cta" href="/#follow">Follow</a>
    </nav>
  </div>
</header>
<main id="main">${body}</main>
<footer class="site-foot">
  <div class="wrap">
    <div>
      <p class="foot-name" lang="he" dir="rtl">${esc(config.nameHe)}</p>
      <p>${esc(config.name)} · a daily vort on the parsha${config.author ? ` from ${esc(config.author)}` : ''}</p>
    </div>
    <nav aria-label="Footer">
      <a href="/archive/">All vorts</a>
      ${canDedicate ? '<a href="/dedicate/">Dedicate a vort</a>' : ''}
      ${config.links.spotify ? `<a href="${esc(config.links.spotify)}" target="_blank" rel="noopener">Spotify</a>` : ''}
      ${config.links.whatsapp ? `<a href="${esc(config.links.whatsapp)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      ${config.links.twentyFourSix ? `<a href="${esc(config.links.twentyFourSix)}" target="_blank" rel="noopener">24Six</a>` : ''}
    </nav>
  </div>
</footer>

<div class="dock" id="dock" hidden>
  <div class="wrap dock-inner">
    <div class="dock-native" id="dock-native" hidden>
      <button class="play solid" type="button" id="dock-toggle" aria-label="Play or pause">${ICON.play}${ICON.pause}</button>
      <div class="dock-body">
        <div class="dock-titles"><a id="dock-title" href="/"></a><span id="dock-sub"></span></div>
        <div class="dock-scrub">
          <span id="dock-now">0:00</span>
          <input type="range" id="dock-seek" min="0" max="1000" value="0" step="1" aria-label="Seek">
          <span id="dock-total">0:00</span>
        </div>
      </div>
      <button class="chip-btn" type="button" id="dock-back" aria-label="Back 15 seconds">−15</button>
      <button class="chip-btn" type="button" id="dock-speed" aria-label="Playback speed">1×</button>
    </div>
    <div class="dock-spotify" id="dock-spotify" hidden><div id="spotify-slot"></div></div>
    <button class="icon-btn dock-close" type="button" id="dock-close" aria-label="Close player">✕</button>
  </div>
</div>
<div class="toast" id="toast" role="status" aria-live="polite"></div>
<script src="/app.js?v=${VERSION}" defer></script>
</body>
</html>`;

/* ---------- 4. Pages ---------- */

const latest = episodes[0];
const descriptionHtml = esc(config.description).replace(/\{he\}/g, '<span lang="he" dir="rtl">').replace(/\{\/he\}/g, '</span>');
const descriptionText = config.description.replace(/\{\/?he\}/g, '');
const zellePretty = (config.zelle || '').replace(/^(\d{3})(\d{3})(\d{4})$/, '($1) $2-$3');
const HOME_GROUPS = 4;

const homeBody = `
<section class="hero">
  <svg class="hero-road" viewBox="0 0 1200 520" preserveAspectRatio="none" aria-hidden="true"><path d="M-40 470 C 220 380, 330 520, 560 400 S 900 150, 1240 210"/></svg>
  <div class="wrap hero-grid">
    <div class="hero-copy">
      <img class="hero-logo" src="/assets/logo.jpg" alt="${esc(config.nameHe)} – ${esc(config.taglineHe)}" width="624" height="200">
      <h1>A daily vort on the parsha, in about three minutes.</h1>
      <p class="lead">${descriptionHtml}</p>
      <div class="actions">${followLinks()}<a class="btn ghost" href="/archive/"><span>Browse all vorts</span>${ICON.arrow}</a></div>
    </div>
    ${latest ? `
    <article class="feature" ${epAttrs(latest)}>
      <p class="eyebrow"><span class="dot"></span>Latest vort · ${esc(latest.topic.label)}</p>
      <h2><a href="${latest.path}">${esc(latest.title)}</a></h2>
      ${dedicationHtml(latest.dedication, 'light')}
      <div class="feature-foot">
        ${playBtn(latest, 'big')}
        <div><strong>Listen now</strong><span>${esc(latest.day)}${latest.length ? ` · ${latest.length}` : ''}</span></div>
        <button class="icon-btn light" type="button" data-share aria-label="Share this vort">${ICON.share}</button>
      </div>
      ${latest.topic.he ? `<span class="feature-he" lang="he" dir="rtl" aria-hidden="true">${esc(latest.topic.he)}</span>` : ''}
    </article>` : ''}
  </div>
</section>

${config.dedication ? `
<aside class="sponsor-bar" aria-label="Dedication">
  <div class="wrap">
    ${dedicationHtml(config.dedication)}
    ${canDedicate ? `<a class="more" href="/dedicate/">Dedicate a vort ${ICON.arrow}</a>` : ''}
  </div>
</aside>` : ''}

<section class="wrap section" id="latest">
  <div class="section-head"><h2 class="section-title">Recent vorts</h2><a class="more" href="/archive/">All ${episodes.length} vorts ${ICON.arrow}</a></div>
  ${groups.slice(0, HOME_GROUPS).map(groupBlock).join('')}
  ${groups.length > HOME_GROUPS ? `<p class="center"><a class="btn ghost" href="/archive/"><span>See the full archive</span>${ICON.arrow}</a></p>` : ''}
</section>

<section class="quote">
  <div class="wrap">
    <blockquote lang="he" dir="rtl">
      <p>${esc(config.quote.he)}</p>
      <footer>— ${esc(config.quote.source)}</footer>
    </blockquote>
  </div>
</section>

<section class="wrap section follow" id="follow">
  <h2 class="section-title">Get the vort every day</h2>
  <p class="lead">Follow wherever you already listen and it will be waiting for you each morning.</p>
  <div class="actions center">${followLinks('lg')}</div>
  ${config.phone ? `<p class="call-in">Call in to hear today’s vort, or pick from the past week: <a href="tel:+1${esc(config.phone)}">${esc(pretty(config.phone))}</a></p>` : ''}
</section>`;

const dedicateBody = `
<section class="page-head">
  <div class="wrap narrow">
    <h1>Dedicate a vort</h1>
    <p class="lead">Dedicate a day’s vort in honor or in memory of someone, for a refuah sheleimah, or to mark a simcha.</p>
  </div>
</section>
<section class="wrap narrow section">
  ${config.stripe ? `
  <div class="pay-card">
    <div><strong>Pay by card</strong>
      <p>Secure checkout with Stripe. You’ll be asked there in whose honor or memory, or for what occasion, to dedicate the vort.</p></div>
    <a class="btn" href="${esc(config.stripe)}" target="_blank" rel="noopener">Dedicate by card ${ICON.arrow}</a>
  </div>` : ''}
  ${config.stripe && config.zelle ? '<p class="or"><span>or by Zelle</span></p>' : ''}
  ${config.zelle ? `
  <ol class="steps">
    <li><span class="step-n">1</span><div><strong>Send a Zelle</strong>
      <p class="zelle"><a href="tel:+1${esc(config.zelle)}">${esc(zellePretty)}</a><button class="chip-btn" type="button" data-copy="${esc(config.zelle)}">Copy</button></p></div></li>
    <li><span class="step-n">2</span><div><strong>Write the dedication in the memo</strong>
      <p>Say in whose honor or memory, or for what occasion, the vort should be dedicated.</p></div></li>
  </ol>` : ''}
</section>`;

// Archive: by sefer → parsha, then Yomim Tovim, then anything untagged.
const bySefer = SEFARIM.map((s) => ({
  ...s,
  groups: groups.filter((g) => g.topic.sefer === s.en).sort((a, b) => a.topic.order - b.topic.order || b.year - a.year),
})).filter((s) => s.groups.length);
const yomTovGroups = groups.filter((g) => g.topic.kind === 'yomtov');
const otherGroups = groups.filter((g) => g.topic.kind === 'general');

const archiveBody = `
<section class="page-head">
  <div class="wrap">
    <h1>All vorts</h1>
    <p class="lead">${episodes.length} vorts, sorted by parsha.</p>
    <label class="search"><span class="sr">Search vorts</span>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.500"/><path d="m16 16 4.500 4.500"/></svg>
      <input type="search" id="search" placeholder="Search by title or parsha…" autocomplete="off">
    </label>
    <nav class="jump" aria-label="Jump to">
      ${[...bySefer.flatMap((s) => s.groups), ...yomTovGroups].map((g) => `<a href="#${esc(g.key)}">${esc(g.topic.en)}</a>`).join('')}
    </nav>
  </div>
</section>
<section class="wrap section archive">
  ${bySefer.map((s) => `
    <div class="sefer"><h2 class="sefer-title"><span>Sefer ${esc(s.en)}</span><span lang="he" dir="rtl">${esc(s.he)}</span></h2>${s.groups.map(groupBlock).join('')}</div>`).join('')}
  ${yomTovGroups.length ? `<div class="sefer"><h2 class="sefer-title"><span>Yomim Tovim</span><span lang="he" dir="rtl">מועדים</span></h2>${yomTovGroups.map(groupBlock).join('')}</div>` : ''}
  ${otherGroups.map(groupBlock).join('')}
  <p class="empty" id="no-results" hidden>No vorts match that search.</p>
</section>`;

const episodeBody = (e) => {
  const g = groups.find((x) => x.episodes.includes(e));
  const more = g.episodes.filter((x) => x !== e).slice(0, 6);
  return `
<section class="page-head ep-page">
  <div class="wrap narrow">
    <a class="crumb" href="/archive/#${esc(g.key)}">${ICON.arrow}<span>${esc(e.topic.label)}${e.topic.he ? ` · <span lang="he" dir="rtl">${esc(e.topic.he)}</span>` : ''}</span></a>
    <article class="feature solo" ${epAttrs(e)}>
      <p class="eyebrow">${esc(e.longDay)}</p>
      <h1>${esc(e.title)}</h1>
      ${dedicationHtml(e.dedication, 'light')}
      <div class="feature-foot">
        ${playBtn(e, 'big')}
        <div><strong>Listen now</strong><span>${e.length ? `${e.length} · ` : ''}${esc(config.name)}</span></div>
        <button class="icon-btn light" type="button" data-share aria-label="Share this vort">${ICON.share}</button>
      </div>
      ${e.topic.he ? `<span class="feature-he" lang="he" dir="rtl" aria-hidden="true">${esc(e.topic.he)}</span>` : ''}
    </article>
    <div class="actions">${e.spotifyId ? `<a class="btn" href="${esc(e.spotifyUrl)}" target="_blank" rel="noopener">${ICON.spotify}<span>Open in Spotify</span></a>` : ''}<button class="btn ghost" type="button" data-share-page>${ICON.share}<span>Share this vort</span></button></div>
  </div>
</section>
${more.length ? `
<section class="wrap narrow section">
  <div class="section-head"><h2 class="section-title">More on ${esc(e.topic.label)}</h2><a class="more" href="/archive/">All vorts ${ICON.arrow}</a></div>
  <div class="ep-list">${more.map((x) => row(x)).join('')}</div>
</section>` : ''}`;
};

/* ---------- 5. Write everything ---------- */

await rm(OUT, { recursive: true, force: true });
await mkdir(`${OUT}/archive`, { recursive: true });
await cp('src/assets', `${OUT}/assets`, { recursive: true });
await cp('src/styles.css', `${OUT}/styles.css`);
await cp('src/app.js', `${OUT}/app.js`);

const siteDesc = descriptionText;
await writeFile(`${OUT}/index.html`, page({
  title: `${config.name} · A daily vort on the parsha`, description: siteDesc, path: '/', body: homeBody,
}));
await writeFile(`${OUT}/archive/index.html`, page({
  title: `All vorts · ${config.name}`, description: `Every vort from ${config.name}, sorted by parsha.`, path: '/archive/', body: archiveBody,
}));
if (canDedicate) {
  await mkdir(`${OUT}/dedicate`, { recursive: true });
  await writeFile(`${OUT}/dedicate/index.html`, page({
    title: `Dedicate a vort · ${config.name}`, description: `Dedicate a vort from ${config.name} in honor or in memory of someone.`, path: '/dedicate/', body: dedicateBody,
  }));
}
for (const e of episodes) {
  await mkdir(`${OUT}/vort/${e.slug}`, { recursive: true });
  await writeFile(`${OUT}/vort/${e.slug}/index.html`, page({
    title: `${e.title} · ${e.topic.label} · ${config.name}`,
    ogTitle: e.title,
    description: `${e.topic.label}: a ${e.length ? `${Math.max(1, Math.round(e.durationMs / 60000))}-minute` : 'short'} vort from ${config.name}. ${e.longDay}.${e.dedication ? ` ${e.dedication}` : ''}`,
    path: e.path, body: episodeBody(e),
  }));
}
// Phone line: a call-in menu for the number in config.phone. Telnyx reads
// /phone/voice.xml when a call comes in. Everything is plain files:
//   voice.xml    welcome + "press 1 for today, 2 for past vorts"
//   pick.xml     sends the caller to key/<digit pressed>.xml
//   today.xml    plays the latest vort
//   past.xml     lists recent vorts by date; pastpick.xml -> pastkey/<digit>.xml
// Needs ffmpeg (installed in the publish workflow) to make phone-ready MP3s.
{
  const PAST = 5;
  const recent = episodes.filter((e) => e.audioUrl).slice(0, PAST + 1);
  const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
  if (!recent.length) console.log('Phone line: skipped (no audio in the feed)');
  else if (!hasFfmpeg) {
    if (process.env.CI) { console.error('Phone line: ffmpeg is missing'); process.exit(1); }
    console.log('Phone line: skipped (ffmpeg not installed on this machine)');
  } else {
    const P = `${OUT}/phone`;
    const U = `${config.url}/phone`;
    await mkdir(`${P}/key`, { recursive: true });
    await mkdir(`${P}/pastkey`, { recursive: true });
    for (const e of recent) {
      const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', e.audioUrl, '-vn', '-ac', '1', '-ar', '22050', '-b:a', '48k', `${P}/${e.slug}.mp3`], { encoding: 'utf8' });
      if (r.status !== 0) { console.error(`Phone line: could not convert "${e.title}". ${r.stderr}`); process.exit(1); }
    }
    const [today, ...past] = recent;
    await cp(`${P}/${today.slug}.mp3`, `${P}/today.mp3`);
    const xml = (body) => `<?xml version="1.0" encoding="UTF-8"?>\n<Response>\n${body}\n</Response>\n`;
    const go = (file) => `  <Redirect method="GET">${U}/${file}</Redirect>`;
    const play = (e) => `  <Play>${U}/${e.slug}.mp3</Play>\n  <Hangup/>`;
    const spoken = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: config.timezone });
    const menu = (action, text) => `  <Gather numDigits="1" timeout="6" method="GET" action="${U}/${action}">\n    <Say>${esc(text)}</Say>\n  </Gather>`;

    await writeFile(`${P}/voice.xml`, xml(`${menu('pick.xml', `${config.phoneGreeting || 'Welcome.'} For today's vort, press 1.${past.length ? ' For past vorts, press 2.' : ''}`)}\n${go('today.xml')}`));
    await writeFile(`${P}/today.xml`, xml(play(today)));
    await writeFile(`${P}/pick.xml`, xml(go('key/{{Digits}}.xml')));
    await writeFile(`${P}/pastpick.xml`, xml(go('pastkey/{{Digits}}.xml')));
    await writeFile(`${P}/past.xml`, xml(`${menu('pastpick.xml', `${past.map((e, i) => `For ${spoken.format(new Date(e.date))}, press ${i + 1}.`).join(' ')} To go back, press 9.`)}\n${go('voice.xml')}`));
    for (let d = 0; d <= 9; d++) {
      await writeFile(`${P}/key/${d}.xml`, xml(go(d === 1 ? 'today.xml' : d === 2 && past.length ? 'past.xml' : 'voice.xml')));
      await writeFile(`${P}/pastkey/${d}.xml`, xml(past[d - 1] ? play(past[d - 1]) : go(d === 9 ? 'voice.xml' : 'past.xml')));
    }
    console.log(`Phone line: today "${today.title}", plus ${past.length} past`);
  }
}
await writeFile(`${OUT}/sitemap.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${['/', '/archive/', ...(canDedicate ? ['/dedicate/'] : []), ...episodes.map((e) => e.path)].map((p) => `<url><loc>${config.url}${p}</loc></url>`).join('\n')}
</urlset>
`);
await writeFile(`${OUT}/robots.txt`, `User-agent: *\nAllow: /\nSitemap: ${config.url}/sitemap.xml\n`);

console.log(`Built ${episodes.length} vorts in ${groups.length} groups → ${OUT}/`);
for (const g of groups) console.log(`  ${g.topic.label} ${g.year}: ${g.episodes.length}`);
