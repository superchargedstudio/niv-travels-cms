// Refreshes the GetYourGuide tours stored in Tours blocks (lib/gyg.js) that are older than a week, and the Hostelworld and
// Agoda details stored in Stays blocks (lib/stays.js) older than 30 days, so published pages keep current ratings and photos. Run by `npm run publish` before the build; `node scripts/tours.js --all` refreshes
// every block. Post files are written directly: the tours are cached data, not an edit, so updatedAt is not touched.
// A block GetYourGuide doesn't answer for keeps its old tours (a warning is logged); this never stops a publish.
const fs = require('fs'), path = require('path');
const { fillTours, WEEK } = require('../lib/gyg');
const { fillStays, MONTH } = require('../lib/stays');

const ROOT = path.join(__dirname, '..');
const all = process.argv.includes('--all');

(async () => {
  let files = 0, blocks = 0, stays = 0;
  for (const dir of ['content/posts', 'content/countries'].map(d => path.join(ROOT, d)).filter(d => fs.existsSync(d))) {
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
      const file = path.join(dir, f), raw = fs.readFileSync(file, 'utf8');
      const hasT = raw.includes('"type": "gyg"'), hasS = raw.includes('"type": "stays"');
      if (!hasT && !hasS) continue;
      const d = JSON.parse(raw);
      const n = hasT ? await fillTours(d, { maxAge: all ? 0 : WEEK }) : 0;
      const m = hasS ? await fillStays(d, { maxAge: all ? 0 : MONTH }) : 0;
      if (n || m) { fs.writeFileSync(file, JSON.stringify(d, null, 2) + '\n'); files++; blocks += n; stays += m; }
    }
  }
    // Country pages' and city-tagged posts' "Things to do" (content/countries.json and content/cities.json hold every one).
  for (const [name, kind] of [['countries.json', 'destination'], ['cities.json', 'city']]) {
    const cf = path.join(ROOT, 'content', name);
    if (!fs.existsSync(cf) || !fs.readFileSync(cf, 'utf8').includes('"type": "gyg"')) continue;
    const list = JSON.parse(fs.readFileSync(cf, 'utf8')); let n = 0;
    for (const c of list) n += await fillTours(c, { maxAge: all ? 0 : WEEK, cmp: `${kind}-${c.id}` });
    if (n) { fs.writeFileSync(cf, JSON.stringify(list, null, 2) + '\n'); files++; blocks += n; }
  }
  console.log(blocks ? `Refreshed GetYourGuide tours: ${blocks} block(s)` : 'GetYourGuide tours are up to date');
  console.log(stays ? `Refreshed stays: ${stays} link(s)` : 'Stays are up to date');
  if (files) console.log(`(${files} file(s) written)`);
})().catch(e => { console.warn(`Tours not refreshed: ${e.message}`); });
