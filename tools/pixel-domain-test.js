// Tracking pixels (GA4 + Meta) on scans, and own short-link domains through a fake Shipvolta API. Fake Stripe for Pro.
const { spawn } = require('child_process'), http = require('http'), fs = require('fs');
const PORT = 4731, B = 'http://127.0.0.1:' + PORT; let pass = 0, fail = 0; const ok = (c, m, x) => { c ? pass++ : fail++; console.log((c ? 'PASS ' : 'FAIL ') + m + (c || x === undefined ? '' : ' — ' + JSON.stringify(x).slice(0, 200))); };
const sessions = {}, SVD = {};
const fake = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { const u = q.url; r.setHeader('Content-Type', 'application/json');
  if (u.startsWith('/stripe/')) { if (q.method === 'POST' && u.endsWith('checkout/sessions')) { const f = new URLSearchParams(b), id = 'cs_' + Date.now(); sessions[id] = { id, status: 'complete', metadata: { user: f.get('metadata[user]') }, subscription: { id: 'sub_1', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 }, customer: 'cus_1', url: 'https://checkout.stripe.com/' + id }; return r.end(JSON.stringify(sessions[id])); }
    const m = u.match(/checkout\/sessions\/([^?]+)/); if (m) return r.end(JSON.stringify(sessions[m[1]] || { status: 'open' })); if (u.includes('subscriptions/')) return r.end(JSON.stringify({ id: 'sub_1', status: 'active', current_period_end: Math.floor(Date.now() / 1000) + 30 * 86400 })); r.statusCode = 404; return r.end('{}'); }
  const v = u.replace('/api/v1/', ''); const rec = d => ({ domain: d.name, status: d.status, error: d.error, records: [{ type: 'TXT', name: '_shipvolta.' + d.name, value: 'sv-tok' }, { type: 'CNAME', name: d.name, value: 'qrsmith.shipvolta.com' }] });
  if (q.method === 'POST' && v === 'domains') { const d = JSON.parse(b).domain; SVD[d] = { name: d, status: 'pending', error: null }; return r.end(JSON.stringify({ domain: rec(SVD[d]) })); }
  let m = v.match(/^domains\/([^/]+)\/verify$/); if (m) { const d = SVD[decodeURIComponent(m[1])]; d.status = 'active'; return r.end(JSON.stringify({ domain: rec(d) })); }
  m = v.match(/^domains\/([^/]+)$/); if (m && q.method === 'DELETE') { delete SVD[decodeURIComponent(m[1])]; return r.end('{"ok":true}'); }
  r.statusCode = 404; r.end('{}'); }); }).listen(4997);
