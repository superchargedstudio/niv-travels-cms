// LAB (local only): the single horizontal cards side by side (Tours with one tour, Card Highlight, one stay), rendered with the real code (lib/render.js for Tours,
// the Content list and Flights; lib/stays-lab.js for the stays prototypes), so sizes and spacing can be compared.
// GET /api/cards-lab → { html }
const fs = require('fs');
const path = require('path');
const { renderBlocks } = require('./render');
const { renderRows } = require('./stays-lab');

const POSTS = path.join(__dirname, '..', 'content', 'posts');
const read = f => JSON.parse(fs.readFileSync(path.join(POSTS, f), 'utf8'));

function handle() {
  const ok = b => (b.tours || []).filter(t => t && t.title && t.url && t.photo && t.text).length;
  const gyg = read('batumi.json').body.filter(b => b.type === 'gyg').sort((a, b) => ok(b) - ok(a))[0];
  const hl = read('bali-base-canggu-ubud-uluwatu.json').body.find(b => b.type === 'highlight' && b.url && b.subtitle);
  const list = read('uzbekistan-itinerary-travel-guide.json').body.find(b => b.type === 'tours' && b.links !== false);
  const photo = (read('belfast-travel-guide.json').hero || {}).src || '';
  const stays = [
    { name: 'Botanical Backpackers', mine: 'Where I stayed in Belfast', score: '9.7', text: 'Welcome to the friendliest and cosiest little hostel in Belfast, we really look forward to having you stay!', link: '#', photo, place: 'Belfast' },
    { name: 'Vagabonds', mine: 'Best social hostel', score: '9.0', text: 'A lively hostel near Queen\'s Quarter with a big common room and a garden.', link: '#', photo, place: 'Belfast' },
    { name: 'Global Village', mine: 'Cheapest beds', score: '8.4', text: 'Simple dorms close to the Botanic Gardens.', link: '#', photo, place: 'Belfast' },
  ];
  const tours = n => renderBlocks([{ ...gyg, tours: gyg.tours.slice(0, n), count: n }]);
  const sec = (k, title, html) => `<section class="cl" data-k="${k}"><p class="lab-v">${title}</p><article class="article">${html}</article></section>`;
  return {
    html: [
      sec('tour1', 'Tours: one tour', tours(1)),
      sec('lh', 'Card Highlight', renderBlocks([hl])),
      sec('stay1', 'Stays: one stay (prototype)', renderRows(stays.slice(0, 1), 'Belfast')),
    ].join('\n'),
  };
}

module.exports = { handle };
