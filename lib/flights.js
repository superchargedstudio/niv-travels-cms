// Flights blocks: our own Skyscanner search card (rendered by flightsCard() in lib/render.js, run by public/site.js).
// A block is { type: 'flights', to: 'Tirana', code: 'TIA', heading?: 'Fly to Tirana' }. `code` is Skyscanner's place id:
// an airport (TIA), a city with several airports (LOND) or a country (ES). The editor sets it when a place is picked
// from Skyscanner's suggestions; a block saved with only a name gets its code here, on every editor save (server.js).
//
// Where the code comes from: Skyscanner's widget render page (widgets.skyscanner.net/widget-server/widgets/render)
// answers a destination name with the place it matched (Tirana → TIA). Their place search API blocks servers; this page
// doesn't. It only knows cities and airports: countries need the editor's suggestions (which ask Skyscanner directly).

const PARTNER = '4650230';
const RENDER = 'https://widgets.skyscanner.net/widget-server/widgets/render';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';

// Skyscanner is sometimes slow to answer: one more try before giving up.
async function resolve(name) {
  try { return await resolveOnce(name); }
  catch (e) { if (/doesn't know/.test(e.message)) throw e; return resolveOnce(name); }
}
async function resolveOnce(name) {
  const props = { widgetType: 'FlightSearchWidget', widgetProps: { locale: 'en-GB', market: 'US', currency: 'USD', mediaPartnerId: PARTNER, destinationName: name, flightType: 'return' } };
  const p = Buffer.from(encodeURIComponent(JSON.stringify(props))).toString('base64');
  const res = await fetch(`${RENDER}?widgetProps=${encodeURIComponent(p)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(30000) });
  if (!res.ok) throw new Error(`Skyscanner answered ${res.status}`);
  const m = (await res.text()).match(/"destination":\{"id":"[^"]*","name":"([^"]+)","code":"([A-Z0-9]{3,4})"\}/);
  if (!m) throw new Error(`Skyscanner doesn't know a place called "${name}"`);
  return { name: m[1], code: m[2] };
}

// The destination named in pasted Skyscanner widget code (data-destination-name), or null.
const fromWidget = html => /data-skyscanner-widget/.test(html || '') ? ((html.match(/data-destination-name\s*=\s*["']([^"']+)["']/) || [])[1] || null) : null;

// Walks any saved value (a post, a country) and gives every flights block with a name but no code its code.
// Failures are logged and skipped: the block then doesn't show on the site until it has one.
async function fillFlights(value) {
  const blocks = [];
  const walk = v => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { if (v.type === 'flights') blocks.push(v); else Object.values(v).forEach(walk); } };
  walk(value);
  let n = 0;
  for (const b of blocks) {
    if (!b.to || b.code) continue;
    try { b.code = (await resolve(b.to)).code; n++; } catch (e) { console.warn(`Flights to "${b.to}": ${e.message}`); }
  }
  return n;
}

module.exports = { resolve, fromWidget, fillFlights, PARTNER };
