// PROTOTYPE (local only): a Skyscanner flight search card in our own style. Backs /admin/flights-lab.html through
// /api/flights-lab. Nothing here is used by the site or the build. To remove: delete this file,
// public/admin/flights-lab.html and the /api/flights-lab line in server.js.
//
// What Skyscanner gives us: their widget is only a search form (no prices; prices need an approved API key).
// - The destination's code: their widget's render page (widgets.skyscanner.net/widget-server/widgets/render) turns
//   a destination name into { name, code } (Tirana → TIA). Their place search API blocks servers; this page doesn't.
// - The booking link: widget-server/v2.0/refer?…&mediaPartnerId=4650230 (what their Search button opens). It needs
//   origin and destination codes and redirects through our Impact link (skyscanner.pxf.io/c/4650230/…), so
//   searches are credited as before. The page's script builds it; this file only resolves the destination.

const PARTNER = '4650230';
const RENDER = 'https://widgets.skyscanner.net/widget-server/widgets/render';
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The box: a place name, or pasted Skyscanner widget code (its data-destination-name).
function parseInput(raw) {
  const s = String(raw || '').trim();
  if (!s) return { error: 'Type a destination (e.g. Tirana) or paste Skyscanner widget code.' };
  if (/data-skyscanner-widget/.test(s)) {
    const name = (s.match(/data-destination-name\s*=\s*["']([^"']+)["']/) || [])[1];
    return name ? { name, kind: 'Skyscanner widget code' } : { error: 'That widget code has no destination in it.' };
  }
  return { name: s.slice(0, 60), kind: 'Destination name' };
}

// Skyscanner's widget render page, asked for a destination by name: it answers with the place it matched.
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

// The card. Every word is in the HTML; the page's script fills in the visitor's airport and builds the link.
// Without the script the button still works: it opens Skyscanner's search for flights to the destination.
function render(dest) {
  const fallback = `https://skyscanner.pxf.io/c/${PARTNER}/1103262/13416?u=${encodeURIComponent(`https://www.skyscanner.com/transport/flights-to/${dest.code.toLowerCase()}/`)}`;
  return `<div class="fly" data-dest="${esc(dest.code)}" data-dest-name="${esc(dest.name)}">
<span class="fly__k">Fly to ${esc(dest.name)}</span>
<form class="fly__card" action="${esc(fallback)}" target="_blank">
  <div class="fly__route">
    <div class="fly__end fly__end--from"><label class="fly__l" for="fly-from">From</label><input class="fly__from" id="fly-from" name="from" placeholder="Your city" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="fly-sugg" required><span class="fly__code fly__code--from">···</span><ul class="fly__sugg" id="fly-sugg" role="listbox" hidden></ul></div>
    <span class="fly__plane" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"/></svg></span>
    <span class="fly__end fly__end--to"><span class="fly__l">To</span><b class="fly__to">${esc(dest.name)}</b><span class="fly__code">${esc(dest.code)}</span></span>
  </div>
  <div class="fly__opts">
    <span class="fly__trip" role="radiogroup" aria-label="Trip"><label><input type="radio" name="trip" value="return" checked><span>Return</span></label><label><input type="radio" name="trip" value="oneway"><span>One way</span></label></span>
    <label class="fly__f"><span class="fly__l">Depart</span><input type="date" name="out" required></label>
    <label class="fly__f fly__f--back"><span class="fly__l">Return</span><input type="date" name="back"></label>
  </div>
  <div class="fly__foot"><button class="fly__go" type="submit">Find flights</button><span class="fly__by">Prices and booking on Skyscanner</span></div>
</form>
</div>`;
}

// GET /api/flights-lab?input=… → { kind, dest, html } or { error }
async function handle(url) {
  const parsed = parseInput(url.searchParams.get('input'));
  if (parsed.error) return parsed;
  try {
    const dest = await resolve(parsed.name);
    return { kind: parsed.kind, dest, html: render(dest) };
  } catch (e) { return { error: e.message, kind: parsed.kind }; }
}

module.exports = { handle, parseInput, resolve };
