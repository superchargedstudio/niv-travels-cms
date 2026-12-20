// The content model. One definition drives three things:
// validation on save, the admin editor's forms, and what the renderer can rely on.
//
// Field types: text, textarea, inline (one-line rich text: **bold**, *italic*, [link](url)),
// rich (paragraph rich text, same syntax, line breaks allowed), slug, select, ref (one item), refs (many),
// image, url, code (raw HTML), boolean, date, number, object (fields), list (of objects), blocks.

const image = (label, extra = {}) => ({ type: 'image', label, ...extra });

// Rule of thumb: a field is required here only if it is required in Webflow. Everything else is
// optional, and the page simply leaves it out when it is empty.
const BLOCKS = {
  heading: {
    label: 'Heading',
    hint: 'H2s become the "In this guide" contents list. Numbered headings count 01, 02, 03… among numbered headings of the same level.',
    fields: {
      level: { type: 'select', label: 'Level', options: ['h2', 'h3', 'h4', 'h5', 'h6'], default: 'h2' },
      numbered: { type: 'boolean', label: 'Numbered', hint: 'Shows 01, 02, 03… before the heading, in clay, the same size as the words.' },
      text: { type: 'text', label: 'Text' },
      tocLabel: { type: 'text', label: 'Short label for contents list', hint: 'Optional. H2 only.' }
    }
  },
  paragraph: { label: 'Paragraph', fields: { text: { type: 'rich', label: 'Text' } } },
  quote: { label: 'Quote', fields: { text: { type: 'rich', label: 'Text' } } },
  list: {
    label: 'List',
    fields: {
      ordered: { type: 'boolean', label: 'Numbered' },
      items: { type: 'list', label: 'Items', of: { text: { type: 'inline', label: 'Item' } } }
    }
  },
  image: {
    label: 'Photo',
    fields: {
      src: image('Image'),
      alt: { type: 'text', label: 'Alt text' },
      caption: { type: 'text', label: 'Handwritten caption' },
      link: { type: 'url', label: 'Link', hint: 'Optional. Clicking the photo opens this.' }
    }
  },
  imagePair: {
    label: 'Photo pair',
    fields: {
      left: { type: 'object', label: 'Left', fields: { src: image('Image'), alt: { type: 'text', label: 'Alt text' }, caption: { type: 'text', label: 'Caption' } } },
      right: { type: 'object', label: 'Right', fields: { src: image('Image'), alt: { type: 'text', label: 'Alt text' }, caption: { type: 'text', label: 'Caption' } } }
    }
  },
  video: {
    label: 'Social Video',
    hint: 'YouTube, Instagram or Vimeo link. Shows as a cover with a play button.',
    fields: {
      url: { type: 'url', label: 'Video link' },
      tall: { type: 'boolean', label: 'Vertical (Short or reel)' },
      cover: image('Cover', { hint: 'Optional for YouTube (its own cover is saved automatically). Instagram covers are saved automatically when Instagram allows it.' }),
      title: { type: 'text', label: 'Video title', hint: 'Filled from YouTube. Read out by screen readers.' },
      caption: { type: 'text', label: 'Handwritten caption' }
    }
  },
  flights: {
    label: 'Flights',
    hint: 'How much would it cost to fly there? Opens Skyscanner prices',
    fields: {
      to: { type: 'text', label: 'Destination', hint: 'A city, airport or country, as Skyscanner knows it. Shown on the card.' },
      code: { type: 'text', label: 'Skyscanner code', hint: 'Set when you pick a place from the suggestions, or found on Save.' },
      heading: { type: 'text', label: 'Pass title', hint: 'Optional. The title on the boarding pass. Says "How much do flights cost?" when empty.' }
    }
  },
  gyg: {
    label: 'Tours',
    hint: 'GetYourGuide tours in our own style',
    fields: {
      src: { type: 'text', label: 'GetYourGuide link, widget code or search', hint: 'A city page, one or more tour links, a search link, pasted widget code, or plain words. Tours are fetched on Save.' },
      count: { type: 'number', label: 'How many tours', hint: '1 to 12 (4 when empty). Tour links show every tour linked.' },
      heading: { type: 'text', label: 'Handwritten heading', hint: 'Optional. Says "Tours worth booking" (one tour: "Book this one") when empty.' }
    }
  },
  stays: {
    label: 'Stays',
    hint: 'Hostels and hotels in our own style',
    fields: {
      items: {
        type: 'list', label: 'Stays', of: {
          url: { type: 'url', label: 'Link', hint: 'Hostelworld and Agoda links fill the name, rating, photo and description on Save. Other sites (Booking.com, Expedia, Airbnb): type them in.' },
          note: { type: 'text', label: 'Handwritten note', hint: 'e.g. Best for nomads, Where I stayed' },
          name: { type: 'text', label: 'Name' }, score: { type: 'text', label: 'Rating', hint: 'Out of 10, e.g. 9.2' },
          text: { type: 'textarea', label: 'Description' }, button: { type: 'text', label: 'Button', hint: 'Optional. Shown when the block has one stay. Says "Book Now" when empty.' }, photo: image('Photo'), alt: { type: 'text', label: 'Alt text' }
        }
      },
      more: { type: 'object', label: '"Not your style?" row (optional, two or more stays only)', fields: {
        url: { type: 'url', label: 'Link', hint: 'e.g. a Booking.com search for the city. Leave empty to show nothing.' },
        label: { type: 'text', label: 'Link words', hint: 'Says "More stays" when empty' },
        note: { type: 'text', label: 'Handwritten note', hint: 'Says "Not your style?" when empty' },
        text: { type: 'text', label: 'Description' },
        photo: image('Photo', { hint: 'A general photo of the city' }), alt: { type: 'text', label: 'Alt text' } } }
    }
  },
  embed: {
    label: 'HTML embed',
    hint: 'Custom code: hotel boxes, other widgets...',
    fields: {
      label: { type: 'text', label: 'Name (only shown in the editor)' },
      html: { type: 'code', label: 'HTML' }
    }
  },
  highlight: {
    label: 'Card Highlight',
    hint: 'Pro tips, hotel highlights, tour highlights',
    fields: {
      title: { type: 'text', label: 'Title (handwritten)', hint: 'e.g. Pro tip or Studio Santorini. Styled text, not a heading.' },
      subtitle: { type: 'text', label: 'Subtitle', hint: 'e.g. Canggu rental recommendation' },
      text: { type: 'rich', label: 'Text' },
      button: { type: 'text', label: 'Button label', hint: 'Optional. With a link and no label, the button says Book this spot.' },
      url: { type: 'url', label: 'Button link' }
    }
  },
  link: {
    label: 'Link UI',
    hint: 'One line that is only a link, in the clay link style with the arrow',
    fields: {
      text: { type: 'text', label: 'Link words', hint: 'e.g. Get an Airalo eSIM for Spain' },
      url: { type: 'url', label: 'Link' }
    }
  },
  recommended: {
    label: 'Recommended post',
    hint: 'A card for another post: its title, meta description and photo, filled from that post',
    fields: {
      post: { type: 'ref', label: 'Post', collection: 'posts' },
      kicker: { type: 'text', label: 'Handwritten line', hint: 'Says "Recommended read" when empty' },
      button: { type: 'text', label: 'Button words', hint: 'Says "Read the guide" when empty' }
    }
  },
  tours: {
    label: 'Content List UI',
    hint: 'rows of things to do, tours, places or hotels',
    fields: {
      links: { type: 'boolean', label: 'Includes links', default: true },
      numbered: { type: 'boolean', label: 'Numbered', default: false, hint: 'A big clay 01, 02, 03… on the left of each row, in place of the handwritten "best for" (which moves under the name).' },
      items: {
        type: 'list', label: 'Cards', of: {
          title: { type: 'text', label: 'Name' }, for: { type: 'text', label: 'Best for' },
          text: { type: 'textarea', label: 'Description' }, url: { type: 'url', label: 'Link' }, pick: { type: 'boolean', label: "Niv's pick" }
        }
      }
    }
  },
  signoff: {
    label: 'Sign-off',
    hint: "Where the handwritten sign-off sits. The words are the post's Sign-off field. Without this block it sits at the end.",
    fields: {}
  },
  dish: {
    label: 'Numbered item',
    hint: 'Numbered from 01 under the heading above it, and its title sits one heading level below that heading.',
    fields: { name: { type: 'text', label: 'Name' }, text: { type: 'rich', label: 'Text' } }
  },
  // Legacy: FAQs now live in the post's own `faqs` field. Kept so old content still renders; not in the editor's menu.
  faq: {
    label: 'FAQ',
    fields: { items: { type: 'list', label: 'Questions', of: { q: { type: 'text', label: 'Question' }, a: { type: 'rich', label: 'Answer' } } } }
  }
};

// Mirrors the Webflow "Posts" collection. Webflow name in brackets where it differs.
const POST = {
  name: { type: 'text', label: 'Name', required: true, hint: 'Internal name. Not shown on the site.' },
  slug: { type: 'slug', label: 'Slug', required: true, hint: 'niv.travel/posts/<slug>' },
  status: { type: 'select', label: 'Status', options: ['draft', 'published'], default: 'draft' },
  publishedAt: { type: 'text', label: 'Published', hidden: true, hint: 'Set automatically the first time the post is published (or carried over from Webflow).' },

  title: { type: 'text', label: 'Title (SEO title)', required: true, hint: 'The page title in search results, shown as "<title> | Niv Travels" like Webflow. Falls back to the header.' },
  intro: { type: 'textarea', label: 'Intro text', required: true, hint: 'The handwritten intro under the header, and the meta description unless one is set below.' },
  header: { type: 'text', label: 'Header (H1)', required: true },
  hero: { type: 'object', label: 'Article header image', required: true, fields: { src: image('Image', { required: true }), alt: { type: 'text', label: 'Alt text' }, caption: { type: 'text', label: 'Handwritten caption' } } },
  author: { type: 'ref', label: 'Author', collection: 'authors', required: true },
  category: { type: 'ref', label: 'Category', collection: 'categories', required: true },
  countries: { type: 'refs', label: 'Countries', collection: 'countries' },
  cities: { type: 'refs', label: 'Cities', collection: 'cities', hint: 'Every city the post covers. They make up the route on each country page.' },
  // Stored as "city" (Webflow's Location tag field). Optional: leave it empty and the tag follows locationLabel() in lib/render.js.
  city: { type: 'text', label: 'Location tag', placeholder: 'Automatic',
    tip: 'Leave empty to set it automatically:\n• 1 city: the city\n• more than 1 city in 1 country: the country\n• no city, 1 country: the country\n• more than 1 country: Worldwide\nType here to override it.' },
  related: { type: 'refs', label: 'Recommended blog posts', collection: 'posts' },
  body: { type: 'blocks', label: 'Post content', required: true, blocks: Object.keys(BLOCKS) },

  // CMS only: optional, hidden on the page when empty.
  disclosure: { type: 'rich', label: 'Affiliate disclosure' },
  signoff: { type: 'textarea', label: 'Sign-off', hint: 'The handwritten line at the end of the post. Leave empty to hide it.' },
  // FAQs: their own section after the article ("{Place}, answered"), never in the body or the contents list. Also FAQPage JSON-LD.
  faqs: { type: 'list', label: 'FAQs', of: { q: { type: 'text', label: 'Question' }, a: { type: 'rich', label: 'Answer' } } },
  // "Things to do" and "Fly to" after the FAQs, for the place in the Location tag (a city's or country's plan data). On unless
  // planTrip is false. Worldwide: never.
  planTrip: { type: 'boolean', label: 'Show Things to do and Fly to', default: true, hint: 'On for every post: after the FAQs, tours and a boarding pass for the Location tag. Never shown for Worldwide. Untick to hide them on this post.' },
  faqHeading: { type: 'text', label: 'FAQ heading', hint: 'Optional. Falls back to "{Location tag}, answered", or "Your questions, answered" for Worldwide.' },
  cardImage: image('Card image', { hint: 'Optional. Falls back to the header image.' }),
  // Search and sharing overrides. All optional: each falls back the way Webflow's post template does (see lib/seo.js).
  seo: {
    type: 'object', label: 'Search and sharing', fields: {
      description: { type: 'textarea', label: 'Meta description', hint: 'Optional. Falls back to the intro text. About 150 to 160 characters.' },
      canonical: { type: 'url', label: 'Canonical URL', hint: 'Optional. Leave empty to use https://www.niv.travel/posts/<slug>. Only set it when this post copies another page.' },
      ogTitle: { type: 'text', label: 'Share title', hint: 'Optional. Falls back to the SEO title.' },
      ogDescription: { type: 'textarea', label: 'Share description', hint: 'Optional. Falls back to the meta description.' },
      ogImage: image('Share image', { hint: 'Optional. 1200 × 630 works best. Falls back to the header image.' }),
      noindex: { type: 'boolean', label: 'Hide from search engines', hint: 'Like turning off "Sitemap indexing" in Webflow: adds noindex and leaves the post out of sitemap.xml.' }
    }
  },
  legacy: { type: 'object', label: 'Migration', fields: { webflowId: { type: 'text', label: 'Webflow item ID' }, oldUrls: { type: 'list', label: 'Old URLs (for reference only)', of: { path: { type: 'text', label: 'Path' } } } } }
};

