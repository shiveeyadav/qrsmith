// QRsmith — QR codes with logos and colours, and dynamic QR codes you can edit after printing, with scan stats.
// A clone of QR-Code-Generator.com / Beaconstac. Zero dependencies: Node 18+. Data in DATA_DIR (db.json + uploaded menus/files).
//
//   PUBLIC_URL          public address; dynamic codes point to PUBLIC_URL/q/<code>, e.g. https://qrsmith.shipvolta.com
//   STRIPE_SECRET_KEY   Pro plan through Stripe Checkout; CURRENCY (default usd), PRO_PRICE (default 7)
//   RESEND_API_KEY, MAIL_FROM   password reset e-mails
//   FREE_DYNAMIC        dynamic codes on the free plan (default 2)
const http = require('http'), crypto = require('crypto'), fs = require('fs'), path = require('path'), zlib = require('zlib');

const PORT = process.env.PORT || 3000, DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data'), PUB = path.join(__dirname, 'public'), FILES = path.join(DATA_DIR, 'files');
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const STRIPE = process.env.STRIPE_SECRET_KEY || '', CURRENCY = (process.env.CURRENCY || 'usd').toLowerCase();
const RESEND = process.env.RESEND_API_KEY || '', MAIL_FROM = process.env.MAIL_FROM || 'QRsmith <onboarding@resend.dev>';
const PLANS = { free: { name: 'Free', price: 0, dynamic: +(process.env.FREE_DYNAMIC || 2), statsDays: 30 }, pro: { name: 'Pro', price: +(process.env.PRO_PRICE || 7), dynamic: 100000, statsDays: 3650 } };
fs.mkdirSync(FILES, { recursive: true });

// ---------- tiny JSON database ----------
const DB = path.join(DATA_DIR, 'db.json');
let db = { users: {}, sessions: {}, codes: {}, slugs: {}, scans: {}, resets: {}, files: {} };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DB, 'utf8')) }; } catch (_) {}
let dirty = false; const save = () => { dirty = true; };
setInterval(() => { if (!dirty) return; dirty = false; fs.writeFileSync(DB + '.tmp', JSON.stringify(db)); fs.renameSync(DB + '.tmp', DB); }, 1000).unref();
process.on('SIGTERM', () => { try { fs.writeFileSync(DB, JSON.stringify(db)); } catch (_) {} process.exit(0); });

const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + crypto.scryptSync(pw, salt, 32).toString('hex');
const checkPw = (pw, h) => { const [salt, x] = String(h).split(':'); if (!salt || !x) return false; return crypto.timingSafeEqual(Buffer.from(x, 'hex'), Buffer.from(crypto.scryptSync(pw, salt, 32).toString('hex'), 'hex')); };
const id = (n = 8) => crypto.randomBytes(n).toString('base64url');
const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f]/g, '').trim().slice(0, n);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const slug = () => { const A = 'abcdefghijkmnpqrstuvwxyz23456789'; for (;;) { let s = ''; for (let i = 0; i < 6; i++) s += A[crypto.randomInt(A.length)]; if (!db.slugs[s]) return s; } };

// ---------- plans and billing ----------
const planOf = u => (u && u.plan === 'pro' && (u.planUntil || 0) > Date.now() ? 'pro' : 'free');
async function stripe(p, form) {
  const r = await fetch((process.env.STRIPE_API || 'https://api.stripe.com/v1/') + p, { method: form ? 'POST' : 'GET', headers: { Authorization: 'Bearer ' + STRIPE, ...(form ? { 'Content-Type': 'application/x-www-form-urlencoded' } : {}) }, body: form ? new URLSearchParams(form) : undefined });
  const j = await r.json(); if (!r.ok) throw new Error((j.error && j.error.message) || 'Payment provider error'); return j;
}
const periodEnd = s => ((s.current_period_end || (s.items && s.items.data && s.items.data[0] && s.items.data[0].current_period_end) || 0) * 1000);
async function refreshPlan(u) { if (!STRIPE || !u.sub || (u.checkedAt || 0) > Date.now() - 6 * 36e5) return; u.checkedAt = Date.now();
  try { const s = await stripe('subscriptions/' + encodeURIComponent(u.sub)); if (['active', 'trialing'].includes(s.status)) u.planUntil = periodEnd(s) + 6 * 36e5; else if (['canceled', 'unpaid', 'incomplete_expired'].includes(s.status)) u.planUntil = 0; save(); } catch (_) {} }
