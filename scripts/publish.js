// Publishes the site: checks it, builds it once to be sure it builds, then commits everything and pushes to
// GitHub. Cloudflare Pages sees the push and rebuilds the live site in a minute or two.
//   npm run publish                  (commit message: "Publish <date>")
//   npm run publish -- "New Lima post"   (your own message)
const { execFileSync } = require('child_process');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { cwd: ROOT, stdio: 'inherit', ...opts });
const out = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8' }).trim();

try {
  run('node', ['scripts/thumbs.js']);
  run('node', ['scripts/tours.js']);
  console.log('1/3 Checking SEO rules...');
  run('node', ['scripts/seo-check.js']);
  console.log('2/3 Building the site...');
  run('node', ['scripts/build.js']);
} catch {
  console.error('\nNot published: fix the errors above first. Nothing was committed or pushed.');
  process.exit(1);
}

console.log('3/3 Saving to GitHub...');
run('git', ['add', '-A']);
const changed = out('git', ['status', '--porcelain']);
if (changed) {
  const message = process.argv.slice(2).join(' ').trim() || `Publish ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;
  run('git', ['commit', '-q', '-m', message]);
}
const ahead = +out('git', ['rev-list', '--count', '@{u}..HEAD']).trim() || 0;
if (!changed && !ahead) { console.log('Nothing new to publish.'); process.exit(0); }
run('git', ['push', '-q']);
console.log(`Published. The site updates once Cloudflare finishes building (usually a minute or two).`);
