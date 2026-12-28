# Niv Travels CMS

A custom CMS for niv.travel blog posts. Plain Node.js with no dependencies. You edit on your laptop; the live site is static files.

```
node server.js
```

Then open:

- `http://localhost:4400/admin` for the editor
- `http://localhost:4400/admin#/analytics` for visitor numbers from Google Analytics (`lib/analytics.js`; needs the key at `~/.config/niv-travels-analytics/key.json`)
- `http://localhost:4400/` for the site: the homepage, `/latest-posts` (all posts) and `/posts/<slug>` (each post), the same URLs as Webflow
- `/sitemap.xml` and `/robots.txt`, built from the published posts

Run `npm run check:seo` after changing templates or the schema. **SEO rules live in [CLAUDE.md](CLAUDE.md).**

The editor runs on your laptop only. Set `ADMIN_PASSWORD=...` to put it behind a login anyway. Set `PORT` and `HOST` to change where it listens; by default it listens on 127.0.0.1:4400. `SITE_URL` (default `https://www.niv.travel`) is the canonical address used in every canonical tag, the sitemap and JSON-LD.

## Publishing (static site on Cloudflare Pages)

The editor only runs on this laptop. The live site is plain HTML files, built from the same templates and
served free by Cloudflare.

1. Edit and save posts at `http://localhost:4400/admin`, and preview them at `http://localhost:4400`.
2. Publish everything with:
   ```
   npm run publish
   ```
   It checks the SEO rules, builds the site to be sure it builds, commits and pushes to GitHub. Cloudflare sees the
   push and rebuilds the site in a minute or two. Nothing is pushed if the check finds an error.

`npm run build` writes the site to `dist/` (not in Git): every published post as `posts/<slug>.html`, `index.html`,
`latest-posts.html`, `404.html`, `sitemap.xml`, `robots.txt`, `_redirects` (the 301s listed in
`lib/redirects.js`) and `_headers`. Drafts are never built.

### Cloudflare settings (Workers, static assets)

Compute → Workers & Pages → Create → Import a repository → this repository. `wrangler.jsonc` tells Cloudflare to
upload `dist/` as static files (the Worker's name in the dashboard must match `name` in it).

| Setting | Value |
| --- | --- |
| Project name | `niv-travels` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Path | `/` |
| Build variables (preview) | `SITE_URL` = `https://niv-travels.supercharged.workers.dev`, `BLOCK_INDEXING` = `1` |

The preview lives at https://niv-travels.supercharged.workers.dev (no custom domain: niv.travel's DNS is
not on Cloudflare yet). For the live site later: move niv.travel's DNS to Cloudflare, remove `BLOCK_INDEXING`, set `SITE_URL` to
`https://www.niv.travel` (or leave it out), add `www.niv.travel` as a custom domain, and redirect `niv.travel` to
`https://www.niv.travel` with a Cloudflare redirect rule. Cloudflare already redirects trailing slashes and http.

`BLOCK_INDEXING=1` keeps staging out of search engines (robots.txt blocks everything, every page and file is
noindex). Never set it on the live site.

## How it fits together

```
lib/schema.js    The content model: post fields, block types, shared collections, validation
lib/store.js     Reads and writes content/ (swap for a database later, same functions)
lib/render.js    Post data -> finished page (the post-4 design), and /latest-posts
lib/home.js      The homepage (the home-4 design), rendered on the server; data in content/home.json
lib/redirects.js Old addresses that 301 to a real page (live site and local server)
lib/seo.js       Every <head> tag, canonical URLs, JSON-LD, sitemap.xml, robots.txt
server.js        Routes, canonical-domain and trailing-slash redirects, old-URL redirects
scripts/         seo-check.js (SEO rules), build.js (static site to dist/), publish.js (check, build, commit, push)
public/          Site CSS/JS (post.css is the post-4 design) and the admin app
content/         The data itself, one JSON file per post
```

The admin builds its forms from `/api/schema`. To add a field or a new block type, add it to `lib/schema.js` and handle it in `lib/render.js`. The editor picks it up without any changes.

## Content model

The post fields mirror the Webflow "Posts" collection. **A field is required here only if it is required in Webflow.** Everything else is optional, and the page leaves it out when it is empty.

