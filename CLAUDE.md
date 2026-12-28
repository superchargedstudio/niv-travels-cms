# Niv Travels CMS: rules for every change

Plain Node.js. The one dependency is Anthropic's SDK (`@anthropic-ai/sdk`), loaded only by the editor's
Generate buttons (`lib/generate.js`, local only: they need `ant auth login` or `ANTHROPIC_API_KEY`). The site and build use none. Posts are edited on the laptop (`node server.js`: editor at /admin plus a local preview of
the site). The live site is static files: `scripts/build.js` renders every public page with the same template
functions into `dist/`, and Cloudflare serves them (`wrangler.jsonc`). `npm run publish` checks, builds, commits and pushes.
See README.md for how the pieces fit together.

## Keep the local server and the static build in step
- Every public page and header exists in both: `server.js` (local) and `scripts/build.js` (live).
  A new public route or header goes in both, or the live site will not have it.
- Pages must render from content alone, with no request data (no cookies, query strings or per-visitor output):
  the live site is pre-built files.
- Redirects are one short, hand-kept list in `lib/redirects.js` (the owner approved it on 2026-12-28): old and
  commonly guessed addresses only. build.js writes it to `dist/_redirects` and `server.js` reads the same list, so
  add new ones there and nowhere else. A real page always wins over a redirect. Never redirect unknown URLs to the
  homepage, and leave bot guesses as 404s. Headers come from `dist/_headers`, written by build.js.
- Never ship the editor: build.js copies only `public/*.css` and `public/*.js`, never `public/admin/`.

## SEO rules (do not break these)

Run `npm run check:seo` after any change to templates (`lib/render.js`, `lib/home.js`), the schema, `lib/seo.js`,
`server.js` or `scripts/build.js`. It must finish with **0 errors** (`npm run build` and `npm run publish` refuse to
continue otherwise). Warnings are content to tidy in the editor.

### 1. Server-rendered content only
- Every word, link and image that matters for search is in the HTML the server sends: post text, headings,
  cards, homepage sections, tools, JSON-LD and all meta tags.
- Browser scripts (`public/*.js`) only animate or enhance markup that is already there. Never build content with
  `innerHTML`, never fetch content client-side, and never leave an empty container for a script to fill.
- Every link in `content/home.json` (boarding gates, Vietnam guides, city lists, the Airbnb hack) points to a published
  post. Never leave `#`: ask the owner where it should go.
- New homepage content goes in the template (`lib/home.js`) with its data in the CMS or `content/home.json`.
- The one exception is search: `public/site.js` reads `/search.json` (built from published posts and every country page by
  `searchIndex()` in `lib/render.js`; country entries carry `k: 'd'`, show as "Destination", and come first when their name is typed) to show results. `/search` is noindex and stays out of the sitemap.
- The second exception is the Flights card's From and To boxes: `public/site.js` asks Skyscanner's place search from the browser as
  the visitor types. Suggestions only: the card is complete in the HTML without them, and a short built-in city list
  stands in if Skyscanner doesn't answer.

### 2. One canonical domain and Webflow's exact URLs
- The canonical origin is `https://www.niv.travel` (`SITE_URL` in `lib/seo.js`, overridable by the `SITE_URL`
  env var for staging). Every canonical, `og:url`, sitemap `<loc>` and JSON-LD URL is built with `seo.absUrl()`
  from it, never from the request host.
- No trailing slashes. Live: Cloudflare serves `posts/<slug>.html` at `/posts/<slug>` and redirects
  `/posts/<slug>/` there. Pages are always written as `<path>.html`, never `<path>/index.html` (that would add a
  trailing slash). `niv.travel` → `https://www.niv.travel` is a Cloudflare redirect rule. Locally, `server.js`
  imitates all of this in `canonicalRedirect()`.
- URLs match Webflow exactly. Paths live in `seo.PATHS`: `/` (home), `/latest-posts` (all posts),
  `/posts/<slug>` (each post), `/about`, `/affiliates` (travel resources, replaces affiliate.niv.travel;
  no redirect from `/plan-your-trip`) and `/search`. Standalone pages are rendered by `lib/pages.js` from
  `content/about.json` and `content/affiliates.json`, and listed in `seo.PAGES` (which feeds the sitemap).
