// "Generate" buttons in the country editor: Claude drafts a country's write-up or its fun facts from the posts
// tagged with that country, in Niv's voice. Local editor only (server.js); the static build never calls this.
// Nothing is saved here: the draft goes back to the editor, where it can be edited before saving.
// Needs Claude API credentials on this laptop: ANTHROPIC_API_KEY in niv-cms/.env (git-ignored, read by server.js), or `ant auth login`.
const MODEL = 'claude-opus-5-5';

let client = null;
function claude() {
  if (!client) {
    const mod = require('@anthropic-ai/sdk');
    const Anthropic = mod.default || mod;
    client = new Anthropic();
  }
  return client;
}

// Every piece of readable text in a post's blocks (paragraphs, headings, tips, FAQs, captions...), in order.
function blocksText(blocks = []) {
  const out = [];
  const walk = v => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    for (const [k, x] of Object.entries(v)) {
      if (['html', 'src', 'url', 'link', 'type', 'level', 'tocLabel', 'ordered', 'links', 'pick'].includes(k)) continue;
      if (typeof x === 'string' && x.trim()) out.push(v.type === 'heading' ? `## ${x}` : x);
      else walk(x);
    }
  };
  walk(blocks);
  return out.join('\n');
}

const postDoc = p => [`<post slug="${p.slug}" url="/posts/${p.slug}">`, `# ${p.header || p.title || p.name}`,
  p.city ? `Location: ${p.city}` : '', p.intro || '', blocksText(p.body), '</post>'].filter(Boolean).join('\n');

const VOICE = `You write for Niv Travels (niv.travel), the personal blog of Niv: a solo traveller and digital nomad.
The posts you are given are Niv's own writing. Match their voice exactly: first person, warm, honest, practical, a little playful.
Use British spelling (travellers, colour, centre). Never use em dashes or en dashes: use commas, full stops or "to" instead.
Only describe Niv's own experiences when the posts support them. Never invent trips, people, prices, dates or anecdotes.
General knowledge about the country is fine when it is well established and not time-sensitive (no prices, visa rules or opening hours).`;

const SCHEMAS = {
  content: {
    type: 'object', additionalProperties: false, required: ['blocks'],
    properties: { blocks: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['type', 'text'],
      properties: { type: { type: 'string', enum: ['heading', 'paragraph'] }, text: { type: 'string' } } } } }
  },
  facts: {
    type: 'object', additionalProperties: false, required: ['facts'],
    properties: { facts: { type: 'array', items: {
      type: 'object', additionalProperties: false, required: ['label', 'value'],
      properties: { label: { type: 'string' }, value: { type: 'string' } } } } }
  }
};

function task(kind, country, posts) {
  const links = posts.map(p => `- /posts/${p.slug}: ${p.header || p.title || p.name}`).join('\n');
  if (kind === 'facts') return `Write 6 to 8 fun facts for the "Know before you go" card on the ${country.name} destination page.
Each fact is a short label (1 to 3 words, e.g. "Capital", "Say hello", "Currency", "Must eat", "Best time to go", "Getting around")
and an answer of 1 to 3 words (e.g. "Hanoi", "Xin chào", "Dong", "Pho", "Feb to Apr", "Grab"). Mix useful basics with one or two playful ones.
Answers must be accurate for ${country.name}. Prefer facts the posts mention. Write the hello greeting in the local language with its accents.`;
  return `Write the "Field notes" write-up for the ${country.name} destination page. It sits under the subheading
"${country.subheading || ''}" and above cards linking to every post, so it introduces the country and points readers to the posts.
Structure: 2 short intro paragraphs in Niv's voice, then 3 to 4 sections, each a heading plus 1 to 3 paragraphs.
Good section headings: "${country.name} for digital nomads", "${country.name} for solo travellers", "Where to go", "When to go", "Getting around". Choose what the posts can support.
Aim for 500 to 800 words. Paragraph text may use **bold** for a few key phrases and markdown links, but only to these posts:
${links}`;
}

// kind: 'content' | 'facts'. country: the country being edited. posts: full post objects tagged with it.
async function generate(kind, country, posts) {
  if (!SCHEMAS[kind]) throw Object.assign(new Error('Unknown generate kind'), { status: 400 });
  if (!posts.length) throw Object.assign(new Error(`No posts are linked to ${country.name || 'this country'} yet, so there's nothing to write from.`), { status: 422 });
  let msg;
  try {
    const stream = claude().beta.messages.stream({
      model: MODEL,
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: kind === 'content' ? 'high' : 'medium', format: { type: 'json_schema', schema: SCHEMAS[kind] } },
      system: VOICE,
      messages: [{ role: 'user', content: `Here are Niv's posts about ${country.name}:\n\n${posts.map(postDoc).join('\n\n')}\n\n${task(kind, country, posts)}` }]
    });
    msg = await stream.finalMessage();
  } catch (e) {
    const mod = require('@anthropic-ai/sdk'), A = mod.default || mod;
    if (e instanceof A.AuthenticationError || /authentication|api key|apiKey|credentials/i.test(e.message || ''))
      throw Object.assign(new Error('Claude is not connected on this laptop yet. Add your API key to the .env file in the niv-cms folder (ANTHROPIC_API_KEY=...), then restart the CMS.'), { status: 503 });
    if (e instanceof A.RateLimitError) throw Object.assign(new Error('Claude is busy right now. Try again in a minute.'), { status: 429 });
    if (e instanceof A.APIError) throw Object.assign(new Error(`Claude returned an error (${e.status}): ${e.message}`), { status: 502 });
    throw Object.assign(new Error(`Could not reach Claude: ${e.message}`), { status: 502 });
  }
  if (msg.stop_reason === 'refusal') throw Object.assign(new Error('Claude declined to write this one. Try again or write it by hand.'), { status: 422 });
  if (msg.stop_reason === 'max_tokens') throw Object.assign(new Error('The draft came out too long and was cut off. Try again.'), { status: 502 });
  const text = msg.content.filter(b => b.type === 'text').map(b => b.text).join('');
  let data;
  try { data = JSON.parse(text); } catch { throw Object.assign(new Error('Claude sent back something unreadable. Try again.'), { status: 502 }); }

  // House rules, enforced: no em or en dashes, and links only to this country's posts.
  const slugs = new Set(posts.map(p => p.slug));
  const tidy = s => String(s || '').replace(/(\w)\s*–\s*(\w)/g, '$1 to $2').replace(/\s*[—–]\s*/g, ', ').replace(/\s+/g, ' ').trim();
  const links = s => s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, t, u) => {
    const slug = (u.match(/^(?:https?:\/\/(?:www\.)?niv\.travel)?\/posts\/([a-z0-9-]+)\/?$/) || [])[1];
    return slug && slugs.has(slug) ? `[${t}](/posts/${slug})` : t;
  });
  if (kind === 'facts') return { facts: data.facts.map(f => ({ label: tidy(f.label), value: tidy(f.value) })).filter(f => f.label && f.value).slice(0, 8) };
  return { content: data.blocks.map(b => b.type === 'heading' ? { type: 'heading', level: 'h2', text: tidy(b.text).replace(/\*+/g, '') } : { type: 'paragraph', text: links(tidy(b.text)) }).filter(b => b.text) };
}

module.exports = { generate };