fs.rmSync('/tmp/qrs-pd', { recursive: true, force: true });
const srv = spawn('node', ['server.js'], { env: { ...process.env, PORT, DATA_DIR: '/tmp/qrs-pd', PUBLIC_URL: B, STRIPE_SECRET_KEY: 'sk_test_x', STRIPE_API: 'http://127.0.0.1:4997/stripe/', SHIPVOLTA_API_KEY: 'svk_x', SHIPVOLTA_API: 'http://127.0.0.1:4997/api/v1/' }, stdio: 'ignore' });
const j = async (p, o = {}, t, hd = {}) => { const r = await fetch(B + p, { method: o.method || (o.body ? 'POST' : 'GET'), redirect: 'manual', headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}), ...hd }, body: o.body ? JSON.stringify(o.body) : undefined }); const txt = await r.text(); let d = {}; try { d = JSON.parse(txt); } catch (_) {} return { s: r.status, d, txt, loc: r.headers.get('location') }; };
(async () => { await new Promise(r => setTimeout(r, 900));
  let r = await j('/api/register', { body: { email: 'p@x.com', password: 'password1' } }); const T = r.d.token;
  const T2 = (await j('/api/register', { body: { email: 'q@x.com', password: 'password1' } })).d.token;
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'bella.com' }, opts: { ga: 'G-ABC1234' } } }, T); ok(r.s === 402, 'pixels need Pro');
  const sid = (await j('/api/billing/checkout', { body: {} }, T)).d.url.split('/').pop(); r = await j('/api/billing/confirm', { body: { session: sid } }, T); ok(r.d.plan === 'pro', 'now Pro');
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'bella.com' }, opts: { ga: 'bad' } } }, T); ok(r.s === 400 && /G-/.test(r.d.error), 'bad GA id refused');
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'bella.com' }, opts: { pixel: '12ab' } } }, T); ok(r.s === 400, 'bad pixel id refused');
  r = await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'bella.com' }, opts: { ga: 'g-abc1234', pixel: '123456789012345' } } }, T); const C = r.d.code || r.d;
  ok(r.s === 200 && C.opts.ga === 'G-ABC1234' && C.opts.pixel === '123456789012345', 'code with GA + Meta pixel', r.d);
  r = await j('/q/' + C.slug, {}, null, { 'User-Agent': 'Mozilla/5.0 (iPhone)' }); ok(r.s === 200 && r.txt.includes("gtag('config','G-ABC1234')") && r.txt.includes("fbq('init','123456789012345')") && r.txt.includes('https://bella.com'), 'scan page fires GA and Meta, then opens the link');
  ok(/location\.replace\("https:\/\/bella\.com\/?"\)/.test(r.txt) && /<noscript><meta http-equiv="refresh"/.test(r.txt), 'redirect also works without JavaScript');
  r = await j('/api/codes', {}, T); ok(r.d.codes.find(c => c.id === C.id).scans === 1, 'scan still counted');
  const plain = (await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'plain.com' } } }, T)).d; const P = plain.code || plain;
  r = await j('/q/' + P.slug, {}, null, { 'User-Agent': 'Mozilla/5.0' }); ok(r.s === 302 && /plain\.com/.test(r.loc), 'codes without pixels still redirect straight away');
  const LK = (await j('/api/codes', { body: { type: 'links', dynamic: true, content: { title: 'Bella', links: [{ label: 'Order', url: 'bella.com/o' }] }, opts: { ga: 'G-LINK123' } } }, T)).d; const L = LK.code || LK;
  r = await j('/q/' + L.slug, {}, null, { 'User-Agent': 'Mozilla/5.0' }); ok(r.s === 200 && r.txt.includes('G-LINK123') && r.txt.includes('Order'), 'landing pages carry the pixel too');
  // ---- domain ----
  r = await j('/api/me/domain', {}, T); ok(r.d.available && !r.d.domain, 'domain card available');
  r = await j('/api/me/domain', { body: { domain: 'qr.x.com' } }, T2); ok(r.s === 402, 'domain needs Pro');
  r = await j('/api/me/domain', { body: { domain: 'QR.Bella.com' } }, T); ok(r.d.domain.name === 'qr.bella.com' && r.d.domain.records.length === 2, 'domain added, records shown');
  r = await j('/api/codes', {}, T); ok(r.d.codes.find(c => c.id === P.id).short === B + '/q/' + P.slug, 'short link stays on qrsmith until the domain is live');
  r = await j('/api/me/domain/verify', { body: {} }, T); ok(r.d.domain.status === 'active', 'domain live');
  r = await j('/api/codes', {}, T); ok(r.d.codes.find(c => c.id === P.id).short === 'https://qr.bella.com/' + P.slug, 'short link now on the own domain');
  r = await j('/' + P.slug, {}, null, { 'X-Shipvolta-Domain': 'qr.bella.com', 'User-Agent': 'Mozilla/5.0' }); ok(r.s === 302 && /plain\.com/.test(r.loc), 'qr.bella.com/<code> works');
  const other = (await j('/api/codes', { body: { type: 'url', dynamic: true, content: { url: 'other.com' } } }, T2)).d; const O = other.code || other;
  r = await j('/' + O.slug, {}, null, { 'X-Shipvolta-Domain': 'qr.bella.com' }); ok(r.s === 404, 'someone else\'s code does not open on the domain');
  r = await j('/', {}, null, { 'X-Shipvolta-Domain': 'qr.bella.com' }); ok(r.s === 302 && r.loc === B, 'domain home goes to QRsmith');
  r = await j('/q/' + P.slug, {}, null, { 'User-Agent': 'Mozilla/5.0' }); ok(r.s === 302, 'old qrsmith link keeps working');
  r = await j('/api/me/domain', { method: 'DELETE' }, T); ok(r.d.domain === null && !SVD['qr.bella.com'], 'remove domain');
  console.log(`\n${pass} passed, ${fail} failed`); srv.kill(); fake.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });
