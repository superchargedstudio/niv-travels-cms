// /design-system: an internal reference page (noindex, nofollow, not in the sitemap, not linked from the site).
// It renders the real components with the real CSS, so it stays in step with the site by itself:
// colours are read from the stylesheets' :root blocks, and post blocks go through renderBlocks().
const fs = require('fs');
const path = require('path');
const seo = require('./seo');

// A real post photo for the Stays samples.
const STAY_PHOTO = (() => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'content', 'posts', 'belfast-travel-guide.json'), 'utf8')).hero.src; } catch { return ''; } })();

// Real Tours blocks from posts for the samples (the first `n` whose tours match `test`), so the page shows live data shapes.
function gygSample(test, n) {
  const dir = path.join(__dirname, '..', 'content', 'posts'), out = [];
  if (!fs.existsSync(dir)) return out;
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    const walk = v => { if (out.length >= n) return; if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.type === 'gyg' && Array.isArray(v.tours) && test(v.tours)) out.push(v); else Object.values(v).forEach(walk); } };
    try { walk(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).body); } catch {}
    if (out.length >= n) break;
  }
  return out;
}
const { esc, head, nav, footer, externalLinks, renderBlocks, outline, card, faqSection, V } = require('./render');

const PUBLIC = path.join(__dirname, '..', 'public');
const PATH = '/design-system';

