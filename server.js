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
const TYPES = ['url', 'text', 'wifi', 'vcard', 'email', 'phone', 'sms', 'whatsapp', 'file'];
const STATIC_ONLY = ['wifi', 'text'];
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
    case 'url': return c.url;
    case 'email': return `mailto:${c.to}?${new URLSearchParams({ ...(c.subject ? { subject: c.subject } : {}), ...(c.body ? { body: c.body } : {}) }).toString().replace(/\+/g, '%20')}`;
    case 'phone': return 'tel:' + c.phone.replace(/[^\d+]/g, '');
    case 'sms': return 'sms:' + c.phone.replace(/[^\d+]/g, '') + (c.message ? '?&body=' + encodeURIComponent(c.message) : '');
    case 'whatsapp': return 'https://wa.me/' + c.phone + (c.message ? '?text=' + encodeURIComponent(c.message) : '');
    case 'vcard': case 'file': return null; // served as a page
  } return null; }
const pubCode = (code, req) => ({ id: code.id, name: code.name, type: code.type, content: code.content, dynamic: !!code.dynamic, slug: code.slug, short: code.dynamic ? base(req) + '/q/' + code.slug : '', design: code.design || {}, paused: !!code.paused, scans: code.scans || 0, created: code.created, updated: code.updated });
function cleanDesign(d = {}) { const col = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : null;
  return { fg: col(d.fg) || '#111111', bg: col(d.bg) || '#ffffff', eyeColor: col(d.eyeColor) || col(d.fg) || '#111111', style: ['square', 'rounded', 'dots'].includes(d.style) ? d.style : 'square', eyes: ['square', 'rounded', 'circle'].includes(d.eyes) ? d.eyes : 'square',
    logo: typeof d.logo === 'string' && /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/.test(d.logo) && d.logo.length < 300e3 ? d.logo : '', frame: ['none', 'scan', 'menu', 'wifi'].includes(d.frame) ? d.frame : 'none', frameText: clean(d.frameText, 30) }; }

// ---------- scans ----------
function device(ua) { ua = String(ua || ''); const os = /iPhone|iPad|iPod/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const dev = /iPad|Tablet/.test(ua) ? 'Tablet' : /Mobi|iPhone|Android/.test(ua) ? 'Phone' : 'Computer';
  const browser = /Edg\//.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /CriOS|Chrome\//.test(ua) ? 'Chrome' : /FxiOS|Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Other'; return { os, dev, browser }; }
const BOT = /bot|crawl|spider|preview|facebookexternalhit|slurp|WhatsApp\/|TelegramBot|Discordbot|curl|wget|python-requests|HeadlessChrome/i;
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
  return { total: list.length, unique: new Set(list.map(s => s.v)).size, daily: Object.entries(daily), os: by('os'), device: by('dev'), browser: by('browser'), country: by('country'), lang: by('lang'), last: list.slice(-20).reverse() };
}