// Small shared collections. Each item has an id plus these fields.
const COLLECTIONS = {
  authors: { label: 'Authors', fields: { name: { type: 'text', label: 'Name', required: true }, avatar: image('Photo'), bio: { type: 'rich', label: 'Bio quote' } } },
  categories: { label: 'Post types', fields: { name: { type: 'text', label: 'Name', required: true } } },
  // Mirrors Webflow's "Destinations" collection (posts call it Countries). The ID is the Webflow slug.
  countries: {
    label: 'Countries', fields: {
      name: { type: 'text', label: 'Name', required: true },
      subheading: { type: 'text', label: 'Subheading', required: true, hint: 'One line under the country name.' },
      stampLabel: { type: 'text', label: 'Stamp label', hint: 'Optional. The word in the passport stamp on the photo. Leave empty to use the country name.' },
      facts: { type: 'list', label: 'Fun facts', max: 8, hint: 'Optional. The "Know before you go" card: a short label and a 1 to 3 word answer. Hidden when empty.',
        of: { label: { type: 'text', label: 'Label', required: true }, value: { type: 'text', label: 'Answer', required: true } } },
      image: { type: 'object', label: 'Image', required: true, fields: { src: image('Image', { required: true }), alt: { type: 'text', label: 'Alt text' } } },
      content: { type: 'blocks', label: 'Content', blocks: Object.keys(BLOCKS), hint: 'Optional. The write-up about the country.' },
      topPosts: { type: 'refs', label: 'Top posts', collection: 'posts', max: 3, hint: 'Starred posts, up to 3. They show as "My top picks".' },
      // "Things to do" and "Book a flight": full-width sections after "Posts about {Country}" (lib/pages.js). Each is a block of
      // the same shape as in posts (gyg, flights), so Save fills it the same way. Remove one to hide its section.
      plan: { type: 'object', label: 'Plan your trip', fields: {
        tours: { type: 'object', label: 'Things to do', fields: { src: { type: 'text', label: 'GetYourGuide search, link or tours', hint: 'Defaults to the country name. Transfers and airport services are left out.' } } },
        flights: { type: 'object', label: 'Book a flight', fields: { to: { type: 'text', label: 'To' }, code: { type: 'text', label: 'Skyscanner code', hint: 'A country (JP), city (LOND) or airport (EDI).' } } }
      } },
      legacy: { type: 'object', label: 'Migration', fields: { webflowId: { type: 'text', label: 'Webflow item ID' } } }
    }
  },
  // Cities a post can be tagged with. A city can belong to more than one country (Belfast: Ireland and the UK):
  // it shows on the route of each of them.
  cities: {
    label: 'Cities', fields: {
      name: { type: 'text', label: 'Name', required: true },
      countries: { type: 'refs', label: 'Countries', collection: 'countries', required: true, hint: 'The country page(s) whose route shows this city.' },
      // Things to do and Fly to on posts tagged with this city (planSections() in lib/render.js). Same shape as a country's plan.
      plan: { type: 'object', label: 'Plan your trip', fields: {
        tours: { type: 'object', label: 'Things to do', fields: { src: { type: 'text', label: 'GetYourGuide search, link or tours' } } },
        flights: { type: 'object', label: 'Fly to', fields: { to: { type: 'text', label: 'To' }, code: { type: 'text', label: 'Skyscanner code' } } }
      } }
    }
  },
  tools: {
    label: 'Travel tools', fields: {
      name: { type: 'text', label: 'Name', required: true }, kind: { type: 'text', label: 'Kind' },
      text: { type: 'textarea', label: 'Description' }, cta: { type: 'text', label: 'Link text' }, url: { type: 'url', label: 'Affiliate link' }
    }
  }
};

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