async function mail(to, subject, html) { if (!RESEND || !to) return false; try { const r = await fetch(process.env.RESEND_API || 'https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + RESEND, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, html }), signal: AbortSignal.timeout(10000) }); return r.ok; } catch (_) { return false; } }

// ---------- codes ----------
// type: url | text | wifi | vcard | email | phone | sms | whatsapp | file. Wi-Fi and plain text are always static (phones read them directly).
const TYPES = ['url', 'text', 'wifi', 'vcard', 'email', 'phone', 'sms', 'whatsapp', 'file', 'links', 'app', 'location', 'event', 'coupon'];
const STATIC_ONLY = ['wifi', 'text'], DYNAMIC_ONLY = ['file', 'links', 'app', 'coupon'];
const HTTP = /^https?:\/\/[^\s]+\.[^\s]+/i, fixUrl = u => { u = clean(u, 2000); return u && !/^[a-z][a-z0-9+.-]*:/i.test(u) ? 'https://' + u : u; }, HEX = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : '';
function cleanContent(type, c = {}) {
  const o = {}; const s = (k, n) => { o[k] = clean(c[k], n); };
  if (type === 'url') { s('url', 2000); if (o.url && !/^[a-z][a-z0-9+.-]*:/i.test(o.url)) o.url = 'https://' + o.url; if (!/^https?:\/\/[^\s]+\.[^\s]+/i.test(o.url)) throw new Error('Enter a website address, like example.com'); }
  else if (type === 'text') { s('text', 1500); if (!o.text) throw new Error('Type some text.'); }
  else if (type === 'wifi') { s('ssid', 64); s('password', 64); o.security = ['WPA', 'WEP', 'nopass'].includes(c.security) ? c.security : 'WPA'; o.hidden = !!c.hidden; if (!o.ssid) throw new Error('Enter the Wi-Fi name.'); }
  else if (type === 'vcard') { ['first', 'last', 'org', 'title', 'phone', 'mobile', 'email', 'website', 'address'].forEach(k => s(k, 200)); if (!o.first && !o.last && !o.org) throw new Error('Enter a name or a company.'); }
  else if (type === 'email') { s('to', 200); s('subject', 200); s('body', 1000); if (!EMAIL.test(o.to)) throw new Error('Enter an e-mail address.'); }
  else if (type === 'phone') { s('phone', 40); if (!/\d{3,}/.test(o.phone)) throw new Error('Enter a phone number.'); }
  else if (type === 'sms') { s('phone', 40); s('message', 500); if (!/\d{3,}/.test(o.phone)) throw new Error('Enter a phone number.'); }
  else if (type === 'whatsapp') { s('phone', 40); s('message', 500); o.phone = o.phone.replace(/[^\d]/g, ''); if (o.phone.length < 6) throw new Error('Enter the WhatsApp number with country code, like 447700900123.'); }
  else if (type === 'links') { s('title', 80); s('bio', 240); o.color = HEX(c.color) || '#1f3fff';
    o.links = (Array.isArray(c.links) ? c.links : []).slice(0, 12).map(l => ({ label: clean(l && l.label, 60), url: fixUrl(l && l.url) })).filter(l => l.label || l.url);
    if (!o.title) throw new Error('Give your page a title.'); if (!o.links.length) throw new Error('Add at least one link.');
    for (const l of o.links) { if (!HTTP.test(l.url) && !/^(mailto|tel):/.test(l.url)) throw new Error(`"${l.label || l.url}" needs a web address, like example.com`); if (!l.label) l.label = l.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40); } }
  else if (type === 'app') { s('name', 80); o.ios = fixUrl(c.ios); o.android = fixUrl(c.android); o.other = fixUrl(c.other);
    for (const k of ['ios', 'android', 'other']) if (o[k] && !HTTP.test(o[k])) throw new Error('Store links must be web addresses.');
    if (!o.ios && !o.android) throw new Error('Add the App Store or Google Play link.'); }
  else if (type === 'location') { s('address', 200); s('lat', 20); s('lng', 20);
    if (o.lat || o.lng) { if (!(Math.abs(+o.lat) <= 90 && Math.abs(+o.lng) <= 180 && o.lat !== '' && o.lng !== '')) throw new Error('Latitude and longitude look wrong.'); }
    else if (!o.address) throw new Error('Enter an address or a place name.'); }
  else if (type === 'event') { s('title', 120); s('location', 200); s('details', 600); s('start', 16); s('end', 16);
    const dt = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/; if (!o.title) throw new Error('Name your event.'); if (!dt.test(o.start)) throw new Error('Pick when it starts.');
    if (o.end && !dt.test(o.end)) o.end = ''; if (o.end && o.end < o.start) throw new Error('The end is before the start.'); }
  else if (type === 'coupon') { s('headline', 80); s('offer', 120); s('code', 40); s('until', 10); s('url', 2000); s('button', 30); s('terms', 400); o.color = HEX(c.color) || '#b4261e';
    if (o.url) { o.url = fixUrl(o.url); if (!HTTP.test(o.url)) throw new Error('The shop link must be a web address.'); }
    if (!o.offer) throw new Error('Write the offer, like 20% off your next coffee.'); }
  else if (type === 'file') { s('file', 40); s('title', 120); if (!db.files[o.file]) throw new Error('Upload a file first.'); }
  else throw new Error('Unknown type.');
  return o;
}
const vEsc = v => String(v || '').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
function vcard(c) { return ['BEGIN:VCARD', 'VERSION:3.0', `N:${vEsc(c.last)};${vEsc(c.first)};;;`, `FN:${vEsc([c.first, c.last].filter(Boolean).join(' ') || c.org)}`, c.org && `ORG:${vEsc(c.org)}`, c.title && `TITLE:${vEsc(c.title)}`,
  c.phone && `TEL;TYPE=WORK,VOICE:${vEsc(c.phone)}`, c.mobile && `TEL;TYPE=CELL:${vEsc(c.mobile)}`, c.email && `EMAIL:${vEsc(c.email)}`, c.website && `URL:${vEsc(c.website)}`, c.address && `ADR;TYPE=WORK:;;${vEsc(c.address)};;;;`, 'END:VCARD'].filter(Boolean).join('\r\n'); }
// where a scan of a dynamic code goes
function target(code, req) { const c = code.content || {};
  switch (code.type) {
    case 'url': { let u = c.url; const o = code.opts || {}, ua = String(req.headers['user-agent'] || '');
      if (o.ios && /iPhone|iPad|iPod/.test(ua)) u = o.ios; else if (o.android && /Android/.test(ua)) u = o.android;
      return withUtm(u, o.utm); }
    case 'app': { const ua = String(req.headers['user-agent'] || ''); if (/iPhone|iPad|iPod|Macintosh/.test(ua) && c.ios) return c.ios; if (/Android/.test(ua) && c.android) return c.android; return c.other || null; }
    case 'location': return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.lat ? c.lat + ',' + c.lng : c.address);
    case 'email': return `mailto:${c.to}?${new URLSearchParams({ ...(c.subject ? { subject: c.subject } : {}), ...(c.body ? { body: c.body } : {}) }).toString().replace(/\+/g, '%20')}`;
    case 'phone': return 'tel:' + c.phone.replace(/[^\d+]/g, '');
    case 'sms': return 'sms:' + c.phone.replace(/[^\d+]/g, '') + (c.message ? '?&body=' + encodeURIComponent(c.message) : '');
    case 'whatsapp': return 'https://wa.me/' + c.phone + (c.message ? '?text=' + encodeURIComponent(c.message) : '');
    default: return null; // vcard, file, links, event, coupon: served as a page
  } return null; }
function ics(code) { const c = code.content; return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//QRsmith//EN', 'BEGIN:VEVENT', 'UID:' + code.id + '@qrsmith', 'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z', 'DTSTART:' + c.start.replace(/[-:]/g, '') + '00', c.end && 'DTEND:' + c.end.replace(/[-:]/g, '') + '00', 'SUMMARY:' + vEsc(c.title), c.location && 'LOCATION:' + vEsc(c.location), c.details && 'DESCRIPTION:' + vEsc(c.details), 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n'); }
// the page a scan opens for codes that show a page instead of redirecting (also used for the live preview in the editor)
function landing(code) { const c = code.content || {}, col = c.color || (code.design && code.design.fg), L = (st, t, b, cc) => ({ st, t, b, c: cc });
      if (code.type === 'vcard') { const name = [c.first, c.last].filter(Boolean).join(' ') || c.org;
        const init = (name || '?').split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
        return L(200, name, `<div class="c hero"><div class="av">${esc(init)}</div><h1>${esc(name)}</h1>${c.title || c.org ? `<p class="sub">${esc([c.title, c.org].filter(Boolean).join(' · '))}</p>` : ''}<a class="b wide" href="/q/${code.slug}?vcf">Save contact</a></div><div class="c list">${c.mobile ? row('tel:' + c.mobile.replace(/[^\d+]/g, ''), 'Mobile', c.mobile) : ''}${c.phone ? row('tel:' + c.phone.replace(/[^\d+]/g, ''), 'Work', c.phone) : ''}${c.email ? row('mailto:' + c.email, 'E-mail', c.email) : ''}${c.website ? row(fixUrl(c.website), 'Website', c.website) : ''}${c.address ? row('https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.address), 'Address', c.address) : ''}</div>`, col);
      }
      if (code.type === 'links') return L(200, c.title, `<div class="c hero"><div class="av">${esc(c.title.slice(0, 1).toUpperCase())}</div><h1>${esc(c.title)}</h1>${c.bio ? `<p class="sub">${esc(c.bio)}</p>` : ''}</div>${c.links.map(l => `<a class="b wide big" href="${esc(l.url)}" rel="noopener">${esc(l.label)}</a>`).join('')}`, c.color);
      if (code.type === 'event') {
        const when = d => new Date(d + ':00Z').toLocaleString('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        const g = 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(c.title) + '&dates=' + c.start.replace(/[-:]/g, '') + '00/' + (c.end || c.start).replace(/[-:]/g, '') + '00' + (c.location ? '&location=' + encodeURIComponent(c.location) : '') + (c.details ? '&details=' + encodeURIComponent(c.details) : '');
        return L(200, c.title, `<div class="c hero"><p class="kick">Event</p><h1>${esc(c.title)}</h1><p class="sub">${esc(when(c.start))}${c.end ? ' – ' + esc(when(c.end).replace(/^.*?, \d+ \w+ \d+,? /, '')) : ''}</p>${c.location ? `<p>📍 <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(c.location)}">${esc(c.location)}</a></p>` : ''}${c.details ? `<p>${esc(c.details).replace(/\n/g, '<br>')}</p>` : ''}<a class="b wide" href="/q/${code.slug}?ics">Add to calendar</a><a class="b wide ghost" href="${esc(g)}">Add to Google Calendar</a></div>`, col); }
      if (code.type === 'coupon') { const over = c.until && Date.parse(c.until + 'T23:59:59Z') < Date.now();
        return L(200, c.headline || c.offer, `<div class="c hero coupon"><p class="kick">${esc(c.headline || 'Special offer')}</p><h1>${esc(c.offer)}</h1>${c.code ? `<div class="code" onclick="navigator.clipboard&&navigator.clipboard.writeText(this.dataset.c);this.querySelector('small').textContent='Copied!'" data-c="${esc(c.code)}">${esc(c.code)}<small>Tap to copy</small></div>` : ''}${c.until ? `<p class="sub">${over ? 'This offer has ended.' : 'Valid until ' + esc(new Date(c.until + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}</p>` : ''}${c.url && !over ? `<a class="b wide" href="${esc(c.url)}">${esc(c.button || 'Use it now')}</a>` : ''}${c.terms ? `<p class="terms">${esc(c.terms)}</p>` : ''}</div>`, c.color); }
      if (code.type === 'file') { const f = (db.files || {})[c.file]; if (!f) return L(404, 'Gone', '<div class="c"><h1>This file is no longer available</h1></div>');
        const src = `/files/${c.file}/${encodeURIComponent(f.name)}`, img = /^image\//.test(f.type);
        return L(200, c.title || f.name, `<h1 class="ptitle">${esc(c.title || f.name)}</h1>${img ? `<img class="m" src="${src}" alt="${esc(c.title || f.name)}">` : `<iframe src="${src}#view=FitH" title="${esc(c.title || f.name)}"></iframe>`}<a class="b wide" href="${src}?dl=1">Download</a>`, col);
      }
      if (code.type === 'app') return L(200, c.name || 'Get the app', `<div class="c hero"><h1>${esc(c.name || 'Get the app')}</h1>${c.ios ? `<a class="b wide" href="${esc(c.ios)}">Download on the App Store</a>` : ''}${c.android ? `<a class="b wide" href="${esc(c.android)}">Get it on Google Play</a>` : ''}</div>`, col);
  return null; }
function withUtm(u, utm) { if (!utm || !(utm.source || utm.medium || utm.campaign)) return u; try { const x = new URL(u); for (const k of ['source', 'medium', 'campaign']) if (utm[k] && !x.searchParams.has('utm_' + k)) x.searchParams.set('utm_' + k, utm[k]); return x.toString(); } catch (_) { return u; } }
// Pro options on a dynamic code: password, end date, scan limit, UTM tags, phone-specific links
function cleanOpts(b = {}, old = {}) { const o = {};
  if (b.password) o.pw = hash(String(b.password).slice(0, 100)); else if (b.password === undefined && old.pw && b.keepPassword !== false) o.pw = old.pw;
  const ex = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(b.expires || '') ? b.expires + 'T23:59:59Z' : (b.expires || '')); if (ex) o.expires = ex; const eu = fixUrl(b.expiredUrl); if (eu && HTTP.test(eu)) o.expiredUrl = eu;
  const mx = Math.floor(+b.maxScans || 0); if (mx > 0) o.maxScans = Math.min(mx, 1e9);
  const utm = {}; for (const k of ['source', 'medium', 'campaign']) { const v = clean(b.utm && b.utm[k], 60).replace(/[^\w.\-+ ]/g, ''); if (v) utm[k] = v; } if (Object.keys(utm).length) o.utm = utm;
  const ga = clean(b.ga, 20).toUpperCase(); if (ga) { if (!/^G-[A-Z0-9]{4,15}$/.test(ga)) throw new Error('Google Analytics ID looks like G-XXXXXXX.'); o.ga = ga; }
  const px = clean(b.pixel, 24).replace(/\s/g, ''); if (px) { if (!/^\d{8,20}$/.test(px)) throw new Error('Meta Pixel ID is a number, like 123456789012345.'); o.pixel = px; }
  for (const k of ['ios', 'android']) { const v = fixUrl(b[k]); if (v) { if (!HTTP.test(v)) throw new Error('Phone links must be web addresses.'); o[k] = v; } }
  return o; }
const optsOut = o => ({ password: !!(o && o.pw), expires: (o && o.expires) || null, expiredUrl: (o && o.expiredUrl) || '', maxScans: (o && o.maxScans) || 0, utm: (o && o.utm) || {}, ios: (o && o.ios) || '', ga: (o && o.ga) || '', pixel: (o && o.pixel) || '', android: (o && o.android) || '' });
const usesPro = o => !!(o.pw || o.expires || o.maxScans || o.utm || o.ios || o.android || o.ga || o.pixel);
const pubCode = (code, req) => ({ opts: optsOut(code.opts), folder: code.folder || '', id: code.id, name: code.name, type: code.type, content: code.content, dynamic: !!code.dynamic, slug: code.slug, short: code.dynamic ? (liveDomain(code.owner) ? 'https://' + liveDomain(code.owner) + '/' + code.slug : base(req) + '/q/' + code.slug) : '', design: code.design || {}, paused: !!code.paused, scans: code.scans || 0, created: code.created, updated: code.updated });
function cleanDesign(d = {}) { const col = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : null, pick = (v, list) => list.includes(v) ? v : list[0];
  return { fg: col(d.fg) || '#111111', fg2: col(d.fg2) || '', gradient: pick(d.gradient, ['none', 'linear', 'radial']), angle: Math.round(+d.angle || 0) % 360, bg: d.bg === 'transparent' ? 'transparent' : col(d.bg) || '#ffffff',
    eyeColor: col(d.eyeColor) || '', ballColor: col(d.ballColor) || '', style: pick(d.style, ['square', 'rounded', 'dots', 'fluid', 'classy', 'diamond', 'bars']),
    eyeFrame: pick(d.eyeFrame || d.eyes, ['square', 'rounded', 'circle', 'leaf']), eyeBall: pick(d.eyeBall || d.eyes, ['square', 'rounded', 'circle', 'leaf', 'diamond']),
    logo: typeof d.logo === 'string' && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(d.logo) && d.logo.length < 300e3 ? d.logo : '',
    frame: pick(d.frame, ['none', 'banner', 'top', 'bubble', 'badge', 'scan', 'menu', 'wifi']), frameText: clean(d.frameText, 30), frameColor: col(d.frameColor) || '' }; }

// ---------- scans ----------
function device(ua) { ua = String(ua || ''); const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const dev = /iPad|Tablet/.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/.test(ua) ? 'Phone' : 'Computer';
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Other'; return { os, dev, browser }; }
const BOT = /bot|crawl|spider|preview|facebookexternalhit|slurp|WhatsApp\/|TelegramBot|Discordbot|curl|wget|python-requests|HeadlessChrome/i;
// Tracking pixels (Pro): every scan is also sent to the owner's Google Analytics 4 and/or Meta Pixel as a "qr_scan" event.
function pixels(o, code) { if (!o || !(o.ga || o.pixel)) return ''; const n = JSON.stringify(code.name || '').replace(/</g, '\\u003c');
  return (o.ga ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${o.ga}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${o.ga}');gtag('event','qr_scan',{qr_name:${n}});</script>` : '')
    + (o.pixel ? `<script>!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init','${o.pixel}');fbq('track','PageView');fbq('trackCustom','QRScan',{qr_name:${n}});</script>` : ''); }
function recordScan(code, req) {
  const ua = req.headers['user-agent'] || ''; if (BOT.test(ua)) return;
  const d = device(ua), country = String(req.headers['cf-ipcountry'] || req.headers['x-country'] || '').toUpperCase().slice(0, 2), lang = String(req.headers['accept-language'] || '').split(',')[0].slice(0, 10);
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim(), visitor = crypto.createHash('sha256').update(ip + '|' + ua + '|' + new Date().toISOString().slice(0, 10)).digest('base64url').slice(0, 10);
  const list = db.scans[code.id] = db.scans[code.id] || []; list.push({ t: Date.now(), ...d, country: /^[A-Z]{2}$/.test(country) && country !== 'XX' ? country : '', lang, v: visitor });
  if (list.length > 20000) list.splice(0, list.length - 20000); code.scans = (code.scans || 0) + 1; save();
}
function stats(code, days) {
  const since = Date.now() - days * 864e5, list = (db.scans[code.id] || []).filter(s => s.t >= since), by = k => { const m = {}; list.forEach(s => { const v = s[k] || 'Unknown'; m[v] = (m[v] || 0) + 1; }); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const daily = {}; for (let i = Math.min(days, 30) - 1; i >= 0; i--) daily[new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)] = 0; list.forEach(s => { const k = new Date(s.t).toISOString().slice(0, 10); if (k in daily) daily[k]++; });
  const off = +arguments[2] || 0, hours = Array(24).fill(0); list.forEach(s => { hours[new Date(s.t - off * 6e4).getUTCHours()]++; });
  return { hours, total: list.length, unique: new Set(list.map(s => s.v)).size, daily: Object.entries(daily), os: by('os'), device: by('dev'), browser: by('browser'), country: by('country'), lang: by('lang'), last: list.slice(-20).reverse() };
}

// ---------- http helpers ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain', '.xml': 'application/xml' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
// Custom short-link domain (Pro), e.g. qr.theirshop.com/abc12, added on Shipvolta through its API (SHIPVOLTA_API_KEY).
const SV_KEY = process.env.SHIPVOLTA_API_KEY || '', SV_API = (process.env.SHIPVOLTA_API || 'https://shipvolta.com/api/v1/').replace(/\/?$/, '/');
async function sv(method, path, body) { const r = await fetch(SV_API + path, { method, headers: { Authorization: 'Bearer ' + SV_KEY, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(50000) });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(new Error(j.error || 'The domain service did not answer. Try again.'), { status: r.status }); return j; }
const domainOwner = req => { const h = String(req.headers['x-shipvolta-domain'] || '').toLowerCase().replace(/:\d+$/, ''); if (!h) return null; return Object.values(db.users).find(u => u.domain && u.domain.name === h && u.domain.status === 'active') || null; };
const liveDomain = email => { const u = db.users[email]; return u && u.domain && u.domain.status === 'active' && planOf(u) === 'pro' ? u.domain.name : null; };
const domOut = u => u.domain ? { name: u.domain.name, status: u.domain.status, error: u.domain.error || null, records: u.domain.records || [] } : null;
const base = req => PUBLIC_URL || ((req.headers['x-forwarded-proto'] || 'http').split(',')[0] + '://' + req.headers.host);
const rate = new Map(); const limited = (k, max, ms) => { const a = (rate.get(k) || []).filter(t => Date.now() - t < ms); if (a.length >= max) return true; a.push(Date.now()); rate.set(k, a); return false; };
const meOut = u => { const p = planOf(u); return { email: u.email, name: u.name || '', plan: p, planUntil: p === 'pro' ? u.planUntil : null, cancelled: !!u.cancelled, dynamicLimit: PLANS[p].dynamic, dynamicUsed: Object.values(db.codes).filter(c => c.owner === u.email && c.dynamic).length, email_on: !!RESEND }; };
const row = (href, k, v) => `<a class="row" href="${esc(href)}"><small>${esc(k)}</small><span>${esc(v)}</span></a>`;
const page = (title, body, color) => { color = HEX(color) && color.toLowerCase() !== '#ffffff' ? color : '#1f3fff'; return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex"><meta name="theme-color" content="${color}"><style>
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#eef1f5;color:#101418;min-height:100vh}
.band{height:150px;background:${color};background-image:radial-gradient(circle at 20% 20%,rgba(255,255,255,.18) 0 60px,transparent 61px),radial-gradient(circle at 85% 70%,rgba(255,255,255,.12) 0 90px,transparent 91px)}
.w{max-width:520px;margin:-110px auto 0;padding:0 16px 40px;position:relative}h1{font-size:26px;line-height:1.15;margin:6px 0 6px}.ptitle{color:#fff;margin:0 0 14px}
.c{background:#fff;border-radius:20px;padding:22px;box-shadow:0 10px 30px -12px rgba(16,20,24,.25);margin-bottom:12px}.hero{text-align:center}.sub{color:#5b6573;margin:0 0 14px}.kick{text-transform:none;font-weight:700;color:${color};margin:0}
.av{width:84px;height:84px;border-radius:50%;background:${color};color:#fff;font:800 32px/84px system-ui;margin:-64px auto 10px;border:4px solid #fff}
.b{display:block;background:${color};color:#fff;padding:14px 18px;border-radius:14px;text-decoration:none;font-weight:700;text-align:center;margin:10px 0 0;font-size:16px;cursor:pointer}.b.ghost{background:#fff;color:${color};border:2px solid ${color}}.b.big{background:#fff;color:#101418;box-shadow:0 2px 0 rgba(0,0,0,.06);border:1.5px solid #dde3ea;padding:16px}
.list{padding:6px 18px}.row{display:flex;flex-direction:column;padding:12px 0;border-bottom:1px solid #eef1f5;color:inherit;text-decoration:none}.row:last-child{border:0}.row small{color:#5b6573}.row span{font-weight:600;word-break:break-word}
.code{border:2.5px dashed ${color};border-radius:14px;padding:14px;font:800 26px ui-monospace,Menlo,monospace;letter-spacing:.08em;margin:14px 0;cursor:pointer}.code small{display:block;font:500 12px system-ui;letter-spacing:0;color:#5b6573}.coupon h1{font-size:34px}.terms{font-size:12px;color:#5b6573;margin-top:16px}
iframe,img.m{width:100%;border:0;border-radius:16px;background:#fff;display:block}iframe{height:72vh}.f{font-size:12px;color:#5b6573;text-align:center;margin-top:22px}.f a{color:inherit}
</style></head><body><div class="band"></div><div class="w">${body}<p class="f">Made with <a href="/">QRsmith</a> · <a href="/">Make your own QR code</a></p></div></body></html>`; };

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname, ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
  try {
    // ---------- dynamic code scans ----------
    const DO = domainOwner(req); let qm = p.match(/^\/q\/([a-z0-9]{4,12})\/?$/);
    if (DO) { const dm = p.match(/^\/(?:q\/)?([a-z0-9]{4,12})\/?$/), dc = dm && db.codes[db.slugs[dm[1]]];
      if (dc && dc.owner === DO.email) qm = dm; else if (!p.startsWith('/files/')) { res.writeHead(dm ? 404 : 302, dm ? { 'Content-Type': 'text/plain' } : { Location: PUBLIC_URL || 'https://qrsmith.shipvolta.com' }); return res.end(dm ? 'This QR code does not exist.' : ''); } }
    if (qm) { const code = db.codes[db.slugs[qm[1]]], html = (st, t, b, col) => { res.writeHead(st, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(page(t, b, col)); };
      if (!code) return html(404, 'Code not found', '<div class="c"><h1>This QR code does not exist</h1><p>It may have been deleted by its owner.</p></div>');
      if (code.paused) return html(200, 'Paused', '<div class="c"><h1>This QR code is paused</h1><p>Its owner has switched it off for now. Please try again later.</p></div>');
      const o = code.opts || {}, col = (code.content && code.content.color) || (code.design && code.design.fg);
      if (o.expires && Date.now() > o.expires) { if (o.expiredUrl) { res.writeHead(302, { Location: o.expiredUrl, 'Cache-Control': 'no-store' }); return res.end(); } return html(410, 'Ended', '<div class="c"><h1>This has ended</h1><p>The QR code you scanned was set to stop on ' + new Date(o.expires).toUTCString().slice(0, 16) + '.</p></div>'); }
      if (o.maxScans && (code.scans || 0) >= o.maxScans) return html(410, 'Limit reached', '<div class="c"><h1>This code has reached its limit</h1><p>It could be scanned ' + o.maxScans + ' times and all of them have been used.</p></div>');
      const sub = url.searchParams.has('vcf') || url.searchParams.has('ics');
      if (o.pw) { let ok = false, bad = false;
        if (req.method === 'POST') { let raw = ''; for await (const ch of req) { raw += ch; if (raw.length > 4000) break; } const pw = new URLSearchParams(raw).get('pw') || '';
          if (limited('qpw:' + ip, 20, 6e5)) return html(429, 'Wait', '<div class="c"><h1>Too many tries</h1><p>Wait a few minutes and try again.</p></div>');
          ok = checkPw(pw, o.pw); bad = !ok; }
        else if (sub) { const ck = String(req.headers.cookie || '').match(new RegExp('qp_' + code.slug + '=([\\w-]+)')); ok = !!(ck && ck[1] === crypto.createHmac('sha256', o.pw).update(code.slug).digest('base64url').slice(0, 20)); }
        if (!ok) return html(bad ? 401 : 200, 'Protected', `<form class="c" method="post"><h1>🔒 Protected</h1><p>Enter the password to continue.</p><input name="pw" type="password" autofocus required autocomplete="off" style="width:100%;font-size:17px;padding:12px;border:1.5px solid #cbd5e1;border-radius:10px"><p style="color:#c62828">${bad ? 'Wrong password. Try again.' : ''}</p><button class="b" style="border:0;width:100%">Open</button></form>`, col);
        res.setHeader('Set-Cookie', `qp_${code.slug}=${crypto.createHmac('sha256', o.pw).update(code.slug).digest('base64url').slice(0, 20)}; Path=/q/${code.slug}; HttpOnly; Secure; SameSite=Lax; Max-Age=3600`); }
      if (!sub) recordScan(code, req);
      const t = target(code, req);
      if (t && pixels(o, code)) { const tj = JSON.stringify(t).replace(/</g, '\\u003c'); res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
        return res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Opening…</title><noscript><meta http-equiv="refresh" content="0;url=${esc(t)}"></noscript>${pixels(o, code)}<script>setTimeout(function(){location.replace(${tj})},700)</script></head><body style="font-family:system-ui;display:grid;place-items:center;height:90vh;color:#64748b">Opening… <a href="${esc(t)}" style="margin-left:6px">continue</a></body></html>`); }
      if (t) { res.writeHead(302, { Location: t, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); return res.end(); }
      const c = code.content || {};
      if (code.type === 'vcard' && url.searchParams.has('vcf')) { const name = [c.first, c.last].filter(Boolean).join(' ') || c.org; res.writeHead(200, { 'Content-Type': 'text/vcard; charset=utf-8', 'Content-Disposition': `attachment; filename="${(name || 'contact').replace(/[^\w .-]/g, '')}.vcf"` }); return res.end(vcard(c)); }
      if (code.type === 'event' && url.searchParams.has('ics')) { res.writeHead(200, { 'Content-Type': 'text/calendar; charset=utf-8', 'Content-Disposition': 'attachment; filename="event.ics"' }); return res.end(ics(code)); }
      const L = landing(code); if (L) return html(L.st || 200, L.t, L.b + pixels(o, code), L.c);
      res.writeHead(404); return res.end();
    }
    // ---------- files behind file/menu codes (public on purpose: anyone who scans can see them) ----------
    const fm = p.match(/^\/files\/([\w-]{6,30})\/[^/]*$/);
    if (fm) { const f = (db.files || {})[fm[1]]; if (!f || !fs.existsSync(path.join(FILES, fm[1]))) { res.writeHead(404); return res.end('Not found'); }
      const inline = !url.searchParams.has('dl') && /^(image\/(png|jpeg|webp)|application\/pdf)$/.test(f.type);
      res.writeHead(200, { 'Content-Type': f.type, 'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\w .()-]/g, '')}"`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox", 'Cache-Control': 'public, max-age=300' });
      return fs.createReadStream(path.join(FILES, fm[1])).pipe(res); }

    if (p.startsWith('/api/')) {
      const maxBody = p === '/api/upload' ? 14e6 : 1e6; let raw = ''; for await (const c of req) { raw += c; if (raw.length > maxBody) return send(res, 413, { error: 'That file is too big (10 MB at most).' }); }
      let b = {}; try { b = raw ? JSON.parse(raw) : {}; } catch (_) { return send(res, 400, { error: 'Bad request' }); }
      let m; const M = (method, re) => req.method === method && (typeof re === 'string' ? p === re : (m = p.match(re)));
      const tok = (req.headers.authorization || '').replace(/^Bearer /, ''), s = db.sessions[tok], me = s && db.users[s.user];

      if (M('POST', '/api/preview')) { const type = TYPES.includes(b.type) ? b.type : 'url'; let content; try { content = cleanContent(type, b.content); } catch (e) { return send(res, 400, { error: e.message }); }
        const fake = { id: 'preview', slug: 'preview', type, content, design: cleanDesign(b.design) }, Lp = landing(fake); if (!Lp) return send(res, 200, { html: '' });
        return send(res, 200, { html: page(Lp.t, Lp.b, Lp.c).replace('<head>', '<head><base target="_blank">') }); }
      if (M('GET', '/api/info')) return send(res, 200, { payments: !!STRIPE, email: !!RESEND, currency: CURRENCY, plans: Object.entries(PLANS).map(([k, v]) => ({ id: k, ...v })) });
      // ----- accounts -----
      if (M('POST', '/api/register') || M('POST', '/api/login')) {
        if (limited('auth:' + ip, 20, 6e5)) return send(res, 429, { error: 'Too many tries. Wait a few minutes.' });
        const email = clean(b.email, 120).toLowerCase(), pw = String(b.password || '');
        if (!EMAIL.test(email)) return send(res, 400, { error: 'Enter a valid e-mail.' });
        if (p === '/api/register') { if (pw.length < 8) return send(res, 400, { error: 'Use at least 8 characters for your password.' }); if (db.users[email]) return send(res, 409, { error: 'That e-mail already has an account. Log in instead.' });
          db.users[email] = { email, name: clean(b.name, 80), pw: hash(pw), created: Date.now(), plan: 'free' }; }
        else if (!db.users[email] || !checkPw(pw, db.users[email].pw)) return send(res, 401, { error: 'Wrong e-mail or password. Forgot it? Use "Forgot password" below.' });
        // codes made before signing up (kept in the browser) come along
        const t = id(24); db.sessions[t] = { user: email, at: Date.now() }; save(); return send(res, 200, { token: t, me: meOut(db.users[email]) });
      }
      if (M('POST', '/api/forgot')) {
        if (limited('forgot:' + ip, 5, 36e5)) return send(res, 429, { error: 'Too many tries. Wait a while and try again.' });
        if (!RESEND) return send(res, 400, { error: 'Password reset by e-mail is not switched on yet. Contact support.' });
        const email = clean(b.email, 120).toLowerCase(), u = db.users[email];
        if (u) { const t = id(24); for (const [k, v] of Object.entries(db.resets)) if (Date.now() - v.at > 36e5 || v.user === email) delete db.resets[k]; db.resets[t] = { user: email, at: Date.now() }; save();
          mail(email, 'Reset your QRsmith password', `<div style="font-family:Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#0f172a"><h2 style="margin:0 0 12px">Reset your password</h2><p>Someone (hopefully you) asked to reset the QRsmith password for ${esc(email)}. The link works for 1 hour.</p><p style="margin:24px 0"><a href="${base(req)}/reset?t=${t}" style="background:#0f172a;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Choose a new password</a></p><p style="color:#667;font-size:13px">If you did not ask for this, ignore this e-mail.</p></div>`); }
        return send(res, 200, { ok: true });
      }
      if (M('POST', '/api/reset')) {
        const r = db.resets[String(b.t || '')]; if (!r || Date.now() - r.at > 36e5 || !db.users[r.user]) return send(res, 400, { error: 'This link has expired. Ask for a new one.' });
        const pw = String(b.password || ''); if (pw.length < 8) return send(res, 400, { error: 'Use at least 8 characters for your password.' });
        db.users[r.user].pw = hash(pw); delete db.resets[String(b.t)]; for (const [k, v] of Object.entries(db.sessions)) if (v.user === r.user) delete db.sessions[k];
        const t = id(24); db.sessions[t] = { user: r.user, at: Date.now() }; save(); return send(res, 200, { token: t, me: meOut(db.users[r.user]) });
      }
      if (!me) return send(res, 401, { error: 'Please log in.' });
      if (M('GET', '/api/me/domain')) return send(res, 200, { available: !!SV_KEY, domain: domOut(me) });
      if (M('POST', '/api/me/domain')) { if (!SV_KEY) return send(res, 400, { error: 'Custom domains are not switched on on this server yet.' }); if (planOf(me) !== 'pro') return send(res, 402, { error: 'Your own short-link domain is part of Pro.' });
        const d = clean(b.domain, 253).toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '').replace(/\.$/, ''); if (!/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(d)) return send(res, 400, { error: 'Enter a domain like qr.yourshop.com' });
        if (Object.values(db.users).some(u => u !== me && u.domain && u.domain.name === d)) return send(res, 400, { error: 'That domain is already in use.' });
        if (me.domain) { try { await sv('DELETE', 'domains/' + encodeURIComponent(me.domain.name)); } catch (_) {} }
        try { const j = await sv('POST', 'domains', { domain: d }); me.domain = { name: d, status: j.domain.status, records: j.domain.records, error: null }; save(); return send(res, 200, { domain: domOut(me) }); }
        catch (e) { me.domain = null; save(); return send(res, e.status === 400 ? 400 : 502, { error: e.message }); } }
      if (M('POST', '/api/me/domain/verify')) { if (!me.domain) return send(res, 400, { error: 'Add a domain first.' });
        try { const j = await sv('POST', 'domains/' + encodeURIComponent(me.domain.name) + '/verify'); Object.assign(me.domain, { status: j.domain.status, error: j.domain.error || null, records: j.domain.records }); save(); return send(res, 200, { domain: domOut(me) }); }
        catch (e) { return send(res, 502, { error: e.message }); } }
      if (M('DELETE', '/api/me/domain')) { if (me.domain) { try { await sv('DELETE', 'domains/' + encodeURIComponent(me.domain.name)); } catch (_) {} } me.domain = null; save(); return send(res, 200, { domain: null }); }
      if (M('GET', '/api/me')) { await refreshPlan(me); return send(res, 200, meOut(me)); }
      if (M('POST', '/api/logout')) { delete db.sessions[tok]; save(); return send(res, 200, { ok: true }); }

      // ----- codes -----
      if (M('GET', '/api/codes')) return send(res, 200, { codes: Object.values(db.codes).filter(c => c.owner === me.email).sort((a, b) => b.created - a.created).map(c => pubCode(c, req)) });
      if (M('POST', '/api/codes')) {
        const type = TYPES.includes(b.type) ? b.type : 'url', dynamic = DYNAMIC_ONLY.includes(type) || (!!b.dynamic && !STATIC_ONLY.includes(type));
        let opts = {}; if (dynamic && b.opts) { try { opts = cleanOpts(b.opts); } catch (e) { return send(res, 400, { error: e.message }); } if (usesPro(opts) && planOf(me) !== 'pro') return send(res, 402, { error: 'Passwords, end dates, scan limits, UTM tags and phone-specific links are part of Pro.', needPro: true }); }
        if (dynamic) { const used = Object.values(db.codes).filter(c => c.owner === me.email && c.dynamic).length, lim = PLANS[planOf(me)].dynamic;
          if (used >= lim) return send(res, 402, { error: `The Free plan has ${lim} dynamic codes. Go Pro for unlimited dynamic codes and full scan stats.`, needPro: true }); }
        let content; try { content = cleanContent(type, b.content); if (type === 'file' && db.files[content.file].owner !== me.email) throw new Error('Upload a file first.'); } catch (e) { return send(res, 400, { error: e.message }); }
        const c = { id: id(8), owner: me.email, name: clean(b.name, 80) || defaultName(type, content), type, content, dynamic, design: cleanDesign(b.design), opts, folder: clean(b.folder, 40), created: Date.now(), updated: Date.now(), scans: 0 };
        if (dynamic) { c.slug = slug(); db.slugs[c.slug] = c.id; }
        if (type === 'file' && db.files[content.file]) db.files[content.file].code = c.id;
        db.codes[c.id] = c; save(); return send(res, 200, { code: pubCode(c, req) });
      }
      if ((m = p.match(/^\/api\/codes\/([\w-]+)(\/stats|\/pause|\/copy)?$/))) {
        const c = db.codes[m[1]]; if (!c || c.owner !== me.email) return send(res, 404, { error: 'Not found' });
        if (req.method === 'GET' && m[2] === '/stats') { const days = Math.min(PLANS[planOf(me)].statsDays, Math.max(1, +url.searchParams.get('days') || 30)); return send(res, 200, { code: pubCode(c, req), days, maxDays: PLANS[planOf(me)].statsDays, stats: stats(c, days, Math.max(-840, Math.min(840, +url.searchParams.get('tz') || 0))) }); }
        if (req.method === 'POST' && m[2] === '/copy') { if (c.dynamic) { const used = Object.values(db.codes).filter(x => x.owner === me.email && x.dynamic).length; if (used >= PLANS[planOf(me)].dynamic) return send(res, 402, { error: `The Free plan has ${PLANS.free.dynamic} dynamic codes. Go Pro for unlimited dynamic codes.`, needPro: true }); }
          if (c.type === 'file') return send(res, 400, { error: 'Menu codes cannot be copied. Make a new one and upload the file.' });
          const n = { ...JSON.parse(JSON.stringify(c)), id: id(8), name: (c.name + ' (copy)').slice(0, 80), created: Date.now(), updated: Date.now(), scans: 0, paused: false }; if (n.dynamic) { n.slug = slug(); db.slugs[n.slug] = n.id; } db.codes[n.id] = n; save(); return send(res, 200, { code: pubCode(n, req) }); }
        if (req.method === 'POST' && m[2] === '/pause') { c.paused = !!b.paused; c.updated = Date.now(); save(); return send(res, 200, { code: pubCode(c, req) }); }
        if (req.method === 'PUT' && !m[2]) {
          // editing where a dynamic code goes: free accounts can edit their first codes; codes over the free limit stay live but need Pro to change
          if (c.dynamic && planOf(me) !== 'pro') { const mine = Object.values(db.codes).filter(x => x.owner === me.email && x.dynamic).sort((a, b) => a.created - b.created).map(x => x.id);
            if (mine.indexOf(c.id) >= PLANS.free.dynamic && b.content) return send(res, 402, { error: 'This code keeps working. To change where it goes, go Pro.', needPro: true }); }
          if (b.content) { try { const nc = cleanContent(c.type, b.content); if (c.type === 'file' && db.files[nc.file] && db.files[nc.file].owner !== me.email) throw new Error('Upload a file first.'); c.content = nc; if (c.type === 'file') db.files[nc.file].code = c.id; } catch (e) { return send(res, 400, { error: e.message }); } }
          if (b.opts && c.dynamic) { let no; try { no = cleanOpts(b.opts, c.opts || {}); } catch (e) { return send(res, 400, { error: e.message }); } if (usesPro(no) && planOf(me) !== 'pro' && JSON.stringify(no) !== JSON.stringify(c.opts || {})) return send(res, 402, { error: 'Passwords, end dates, scan limits, UTM tags and phone-specific links are part of Pro.', needPro: true }); c.opts = no; }
          if (b.folder !== undefined) c.folder = clean(b.folder, 40);
          if (b.name !== undefined) c.name = clean(b.name, 80) || c.name; if (b.design) c.design = cleanDesign(b.design); c.updated = Date.now(); save(); return send(res, 200, { code: pubCode(c, req) }); }
        if (req.method === 'DELETE' && !m[2]) { if (c.slug) delete db.slugs[c.slug]; if (c.type === 'file' && c.content && db.files[c.content.file]) { fs.rmSync(path.join(FILES, c.content.file), { force: true }); delete db.files[c.content.file]; }
          delete db.scans[c.id]; delete db.codes[c.id]; save(); return send(res, 200, { ok: true }); }
      }
      if (M('GET', /^\/api\/codes\/([\w-]+)\/scans\.csv$/)) { const c = db.codes[m[1]]; if (!c || c.owner !== me.email) return send(res, 404, { error: 'Not found' }); if (planOf(me) !== 'pro') return send(res, 402, { error: 'CSV export is part of Pro.', needPro: true });
        const rows = [['time', 'device', 'os', 'browser', 'country', 'language']].concat((db.scans[c.id] || []).map(s => [new Date(s.t).toISOString(), s.dev, s.os, s.browser, s.country, s.lang]));
        res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="scans-${c.slug || c.id}.csv"` }); return res.end(rows.map(r => r.map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',')).join('\n')); }
      // bulk: many dynamic links at once (Pro)
      if (M('POST', '/api/bulk')) { if (planOf(me) !== 'pro') return send(res, 402, { error: 'Bulk codes are part of Pro.', needPro: true });
        const lines = String(b.lines || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 500); if (!lines.length) return send(res, 400, { error: 'Paste one link per line.' }); const out = [];
        for (const line of lines) { const [nm, u] = line.includes(',') ? line.split(/,(.+)/).map(s => s.trim()) : ['', line]; let content; try { content = cleanContent('url', { url: u }); } catch (e) { return send(res, 400, { error: `Line "${line.slice(0, 60)}": ${e.message}` }); }
          const c = { id: id(8), owner: me.email, name: nm || defaultName('url', content), type: 'url', content, dynamic: true, slug: slug(), design: cleanDesign(b.design), created: Date.now(), updated: Date.now(), scans: 0 }; db.slugs[c.slug] = c.id; db.codes[c.id] = c; out.push(pubCode(c, req)); }
        save(); return send(res, 200, { codes: out }); }
      // ----- files for menu/PDF codes -----
      if (M('POST', '/api/upload')) { const dataUrl = String(b.data || ''), mm = dataUrl.match(/^data:(application\/pdf|image\/png|image\/jpeg|image\/webp);base64,(.+)$/);
        if (!mm) return send(res, 400, { error: 'Upload a PDF, PNG, JPG or WEBP file.' }); const buf = Buffer.from(mm[2], 'base64'); if (buf.length > 10e6) return send(res, 413, { error: 'That file is too big (10 MB at most).' });
        const magic = buf.slice(0, 4).toString('hex'); if ((mm[1] === 'application/pdf' && buf.slice(0, 4).toString() !== '%PDF') || (mm[1] === 'image/png' && magic !== '89504e47') || (mm[1] === 'image/jpeg' && !magic.startsWith('ffd8'))) return send(res, 400, { error: 'That file looks damaged. Try another one.' });
        const k = id(9); fs.writeFileSync(path.join(FILES, k), buf); db.files = db.files || {}; db.files[k] = { owner: me.email, name: clean(b.name, 120) || 'file', type: mm[1], size: buf.length, at: Date.now() }; save(); return send(res, 200, { file: k, name: db.files[k].name, size: buf.length }); }
      // ----- billing -----
      if (M('POST', '/api/billing/checkout')) { if (!STRIPE) return send(res, 400, { error: 'Payments are not set up yet.' }); if (planOf(me) === 'pro') return send(res, 400, { error: 'You are already on Pro.' });
        try { const j = await stripe('checkout/sessions', { mode: 'subscription', success_url: base(req) + '/app/plan?paid={CHECKOUT_SESSION_ID}', cancel_url: base(req) + '/app/plan', customer_email: me.email, 'metadata[user]': me.email,
          'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': CURRENCY, 'line_items[0][price_data][unit_amount]': String(Math.round(PLANS.pro.price * 100)), 'line_items[0][price_data][recurring][interval]': 'month', 'line_items[0][price_data][product_data][name]': 'QRsmith Pro' });
          return send(res, 200, { url: j.url }); } catch (e) { return send(res, 502, { error: e.message }); } }
      if (M('POST', '/api/billing/confirm')) { const sid = clean(b.session, 200); if (!STRIPE || !sid) return send(res, 400, { error: 'Nothing to confirm.' });
        try { const j = await stripe('checkout/sessions/' + encodeURIComponent(sid) + '?expand[]=subscription'); if (j.status !== 'complete' || (j.metadata || {}).user !== me.email || !j.subscription) return send(res, 400, { error: 'That payment is not complete.' });
          me.plan = 'pro'; me.sub = j.subscription.id || j.subscription; me.cancelled = false; me.planUntil = (periodEnd(j.subscription) || Date.now() + 31 * 864e5) + 6 * 36e5; save(); return send(res, 200, meOut(me)); } catch (e) { return send(res, 502, { error: e.message }); } }
      if (M('POST', '/api/billing/cancel')) { if (!me.sub) return send(res, 400, { error: 'No subscription.' }); try { await stripe('subscriptions/' + encodeURIComponent(me.sub), { cancel_at_period_end: 'true' }); me.cancelled = true; save(); return send(res, 200, meOut(me)); } catch (e) { return send(res, 502, { error: e.message }); } }
      if (M('POST', '/api/account/delete')) { if (!checkPw(String(b.password || ''), me.pw)) return send(res, 400, { error: 'Wrong password.' });
        for (const c of Object.values(db.codes)) if (c.owner === me.email) { if (c.slug) delete db.slugs[c.slug]; delete db.scans[c.id]; delete db.codes[c.id]; }
        for (const [k, f] of Object.entries(db.files || {})) if (f.owner === me.email) { fs.rmSync(path.join(FILES, k), { force: true }); delete db.files[k]; }
        for (const [k, v] of Object.entries(db.sessions)) if (v.user === me.email) delete db.sessions[k]; delete db.users[me.email]; save(); return send(res, 200, { ok: true }); }
      return send(res, 404, { error: 'Not found' });
    }
    // ---------- static ----------
    if (p === '/privacy' || p === '/terms') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(fs.readFileSync(path.join(PUB, p.slice(1) + '.html'))); }
    if (p === '/sitemap.xml') { const B = base(req); res.writeHead(200, { 'Content-Type': 'application/xml' }); return res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/pricing', '/wifi-qr-code', '/menu-qr-code', '/vcard-qr-code', '/whatsapp-qr-code', '/link-in-bio-qr-code', '/app-qr-code', '/event-qr-code', '/coupon-qr-code'].map(u => `<url><loc>${B}${u}</loc></url>`).join('')}</urlset>`); }
    if (p === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(`User-agent: *\nDisallow: /q/\nDisallow: /files/\nDisallow: /app\nSitemap: ${base(req)}/sitemap.xml\n`); }
    let file = path.join(PUB, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUB, 'index.html');
    const ext = path.extname(file), body = fs.readFileSync(file), gz = /gzip/.test(req.headers['accept-encoding'] || '') && /\.(html|js|css|svg|json)$/.test(ext);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': /\.(html|js|css)$/.test(ext) ? 'no-cache' : 'public, max-age=3600', ...(gz ? { 'Content-Encoding': 'gzip' } : {}), 'X-Content-Type-Options': 'nosniff' });
    res.end(gz ? zlib.gzipSync(body) : body);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'Something went wrong.' }); }
}).listen(PORT, () => console.log('QRsmith on :' + PORT + (STRIPE ? ' — payments on' : '') + (RESEND ? ' — e-mail on' : '')));

function defaultName(type, c) { return ({ url: () => c.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40), text: () => c.text.slice(0, 30), wifi: () => 'Wi-Fi ' + c.ssid, vcard: () => [c.first, c.last].filter(Boolean).join(' ') || c.org, email: () => 'E-mail ' + c.to, phone: () => 'Call ' + c.phone, sms: () => 'SMS ' + c.phone, whatsapp: () => 'WhatsApp ' + c.phone, file: () => c.title || 'Menu', links: () => c.title, app: () => c.name || 'App download', location: () => (c.address || c.lat + ', ' + c.lng).slice(0, 40), event: () => c.title, coupon: () => c.offer.slice(0, 40) }[type] || (() => 'QR code'))(); }
// uploads never attached to a code are removed after a day
setInterval(() => { let n = 0; for (const [k, f] of Object.entries(db.files || {})) if (!f.code && Date.now() - f.at > 864e5) { fs.rmSync(path.join(FILES, k), { force: true }); delete db.files[k]; n++; } if (n) save(); }, 36e5).unref();
