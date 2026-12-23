// API test for v2: new types, Pro options, password/expiry/limit, UTM and phone links, copy, folders, preview, Stripe checkout with a fake Stripe.
const { spawn } = require('child_process'), http = require('http'), fs = require('fs');
const PORT = 4730, B = 'http://127.0.0.1:' + PORT; let pass = 0, fail = 0;
const ok = (c, m) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m); };
const sessions = {};
const stripe = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { const u = q.url; r.setHeader('Content-Type', 'application/json');
  if (q.method === 'POST' && u.endsWith('checkout/sessions')) { const f = new URLSearchParams(b), id = 'cs_test_' + Date.now(); sessions[id] = { id, status: 'complete', metadata: { user: f.get('metadata[user]') }, subscription: { id: 'sub_1', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }, amount: f.get('line_items[0][price_data][unit_amount]') }; return r.end(JSON.stringify({ id, url: 'https://checkout.stripe.com/c/pay/' + id })); }
  const m = u.match(/checkout\/sessions\/([^?]+)/); if (m) return r.end(JSON.stringify(sessions[m[1]] || { status: 'open' }));
  if (u.includes('subscriptions/sub_1')) return r.end(JSON.stringify({ id: 'sub_1', status: 'active', cancel_at_period_end: q.method === 'POST', current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }));
  r.statusCode = 404; r.end('{}'); }); }).listen(4995);
