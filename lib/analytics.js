// The editor's Analytics page: reads Google Analytics (GA4 Data API) with a read-only service account. Local only:
// the live site and the build never load this file. The key stays outside the project, at
// ~/.config/niv-travels-analytics/key.json (or wherever GOOGLE_APPLICATION_CREDENTIALS points).
// Shows everything Analytics recorded: bots and the owner's own visits are not filtered out.
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const PROPERTY = process.env.GA_PROPERTY_ID || '355555432';
const KEY_FILE = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(os.homedir(), '.config/niv-travels-analytics/key.json');
const RANGES = [7, 28, 90];
const DEVICES = { desktop: ['desktop'], mobile: ['mobile', 'tablet'] };
const CACHE_MS = 10 * 60 * 1000;

class AnalyticsError extends Error { constructor(status, message) { super(message); this.status = status; } }

// ---------- Google sign-in (service account, signed JWT) ----------
let token = null;
async function accessToken() {
  if (token && token.until > Date.now()) return token.value;
  let key;
  try { key = JSON.parse(fs.readFileSync(KEY_FILE, 'utf8')); }
  catch { throw new AnalyticsError(503, `No Google Analytics key found at ${KEY_FILE}`); }
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), now = Math.floor(Date.now() / 1000);
  const url = 'https://oauth2.googleapis.com/token';
  const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/analytics.readonly', aud: url, iat: now, exp: now + 3600 })}`;
  const assertion = `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key.private_key).toString('base64url')}`;
  const data = await post(url, new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }));
  token = { value: data.access_token, until: Date.now() + (data.expires_in - 120) * 1000 };
  return token.value;
}