- `/linkinbio` (`renderLinkInBio`, `content/linkinbio.json`) is the page for social bios: public (indexable, in the sitemap via `seo.PAGES`),
  not linked from the site. It shows the newest post, then 5 favourites (the `featured` slugs that are published,
  topped up with recent posts). Its booking links come from `content/affiliates.json` by tool name.
  It is built for in-app browsers (Instagram, TikTok): its post photos use the 800px copies in
  `content/uploads/thumbs/` (`lib/thumbs.js`; `npm run publish` makes them on a Mac with `scripts/thumbs.js`).
- `/design-system` (`lib/design.js`, `public/design.css`) is an internal reference page: `noindex, nofollow` (meta via
  `page.private`, plus an `X-Robots-Tag` header in server.js and `_headers`), not in the sitemap, never linked. It renders
  the real components with the live CSS and reads colours from the stylesheets' `:root`. When you add a block type,
  a colour or a style rule, add it there too.
- The Card Highlight block (`highlight`: pro tips, hotel and tour highlights) renders with Webflow's `linkhighlight` markup and
  classes, so new cards and the imported HTML-embed boxes share one style in `post.css`. Its title and subtitle are styled text
  (`p.lh__t`, `p.lh__s`), not headings: a card is a side note inside a section. Subtitle and button are optional; a link with
  no label says "Book this spot". It replaced the Tip note (`tip`) block; Price tier (`tier`) was removed (unused). Its text keeps paragraphs (a blank
  line between them; Enter in the editor adds a line break), and a paragraph that is only a link renders as a Link UI line. All the
  Webflow `linkhighlight` HTML embeds were converted to Card Highlight blocks (2026-12-21): h3 → title, a single h4 → subtitle (several →
  bold lines), the first `rich-text-button` → button.
- Link UI (`link` block: `text`, `url`; `linkLine()` in `lib/render.js`) is a line that is only a link, drawn with the site's
  `.link-arrow` (League Gothic, clay, ↗) as `p.post-link`; external ones carry `rel="sponsored noopener"`. Every body paragraph that
  was only one link (emoji in front and → after dropped) was converted to it (2026-12-21).
