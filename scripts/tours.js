// Refreshes the GetYourGuide tours stored in Tours blocks (lib/gyg.js) that are older than a week, so published pages
// keep current tours, ratings and photos. Run by `npm run publish` before the build; `node scripts/tours.js --all` refreshes
// every block. Post files are written directly: the tours are cached data, not an edit, so updatedAt is not touched.
// A block GetYourGuide doesn't answer for keeps its old tours (a warning is logged); this never stops a publish.
const fs = require('fs'), path = require('path');
const { fillTours, WEEK } = require('../lib/gyg');

const ROOT = path.join(__dirname, '..');
const maxAge = process.argv.includes('--all') ? 0 : WEEK;

(async () => {
  let files = 0, blocks = 0;
  for (const dir of ['content/posts', 'content/countries'].map(d => path.join(ROOT, d)).filter(d => fs.existsSync(d))) {
    for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
      const file = path.join(dir, f), raw = fs.readFileSync(file, 'utf8');
      if (!raw.includes('"type": "gyg"')) continue;
      const d = JSON.parse(raw);
      const n = await fillTours(d, { maxAge });
      if (n) { fs.writeFileSync(file, JSON.stringify(d, null, 2) + '\n'); files++; blocks += n; }
    }
  }
  console.log(blocks ? `Refreshed GetYourGuide tours: ${blocks} block(s) in ${files} file(s)` : 'GetYourGuide tours are up to date');
})().catch(e => { console.warn(`Tours not refreshed: ${e.message}`); });