// ---------- http helpers ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain', '.xml': 'application/xml' };
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(obj)); };
const base = req => PUBLIC_URL || ((req.headers['x-forwarded-proto'] || 'http').split(',')[0] + '://' + req.headers.host);
const rate = new Map(); const limited = (k, max, ms) => { const a = (rate.get(k) || []).filter(t => Date.now() - t < ms); if (a.length >= max) return true; a.push(Date.now()); rate.set(k, a); return false; };
const meOut = u => { const p = planOf(u); return { email: u.email, name: u.name || '', plan: p, planUntil: p === 'pro' ? u.planUntil : null, cancelled: !!u.cancelled, dynamicLimit: PLANS[p].dynamic, dynamicUsed: Object.values(db.codes).filter(c => c.owner === u.email && c.dynamic).length, email_on: !!RESEND }; };
const page = (title, body, color = '#0f172a') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><meta name="robots" content="noindex"><style>body{margin:0;font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f6f7fb;color:#0f172a}.w{max-width:720px;margin:0 auto;padding:24px 16px 40px}h1{font-size:24px;margin:8px 0 16px}.b{display:inline-block;background:${color};color:#fff;padding:12px 18px;border-radius:12px;text-decoration:none;font-weight:700;margin:4px 6px 4px 0}.c{background:#fff;border-radius:16px;padding:18px;box-shadow:0 1px 3px rgba(0,0,0,.08)}.f{font-size:12px;color:#64748b;text-align:center;margin-top:24px}.f a{color:inherit}iframe,img.m{width:100%;border:0;border-radius:12px;background:#fff}iframe{height:78vh}</style></head><body><div class="w">${body}<p class="f">Made with <a href="/">QRsmith</a></p></div></body></html>`;

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x'), p = url.pathname, ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',')[0].trim();
  try {
    // ---------- dynamic code scans ----------
    let qm = p.match(/^\/q\/([a-z0-9]{4,12})\/?$/);
    if (qm) { const code = db.codes[db.slugs[qm[1]]];
      if (!code) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(page('Code not found', '<h1>This QR code does not exist</h1><p>It may have been deleted by its owner.</p>')); }
      if (code.paused) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(page('Paused', '<h1>This QR code is paused</h1><p>Its owner has switched it off for now. Please try again later.</p>')); }
      recordScan(code, req);
      const t = target(code, req);
      if (t) { res.writeHead(302, { Location: t, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); return res.end(); }
      const c = code.content || {};
      if (code.type === 'vcard') { const name = [c.first, c.last].filter(Boolean).join(' ') || c.org;
        if (url.searchParams.has('vcf')) { res.writeHead(200, { 'Content-Type': 'text/vcard; charset=utf-8', 'Content-Disposition': `attachment; filename="${(name || 'contact').replace(/[^\w .-]/g, '')}.vcf"` }); return res.end(vcard(c)); }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(page(name, `<div class="c"><h1>${esc(name)}</h1>${c.title || c.org ? `<p>${esc([c.title, c.org].filter(Boolean).join(' · '))}</p>` : ''}<p><a class="b" href="/q/${code.slug}?vcf">Save contact</a>${c.mobile || c.phone ? `<a class="b" href="tel:${esc((c.mobile || c.phone).replace(/[^\d+]/g, ''))}">Call</a>` : ''}${c.email ? `<a class="b" href="mailto:${esc(c.email)}">E-mail</a>` : ''}${c.website ? `<a class="b" href="${esc(/^https?:/.test(c.website) ? c.website : 'https://' + c.website)}">Website</a>` : ''}</p>${c.address ? `<p>${esc(c.address)}</p>` : ''}</div>`, code.design && code.design.fg));
      }
      if (code.type === 'file') { const f = (db.files || {})[c.file]; if (!f) { res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(page('Gone', '<h1>This file is no longer available</h1>')); }
        const src = `/files/${c.file}/${encodeURIComponent(f.name)}`, img = /^image\//.test(f.type);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        return res.end(page(c.title || f.name, `<h1>${esc(c.title || f.name)}</h1>${img ? `<img class="m" src="${src}" alt="${esc(c.title || f.name)}">` : `<iframe src="${src}#view=FitH" title="${esc(c.title || f.name)}"></iframe>`}<p><a class="b" href="${src}?dl=1">Download</a><a class="b" href="${src}" style="background:#475569">Open full screen</a></p>`, code.design && code.design.fg));
      }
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
      if (M('GET', '/api/me')) { await refreshPlan(me); return send(res, 200, meOut(me)); }
      if (M('POST', '/api/logout')) { delete db.sessions[tok]; save(); return send(res, 200, { ok: true }); }

      // ----- codes -----
      if (M('GET', '/api/codes')) return send(res, 200, { codes: Object.values(db.codes).filter(c => c.owner === me.email).sort((a, b) => b.created - a.created).map(c => pubCode(c, req)) });
      if (M('POST', '/api/codes')) {
        const type = TYPES.includes(b.type) ? b.type : 'url', dynamic = !!b.dynamic && !STATIC_ONLY.includes(type);
        if (type === 'file' && !dynamic) return send(res, 400, { error: 'File and menu codes are always dynamic.' });
        if (dynamic) { const used = Object.values(db.codes).filter(c => c.owner === me.email && c.dynamic).length, lim = PLANS[planOf(me)].dynamic;
          if (used >= lim) return send(res, 402, { error: `The Free plan has ${lim} dynamic codes. Go Pro for unlimited dynamic codes and full scan stats.`, needPro: true }); }
        let content; try { content = cleanContent(type, b.content); if (type === 'file' && db.files[content.file].owner !== me.email) throw new Error('Upload a file first.'); } catch (e) { return send(res, 400, { error: e.message }); }
        const c = { id: id(8), owner: me.email, name: clean(b.name, 80) || defaultName(type, content), type, content, dynamic, design: cleanDesign(b.design), created: Date.now(), updated: Date.now(), scans: 0 };
        if (dynamic) { c.slug = slug(); db.slugs[c.slug] = c.id; }
        if (type === 'file' && db.files[content.file]) db.files[content.file].code = c.id;
        db.codes[c.id] = c; save(); return send(res, 200, { code: pubCode(c, req) });
      }
      if ((m = p.match(/^\/api\/codes\/([\w-]+)(\/stats|\/pause)?$/))) {
        const c = db.codes[m[1]]; if (!c || c.owner !== me.email) return send(res, 404, { error: 'Not found' });
        if (req.method === 'GET' && m[2] === '/stats') { const days = Math.min(PLANS[planOf(me)].statsDays, Math.max(1, +url.searchParams.get('days') || 30)); return send(res, 200, { code: pubCode(c, req), days, maxDays: PLANS[planOf(me)].statsDays, stats: stats(c, days) }); }
        if (req.method === 'POST' && m[2] === '/pause') { c.paused = !!b.paused; c.updated = Date.now(); save(); return send(res, 200, { code: pubCode(c, req) }); }
        if (req.method === 'PUT' && !m[2]) {
          // editing where a dynamic code goes: free accounts can edit their first codes; codes over the free limit stay live but need Pro to change
          if (c.dynamic && planOf(me) !== 'pro') { const mine = Object.values(db.codes).filter(x => x.owner === me.email && x.dynamic).sort((a, b) => a.created - b.created).map(x => x.id);
            if (mine.indexOf(c.id) >= PLANS.free.dynamic && b.content) return send(res, 402, { error: 'This code keeps working. To change where it goes, go Pro.', needPro: true }); }
          if (b.content) { try { const nc = cleanContent(c.type, b.content); if (c.type === 'file' && db.files[nc.file] && db.files[nc.file].owner !== me.email) throw new Error('Upload a file first.'); c.content = nc; if (c.type === 'file') db.files[nc.file].code = c.id; } catch (e) { return send(res, 400, { error: e.message }); } }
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
    if (p === '/sitemap.xml') { const B = base(req); res.writeHead(200, { 'Content-Type': 'application/xml' }); return res.end(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/pricing', '/wifi-qr-code', '/menu-qr-code', '/vcard-qr-code', '/whatsapp-qr-code'].map(u => `<url><loc>${B}${u}</loc></url>`).join('')}</urlset>`); }
    if (p === '/robots.txt') { res.writeHead(200, { 'Content-Type': 'text/plain' }); return res.end(`User-agent: *\nDisallow: /q/\nDisallow: /files/\nDisallow: /app\nSitemap: ${base(req)}/sitemap.xml\n`); }
    let file = path.join(PUB, path.normalize(p).replace(/^(\.\.[/\\])+/, ''));
    if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(PUB, 'index.html');
    const ext = path.extname(file), body = fs.readFileSync(file), gz = /gzip/.test(req.headers['accept-encoding'] || '') && /\.(html|js|css|svg|json)$/.test(ext);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': /\.(html|js|css)$/.test(ext) ? 'no-cache' : 'public, max-age=3600', ...(gz ? { 'Content-Encoding': 'gzip' } : {}), 'X-Content-Type-Options': 'nosniff' });
    res.end(gz ? zlib.gzipSync(body) : body);
  } catch (e) { console.error(e); if (!res.headersSent) send(res, 500, { error: 'Something went wrong.' }); }
}).listen(PORT, () => console.log('QRsmith on :' + PORT + (STRIPE ? ' — payments on' : '') + (RESEND ? ' — e-mail on' : '')));

function defaultName(type, c) { return ({ url: () => c.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40), text: () => c.text.slice(0, 30), wifi: () => 'Wi-Fi ' + c.ssid, vcard: () => [c.first, c.last].filter(Boolean).join(' ') || c.org, email: () => 'E-mail ' + c.to, phone: () => 'Call ' + c.phone, sms: () => 'SMS ' + c.phone, whatsapp: () => 'WhatsApp ' + c.phone, file: () => c.title || 'Menu' }[type] || (() => 'QR code'))(); }
// uploads never attached to a code are removed after a day
setInterval(() => { let n = 0; for (const [k, f] of Object.entries(db.files || {})) if (!f.code && Date.now() - f.at > 864e5) { fs.rmSync(path.join(FILES, k), { force: true }); delete db.files[k]; n++; } if (n) save(); }, 36e5).unref();