- Recommended post (`recommended` block: `post` slug, optional `kicker` ("Recommended read") and `button` ("Read the guide");
  `recommendedCard()` in `lib/render.js`, styles in `post.css` under "Recommended post") is a deep green card: handwritten kicker,
  the picked post's title, its meta description in full (`seo.description`, else `intro`), a clay button, and its header photo on the
  right (on top on phones), with the Card Highlight's shadow. Filled from the post at render time (`renderBlocks(..., { ctx })`), so it
  never goes stale; a missing or unpublished post shows nothing. The whole card is one internal link. The editor picks the post from a
  list and previews the card (`/api/posts` summaries carry `desc` for it). All 17 Webflow "Recommended Blog Post" embeds were
  converted, keeping their button words (2026-12-21). So were the 12 Card Highlights that recommended one of our own posts ("Recommended
  Blog", "Featured Blog"); the two that point to other sites stay Card Highlights. So were the 6 Link UI lines to our own posts, and the 7 photos
  sitting right above a card that linked to the same post were deleted (the card shows that post's photo).
- Every page loads GetYourGuide's widget script (with partner ID S2DTQS4) as the last tag in `<head>`, via
  `head()` in `lib/render.js`. Never add it again inside a post or template. Do not change a path: redirects are not automatic, so the old address would 404.
- A post's slug is its Webflow slug (checked against Webflow by `legacy.webflowId`). Renaming one breaks its old
  address unless you add it to `lib/redirects.js` (nothing is automatic). `legacy.oldUrls` is kept for reference only.
- A post tagged with more than 3 countries shows "Worldwide" instead (`countryLabel()` in `lib/render.js`). Use it
  wherever country tags are shown.
- Posts have Countries and Cities (the `cities` collection; a city can belong to several countries, e.g. Belfast).
  The location tag on cards, posts, the homepage, search and link-in-bio always comes from `locationLabel()` in
  `lib/render.js`: the post's Location tag field (stored as `city`) if filled, else 1 city → the city, else 1 country →
  the country, else Worldwide (several places, or none set). The editor mirrors this rule (`autoLocation()` in admin.js) and shows it as a tooltip.
- A country page's route is built from its posts' Cities (cities that belong to that country), not the location tag.
- Country pages end with two full-width sections, after "Posts about {Country}" (or the Field notes when that's not shown) and before
  "Next stop": "Things to do" (sand band, "Experience {Country}", the Tours block's own cards: 6 in a row on wide screens (4:5 photos), 3 + 3 on
  medium (4:3), the Tours sideways scroll on phones; 3 to 5 tours show one row of 3, fewer hide it; "All {Country} tours" link) and "Ready for boarding" (clay band, "Fly to {Country}", the full-width boarding pass, with the Trip menu shown even for a country). Data: `plan.tours` (a `gyg` block,
  default search = the country name, tracked as `cmp=destination-<id>`) and `plan.flights` (a `flights` block: `to`, `code`), set in
  the editor's "Plan your trip" panel; switching one off removes it. `planSections()` in `lib/render.js`, styles in `post.css`.
  Every post shows the same two sections after the FAQs (before "Recommended for you") for the place in its Location tag
  (`planPlace()`: a city from `content/cities.json` by name, else a country; Worldwide, or a tag matching neither, shows none), unless
  its "Plan your trip" switch is off (`planTrip: false`; on by default). Cities carry the same `plan`, edited from the Cities page (Plan
  button on each row): tours fetched 12 deep, tracked as `cmp=city-<id>`; flight code found from To on Save (`lib/flights.js`). Places
  with no airport fly to the nearest (Ubud, Nusa Penida → Bali DPS; Hoi An → Da Nang DAD). Tours already in the post's body go to the
  back, so the section shows others; after FAQs Things to do is paper (`.dx-do--paper`), not sand.
  `npm run tours` refreshes `content/countries.json` too. Georgia searches "Tbilisi" (plain "Georgia" returns the US state); Scotland
  flies to Edinburgh (EDI). The Field notes list marks the section being read (`site.js`), like a post's contents list.
- Country page title: `Explore {Country}: Travel Guides, Facts, & Tips {build year}` ("the" before United Kingdom etc.).
  Meta description: `{Subheading}. {n} travel posts featuring {Country}, including {top 3 cities}.`, dropping cities until it fits 158 characters.
- `/destinations` (`renderDestinations` in `lib/pages.js`) shows every country with published posts as a postcard: up to 3
  stories (starred top picks first, topped up with the newest) and an Explore button. It and every country page
  (`/destinations/<id>`, all but Worldwide) are built and in the sitemap; `destinationPages()` lists them for both.
  The navbar links Destinations after All posts.
- Photo pairs (`imagePair` block, rendered as `.fig-pair`) are not in the editor's insert menu: moving a photo onto the
  photo next to it pairs them (upper one left), ↑/↓/✕ on a photo in a pair takes it out, ⇄ swaps sides, and dropping
  or pasting exactly two photos makes a pair. Each photo keeps its own link. The editor body has its own undo/redo
  (⌘Z / ⌘⇧Z, snapshots in `remember()`): call `remember()` before any new block change. Clicked photos can be
  copied, cut, pasted and deleted (`cms.clip` in localStorage, so it works across posts).
- Sign-off: the words live in the post's `signoff` field; a `{ type: 'signoff' }` body block (no fields) marks where it sits, so FAQs or
  content lists can come after it. The editor always shows it as a block in the body (↑/↓, no ✕; empty it to hide it) and leaves it out
  of the + menu. No block in the body: it sits at the end, as before.
- Numbered headings: any heading can be numbered (`numbered: true`, # on the editor toolbar). `numberHeadings()` in `lib/render.js`
  (mirrored by `numberDishes()` in admin.js) counts 01, 02… among numbered headings of the same level; a plain heading of that level or
  higher restarts the count, and any heading restarts the levels below it. The number is real text in the heading (`.hn__n`), the same
  size as the words, and is part of the id (`1-peru`), so sections keep the addresses they had when the number was typed into the text.
  Numbered H2s show it in the contents list. The old Numbered item block (`dish`) is out of the insert menu; existing posts were converted.
  Content List UI (`tours`, once "Bookable links") has a Numbered switch (`numbered: true`): the old numbered-item look: a big clay 01, 02… in the left column,
  in place of the handwritten "best for", which moves under the name.
- Videos (`video` block, `videoCard()` in `lib/render.js`): YouTube, Instagram and Vimeo links render as a cover in a photo
  frame with a clay play button. The card is a real link; `public/post.js` swaps in the youtube-nocookie player on click
  (Instagram has no player: it opens the reel). Shorts and reels are tall (9:16); two tall ones in a row sit side by side.
  Covers are saved to `content/uploads/video/` and YouTube titles filled on every save (`lib/videos.js`); never hot-link them.
  Don't paste YouTube or Instagram iframes into HTML embeds: paste the link on an empty line and it becomes a Video block.
- Flights (`flights` block: `to`, `code`, optional `heading`; `flightsCard()` in `lib/render.js`, styles in `post.css`, behaviour in
  `site.js`) is a "how much would it cost?" card for Skyscanner, drawn as a boarding pass (dark header band, big airport codes with the city
  under each, a flight path, a barcode, and a tear line with real half-circle cuts made by CSS masks; on phones the stub sits under a
  horizontal tear line whose rows have fixed heights so the cuts land on it), for readers not ready to book: no dates, just From and To (both editable,
  with Skyscanner's suggestions), a trip length (One week preset) in a month (Next month preset), and Peek at prices. It replaced Skyscanner's widgets (all converted). `code` is Skyscanner's place id:
  an airport (TIA), a city (LOND) or a country (ES). The editor sets it when a place is picked from its suggestions; a name saved
  without one gets it on Save (`lib/flights.js`, cities and airports only). A block with no code doesn't show. The visitor's airport
  and local Skyscanner site come from their time zone. The button opens, through our partner link (skyscanner.pxf.io/c/4650230/…),
  Skyscanner's month of prices with a sample trip selected (first Friday or Saturday of the month), or for a country its page
  listing every city's cheapest fare that month, as a return trip (the trip menu hides). Month options are names only, put in
  order by site.js (This month, Next month, then names), so built pages never go stale. Skyscanner widget code pasted on an empty line becomes a Flights block.
- Tours (`gyg` block: `src`, `count`, optional `heading`; `gygCard()` in `lib/render.js`, styles in `post.css`, the phone's ← → in `site.js`)
  shows GetYourGuide tours in our own style: photo, title, description (full cards only), rating with its count (on vertical cards, i.e. rows of 3, phones and country pages, 1,000+ shortens to one decimal: 7,950 → (7.9K);
  horizontal full cards keep the full number), duration, and a Book
  button; no prices (they would go stale). `src` is what the editor pasted: a GetYourGuide link (city, tour or several tours, search),
  widget code, or words to search. The tours are fetched on Save (`lib/gyg.js`, from the page GetYourGuide's own widget loads; it has no
  CORS, so browsers can't read it) and stored in the block (`tours`, `more`, `key`, `fetchedAt`), so pages are complete HTML and visitors
  never call GetYourGuide. `npm run tours` (run by publish before the build) refreshes blocks older than a week, writing the post files
  without touching their dates; a failed fetch keeps the old tours. Layout by count: 1–2 are full cards,
  stacked (a clay line down the left edge; wherever the photo sits on top, the clay line runs between photo and words instead); 3+ on a desktop are compact vertical cards in rows of 3 with the leftover row on top (3: one row, 4: 2/2, 5: 2/3, 7: 2/2/3) and a "Book ↗" link in place of the button; 3+ on a phone scroll
  sideways with ← → under the row. With 3 or more, cards sit 16px apart. Under 761px wide the phone layout applies. City and search results leave out transport (`isTransport()` in `lib/gyg.js`: anything at an airport, private/shared/one-way
  transfers, "Transfer from X to Y", shuttles, colectivos, train/ferry/bus tickets, "A to/from B" boats, eSIMs), fetching a few extra so the count holds; activities that include a pickup
  ("… with return transfer") stay, and hand-picked tours are never filtered. Links carry partner ID S2DTQS4 and the widget's `cmp`
  (else the post's slug). Tour photos load from GetYourGuide's CDN (`/146.jpg`, 709 × 532). All 116 GetYourGuide widget embeds were
  converted (widgets of 7 became 6); GetYourGuide widget code pasted on an empty line becomes a Tours block. The 6 Webflow highlight boxes for one GetYourGuide tour became one-tour Tours blocks (their label, e.g. "Recommended Tour", is the heading).
- Stays (`stays` block: `items` of `url`, `note`, `name`, `score`, `text`, `button`, `photo`, `alt`; `staysBlock()` in
  `lib/render.js`, styles in `post.css` under "Stays") shows hostels and hotels in our own style, with no title of its own (the heading
  above introduces it): one stay as the Tours full card (off-white, clay line, photo left, note,
  a 28px clay rating box, name, the whole description, a button: `button`, else "Book Now"), or two or more as rows between hairlines (Content list type
  and round arrow; each row's photo runs the row's full height). An optional link to more stays (`more`: `url`, `label`, `note`, `text`, `photo`, `alt`; e.g. a Booking.com search for
  the city), off until switched on in the editor. With two or more stays it is a "Not your style?" last row with a general photo of the
  city (a clay + tile without one); on a single card it is a clay "More stays" link at the top right above the card, and the card's
  handwritten note moves out to the left of it as the kicker (the Tours block's header). Its words say "More stays" and its note "Not your style?" unless typed. When
  converting old hotel lists, switch it on only if the old list had a "see more" link. Hostelworld and Agoda links are read on Save (`lib/stays.js`, into `item.auto`: name, rating, photo, description,
  city); words typed in the editor always win. Other sites (Booking.com, Expedia, Airbnb) can't be read: the editor types the details
  and uploads a photo. Photos are downloaded to `content/uploads/stays/`. `npm run tours` (run by publish) refreshes `auto` older than 30
  days. Hostelworld links always go through our Partnerize camref. No prices (they would go stale).
- Travelpayouts partner links (`lib/travelpayouts.js`, on every editor save, before Stays are filled): a plain agoda.com or booking.com
  link anywhere in a post (text, Stays, Card Highlight, embeds) becomes our short partner link (agoda.tpk.lv/…, booking.tpk.lv/…) through
  Travelpayouts' partner links API, with the post's slug as `sub_id`. Links that already carry a partner ID (`cid=`/`aid=`) and short
  links are left alone. Needs TRAVELPAYOUTS_TOKEN, TRAVELPAYOUTS_TRS and TRAVELPAYOUTS_MARKER in `.env` (git-ignored; never commit
  the token). Without them, or if the API fails, links stay as typed and the save goes on.
- FAQs (`faqs`: `q`, `a`; optional `faqHeading`; `faqSection()` in `lib/render.js`, styles in `post.css` under "FAQs") are the post's own
  section after the article and author bio, before "Recommended for you": a sand band with a sticky heading on the left (handwritten
  "Before you ask", then "{Location tag}, answered", or "Your questions, answered" for Worldwide, unless `faqHeading` is typed) and
  numbered questions on the right (01, 02… the same size as the question; question and answer start at the same left edge; the first
  is open). It sits outside the body, so it is never in the contents list. Its questions also go out as `FAQPage` JSON-LD (`faqLd()` in
  `lib/seo.js`), from the same text. The editor shows it as a FAQs box under the body. The old `faq` body block still renders but is out
  of the + menu; all 20 posts with FAQs were moved to the field (their "Frequently Asked Questions…" H2 removed, dates untouched).
- Editor shortcuts: ⌘⌥2…⌘⌥6 make a line H2…H6, ⌘⌥0 body text (`e.code`, since Option changes `e.key` on a Mac).
- Editor + menu: also opens by typing "/" on an empty line (letters after it filter; arrows, Enter, Esc). Text boxes inside
  blocks (`richEdit`) paste with links, bold and italic kept (`pasteRich`); single-line boxes paste plain text.
- In the editor, cities and countries can be created from any picker ("+ New city…" / "+ New country…", `createItem()`),
  and a country's cities are linked, unlinked and created from its Cities panel. City IDs are hidden: set once from the name.

### 3. Every `<head>` comes from `seo.headTags()`
- Templates describe the page (`title`, `description`, `canonical`, `image`, `type`, `noindex`, `ld`...) and call
  `head(page, settings)` in `lib/render.js`. Never hand-write `<title>`, meta, Open Graph, Twitter or JSON-LD tags.
- Post fields and their fallbacks (these mirror Webflow's post template):

  | Output | Field | Fallback |
  | --- | --- | --- |
  | `<title>` | `title` (the SEO title, required as in Webflow) | `header`, then `name`. Used as is: posts get no `" \| Niv Travels"` (other pages still do) |
  | meta description | `seo.description` | `intro` |
  | canonical | `seo.canonical` (optional override) | `https://www.niv.travel/posts/<slug>` |
  | `og:title` / `og:description` | `seo.ogTitle` / `seo.ogDescription` | the full title / the meta description |
  | `og:image`, `twitter:image` | `seo.ogImage` (1200 × 630 best) | `hero.src`, then `settings.seo.defaultImage` |
  | `twitter:card` | always `summary_large_image` | |
  | robots | `seo.noindex` | `index, follow` |

- Home and `/latest-posts` take their title, description and share image from `settings.json` → `seo`
  (copied from Webflow's page settings).
- New SEO fields go in the `seo` object in `lib/schema.js`, stay optional, and get a fallback in `lib/seo.js`.
  The editor shows them automatically in the SEO panel.

### 4. noindex, sitemap.xml, robots.txt
- `seo.noindex` mirrors Webflow's "Sitemap indexing" toggle: it outputs `<meta name="robots" content="noindex, follow">`
  **and** drops the post from `/sitemap.xml`. Both come from `seo.isIndexable()`. Never check noindex anywhere else.
- Drafts, `?preview` pages and `/api/preview` are always `noindex` (meta tag plus an `X-Robots-Tag` header).
  `/admin` and `/api` send `X-Robots-Tag: noindex`.
- `/sitemap.xml` is built (on every request locally, on every build live) from published, indexable posts (`lastmod` = `updatedAt`), plus `/`
  and `/latest-posts`. A post whose canonical points elsewhere is left out. Never list drafts, `/admin` or `/api`.
  When a new public page type is added, add it to `seo.sitemapXml()`.
- `/posts/rss.xml` (Webflow's feed address, `seo.rssXml()`) lists every published post like Webflow's feed did: full
  SEO title, link, guid, description, publish date, header image as `media:content` / `media:thumbnail`. Every page links
  to it and to the icons in `public/root/` (served from the site root: `favicon.ico` 16/32/48, `icon.svg`,
  `apple-touch-icon.png` 180, `icon-192/512.png`, maskable `icon-mask.png`, `manifest.webmanifest`). The icon is "NIV" in
  League Gothic, paper on clay orange with a deep green bar, letters as outlines so it needs no font. These head links come from `seo.headTags()` like everything else.
- `/robots.txt` allows everything except `/admin`, `/api` and `?preview` URLs, and points to the sitemap.
- Staging switch: `seo.blockIndexing: true` in `content/settings.json` (or `BLOCK_INDEXING=1`) makes every page
  `noindex, nofollow` and adds an `X-Robots-Tag` header for every URL in `_headers`. robots.txt still allows crawling,
  so search engines can read the noindex. It was on while the site lived on workers.dev. The site went live on www.niv.travel on 2026-12-13, so it is
  **off** and must stay off (turning it on would drop the live site out of Google). workers.dev and preview URLs are
  turned off in `wrangler.jsonc`, so there is no second copy to index.
- `seo.googleSiteVerification` (Search Console meta tag) and `seo.googleAnalyticsId` (GA4) also live in `settings.json`.
  The GA tag is on every page but only loads on the canonical host, so staging and local previews are never counted.

### Dates
- `publishedAt` (datePublished, `article:published_time`) is set once and never reset, not even by unpublishing and
  republishing. Imported posts use Webflow's "Created On", which is also the order Webflow sorted posts by.
- `updatedAt` (dateModified) changes only when a save actually changes the post (`savePost` in `lib/store.js`).
  Never bulk-rewrite either date in a script.

### 5. Structured data (JSON-LD)
- Home: `WebSite` + `Person` (Niv Travels is a personal blog, so the publisher is the Person `#person`).
- Every post: `BlogPosting` (headline, description, image, datePublished, dateModified, author, publisher,
  canonical URL) + `BreadcrumbList` (Home › All posts › post). Posts with FAQs add `FAQPage`. `/latest-posts`: `BreadcrumbList`.
- Build JSON-LD only with the helpers in `lib/seo.js`, from the same values as the meta tags, so they never disagree.

### 6. Headings and media
- Exactly one `<h1>` per page, and it is the first heading. Posts: the Header field. Home: the hero line
  ("Inspiring you to travel a bit more than last year."). `/latest-posts`: "Fresh off the road".
- Going down the page a heading never skips a level (h2 → h4). Body headings are h2 to h6 (an H1 pasted into the
  body becomes an H2). Blocks with their own titles (content lists) take the level
  below the heading above them; keep using `headingAbove()` / `numberItems()` for that.
- Labels that are not section titles (footer column names, kicker lines, card meta) are not headings: use
  `<p class="label">` or `<span class="kick">`.
- Card titles take the level their list needs (`card(p, ctx, i, 'h2')` under an h1, `h3` under an h2).
- Every `<img>` has an `alt` attribute: the editor's alt text, or `alt=""` for decorative images. Alt text stays
  optional in the editor (a Webflow rule). The first big image on a page (post hero, home hero) gets
  `fetchpriority="high"` and is never lazy. Every other image gets `loading="lazy"`.

## Links
- Every link to another site opens in a new tab. `externalLinks()` in `lib/render.js` adds `target="_blank"` and
  `rel="noopener"` to the finished HTML of every page, so it also covers post text and pasted embeds. Every page
  template must return its HTML through it. Links to niv.travel itself stay in the same tab.
- Affiliate links also carry `rel="sponsored"`.

## Footer
- The big "NIV TRAVELS" in the footer is one link per letter (`footer()` in `lib/render.js`, styles in `styles.css`, behaviour in `site.js`).
  Hovering a letter shows a photo of a country or city that starts with it; on touch screens
  the first tap shows it and a second tap on the same letter opens the link. Data: `footerLetters` in `content/settings.json` (`letter`, `name`,
  `url`, `img`, `focus` = object-position), photos about 1000px in `content/uploads/footer/`. Links go to the place's own post, else its country page.
  R is Ribeira (a district of Porto) until there is a photo for a city or country starting with R.

## Content rules carried over from Webflow
- Images live in `content/uploads/` and are published with the site. Never link to Webflow's image hosts
  (`*.website-files.com`, `*.webflow.com`): they stop working when the site leaves Webflow. Every save runs
  `lib/localize.js`, which downloads such links into `content/uploads/webflow/` and swaps them for the local path.
  Imports must do the same; run `npm run localize-images` after any bulk import.
- A field is required in the CMS only if it is required in Webflow. Everything else is optional, and the page leaves
  it out when it is empty.
- `name` is internal. `title` is the SEO title. `header` is the H1. The slug auto-fills from the name and can be
  overridden.

## Not built yet (Webflow pages the CMS does not serve)
`/category/<slug>`, `/tags/<slug>`,
`/newsletter` and `/recommended-blogs`. All 66 Webflow posts and all 22 Destinations are migrated (Destinations live in
the Countries collection: subheading, image, content blocks and top posts), and `/destinations` plus every country page are built.
Before switching the domain to this CMS, each of these needs a page here. Otherwise it returns 404. When one is built, add it to `seo.PATHS` and `seo.sitemapXml()`.