async function post(url, body, headers = {}) {
  let res;
  try { res = await fetch(url, { method: 'POST', headers, body, signal: AbortSignal.timeout(20000) }); }
  catch { throw new AnalyticsError(502, 'Could not reach Google Analytics. Check your connection and try again.'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AnalyticsError(502, `Google Analytics said: ${data.error?.message || data.error_description || res.status}`);
  return data;
}

// Rows come back as { d: [dimension values], m: [numbers], prev: true for the comparison period }.
async function reports(requests) {
  const data = await post(`https://analyticsdata.googleapis.com/v1beta/properties/${PROPERTY}:batchRunReports`,
    JSON.stringify({ requests }), { Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json' });
  return data.reports.map(r => ({
    timeZone: r.metadata?.timeZone,
    rows: (r.rows || []).map(x => {
      const d = (x.dimensionValues || []).map(v => v.value), range = (r.dimensionHeaders || []).findIndex(h => h.name === 'dateRange');
      return { prev: range >= 0 && d.splice(range, 1)[0] === 'prev', d, m: x.metricValues.map(v => +v.value) };
    })
  }));
}

// ---------- grouping ----------
// Analytics files most Threads and Facebook app clicks under Referral, so sources are regrouped by name.
const SITES = [
  [/(^|\.)threads\.(com|net)$|^threads$/, 'Social', 'Threads'],
  [/(^|\.)facebook\.com$|^(facebook|fb)$/, 'Social', 'Facebook'],
  [/(^|\.)instagram\.com$|^(instagram|ig)$/, 'Social', 'Instagram'],
  [/(^|\.)tiktok\.com$|^tiktok$/, 'Social', 'TikTok'],
  [/(^|\.)youtube\.com$|^(youtube|youtu\.be)$/, 'Social', 'YouTube'],
  [/(^|\.)pinterest\.[a-z.]+$|^pinterest$/, 'Social', 'Pinterest'],
  [/(^|\.)reddit\.com$|^reddit$/, 'Social', 'Reddit'],
  [/(^|\.)linkedin\.com$|^(linkedin|lnkd\.in)$/, 'Social', 'LinkedIn'],
  [/^(t\.co|x\.com|twitter\.com|twitter)$/, 'Social', 'X'],
  [/(^|\.)(chatgpt|openai)\.com$|^chatgpt$/, 'AI assistants', 'ChatGPT'],
  [/(^|\.)perplexity\.ai$|^perplexity$/, 'AI assistants', 'Perplexity'],
  [/(^|\.)claude\.ai$/, 'AI assistants', 'Claude'],
  [/^gemini\.google\.com$/, 'AI assistants', 'Gemini'],
  [/^copilot\.microsoft\.com$/, 'AI assistants', 'Copilot'],
  [/^search\.google\.com$/, 'Search', 'Google Search Console']
];
const CHANNELS = { 'Organic Search': 'Search', 'Organic Social': 'Social', 'Organic Video': 'Social', 'AI Assistant': 'AI assistants', Email: 'Email', Direct: 'Direct' };
function sourceOf(source, channel) {
  const s = source.toLowerCase(), hit = SITES.find(([re]) => re.test(s));
  if (hit) return [hit[1], hit[2]];
  if (s === '(direct)') return ['Direct', 'Direct'];
  const group = CHANNELS[channel] || (/^Paid|^Display|^Cross-network/.test(channel) ? 'Paid' : 'Other sites');
  const name = group === 'Search' ? s.replace(/^www\./, '').replace(/^./, c => c.toUpperCase()) : source;
  return [group, name];
}

// Affiliate partners, by link domain (Analytics cuts long links short, so partner IDs in them can't be relied on).
const PARTNERS = [
  [/^https?:\/\/booking\.(tpk\.lv|tp\.st)/, 'Booking.com'], [/^https?:\/\/agoda\.(tpk\.lv|tp\.st)/, 'Agoda'],
  [/^https?:\/\/(hostelworld\.prf\.hn|prf\.hn)/, 'Hostelworld'], [/^https?:\/\/((www\.)?expedia\.com|expedia\.tpk\.lv)/, 'Expedia'],
  [/^https?:\/\/skyscanner\.pxf\.io/, 'Skyscanner'], [/^https?:\/\/(www\.)?getyourguide\.com/, 'GetYourGuide'],
  [/^https?:\/\/(www\.)?viator\.com/, 'Viator'], [/^https?:\/\/airalo\.pxf\.io/, 'Airalo'],
  [/^https?:\/\/wise\.prf\.hn/, 'Wise'], [/^https?:\/\/(www\.)?genki\.world/, 'Genki']
];
const partnerOf = url => PARTNERS.find(([re]) => re.test(url))?.[1] || null;
const cleanPath = p => p.length > 1 ? p.replace(/\/+$/, '') || '/' : p;

// ---------- the page's data ----------
const cache = new Map();
async function dashboard({ days = 7, device = '', post: slug = '', fresh = false } = {}) {
  if (!RANGES.includes(days)) throw new AnalyticsError(400, `Pick ${RANGES.join(', ')} days`);
  if (device && !DEVICES[device]) throw new AnalyticsError(400, 'Pick desktop or mobile');
  if (slug.length > 300) throw new AnalyticsError(400, 'That post address is too long');
  const cacheKey = JSON.stringify([days, device, slug]), old = cache.get(cacheKey);
  if (!fresh && old && Date.now() - old.at < CACHE_MS) return old.data;

  const now = { startDate: `${days}daysAgo`, endDate: 'yesterday', name: 'now' };
  const both = [now, { startDate: `${days * 2}daysAgo`, endDate: `${days + 1}daysAgo`, name: 'prev' }];
  const names = list => list.map(name => ({ name }));
  const SOURCE = names(['sessionSource', 'sessionDefaultChannelGroup']);
  // Every report follows the device filter. A picked post filters everything except the list of posts, which stays
  // whole so another post can be picked (its clicks come from the same report as the affiliate panel's).
  const inList = (fieldName, values) => ({ filter: { fieldName, inListFilter: { values } } });
  const onDevice = device && inList('deviceCategory', DEVICES[device]);
  const onPost = slug && inList('pagePath', [`/posts/${slug}`, `/posts/${slug}/`]);
  const isPost = { filter: { fieldName: 'pagePath', stringFilter: { matchType: 'BEGINS_WITH', value: '/posts/' } } };
  const where = (...list) => { const expressions = list.filter(Boolean); return expressions.length ? { dimensionFilter: { andGroup: { expressions } } } : {}; };
  const picked = where(onDevice, onPost), listed = where(onDevice, isPost), counts = names(['sessions', 'engagedSessions']);
  const [first, second] = await Promise.all([reports([
    { dateRanges: both, metrics: names(['activeUsers', 'sessions', 'engagedSessions', 'screenPageViews']), ...picked },
    { dateRanges: [{ startDate: `${days * 2}daysAgo`, endDate: 'yesterday' }], dimensions: names(['date']), metrics: names(['sessions', 'activeUsers', 'engagedSessions']), limit: 400, ...picked },
    { dateRanges: both, dimensions: SOURCE, metrics: counts, limit: 5000, ...picked },
    { dateRanges: both, dimensions: names(['pagePath']), metrics: names(['activeUsers', 'screenPageViews']), limit: 10000, ...listed },
    { dateRanges: [now], dimensions: [{ name: 'pagePath' }, ...SOURCE], metrics: names(['sessions']), limit: 10000, ...listed }
  ]), reports([
    { dateRanges: both, dimensions: names(['pagePath', 'linkUrl']), metrics: names(['eventCount']), limit: 10000,
      ...where(onDevice, { filter: { fieldName: 'eventName', stringFilter: { value: 'click' } } }) },
    { dateRanges: both, dimensions: names(['country']), metrics: counts, limit: 1000, ...picked },
    { dateRanges: both, dimensions: names(['city', 'country']), metrics: counts, limit: 10000, ...picked }
  ])]);
  const [totals, daily, sources, pages, pageSources] = first, [clicks, countries, cities] = second;

  const total = prev => { const m = totals.rows.find(r => r.prev === prev)?.m || [0, 0, 0, 0]; return { visitors: m[0], sessions: m[1], engaged: m[2], views: m[3] }; };
  const data = { days, device, post: slug, totals: { now: total(false), prev: total(true) } };

  // Every day in both periods, quiet days as 0. Dates follow the property's own time zone.
  const today = new Date(new Intl.DateTimeFormat('en-CA', { timeZone: totals.timeZone || 'UTC' }).format(new Date()) + 'T00:00:00Z');
  const byDate = Object.fromEntries(daily.rows.map(r => [r.d[0], r.m]));
  const day = ago => {
    const date = new Date(today - ago * 86400000).toISOString().slice(0, 10), m = byDate[date.replace(/-/g, '')] || [0, 0, 0];
    return { date, sessions: m[0], visitors: m[1], engaged: m[2] };
  };
  data.daily = Array.from({ length: days }, (_, i) => ({ now: day(days - i), prev: day(days * 2 - i) }));

  const groups = new Map();
  for (const r of sources.rows) {
    const [group, name] = sourceOf(r.d[0], r.d[1]);
    const g = groups.get(group) || { name: group, now: 0, prev: 0, engaged: 0, parts: {} };
    if (r.prev) g.prev += r.m[0]; else { g.now += r.m[0]; g.engaged += r.m[1]; g.parts[name] = (g.parts[name] || 0) + r.m[0]; }
    groups.set(group, g);
  }
  data.sources = [...groups.values()].filter(g => g.now || g.prev).sort((a, b) => b.now - a.now || b.prev - a.prev)
    .map(g => ({ ...g, parts: Object.entries(g.parts).filter(x => x[1]).sort((a, b) => b[1] - a[1]) }));

  // Countries and cities, busiest first. Analytics says "(not set)" when it can't tell.
  const places = rows => {
    const all = new Map();
    for (const r of rows) {
      const key = r.d.join('|'), p = all.get(key) || { name: r.d[0] === '(not set)' ? 'Unknown' : r.d[0], country: r.d[1] === '(not set)' ? '' : r.d[1], now: 0, prev: 0, engaged: 0 };
      if (r.prev) p.prev += r.m[0]; else { p.now += r.m[0]; p.engaged += r.m[1]; }
      all.set(key, p);
    }
    return [...all.values()].filter(p => p.now).sort((a, b) => b.now - a.now || b.engaged - a.engaged);
  };
  data.countries = places(countries.rows);
  data.cities = places(cities.rows);

  const posts = new Map();
  const postAt = p => { const slug = cleanPath(p).slice('/posts/'.length); if (!posts.has(slug)) posts.set(slug, { slug, visitors: 0, views: 0, prev: 0, from: {}, clicks: 0 }); return posts.get(slug); };
  for (const r of pages.rows) { const p = postAt(r.d[0]); if (r.prev) p.prev += r.m[0]; else { p.visitors += r.m[0]; p.views += r.m[1]; } }
  for (const r of pageSources.rows) { const p = postAt(r.d[0]), [group] = sourceOf(r.d[1], r.d[2]); p.from[group] = (p.from[group] || 0) + r.m[0]; }

  const partners = {}, clickPages = {}, sum = { now: 0, prev: 0 };
  for (const r of clicks.rows) {
    const partner = partnerOf(r.d[1]); if (!partner) continue;
    const n = r.m[0], where = cleanPath(r.d[0]);
    if (!r.prev && n && where.startsWith('/posts/')) postAt(where).clicks += n;
    if (slug && where !== `/posts/${slug}`) continue;
    sum[r.prev ? 'prev' : 'now'] += n;
    if (r.prev || !n) continue; // Google sends a 0 row for a link clicked only in the other period
    partners[partner] = (partners[partner] || 0) + n;
    const c = clickPages[where] = clickPages[where] || { path: where, clicks: 0, partners: {} };
    c.clicks += n; c.partners[partner] = (c.partners[partner] || 0) + n;
  }
  const ranked = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
  data.affiliate = { ...sum, partners: ranked(partners), pages: Object.values(clickPages).sort((a, b) => b.clicks - a.clicks).map(c => ({ ...c, partners: ranked(c.partners) })) };
  data.posts = [...posts.values()].filter(p => p.visitors || p.clicks).sort((a, b) => b.visitors - a.visitors || b.views - a.views).map(p => ({ ...p, from: ranked(p.from) }));
  data.fetchedAt = new Date().toISOString();
  if (cache.size > 200) cache.clear();
  cache.set(cacheKey, { at: Date.now(), data });
  return data;
}

module.exports = { dashboard, sourceOf, partnerOf };