// --name: value pairs from a stylesheet's first :root block
function tokens(file) {
  const css = fs.readFileSync(path.join(PUBLIC, file), 'utf8');
  const root = (css.match(/:root\s*{([^}]*)}/) || [])[1] || '';
  return [...root.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)].map(m => [m[1], m[2].trim()]);
}
const isColour = v => /^(#|rgba?\()/i.test(v);

const RULES = [
  ['Fonts', 'League Gothic for headlines, Shadows Into Light for Niv\'s voice, Geist for reading. Nothing else.'],
  ['Headlines', 'League Gothic, uppercase, line-height 1. H2, H3 and H4 in posts all use it.'],
  ['Eyebrows', 'Kicker lines above headlines are in the voice font at 24px.'],
  ['Buttons', 'Filled rectangles in League Gothic, uppercase. No pills, no outlines as the main style.'],
  ['Photos', 'Post photos sit at a slight random tilt with a soft shadow, so they look like prints. Captions are handwritten.'],
  ['Punctuation', 'No em dashes or en dashes anywhere. Use a comma, a colon or a full stop.'],
  ['Countries', 'A post tagged with more than 3 countries shows "Worldwide".'],
  ['Not on the site', 'No newsletter sign-up and no scrolling text banner.']
];

function renderDesignSystem(ctx) {
  const s = ctx.settings;
  const live = Object.values(ctx.posts).filter(p => p.status === 'published')
    .sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
  const photos = live.map(p => p.hero).filter(h => h && h.src);
  const pic = (i, caption) => ({ ...(photos[i % Math.max(photos.length, 1)] || {}), caption });

  const base = tokens('styles.css'), postOnly = tokens('post.css');
  const swatch = ([name, value], note = '') => `<div class="ds-sw"><span class="ds-sw__c" style="background:${esc(value)}"></span><b>--${esc(name)}</b><code>${esc(value)}</code>${note ? `<small>${esc(note)}</small>` : ''}</div>`;
  const notes = { ink: 'Text, everywhere but posts', paper: 'Page background', clay: 'The one accent: buttons, links, the tilt bar', sand: 'Kickers on dark sections', muted: 'Secondary text', line: 'Hairlines' };

  // Every block type, written the way the editor saves it
  const blocks = [
    { type: 'heading', level: 'h2', text: 'H2: section heading' },
    { type: 'paragraph', text: 'Body text is Geist. It supports **bold**, *italic* and [links](/latest-posts). Paragraphs stay short and conversational.' },
    { type: 'heading', level: 'h3', text: 'H3: sub-section' },
    { type: 'heading', level: 'h4', text: 'H4: smaller sub-heading' },
    { type: 'heading', level: 'h5', text: 'H5: rarely used, Geist bold' },
    { type: 'heading', level: 'h6', text: 'H6: label style, Geist caps' },
    { type: 'list', items: [{ text: 'Bulleted list item' }, { text: 'Another item with **bold**' }] },
    { type: 'list', ordered: true, items: [{ text: 'Numbered list item' }, { text: 'Second step' }] },
    { type: 'quote', text: 'A pull quote, in Niv\'s handwriting.' },
    { type: 'image', ...pic(0, 'Photo captions are handwritten'), alt: 'Sample photo' },
    { type: 'imagePair', left: { ...pic(1, 'Left photo'), alt: '' }, right: { ...pic(2, 'Right photo'), alt: '' } },
    { type: 'video', url: 'https://www.youtube.com/watch?v=7fdDknHJHCA', title: 'Wide YouTube video', caption: 'Wide videos fill the column' },
    { type: 'video', url: 'https://www.youtube.com/shorts/uYRLPKSm5Ls', title: 'YouTube Short', caption: 'Shorts are tall' },
    { type: 'video', url: 'https://www.instagram.com/reel/CsOhaFGMrlK/', caption: 'Two tall ones in a row pair up' },
    { type: 'heading', level: 'h2', text: 'Numbered headings' },
    { type: 'heading', level: 'h3', text: 'A numbered heading (dishes, stops, tips)', numbered: true },
    { type: 'paragraph', text: 'Any heading can be numbered (# on the editor toolbar). Numbers count up among numbered headings of the same level.' },
    { type: 'heading', level: 'h3', text: 'Second item', numbered: true },
    { type: 'paragraph', text: 'A plain heading of the same level or higher starts the count again at 01.' },
    { type: 'heading', level: 'h2', text: 'Content List UI' },
    { type: 'tours', items: [
      { title: 'Tour or hotel name', for: 'Best for first-timers', text: 'Why it is worth booking.', url: '#', pick: true },
      { title: 'Second option', for: 'Best on a budget', text: 'Rows with a link get the arrow.', url: '#' }] },
    { type: 'heading', level: 'h3', text: 'Content List UI, numbered' },
    { type: 'tours', numbered: true, items: [
      { title: 'First place', for: 'Best for breakfast', text: 'The number takes the place of the handwritten line, which moves under the name.', url: '#' },
      { title: 'Second place', for: 'Best at night', text: 'Turn on Numbered in the block.', url: '#' }] },
    { type: 'heading', level: 'h2', text: 'Card Highlight' },
    { type: 'highlight', title: 'Pro tip', text: 'Just a title and text: a paper card with a slight tilt, for one practical hint.' },
    { type: 'highlight', title: 'Studio Santorini', subtitle: 'Canggu rental recommendation', text: 'A handwritten title, a League Gothic subtitle, text and a button. Webflow\'s old highlight boxes (HTML embeds) use the same look.', button: 'Book this spot', url: '#' },
    { type: 'highlight', title: 'Recommended hotels', text: 'Text keeps its paragraphs, and a line that is only a link shows as a Link UI line:\n\n[Novotel Almaty City Centre](#)\n\n[InterContinental Almaty](#)' },
    { type: 'link', text: 'Get an Airalo eSIM for Spain', url: '#' },
    { type: 'heading', level: 'h2', text: 'Recommended post' },
    { type: 'recommended', post: 'morocco-digital-nomads', button: 'Explore Morocco' },
    { type: 'heading', level: 'h2', text: 'Flights' },
    { type: 'paragraph', text: 'A boarding pass for readers who aren\'t ready to book: their airport is guessed from their time zone, the destination, One week and Next month are already picked (the city names and both menus can be changed), and Peek at prices opens that month\'s prices on Skyscanner through our partner link. The notches are real cuts in the ticket; on a phone the stub drops below a tear line across the card.' },
    { type: 'flights', to: 'Tirana', code: 'TIA' },
    { type: 'paragraph', text: 'A country (here Morocco) has no trip menu: Peek at prices opens Skyscanner\'s page with every city\'s cheapest fare that month.' },
    { type: 'flights', to: 'Morocco', code: 'MA' },
    { type: 'heading', level: 'h2', text: 'Tours' },
    { type: 'paragraph', text: 'GetYourGuide tours in our own style, written into the page when the post is saved (no prices, no live loading). Paste a GetYourGuide link, widget code or a search into the block. One to three tours are full cards with the description; on a phone, one or two.' },
    ...gygSample(t => t.length === 1, 1),
    ...gygSample(t => t.length === 2, 1),
    { type: 'paragraph', text: 'Four or more on a desktop: compact cards in rows of 3, the leftover row on top (4: 2/2, 5: 2/3, 7: 2/2/3). On a phone, 3 or more scroll sideways with ← → buttons under the row. These samples are real tours from posts.' },
    ...gygSample(t => t.length === 5, 1),
    ...gygSample(t => t.length === 6, 1),
    { type: 'heading', level: 'h2', text: 'Stays' },
    { type: 'paragraph', text: 'Hostels and hotels in our own style. Hostelworld and Agoda links fill the name, rating, photo and description on Save; for other sites the editor types them and uploads a photo. One stay is a card with a button, Book Now unless the editor types another label (the Tours card).' },
    { type: 'stays', items: [{ url: '#', note: 'Where I stayed in Belfast', name: 'Botanical Backpackers', score: '9.7', text: 'Welcome to the friendliest and cosiest little hostel in Belfast, we really look forward to having you stay!', photo: STAY_PHOTO }] },
    { type: 'paragraph', text: 'An optional link to more stays (off unless switched on) sits at the top right above the card, and the handwritten note moves beside it as the kicker.' },
    { type: 'stays', items: [{ url: '#', note: 'Where I stayed in Belfast', name: 'Botanical Backpackers', score: '9.7', text: 'Welcome to the friendliest and cosiest little hostel in Belfast, we really look forward to having you stay!', photo: STAY_PHOTO }], more: { url: '#', label: 'More Belfast Stays' } },
    { type: 'paragraph', text: 'Two or more are rows between hairlines (the Content list look), each with a round arrow. An optional last row, off unless switched on, says Not your style? and links to more stays with a general photo of the city (a clay + tile without one).' },
    { type: 'stays', items: [
      { url: '#', note: 'Where I stayed', name: 'Botanical Backpackers', score: '9.7', text: 'Welcome to the friendliest and cosiest little hostel in Belfast.', photo: STAY_PHOTO },
      { url: '#', note: 'Best social hostel', name: 'Vagabonds', score: '9.0', text: 'A lively hostel near Queen\'s Quarter with a big common room and a garden.', photo: STAY_PHOTO },
      { url: '#', note: 'Cheapest beds', name: 'Global Village', text: 'With no photo, the first letter of the name sits on a sand tile.' }], more: { url: '#', label: 'See More Belfast Stays', text: 'See what other properties and booking options are available in Belfast.', photo: STAY_PHOTO } },
    { type: 'heading', level: 'h2', text: 'FAQs' },
    { type: 'paragraph', text: "FAQs are no longer a block: they are the post's own section after the article and author bio, shown below the post blocks." }
  ];
  const { ids } = outline(blocks);

  const sections = [['colour', 'Colour'], ['type', 'Type'], ['buttons', 'Buttons and links'], ['blocks', 'Post blocks'], ['cards', 'Post cards'], ['rules', 'Rules']];
  const page = { title: 'Design system | Niv Travels', description: 'Internal reference for the Niv Travels design.', canonical: seo.absUrl(PATH), private: true };

  return externalLinks(`${head(page, s, ['styles.css', 'home.css', 'post.css', 'design.css'])}
</head>
<body class="ds">
${nav(s)}
<header class="ds-hero" data-nav="dark">
  <span class="kick">Internal, not for search engines</span>
  <h1 class="display">Design system</h1>
  <p>Every colour, font and component on niv.travel, rendered with the live CSS. Change the CSS and this page changes with it.</p>
</header>

<div class="layout" data-nav="light">
  <nav class="toc" aria-label="Sections"><span class="kick">On this page</span><ol>${sections.map(([id, l]) => `<li><a href="#${id}">${esc(l)}</a></li>`).join('')}</ol></nav>

  <article class="article">
    <section id="colour" class="ds-sec">
      <h2>Colour</h2>
      <p class="ds-note">styles.css: the whole site</p>
      <div class="ds-sws">${base.filter(([, v]) => isColour(v)).map(t => swatch(t, notes[t[0]])).join('')}</div>
      <p class="ds-note">post.css: overrides on post pages (the deep green ink)</p>
      <div class="ds-sws">${postOnly.filter(([, v]) => isColour(v)).map(t => swatch(t)).join('')}</div>
    </section>

    <section id="type" class="ds-sec">
      <h2>Type</h2>
      <div class="ds-font"><p class="ds-note">League Gothic: --f-display. Headlines, buttons, numbers.</p><p class="ds-font__s" style="font-family:var(--f-display);text-transform:uppercase">Inspiring you to travel</p></div>
      <div class="ds-font"><p class="ds-note">Shadows Into Light: --f-serif. Niv's voice: kickers, captions, quotes, tips.</p><p class="ds-font__s" style="font-family:var(--f-serif)">A bit more than last year</p></div>
      <div class="ds-font"><p class="ds-note">Geist: --f-sans. Reading text and labels.</p><p class="ds-font__s" style="font-family:var(--f-sans);font-weight:500">Solo traveller, digital nomad</p></div>
      <p class="ds-note">Post page H1 (.display)</p>
      <p class="display ds-h1">Sleeping in a library</p>
      <p class="ds-note">Kicker / eyebrow (.kick)</p>
      <span class="kick">Keep reading</span>
      <p class="ds-note">Intro deck (.deck)</p>
      <p class="deck">The intro line under a post's title, in the voice font.</p>
      <p class="ds-note">Affiliate disclosure (.disclosure)</p>
      <p class="disclosure">Some links on this page are affiliate links. Booking through them costs you nothing extra.</p>
      <p class="ds-note">Sign-off (.signoff)</p>
      <p class="signoff">Happy travels,<br>Niv</p>
    </section>

    <section id="buttons" class="ds-sec">
      <h2>Buttons and links</h2>
      <p class="ds-note">.btn: the filled button</p>
      <p><a class="btn" href="#buttons">Read the story</a></p>
      <p class="ds-note">.link-arrow: a quieter call to action</p>
      <p><a class="link-arrow" href="#buttons">View all blog posts</a></p>
    </section>

    <section id="blocks" class="ds-sec">
      <p class="ds-note">Every block the editor offers, rendered by renderBlocks() exactly as in a post</p>
      ${renderBlocks(blocks, ids, { ctx })}
    </section>
  </article>
</div>

${faqSection({ city: 'Belfast', faqs: [
  { q: 'Is Belfast safe for solo travellers?', a: 'Yes. Questions sit in a numbered list, and the first one starts open.' },
  { q: 'How many days do you need in Belfast?', a: 'Each answer starts where its question does. Keep answers to a few lines.' },
  { q: 'Do I need cash in Belfast?', a: 'The heading is "{Location tag}, answered" unless the post types its own.' }] }, ctx)}

${live.length ? `<section class="more" id="cards" data-nav="dark">
  <div class="s-head"><div><span class="kick">Post cards</span><h2 class="display">Recommended for you</h2></div><a href="/latest-posts" class="link-arrow">View all blog posts</a></div>
  <div class="posts">${live.slice(0, 3).map((p, i) => card(p, ctx, i)).join('')}</div>
</section>` : ''}

<section class="ds-rules wrap" id="rules" data-nav="light">
  <h2 class="display">Rules</h2>
  <dl>${RULES.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl>
</section>

${footer(s)}
<script src="/assets/site.js?v=${V}"></script>
<script src="/assets/post.js?v=${V}"></script>
</body>
</html>`);
}

module.exports = { renderDesignSystem, DESIGN_PATH: PATH };