// ---------- validation ----------
function check(fields, value, path, errors, ctx) {
  value = value || {};
  for (const [key, f] of Object.entries(fields)) {
    // Messages use the field labels people see in the editor, e.g. "Post content, block 4 (Photo) › Image: required".
    const v = value[key], p = path ? `${path} › ${f.label}` : f.label;
    const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && !v.length);
    if (f.required && empty) { errors.push(`${p}: required`); continue; }
    if (empty) continue;
    switch (f.type) {
      case 'slug': if (!SLUG_RE.test(v)) errors.push(`${p}: lowercase letters, numbers and single hyphens only`); break;
      case 'select': if (!f.options.includes(v)) errors.push(`${p}: must be one of ${f.options.join(', ')}`); break;
      case 'url': case 'image': if (!/^(https?:\/\/|\/|#)/.test(v)) errors.push(`${p}: must be a full URL or start with /`); break;
      case 'date': if (isNaN(Date.parse(v))) errors.push(`${p}: not a date`); break;
      case 'ref': if (ctx && ctx.refs && f.collection !== 'posts' && !ctx.refs[f.collection]?.has(v)) errors.push(`${p}: unknown ${f.collection} "${v}"`); break;
      case 'refs':
        if (!Array.isArray(v)) { errors.push(`${p}: must be a list`); break; }
        if (ctx && ctx.refs && f.collection !== 'posts') v.filter(x => !ctx.refs[f.collection]?.has(x)).forEach(x => errors.push(`${p}: unknown ${f.collection} "${x}"`));
        if (f.max && v.length > f.max) errors.push(`${p}: at most ${f.max}`);
        break;
      case 'object': check(f.fields, v, p, errors, ctx); break;
      case 'list':
        if (!Array.isArray(v)) { errors.push(`${p}: must be a list`); break; }
        if (f.max && v.length > f.max) errors.push(`${p}: at most ${f.max}`);
        v.forEach((item, i) => check(f.of, item, `${p} ${i + 1}`, errors, ctx));
        break;
      case 'blocks':
        if (!Array.isArray(v)) { errors.push(`${p}: must be a list`); break; }
        v.forEach((b, i) => {
          const def = BLOCKS[b && b.type];
          if (!def) errors.push(`${p}, block ${i + 1}: unknown block type "${b && b.type}"`);
          else check(def.fields, b, `${p}, block ${i + 1} (${def.label})`, errors, ctx);
        });
        break;
    }
  }
  return errors;
}

const validatePost = (post, ctx) => check(POST, post, '', [], ctx);
const validateItem = (name, item, ctx) => {
  const errors = check(COLLECTIONS[name].fields, item, '', [], ctx);
  if (!COLLECTIONS[name].fields.id && (!item.id || !SLUG_RE.test(item.id))) errors.unshift('ID: lowercase letters, numbers and hyphens');
  return errors;
};

module.exports = { BLOCKS, POST, COLLECTIONS, SLUG_RE, validatePost, validateItem };