fs.rmSync('/tmp/qrs-d2', { recursive: true, force: true });
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: '/tmp/qrs-d2', PUBLIC_URL: B, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_API: 'http://127.0.0.1:4995/' }, stdio: 'inherit' });
const IPH = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1', AND = 'Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile';
const j = async (p, o = {}, t) => { const r = await fetch(B + p, { method: o.method || (o.body ? 'POST' : 'GET'), redirect: 'manual', headers: { 'Content-Type': o.form ? 'application/x-www-form-urlencoded' : 'application/json', 'User-Agent': o.ua || IPH, ...(o.h || {}), ...(t ? { Authorization: 'Bearer ' + t } : {}) }, body: o.form || (o.body ? JSON.stringify(o.body) : undefined) }); const txt = await r.text(); let d = null; try { d = JSON.parse(txt); } catch (_) {} return { s: r.status, d, txt, loc: r.headers.get('location'), ck: r.headers.get('set-cookie') }; };
(async () => { await new Promise(r => setTimeout(r, 600));
  let r = await j('/api/register', { body: { email: 'p@x.com', password: 'password1' } }); const T = r.d.token;
  // new types
  r = await j('/api/codes', { body: { type: 'links', content: { title: 'Bella', bio: 'Pizza', color: '#0b6e4f', links: [{ label: 'Order', url: 'bella.com/order' }, { label: 'Insta', url: 'instagram.com/bella' }] } } }, T);
  ok(r.s === 200 && r.d.code.dynamic, 'links page code (always dynamic)'); const L = r.d.code;
  r = await j('/q/' + L.slug); ok(r.txt.includes('Bella') && r.txt.includes('https://bella.com/order') && r.txt.includes('#0b6e4f'), 'links page shows buttons and colour');
  r = await j('/api/codes', { body: { type: 'links', content: { title: 'X', links: [] } } }, T); ok(r.s === 400, 'links page needs a link');
  await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'bella.com' } } }, T);
  r = await j('/api/codes', { body: { type: 'app', content: { name: 'App', ios: 'apps.apple.com/app/id1', android: 'play.google.com/store/apps/details?id=x' } } }, T); ok(r.s === 402 && r.d.needPro, 'third dynamic blocked on Free');
  // go Pro through the fake Stripe
  r = await j('/api/billing/checkout', { body: {} }, T); ok(r.s === 200 && r.d.url.startsWith('https://checkout.stripe.com/'), 'checkout url'); const sid = r.d.url.split('/').pop();
  ok(sessions[sid].amount === '700', 'charges $7.00');
  r = await j('/api/billing/confirm', { body: { session: sid } }, T); ok(r.s === 200 && r.d.plan === 'pro', 'confirm → Pro');
  r = await j('/api/codes', { body: { type: 'app', content: { name: 'App', ios: 'apps.apple.com/app/id1', android: 'play.google.com/store/apps/details?id=x', other: 'app.com' } } }, T); ok(r.s === 200, 'app code on Pro'); const A = r.d.code;
  r = await j('/q/' + A.slug, { ua: IPH }); ok(r.loc === 'https://apps.apple.com/app/id1', 'iPhone → App Store');
  r = await j('/q/' + A.slug, { ua: AND }); ok(r.loc === 'https://play.google.com/store/apps/details?id=x', 'Android → Google Play');
  r = await j('/q/' + A.slug, { ua: 'Mozilla/5.0 (Windows NT 10.0) Chrome/120' }); ok(r.loc === 'https://app.com', 'computer → other link');
  r = await j('/api/codes', { body: { type: 'location', dynamic: true, content: { address: '10 Downing St, London' } } }, T); ok(r.s === 200, 'location code');
  r = await j('/q/' + r.d.code.slug); ok(r.loc.startsWith('https://www.google.com/maps/search/?api=1&query=10%20Downing'), 'location → Google Maps');
  r = await j('/api/codes', { body: { type: 'location', content: { lat: '200', lng: '1' } } }, T); ok(r.s === 400, 'bad latitude refused');
  r = await j('/api/codes', { body: { type: 'event', dynamic: true, content: { title: 'Launch', start: '2027-01-10T19:00', end: '2027-01-10T22:00', location: 'Bella', details: 'Drinks' } } }, T); ok(r.s === 200, 'event code'); const E = r.d.code;
  r = await j('/q/' + E.slug); ok(r.txt.includes('Launch') && r.txt.includes('Add to calendar') && r.txt.includes('calendar.google.com'), 'event page');
  r = await j('/q/' + E.slug + '?ics'); ok(r.txt.includes('BEGIN:VEVENT') && r.txt.includes('DTSTART:20270110T190000'), 'ics download');
  r = await j('/api/codes', { body: { type: 'event', content: { title: 'X', start: '2027-01-10T19:00', end: '2027-01-09T19:00' } } }, T); ok(r.s === 400, 'end before start refused');
  r = await j('/api/codes', { body: { type: 'coupon', content: { headline: 'Gift', offer: '20% off', code: 'HELLO20', until: '2030-01-01', url: 'bella.com', button: 'Order' } } }, T); ok(r.s === 200, 'coupon code');
  r = await j('/q/' + r.d.code.slug); ok(r.txt.includes('HELLO20') && r.txt.includes('20% off') && r.txt.includes('Valid until'), 'coupon page');
  r = await j('/api/codes', { body: { type: 'vcard', dynamic: true, content: { first: 'Ana', mobile: '+44 1', email: 'a@b.co' } } }, T); r = await j('/q/' + r.d.code.slug); ok(r.txt.includes('Save contact') && r.txt.includes('mailto:a@b.co'), 'vcard page');
  // Pro options
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, folder: 'Shop', content: { url: 'bella.com/menu' }, opts: { password: 'secret1', utm: { source: 'poster', medium: 'qr' }, android: 'bella.com/android' } } }, T); ok(r.s === 200 && r.d.code.opts.password && r.d.code.folder === 'Shop', 'url with password, UTM, folder'); const P = r.d.code;
  ok(!JSON.stringify(r.d).includes('secret1'), 'password never returned');
  r = await j('/q/' + P.slug); ok(r.s === 200 && r.txt.includes('Protected') && !r.loc, 'asks for password');
  r = await j('/q/' + P.slug, { method: 'POST', form: 'pw=wrong' }); ok(r.s === 401, 'wrong password refused');
  r = await j('/q/' + P.slug, { method: 'POST', form: 'pw=secret1' }); ok(r.s === 302 && r.loc === 'https://bella.com/menu?utm_source=poster&utm_medium=qr', 'right password → link with UTM');
  r = await j('/q/' + P.slug, { method: 'POST', form: 'pw=secret1', ua: AND }); ok(r.loc === 'https://bella.com/android?utm_source=poster&utm_medium=qr', 'Android link + UTM');
  r = await j('/api/codes/' + P.id, { method: 'PUT', body: { opts: { keepPassword: false, maxScans: 3 } } }, T); ok(r.s === 200 && !r.d.code.opts.password && r.d.code.opts.maxScans === 3, 'remove password, add scan limit');
  r = await j('/q/' + P.slug); ok(r.s === 302, 'scan 3 of 3 works'); r = await j('/q/' + P.slug); ok(r.s === 410 && r.txt.includes('limit'), 'over the limit → limit page');
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'bella.com/sale' }, opts: { expires: '2020-01-01', expiredUrl: 'bella.com' } } }, T); r = await j('/q/' + r.d.code.slug); ok(r.loc === 'https://bella.com', 'expired → fallback link');
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'bella.com/sale' }, opts: { expires: '2020-01-01' } } }, T); r = await j('/q/' + r.d.code.slug); ok(r.s === 410 && r.txt.includes('ended'), 'expired → ended page');
  // copy + csv + bulk
  r = await j(`/api/codes/${L.id}/copy`, { body: {} }, T); ok(r.s === 200 && r.d.code.slug !== L.slug && r.d.code.name.includes('(copy)'), 'copy gets its own short link');
  r = await fetch(B + `/api/codes/${A.id}/scans.csv`, { headers: { Authorization: 'Bearer ' + T } }); ok(r.status === 200 && (await r.text()).startsWith('"time"'), 'CSV export on Pro');
  r = await j('/api/bulk', { body: { lines: 'Table 1, bella.com/t1\nTable 2, bella.com/t2' } }, T); ok(r.s === 200 && r.d.codes.length === 2, 'bulk on Pro');
  r = await j(`/api/codes/${A.id}/stats?days=365&tz=-330`, {}, T); ok(r.s === 200 && r.d.stats.hours.length === 24 && r.d.days === 365, 'stats with hours, 1 year on Pro');
  // free user gating
  const F = (await j('/api/register', { body: { email: 'f@x.com', password: 'password1' } })).d.token;
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'a.com' }, opts: { password: 'x' } } }, F); ok(r.s === 402, 'password needs Pro');
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'a.com' }, opts: { utm: { source: 'x' } } } }, F); ok(r.s === 402, 'UTM needs Pro');
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'a.com' }, opts: { expires: '', maxScans: '', utm: {} } } }, F); ok(r.s === 200, 'empty options fine on Free');
  // preview + design cleaning
  r = await j('/api/preview', { body: { type: 'coupon', content: { offer: 'Free drink', code: 'X1' } } }); ok(r.s === 200 && r.d.html.includes('Free drink'), 'preview endpoint');
  r = await j('/api/codes', { body: { type: 'url', content: { url: 'a.com' }, design: { style: 'fluid', eyeFrame: 'leaf', eyeBall: 'diamond', gradient: 'radial', fg: '#112233', fg2: '#445566', bg: 'transparent', frame: 'bubble', frameText: 'HI', evil: '<script>' } } }, F);
  ok(r.d.code.design.style === 'fluid' && r.d.code.design.bg === 'transparent' && r.d.code.design.frame === 'bubble' && !('evil' in r.d.code.design), 'new design fields kept, junk dropped');
  r = await j('/api/billing/cancel', { body: {} }, T); ok(r.s === 200 && r.d.cancelled, 'cancel Pro');
  console.log(`\n${pass} passed, ${fail} failed`); srv.kill(); stripe.close(); process.exit(fail ? 1 : 0);
})();
