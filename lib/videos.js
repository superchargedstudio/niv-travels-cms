// Video blocks keep their cover on our own disk (content/uploads/video/), like every other image.
// On every editor save (server.js), and once for the converted embeds: a YouTube video with no cover gets YouTube's
// own (the tall one for Shorts when YouTube has it), plus its title; an Instagram reel gets the cover Instagram shows
// in link previews, when Instagram allows it. A cover the editor set is never replaced. Failures are skipped.
const fs = require('fs');
const path = require('path');
const { videoInfo } = require('./render');

const DIR = path.join(__dirname, '..', 'content', 'uploads', 'video');

async function grab(url, file, headers = {}) {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok) return null;
  const buf = Buffer.from(await res.arrayBuffer());
  if (!(buf[0] === 0xff && buf[1] === 0xd8)) return null; // JPEG only
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(path.join(DIR, file), buf);
  return `/uploads/video/${file}`;
}

async function fillVideo(b) {
  const v = videoInfo(b); if (!v) return false;
  let changed = false;
  if (v.kind === 'youtube') {
    if (!b.cover) {
      const file = `youtube-${v.id}.jpg`;
      if (fs.existsSync(path.join(DIR, file))) b.cover = `/uploads/video/${file}`;
      else for (const name of v.tall ? ['oardefault', 'maxresdefault', 'hqdefault'] : ['maxresdefault', 'sddefault', 'hqdefault']) {
        const got = await grab(`https://i.ytimg.com/vi/${v.id}/${name}.jpg`, file).catch(() => null);
        if (got) { b.cover = got; break; }
      }
      changed = changed || !!b.cover;
    }
    if (!b.title) {
      const j = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(v.href)}`, { signal: AbortSignal.timeout(15000) }).then(r => r.ok ? r.json() : null).catch(() => null);
      if (j?.title) { b.title = j.title; changed = true; }
    }
  } else if (v.kind === 'instagram' && !b.cover) {
    const file = `instagram-${v.id}.jpg`;
    if (fs.existsSync(path.join(DIR, file))) b.cover = `/uploads/video/${file}`;
    else {
      const html = await fetch(v.href, { headers: { 'User-Agent': 'facebookexternalhit/1.1' }, signal: AbortSignal.timeout(20000) }).then(r => r.ok ? r.text() : '').catch(() => '');
      const og = (html.match(/property="og:image" content="([^"]+)"/) || html.match(/og:image" content="([^"]+)"/) || [])[1];
      if (og) b.cover = await grab(og.replace(/&amp;/g, '&'), file).catch(() => null) || undefined;
      if (!b.cover) delete b.cover;
    }
    changed = changed || !!b.cover;
  }
  return changed;
}

// Walks any saved value (a post, a country) and fills every video block in it.
async function fillVideos(value) {
  const blocks = [];
  const walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.type === 'video') blocks.push(v); else Object.values(v).forEach(walk); } };
  walk(value);
  let n = 0;
  for (const b of blocks) if (await fillVideo(b).catch(() => false)) n++;
  return n;
}

module.exports = { fillVideos, fillVideo };
