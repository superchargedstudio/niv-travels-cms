# Niv Travels CMS

A custom CMS for niv.travel blog posts. Plain Node.js with no dependencies and no build step.

```
node server.js
```

Then open:

- `http://localhost:4400/admin` for the editor
- `http://localhost:4400/` for the site: the homepage, `/latest-posts` (all posts) and `/posts/<slug>` (each post), the same URLs as Webflow
- `/sitemap.xml` and `/robots.txt`, built from the published posts

Run `npm run check:seo` after changing templates or the schema. **SEO rules live in [CLAUDE.md](CLAUDE.md).**

Set `ADMIN_PASSWORD=...` to put the editor, the API and draft previews behind a login. Set `PORT` and `HOST` to change where it listens; by default it listens on 127.0.0.1:4400. `SITE_URL` (default `https://www.niv.travel`) is the canonical address used in every canonical tag, the sitemap and JSON-LD.

## Staging on Render

`render.yaml` describes the staging server. To create it: Render dashboard → **New → Blueprint** → pick this
repository → enter an `ADMIN_PASSWORD` → **Apply**. Then add `staging.niv.travel` under the service's
**Settings → Custom Domains** and create the DNS record Render shows you.

- **Content lives on the server's disk**, not in Git. On the first start the disk is filled with a copy of
  `content/` from the repo; after that, edits made in the staging editor stay on the disk and survive deploys.
  Changing `content/` in Git later does not change staging.
- **`BLOCK_INDEXING=1`** keeps staging out of search engines (robots.txt blocks everything, every page is
  noindex). Never set it on the live site.
- **The editor is locked until `ADMIN_PASSWORD` is set** on Render, so it is never left open.
- `SITE_URL` must match the staging address, so canonical tags and the sitemap point at it.

## How it fits together

```
lib/schema.js    The content model: post fields, block types, shared collections, validation
lib/store.js     Reads and writes content/ (swap for a database later, same functions)
lib/render.js    Post data -> finished page (the post-4 design), and /latest-posts
lib/home.js      The homepage (the home-4 design), rendered on the server; data in content/home.json
lib/seo.js       Every <head> tag, canonical URLs, JSON-LD, sitemap.xml, robots.txt
server.js        Routes, canonical-domain and trailing-slash redirects, old-URL redirects
scripts/         seo-check.js: renders every public page and checks the SEO rules
public/          Site CSS/JS (post.css is the post-4 design) and the admin app
content/         The data itself, one JSON file per post
```

The admin builds its forms from `/api/schema`. To add a field or a new block type, add it to `lib/schema.js` and handle it in `lib/render.js`. The editor picks it up without any changes.

## Content model

The post fields mirror the Webflow "Posts" collection. **A field is required here only if it is required in Webflow.** Everything else is optional, and the page leaves it out when it is empty.

| Webflow field | CMS field | Required | Notes |
| --- | --- | --- | --- |
| Name | `name` | yes | Internal name, not shown on the site |
| Slug | `slug` | yes | URL is `/posts/<slug>`. Fills in from the name on new posts until you edit it, like Webflow. Renaming a saved post redirects the old URL |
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
| (item ID, old URLs) | `legacy` | | Webflow item ID and old URLs that 301 redirect here |
| | `status`, `publishedAt` | | Draft or published |
| | `disclosure` | | Affiliate note. New posts start with the default text from `settings.json`; edit or clear it per post |
| | `signoff` | | Handwritten line at the end of the post, edited at the bottom of the canvas |
| | `cardImage` | | Falls back to the header image |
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
- Settings sit in the same column, always open: post details and SEO (with Google and share previews) above the post; recommended posts, contents labels, card image and migration below it.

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
