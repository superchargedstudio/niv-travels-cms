// Downloads every Webflow-hosted image used anywhere in content/ (posts, history, trash, settings, homepage,
// shared collections) into content/uploads/webflow/ and points the content at the local copies.
// Safe to run again: images already downloaded are reused.  npm run localize-images
const fs = require('fs');
const path = require('path');
const { localizeImages } = require('../lib/localize');

const ROOT = path.join(__dirname, '..', 'content');
const files = [];
const walk = d => fs.readdirSync(d, { withFileTypes: true }).forEach(e => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) { if (e.name !== 'uploads') walk(p); } else if (e.name.endsWith('.json')) files.push(p);
});
walk(ROOT);

(async () => {
  let touched = 0; const failed = new Set();
  for (const f of files) {
    const raw = fs.readFileSync(f, 'utf8');
    const r = await localizeImages(JSON.parse(raw));
    r.failed.forEach(x => failed.add(x));
    if (!r.changed) continue;
    const out = JSON.stringify(r.value, null, 2) + (raw.endsWith('\n') ? '\n' : '');
    if (out !== raw) { fs.writeFileSync(f, out); touched++; console.log(`  ${path.relative(ROOT, f)}`); }
  }
  const dir = path.join(ROOT, 'uploads', 'webflow');
  const n = fs.existsSync(dir) ? fs.readdirSync(dir).length : 0;
  console.log(`\nUpdated ${touched} files. ${n} Webflow images are now saved in content/uploads/webflow/.`);
  if (failed.size) { console.log(`\nCould not download ${failed.size} (links left as they were):`); failed.forEach(x => console.log('  ' + x)); process.exitCode = 1; }
})();