| Webflow field | CMS field | Required | Notes |
| --- | --- | --- | --- |
| Name | `name` | yes | Internal name, not shown on the site |
| Slug | `slug` | yes | URL is `/posts/<slug>`. Fills in from the name on new posts until you edit it, like Webflow. Renaming a saved post breaks the old URL unless you add it to `lib/redirects.js` |
| Title | `title` | yes | The SEO title (`<title>`, share title) |
| Intro Text | `intro` | yes | The handwritten intro under the header, the meta description, and the text on post cards |
| Header | `header` | yes | The H1 |
| Article Header Image | `hero` | yes | Alt text and caption are optional. Also the share image |
| Author | `author` | yes | Reference |
| Category | `category` | yes | Reference |
| Location Tag | `city` | | |
| Countries | `countries` | | Multi-reference |
| Recommended Blog Posts | `related` | | Multi-reference. Shown as "Keep reading" |
| Post Content | `body` | yes | Blocks (below) |
| (item ID, old URLs) | `legacy` | | Webflow item ID and old URLs, for reference only (redirects are in `lib/redirects.js`) |
| | `status`, `publishedAt` | | Draft or published |
| | `disclosure` | | Affiliate note. New posts start with the default text from `settings.json`; edit or clear it per post |
| | `signoff` | | Handwritten line at the end of the post, edited at the bottom of the canvas |
| (page SEO settings) | `seo` | | Meta description, canonical, share title/description/image, and "Hide from search engines" (Webflow's sitemap-indexing toggle). All optional with Webflow's fallbacks; see CLAUDE.md |

Reading time and the "In this guide" contents list are worked out from the body, so they never go stale.

**Post content** covers everything Webflow's rich text can hold:

- Paragraphs with bold, italic, links and line breaks (Shift+Enter)
- Headings H2 to H6. An H1 in the body becomes an H2, because the Header is the page's H1
- Bulleted and numbered lists, quotes
- Photos (caption, optional alt text, optional link) and photo pairs
- Videos (YouTube or Vimeo link)
- HTML embeds: custom code output exactly as written, like Webflow's embed. Used for GetYourGuide widgets, hotel recommendation boxes and similar
- Design extras: tip note, numbered items, price tiers, bookable links (price-tier cards with an optional header; a switch adds a link and arrow to each card; header and card names take the next heading levels down), FAQ

**Numbered items** follow the heading above them. Under an H2 their titles are H3s, under an H3 they're H4s (H2 if no heading comes before them). Every heading starts the count again at 01; paragraphs and photos between items don't.

Text formatting is stored as `**bold**`, `*italic*`, `[link](https://...)`; everything else in text is escaped. HTML embeds are the one place raw code goes through, so only trusted editors should have access (set `ADMIN_PASSWORD`).

**Countries** are just names for now, used to tag posts. Add and delete them straight from the Countries list; changes save at once. A country that's still tagged on a post can't be deleted.

**Shared collections:**

- authors
- post types (categories)
- countries
- travel tools

Edit them under "Shared" in the admin.

## Editing

The post editor is the post itself. Click the header (H1), the handwritten intro, the disclosure or any body text and type.

- **New post** opens a blank post; it's created on the first save, once the required fields are filled, like Webflow.
- Select text for the format bar: bold, italic, link, H2, H3, H4, quote, paragraph, lists. ⌘B, ⌘I and ⌘K work too.
- On an empty line, press **+** to add a photo, video, HTML embed or any other block. HTML embeds show a live preview in a sandbox.
- Drop or paste photos anywhere in the body, or click Upload on any photo. Uploads go to `content/uploads/` (JPG, PNG, WebP, GIF, AVIF, up to 15 MB).
- Pasting from Google Docs or Word keeps headings, paragraphs, lists, quotes, bold, italic and links, and drops the rest.
- Settings sit in the same column, always open: post details, SEO, plan your trip and recommended posts above the post; more SEO and migration below it. The short label for "In this guide" is a field under each H2 in the body.

## Safety nets

- Every save is validated against the schema: required fields, real references, known block types, valid URLs and slugs.
- Every save keeps the previous version in `content/revisions/<slug>/`, up to 50 per post. Use History in the editor to load one back.
- Delete moves the file to `content/trash/`, so nothing is permanently removed.
- Writes are atomic, so a crash can't leave a half-written post.

## Not built yet

- Users and roles. There is one shared password.
- Scheduled publishing.
- Search on the public site.
- A homepage driven by this data. Home 4 still reads `home.js`.

## Webflow migration

Next step: import the Posts collection (and its Authors, Categories and Countries) through the Webflow connection, convert Post Content HTML into blocks (custom code becomes HTML embed blocks), copy images into `content/uploads/`, and record each item's Webflow ID and `/posts/<slug>` URL under `legacy`.
