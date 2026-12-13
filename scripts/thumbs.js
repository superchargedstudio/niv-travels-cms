// Writes 800px JPEG copies of every published post's card photo (see lib/thumbs.js). Uses macOS `sips`;
// elsewhere it does nothing and pages fall back to the full-size photos.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { thumbName, isLocalUpload, UPLOADS } = require('../lib/thumbs');
if (process.platform !== 'darwin') { console.log('Thumbnails skipped (needs macOS).'); process.exit(0); }
const dir = path.join(__dirname, '..', 'content', 'posts');
const out = path.join(UPLOADS, 'thumbs');
fs.mkdirSync(out, { recursive: true });
let made = 0;
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  for (const src of [p.cardImage, p.hero && p.hero.src]) {
    if (!isLocalUpload(src)) continue;
    const from = path.join(UPLOADS, decodeURIComponent(src).replace(/^\/uploads\//, ''));
    const to = path.join(out, thumbName(src));
    if (!fs.existsSync(from) || fs.existsSync(to)) continue;
    execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '72', '-Z', '800', from, '--out', to], { stdio: 'ignore' });
    made++;
  }
}
console.log(`Thumbnails: ${made} new, ${fs.readdirSync(out).length} in content/uploads/thumbs/.`);
