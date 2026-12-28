// Old and commonly guessed addresses that 301 to a real page. The one list for both the live site
// (scripts/build.js writes it to dist/_redirects) and the local server (server.js).
// Real pages always win: an address here only redirects while nothing is published at it.
// Leave bot guesses (/kontakt, /impressum, random IDs) out, and never send unknown URLs to the homepage.
// No trailing slashes here; both versions of each address are handled.
const REDIRECTS = {
  // Webflow's tag and category pages
  '/tags/georgia': '/destinations/georgia',
  '/tags/ireland': '/destinations/ireland',
  '/tags/mexico': '/destinations/mexico',
  '/tags/morocco': '/destinations/morocco',
  '/tags/vietnam': '/destinations/vietnam',
  '/category/destinations': '/destinations',
  // posts: old addresses, or missing /posts/
  '/morocco-digital-nomads': '/posts/morocco-digital-nomads',
  '/uzbekistan-itinerary-travel-guide': '/posts/uzbekistan-itinerary-travel-guide',
  '/posts/explore-morocco': '/destinations/morocco',
  '/posts': '/latest-posts',
  // standalone pages
  '/mediakit': '/media-kit',
  '/about-us': '/about',
  '/team-members/niv': '/about',
  '/contact': '/media-kit#contact',
  '/contact-us': '/media-kit#contact',
  // RSS feed
  '/rss': '/posts/rss.xml',
  '/rss.xml': '/posts/rss.xml',
  '/feed.rss': '/posts/rss.xml'
};

// Cloudflare's _redirects file. hasPage(path) says whether the build made something at that address.
function redirectsFile(hasPage) {
  const lines = [], skipped = [];
  for (const [from, to] of Object.entries(REDIRECTS)) {
    if (hasPage(from)) { skipped.push(`${from} (a real page is there now)`); continue; }
    if (!hasPage(to.split('#')[0])) { skipped.push(`${from} (its target ${to} does not exist)`); continue; }
    lines.push(`${from} ${to} 301`, `${from}/ ${to} 301`);
  }
  return { text: lines.join('\n') + '\n', count: lines.length / 2, skipped };
}

module.exports = { REDIRECTS, redirectsFile };
