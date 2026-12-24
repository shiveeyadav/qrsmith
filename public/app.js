// QRsmith front end: generator (works without an account), dashboard, editor, scan stats, plans.
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let token = localStorage.getItem('qs_token') || '', me = null, INFO = { plans: [] };
async function api(path, o = {}) {
  const r = await fetch('/api/' + path, { method: o.method || (o.body ? 'POST' : 'GET'), headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: o.body ? JSON.stringify(o.body) : undefined });
  const j = await r.json().catch(() => ({})); if (r.status === 401 && token && !['login', 'register'].includes(path)) { token = ''; localStorage.removeItem('qs_token'); me = null; nav(); }
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong'), j); return j;
}
const toast = t => { const el = $('#toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => el.classList.remove('on'), 2600); };
function go(p) { history.pushState(null, '', p); route(); scrollTo(0, 0); }
document.addEventListener('click', e => { const a = e.target.closest('a[data-nav]'); if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); closeModal(); go(a.getAttribute('href')); } });
addEventListener('popstate', () => route());
const money = n => new Intl.NumberFormat(undefined, { style: 'currency', currency: (INFO.currency || 'usd').toUpperCase(), maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const proPrice = () => (INFO.plans.find(p => p.id === 'pro') || { price: 7 }).price;
const freeDyn = () => (INFO.plans.find(p => p.id === 'free') || { dynamic: 2 }).dynamic;

// ---------- icons (24px line icons) ----------
const IC = {
  url: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  links: '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  file: '<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>',
  vcard: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.4 1.7-2 3-2s2.4.6 3 2M15 10h3M15 13h3"/>',
  wifi: '<path d="M2 8.5a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0M8.5 15.5a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
  whatsapp: '<path d="M21 11.5a8.5 8.5 0 0 1-12.6 7.4L3 20.5l1.6-5.2A8.5 8.5 0 1 1 21 11.5z"/><path d="M9 9c0 3 2 5 5 6l1.2-1.4-2-1-.8.8c-1-.4-1.8-1.2-2.2-2.2l.8-.8-1-2z"/>',
  app: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  location: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
  event: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4M8 14h3"/>',
  coupon: '<path d="M3 8a2 2 0 0 0 2-2h14a2 2 0 0 0 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 0-2 2H5a2 2 0 0 0-2-2v-2a2 2 0 0 0 0-4z"/><path d="M10 9l4 6M10 9.5h.01M14 14.5h.01"/>',
  email: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  sms: '<path d="M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-5 4V6a1 1 0 0 1 1-1z"/><path d="M8 10h8M8 13h5"/>',
  text: '<path d="M5 6V4h14v2M12 4v16M9 20h6"/>',
  star: '<path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>',
  menu: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10M17 3c-2 0-3 2.5-3 6h3v12"/>',
  cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="18" cy="20" r="1.4"/><path d="M2 3h3l2.4 12h11.2L21 7H6"/>',
  play: '<circle cx="12" cy="12" r="9"/><path d="M10 8.5v7l6-3.5z"/>',
  heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  pause: '<path d="M9 5v14M15 5v14"/>', playS: '<path d="M7 5l12 7-12 7z"/>', trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  folder: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', check: '<path d="M5 12l5 5 9-10"/>', spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'
};
const icon = (k, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[k] || ''}</svg>`;

function nav() { $('#nav').innerHTML = me ? `<a href="/app" data-nav class="hide-s">My codes</a><a href="/app/new" data-nav class="btn small">${icon('plus')} New code</a><button class="avatar" id="mm" aria-haspopup="true" aria-label="Account menu">${esc(me.email[0].toUpperCase())}</button>`
  : `<a href="/pricing" data-nav class="hide-s">Pricing</a><a href="/login" data-nav>Log in</a><a href="/signup" data-nav class="btn small">Sign up free</a>`;
  if ($('#mm')) $('#mm').onclick = e => { e.stopPropagation(); if ($('.menu')) return $('.menu').remove(); document.body.insertAdjacentHTML('beforeend', `<div class="menu"><div class="mhead"><span class="ell">${esc(me.email)}</span><span class="tag ${me.plan === 'pro' ? 'yel' : ''}">${me.plan === 'pro' ? 'Pro' : 'Free'}</span></div><a href="/app" data-nav>${icon('folder')} My codes</a><a href="/app/bulk" data-nav>${icon('copy')} Bulk codes</a><a href="/app/plan" data-nav>${icon('star')} Plan and account</a><button id="lo">${icon('x')} Log out</button></div>`);
    $('#lo').onclick = async () => { try { await api('logout', { body: {} }); } catch (_) {} token = ''; localStorage.removeItem('qs_token'); me = null; $('.menu')?.remove(); nav(); go('/'); }; };
}
document.addEventListener('click', e => { if (!e.target.closest('.menu,#mm')) $('.menu')?.remove(); });

// ---------- what goes inside the code ----------
const TYPES = { url: 'Website', links: 'Links page', file: 'Menu / PDF', vcard: 'Contact card', wifi: 'Wi-Fi', whatsapp: 'WhatsApp', app: 'App download', location: 'Location', event: 'Event', coupon: 'Coupon', email: 'E-mail', phone: 'Call', sms: 'SMS', text: 'Text' };
const STATIC_ONLY = ['wifi', 'text'], DYNAMIC_ONLY = ['file', 'links', 'app', 'coupon'], PAGE_TYPES = ['links', 'file', 'vcard', 'event', 'coupon', 'app'];
const wEsc = v => String(v || '').replace(/([\\;,:"])/g, '\\$1'), vEsc = v => String(v || '').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
const fixUrl = u => { u = (u || '').trim(); return u ? (/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u) : ''; };
function payload(type, c) {
  switch (type) {
    case 'url': return fixUrl(c.url);
    case 'text': return c.text || '';
    case 'wifi': return c.ssid ? `WIFI:T:${c.security || 'WPA'};S:${wEsc(c.ssid)};${c.security === 'nopass' ? '' : `P:${wEsc(c.password)};`}${c.hidden ? 'H:true;' : ''};` : '';
    case 'vcard': return (c.first || c.last || c.org) ? ['BEGIN:VCARD', 'VERSION:3.0', `N:${vEsc(c.last)};${vEsc(c.first)};;;`, `FN:${vEsc([c.first, c.last].filter(Boolean).join(' ') || c.org)}`, c.org && `ORG:${vEsc(c.org)}`, c.title && `TITLE:${vEsc(c.title)}`, c.phone && `TEL;TYPE=WORK,VOICE:${vEsc(c.phone)}`, c.mobile && `TEL;TYPE=CELL:${vEsc(c.mobile)}`, c.email && `EMAIL:${vEsc(c.email)}`, c.website && `URL:${vEsc(c.website)}`, c.address && `ADR;TYPE=WORK:;;${vEsc(c.address)};;;;`, 'END:VCARD'].filter(Boolean).join('\n') : '';
    case 'email': return c.to ? `mailto:${c.to}${c.subject || c.body ? '?' + [c.subject && 'subject=' + encodeURIComponent(c.subject), c.body && 'body=' + encodeURIComponent(c.body)].filter(Boolean).join('&') : ''}` : '';
    case 'phone': return c.phone ? 'tel:' + c.phone.replace(/[^\d+]/g, '') : '';
    case 'sms': return c.phone ? `SMSTO:${c.phone.replace(/[^\d+]/g, '')}:${c.message || ''}` : '';
    case 'whatsapp': { const n = (c.phone || '').replace(/[^\d]/g, ''); return n ? `https://wa.me/${n}${c.message ? '?text=' + encodeURIComponent(c.message) : ''}` : ''; }
    case 'location': return c.lat && c.lng ? `https://www.google.com/maps/search/?api=1&query=${c.lat},${c.lng}` : c.address ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(c.address) : '';
    case 'event': return c.title && c.start ? ['BEGIN:VEVENT', 'SUMMARY:' + vEsc(c.title), 'DTSTART:' + c.start.replace(/[-:]/g, '') + '00', c.end && 'DTEND:' + c.end.replace(/[-:]/g, '') + '00', c.location && 'LOCATION:' + vEsc(c.location), c.details && 'DESCRIPTION:' + vEsc(c.details), 'END:VEVENT'].filter(Boolean).join('\n') : '';
  } return '';
}
const F = (k, label, o = {}) => `<div class="fld"><label class="lab" for="f_${k}">${label}${o.hint ? ` <span class="hint">${o.hint}</span>` : ''}</label>${o.area ? `<textarea id="f_${k}" data-k="${k}" rows="${o.rows || 3}" maxlength="${o.max || 1000}" placeholder="${esc(o.ph || '')}"></textarea>` : o.select ? `<select id="f_${k}" data-k="${k}">${o.select.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>` : `<input id="f_${k}" data-k="${k}" type="${o.type || 'text'}" maxlength="${o.max || 200}" placeholder="${esc(o.ph || '')}" ${o.mode ? `inputmode="${o.mode}"` : ''} autocomplete="off">`}</div>`;
const colorRow = (k, val) => `<div class="fld"><label class="lab">Page colour</label><div class="pal">${['#1f3fff', '#0b6e4f', '#b4261e', '#6b2fb3', '#e4572e', '#101418', '#0e7490', '#be185d'].map(c => `<button type="button" style="--c:${c}" data-c="${c}" aria-label="Colour ${c}" aria-pressed="${c === val}"></button>`).join('')}<input type="hidden" data-k="${k}" value="${val}"></div></div>`;
const FIELDS = {
  url: () => F('url', 'Website address', { ph: 'yourshop.com/menu', type: 'url', max: 2000, mode: 'url' }),
  text: () => F('text', 'Text', { area: true, ph: 'Any text, up to about a paragraph', max: 1500 }),
  wifi: () => `<div class="two">${F('ssid', 'Network name', { ph: 'Cafe Guest' })}${F('password', 'Password', { ph: 'Leave empty if there is none' })}</div><div class="two">${F('security', 'Security', { select: [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', 'No password']] })}<label class="chk"><input type="checkbox" data-k="hidden" id="f_hidden"> Hidden network</label></div><p class="note">Guests point the camera at it and join without typing. Wi-Fi codes are always static: the password is inside the code.</p>`,
  vcard: () => `<div class="two">${F('first', 'First name')}${F('last', 'Last name')}</div><div class="two">${F('org', 'Company')}${F('title', 'Job title')}</div><div class="two">${F('mobile', 'Mobile', { type: 'tel', mode: 'tel' })}${F('phone', 'Work phone', { type: 'tel', mode: 'tel' })}</div><div class="two">${F('email', 'E-mail', { type: 'email' })}${F('website', 'Website')}</div>${F('address', 'Address')}`,
  whatsapp: () => `${F('phone', 'WhatsApp number', { hint: 'with country code', ph: '44 7700 900123', type: 'tel', mode: 'tel' })}${F('message', 'Message they start with', { area: true, rows: 2, ph: 'Hi! I would like to order…', max: 500 })}`,
  email: () => `${F('to', 'Send to', { type: 'email', ph: 'hello@yourshop.com' })}${F('subject', 'Subject')}${F('body', 'Message', { area: true, rows: 2 })}`,
  phone: () => F('phone', 'Phone number', { type: 'tel', mode: 'tel', ph: '+44 20 7946 0000' }),
  sms: () => `${F('phone', 'Phone number', { type: 'tel', mode: 'tel' })}${F('message', 'Message', { area: true, rows: 2, max: 500 })}`,
  file: () => `${F('title', 'Title shown above it', { ph: 'Lunch menu' })}<div class="drop" id="drop"><input type="file" id="fileIn" accept="application/pdf,image/png,image/jpeg,image/webp" hidden>${icon('file', 'big')}<b>Drop your menu, flyer or PDF here</b><span class="hint">PDF, PNG, JPG or WEBP · up to 10 MB</span><button type="button" class="btn ghost small" id="pick">Choose file</button><span id="fileName" class="okmsg"></span></div><p class="note">Change the menu any time later. The printed code stays the same.</p>`,
  links: () => `${F('title', 'Page title', { ph: 'Bella Pizza' })}${F('bio', 'Short description', { area: true, rows: 2, ph: 'Wood-fired pizza in Camden. Open every day 12–11.', max: 240 })}${colorRow('color', '#1f3fff')}<label class="lab">Buttons on the page</label><div id="lrows"></div><button type="button" class="btn ghost small" id="addL">${icon('plus')} Add a button</button>`,
  app: () => `${F('name', 'App name', { ph: 'Bella Pizza ordering' })}${F('ios', 'App Store link', { ph: 'apps.apple.com/app/…', type: 'url' })}${F('android', 'Google Play link', { ph: 'play.google.com/store/apps/details?id=…', type: 'url' })}${F('other', 'Link for computers', { hint: 'optional', ph: 'yourapp.com', type: 'url' })}<p class="note">One code for everyone: iPhones go to the App Store, Android phones to Google Play.</p>`,
  location: () => `${F('address', 'Address or place', { ph: '221B Baker Street, London' })}<p class="note">Or use exact coordinates:</p><div class="two">${F('lat', 'Latitude', { ph: '51.5237', mode: 'decimal' })}${F('lng', 'Longitude', { ph: '-0.1585', mode: 'decimal' })}</div><button type="button" class="btn ghost small" id="here">${icon('location')} Use where I am now</button>`,
  event: () => `${F('title', 'Event name', { ph: 'Summer tasting night' })}<div class="two">${F('start', 'Starts', { type: 'datetime-local' })}${F('end', 'Ends', { type: 'datetime-local' })}</div>${F('location', 'Where', { ph: 'Bella Pizza, 12 High St' })}${F('details', 'Details', { area: true, rows: 2, max: 600 })}`,
  coupon: () => `${F('headline', 'Headline', { ph: 'Welcome gift' })}${F('offer', 'The offer', { ph: '20% off your next order' })}<div class="two">${F('code', 'Discount code', { ph: 'HELLO20', hint: 'optional' })}${F('until', 'Valid until', { type: 'date' })}</div><div class="two">${F('url', 'Shop link', { hint: 'optional', type: 'url' })}${F('button', 'Button text', { ph: 'Order now' })}</div>${colorRow('color', '#b4261e')}${F('terms', 'Small print', { area: true, rows: 2, max: 400 })}`,
};
function read() {
  const c = {}; $$('#fields [data-k]').forEach(el => c[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value); if (S.file) c.file = S.file;
  if (S.type === 'links') c.links = $$('#lrows .lrow').map(r => ({ label: r.querySelector('.ll').value, url: r.querySelector('.lu').value })).filter(l => l.label || l.url);
  return c;
}
function fill(c) {
  $$('#fields [data-k]').forEach(el => { const v = c[el.dataset.k]; if (v === undefined) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = v; });
  $$('#fields .pal').forEach(p => { const v = p.querySelector('input').value; p.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === v)); });
  if (S.type === 'links' && c.links) { $('#lrows').innerHTML = ''; c.links.forEach(l => addLinkRow(l)); }
}
function addLinkRow(l = {}) { const r = document.createElement('div'); r.className = 'lrow'; r.innerHTML = `<input class="ll" placeholder="Button text, e.g. Order online" maxlength="60" value="${esc(l.label || '')}" aria-label="Button text"><input class="lu" placeholder="Link, e.g. yourshop.com/order" maxlength="2000" value="${esc(l.url || '')}" aria-label="Button link"><button type="button" class="iconbtn" aria-label="Remove this button">${icon('x')}</button>`;
  r.querySelector('button').onclick = () => { r.remove(); changed(); }; r.querySelectorAll('input').forEach(i => i.oninput = changed); $('#lrows').appendChild(r); }

// ---------- design ----------
const S = { type: 'url', dynamic: false, file: '', fileName: '', design: {}, editing: null };
const DEFAULT_DESIGN = { fg: '#101418', fg2: '#1f3fff', gradient: 'none', angle: 45, bg: '#ffffff', eyeColor: '', ballColor: '', style: 'square', eyeFrame: 'square', eyeBall: 'square', logo: '', frame: 'none', frameText: '', frameColor: '' };
S.design = { ...DEFAULT_DESIGN };
const TEMPLATES = [
  ['Classic', {}], ['Ocean', { fg: '#1f3fff', fg2: '#6b2fb3', gradient: 'linear', angle: 45, style: 'fluid', eyeFrame: 'rounded', eyeBall: 'rounded' }],
  ['Mint', { fg: '#0b6e4f', style: 'rounded', eyeFrame: 'rounded', eyeBall: 'circle' }], ['Sunset', { fg: '#e4572e', fg2: '#b4261e', gradient: 'radial', style: 'dots', eyeFrame: 'circle', eyeBall: 'circle' }],
  ['Ink', { fg: '#101418', style: 'classy', eyeFrame: 'leaf', eyeBall: 'leaf' }], ['Candy', { fg: '#be185d', fg2: '#6b2fb3', gradient: 'linear', angle: 90, style: 'diamond', eyeFrame: 'rounded', eyeBall: 'diamond' }],
  ['Royal', { fg: '#6b2fb3', eyeColor: '#e0a100', ballColor: '#6b2fb3', style: 'bars', eyeFrame: 'rounded', eyeBall: 'circle' }], ['Lagoon', { fg: '#0e7490', fg2: '#0b6e4f', gradient: 'linear', angle: 135, style: 'rounded', eyeFrame: 'leaf', eyeBall: 'circle' }],
];
const STYLES = [['square', 'Square'], ['rounded', 'Rounded'], ['dots', 'Dots'], ['fluid', 'Fluid'], ['classy', 'Classy'], ['diamond', 'Diamond'], ['bars', 'Lines']];
const FRAMES_E = [['square', 'Square'], ['rounded', 'Rounded'], ['circle', 'Circle'], ['leaf', 'Leaf']], BALLS = [['square', 'Square'], ['rounded', 'Rounded'], ['circle', 'Circle'], ['leaf', 'Leaf'], ['diamond', 'Diamond']];
const FRAMES = [['none', 'None'], ['banner', 'Banner'], ['top', 'Top'], ['bubble', 'Bubble'], ['badge', 'Badge']];
const LOGOS = ['url', 'wifi', 'menu', 'phone', 'whatsapp', 'email', 'location', 'star', 'cart', 'play', 'event', 'heart'];
const logoData = (k, c) => 'data:image/svg+xml;base64,' + btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><circle cx="24" cy="24" r="24" fill="${c}"/><g transform="translate(12 12)" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${IC[k]}</g></svg>`);
const optsFor = d => ({ ...d, fg2: d.gradient === 'none' ? '' : d.fg2, gradient: d.gradient === 'none' ? '' : d.gradient, eyeColor: d.eyeColor || undefined, ballColor: d.ballColor || undefined });
function framed(svg, d, px) {
  const f = ['scan', 'menu', 'wifi'].includes(d.frame) ? 'banner' : d.frame; if (!f || f === 'none') return svg;
  const label = esc(d.frameText || ({ scan: 'SCAN ME', menu: 'MENU', wifi: 'FREE WI-FI' }[d.frame]) || 'SCAN ME'), fc = esc(d.frameColor || d.fg), bg = d.bg === 'transparent' ? '#ffffff' : esc(d.bg);
  const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, ''), vb = +svg.match(/viewBox="0 0 ([\d.]+)/)[1], p = vb * .05, band = vb * .2, fs = vb * .1, r = vb * .06;
  const W = vb + p * 2; let H, body;
  const txt = (y, col) => `<text x="${W / 2}" y="${y}" text-anchor="middle" dominant-baseline="central" font-family="Archivo, Inter, Arial, sans-serif" font-weight="800" font-size="${fs}" letter-spacing="${vb * .006}" fill="${col}">${label}</text>`;
  if (f === 'banner') { H = vb + p * 2 + band; body = `<rect width="${W}" height="${H}" rx="${r}" fill="${fc}"/><rect x="${p}" y="${p}" width="${vb}" height="${vb}" rx="${r / 2}" fill="${bg}"/><g transform="translate(${p} ${p})">${inner}</g>${txt(vb + p + band / 2 + p / 2, bg)}`; }
  else if (f === 'top') { H = vb + p * 2 + band; body = `<rect width="${W}" height="${H}" rx="${r}" fill="${fc}"/><rect x="${p}" y="${band + p}" width="${vb}" height="${vb}" rx="${r / 2}" fill="${bg}"/><g transform="translate(${p} ${band + p})">${inner}</g>${txt(band / 2 + p / 2, bg)}`; }
  else if (f === 'bubble') { const t = vb * .07; H = vb + p * 2 + band + t; body = `<rect x="${p * .25}" y="${p * .25}" width="${W - p * .5}" height="${vb + p * 1.5}" rx="${r}" fill="${bg}" stroke="${fc}" stroke-width="${p * .5}"/><g transform="translate(${p} ${p})">${inner}</g><path d="M${W / 2 - t} ${vb + p * 2 + t + 1}l${t} ${-t - 1}l${t} ${t + 1}z" fill="${fc}"/><rect x="${p}" y="${vb + p * 2 + t}" width="${vb}" height="${band - p * .4}" rx="${band / 2}" fill="${fc}"/>${txt(vb + p * 2 + t + band / 2 - p * .2, bg)}`; }
  else { H = vb + p * 2 + band; body = `<rect x="${p * .3}" y="${p * .3}" width="${W - p * .6}" height="${H - p * .6}" rx="${r}" fill="${bg}" stroke="${fc}" stroke-width="${p * .6}"/><g transform="translate(${p} ${p})">${inner}</g>${txt(vb + p + band / 2 - p * .2, fc)}`; }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"${px ? ` width="${px}" height="${Math.round(px * H / W)}"` : ''}>${body}</svg>`;
}
const codeSvg = (data, d, extra = {}) => framed(QR.svg(data, { ...optsFor(d), ...extra }), d);
const isDyn = () => S.dynamic || DYNAMIC_ONLY.includes(S.type);
function currentData() { if (isDyn()) return S.editing && S.editing.short ? S.editing.short : location.origin + '/q/preview'; return payload(S.type, read()); }

let pvTimer;
function changed() { render(); clearTimeout(pvTimer); pvTimer = setTimeout(phonePreview, 450); }
function render() {
  const data = currentData(), box = $('#preview'); if (!box) return;
  const dynOK = !STATIC_ONLY.includes(S.type) && !DYNAMIC_ONLY.includes(S.type);
  $('#dynWrap').hidden = !dynOK || !!S.editing; if (STATIC_ONLY.includes(S.type)) S.dynamic = false;
  $('#dyn').checked = isDyn(); $('#dynNote').innerHTML = isDyn() ? `The code holds a short link. Change where it goes any time, and see every scan.${me ? '' : ' <b>Free account needed.</b>'}` : 'What you typed is printed into the code. Free forever, but it can never be changed or counted.';
  $('#advWrap').hidden = !isDyn();
  const tabs = $('#pvtabs'); if (tabs) tabs.hidden = !PAGE_TYPES.includes(S.type);
  if (!PAGE_TYPES.includes(S.type)) showPv('qr');
  if (!data) { box.innerHTML = `<div class="empty">${icon('spark', 'big')}<span>Fill in the details and your code appears here.</span></div>`; $('#dlbox').classList.add('off'); $('#pinfo').textContent = ''; return; }
  try { box.innerHTML = codeSvg(data, S.design); $('#dlbox').classList.remove('off'); $('#perr').textContent = '';
    const q = QR.encode(data, { ecl: S.design.logo ? 'H' : 'M' }); $('#pinfo').textContent = isDyn() ? (S.editing && S.editing.short ? 'Dynamic · ' + S.editing.short.replace(/^https?:\/\//, '') : 'Dynamic · your short link is made when you save') : `Static · ${q.size}×${q.size}${q.size > 57 ? ' · lots of data, a dynamic code scans faster' : ''}`;
  } catch (e) { box.innerHTML = ''; $('#perr').textContent = e.message; $('#dlbox').classList.add('off'); }
}
function sampleContent() { // empty fields show their example text, so the phone preview is never blank
  const c = read(); $$('#fields [data-k]').forEach(el => { if (!c[el.dataset.k] && el.placeholder && !/optional|leave empty/i.test(el.placeholder)) c[el.dataset.k] = el.placeholder.replace(/…$/, ''); });
  if (S.type === 'event' && !c.start) c.start = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 11) + '19:00';
  if (S.type === 'links') c.links = $$('#lrows .lrow').map((r, i) => ({ label: r.querySelector('.ll').value || 'Button ' + (i + 1), url: r.querySelector('.lu').value || 'example.com' }));
  if (S.type === 'app' && !c.ios && !c.android) { c.ios = 'apps.apple.com'; c.android = 'play.google.com'; }
  return c; }
async function phonePreview() { if (!PAGE_TYPES.includes(S.type) || !$('#phone') || $('#pvPhone').hidden) return; if (S.type === 'file' && !S.file) { $('#phone').srcdoc = '<body style="font:15px system-ui;display:grid;place-items:center;height:90vh;color:#5b6573;text-align:center;padding:20px">Upload your menu to see it here.</body>'; return; }
  try { const j = await api('preview', { body: { type: S.type, content: sampleContent(), design: S.design } }); $('#phone').srcdoc = j.html || ''; $('#phoneErr').textContent = ''; } catch (e) { $('#phoneErr').textContent = e.message; } }
function showPv(which) { if (!$('#pvQR')) return; $$('#pvtabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.pv === which)); const was = $('#pvPhone').hidden; $('#pvQR').hidden = which !== 'qr'; $('#pvPhone').hidden = which !== 'phone'; if (which === 'phone' && was) phonePreview(); }

async function toCanvas(px, opaque) {
  const svg = codeSvg(currentData(), opaque && S.design.bg === 'transparent' ? { ...S.design, bg: '#ffffff' } : S.design), img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
  const cv = document.createElement('canvas'); cv.width = px; cv.height = Math.round(px * img.height / img.width); const x = cv.getContext('2d'); if (opaque) { x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); } x.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); return cv;
}
function pdfFrom(jpeg, w, h) { // one A4 page with the code 8 cm wide near the top, centred
  const bin = atob(jpeg.split(',')[1]), W = 595.28, H = 841.89, cw = 226.77, ch = cw * h / w, x = (W - cw) / 2, y = H - 120 - ch, enc = new TextEncoder();
  const content = `q ${cw.toFixed(2)} 0 0 ${ch.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`;
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`, null, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`];
  const chunks = [], offs = []; let len = 0; const push = s => { const b = typeof s === 'string' ? enc.encode(s) : s; chunks.push(b); len += b.length; };
  push('%PDF-1.4\n');
  objs.forEach((o, i) => { offs.push(len); if (o) push(`${i + 1} 0 obj\n${o}\nendobj\n`); else { const img = Uint8Array.from(bin, c => c.charCodeAt(0)); push(`${i + 1} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${img.length} >>\nstream\n`); push(img); push('\nendstream\nendobj\n'); } });
  const xref = len; push(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
  return new Blob(chunks, { type: 'application/pdf' });
}
async function download(kind) {
  if (isDyn() && !(S.editing && S.editing.short)) return save();
  const name = 'qr-' + (S.editing ? (S.editing.slug || S.editing.id) : S.type);
  if (kind === 'svg') return saveBlob(new Blob([codeSvg(currentData(), S.design)], { type: 'image/svg+xml' }), name + '.svg');
  if (kind === 'pdf') { const cv = await toCanvas(1600, true); return saveBlob(pdfFrom(cv.toDataURL('image/jpeg', .95), cv.width, cv.height), name + '.pdf'); }
  const cv = await toCanvas(+$('#size').value, false); cv.toBlob(b => saveBlob(b, name + '.png'), 'image/png');
}
const saveBlob = (b, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Downloaded ' + name); };
function readOpts() { if (!$('#advWrap') || $('#advWrap').hidden) return undefined; const v = k => ($('#o_' + k) || {}).value || '';
  const o = { expires: v('expires'), expiredUrl: v('expiredUrl'), maxScans: v('maxScans'), utm: { source: v('utm_source'), medium: v('utm_medium'), campaign: v('utm_campaign') }, ios: S.type === 'url' ? v('ios') : '', android: S.type === 'url' ? v('android') : '', ga: v('ga'), pixel: v('pixel') };
  if (v('password')) o.password = v('password'); else if ($('#o_pwoff') && $('#o_pwoff').checked) o.keepPassword = false; return o; }
async function save() {
  if (!me) { sessionStorage.setItem('qs_draft', JSON.stringify({ type: S.type, content: read(), design: S.design, file: S.file, fileName: S.fileName })); toast('Create a free account to keep dynamic codes'); return go('/signup?next=/app/new'); }
  const btn = $('#saveBtn'); btn && (btn.disabled = true);
  try { const body = { type: S.type, dynamic: isDyn(), name: $('#cname') ? $('#cname').value : '', folder: $('#cfolder') ? $('#cfolder').value : undefined, content: read(), design: S.design, opts: readOpts() };
    const j = S.editing ? await api('codes/' + S.editing.id, { method: 'PUT', body }) : await api('codes', { body });
    S.editing = j.code; toast(S.editing.dynamic ? 'Saved. Your code is live.' : 'Saved to My codes'); sessionStorage.removeItem('qs_draft');
    if (location.pathname !== '/app/code/' + j.code.id) { history.replaceState(null, '', '/app/code/' + j.code.id); return codePage(j.code.id); } render();
  } catch (e) { if (e.needPro) proModal(e.message); else toast(e.message); } finally { btn && (btn.disabled = false); }
}
function proModal(msg) { modal(`<div class="mtop">${icon('star', 'big')}</div><h3>Go Pro</h3><p>${esc(msg)}</p><ul class="ticks"><li>Unlimited dynamic codes</li><li>Passwords, end dates, scan limits</li><li>All-time stats and CSV export</li><li>Bulk codes from a list</li></ul><div class="row"><a class="btn" href="/app/plan" data-nav>Go Pro · ${money(proPrice())}/month</a><button class="btn ghost" onclick="closeModal()">Not now</button></div>`); }
function modal(html) { closeModal(); document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="modal"><div class="mcard" role="dialog" aria-modal="true">${html}</div></div>`); $('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); }; }
function closeModal() { $('#modal')?.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

const sample = 'https://qrsmith.shipvolta.com';
const swatchQR = (d, data = sample) => QR.svg(data, { ...optsFor({ ...DEFAULT_DESIGN, ...d }), margin: 1 });
function eyeIcon(frame, ball) { const fr = { square: 'M2 2h20v20H2zM5 5v14h14V5z', rounded: 'M8 2h8a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6zM8 5a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3z', circle: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zM12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z', leaf: 'M11 2h11v11a9 9 0 0 1-9 9H2V11a9 9 0 0 1 9-9zM11 5a6 6 0 0 0-6 6v8h8a6 6 0 0 0 6-6V5z' }[frame];
  const bl = { square: 'M8 8h8v8H8z', rounded: 'M10 8h4a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z', circle: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z', leaf: 'M11 8h5v5a3 3 0 0 1-3 3H8v-5a3 3 0 0 1 3-3z', diamond: 'M12 7l5 5-5 5-5-5z' }[ball];
  return `<svg viewBox="0 0 24 24" class="eye" aria-hidden="true">${fr ? `<path fill-rule="evenodd" d="${fr}"/>` : '<path d="M2 2h20v20H2zM5 5v14h14V5z" fill-rule="evenodd" opacity=".18"/>'}${frame === 'none' ? `<path d="${bl}"/>` : ''}</svg>`; }
function frameIcon(v) { const q = '<rect x="7" y="5" width="10" height="10" rx="1" opacity=".3"/>';
  return `<svg viewBox="0 0 24 24" class="eye" aria-hidden="true">${{ none: '<rect x="5" y="5" width="14" height="14" rx="1" opacity=".3"/>', banner: '<rect x="5" y="3" width="14" height="18" rx="2"/><rect x="7" y="5" width="10" height="10" rx="1" fill="#fff"/>', top: '<rect x="5" y="3" width="14" height="18" rx="2"/><rect x="7" y="9" width="10" height="10" rx="1" fill="#fff"/>', bubble: q + '<rect x="5" y="3" width="14" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><rect x="5" y="18" width="14" height="4" rx="2"/>', badge: '<rect x="4.5" y="2.5" width="15" height="19" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/>' + q + '<rect x="8" y="17" width="8" height="2" rx="1"/>' }[v]}</svg>`; }
function generator(opts = {}) {
  const ed = opts.editing, P = me && me.plan === 'pro', eo = (ed && ed.opts) || { utm: {} };
  return `<section class="gen" id="make">
    <div class="gen-l">
      ${ed ? `<div class="two"><div class="fld"><label class="lab" for="cname">Name (only you see it)</label><input id="cname" maxlength="80" value="${esc(ed.name)}"></div><div class="fld"><label class="lab" for="cfolder">Folder</label><input id="cfolder" maxlength="40" list="folders" placeholder="e.g. Shop window" value="${esc(ed.folder || '')}"></div></div>`
      : `<h2 class="step"><span>1</span>What should it open?</h2><div class="types" role="tablist" aria-label="What should the code open?">${Object.entries(TYPES).map(([k, nm]) => `<button type="button" role="tab" data-type="${k}" aria-selected="${k === S.type}">${icon(k)}<span>${nm}</span></button>`).join('')}</div>`}
      ${ed ? '' : `<h2 class="step"><span>2</span>Add your details</h2>`}
      <div id="fields" class="fields"></div>
      <div class="dynbox" id="dynWrap"><label class="switch"><input type="checkbox" id="dyn"><span></span> Dynamic code ${icon('chart')}</label><p class="hint" id="dynNote"></p></div>
      <details class="adv" id="advWrap" ${eo.password || eo.expires || eo.maxScans ? 'open' : ''}><summary>${icon('lock')} Advanced options <span class="tag yel">Pro</span></summary>
        <div class="two"><div class="fld"><label class="lab" for="o_password">Password</label><input id="o_password" type="password" autocomplete="new-password" placeholder="${eo.password ? 'Set · type a new one to change' : 'People type it before opening'}">${eo.password ? '<label class="chk s"><input type="checkbox" id="o_pwoff"> Remove the password</label>' : ''}</div>
          <div class="fld"><label class="lab" for="o_maxScans">Stop after this many scans</label><input id="o_maxScans" type="number" min="0" inputmode="numeric" placeholder="No limit" value="${eo.maxScans || ''}"></div></div>
        <div class="two"><div class="fld"><label class="lab" for="o_expires">Stop working after</label><input id="o_expires" type="date" value="${eo.expires ? new Date(eo.expires).toISOString().slice(0, 10) : ''}"></div><div class="fld"><label class="lab" for="o_expiredUrl">Then send people to</label><input id="o_expiredUrl" placeholder="optional link" value="${esc(eo.expiredUrl || '')}"></div></div>
        <div class="urlonly"><label class="lab">Different link for phones</label><div class="two"><input id="o_ios" placeholder="iPhone link" aria-label="iPhone link" value="${esc(eo.ios || '')}"><input id="o_android" placeholder="Android link" aria-label="Android link" value="${esc(eo.android || '')}"></div>
        <label class="lab">Campaign tags (UTM) added to the link</label><div class="three"><input id="o_utm_source" placeholder="source: poster" aria-label="UTM source" value="${esc(eo.utm.source || '')}"><input id="o_utm_medium" placeholder="medium: qr" aria-label="UTM medium" value="${esc(eo.utm.medium || '')}"><input id="o_utm_campaign" placeholder="campaign: summer" aria-label="UTM campaign" value="${esc(eo.utm.campaign || '')}"></div></div>
        <label class="lab">Tracking pixels</label><div class="two"><input id="o_ga" placeholder="Google Analytics: G-XXXXXXX" aria-label="Google Analytics measurement ID" value="${esc(eo.ga || '')}"><input id="o_pixel" placeholder="Meta Pixel ID" aria-label="Meta Pixel ID" inputmode="numeric" value="${esc(eo.pixel || '')}"></div><p class="hint s">Every scan is sent to your Google Analytics (event "qr_scan") and Meta Pixel (event "QRScan"), so you can build audiences and measure campaigns.</p>
        ${P ? '' : `<p class="note">These options are part of Pro. <a href="/app/plan" data-nav>See Pro</a></p>`}</details>
      ${ed ? '' : `<h2 class="step"><span>3</span>Make it yours</h2>`}
      <div class="dtabs" role="tablist">${[['tpl', 'Templates'], ['shape', 'Shape'], ['color', 'Colour'], ['logo', 'Logo'], ['frame', 'Frame']].map(([k, t], i) => `<button type="button" role="tab" data-dt="${k}" aria-selected="${i === 0}">${t}</button>`).join('')}</div>
      <div class="dpanel" data-dp="tpl"><div class="tpls">${TEMPLATES.map(([n, t], i) => `<button type="button" class="tpl" data-tpl="${i}">${swatchQR(t)}<span>${n}</span></button>`).join('')}</div></div>
      <div class="dpanel" data-dp="shape" hidden><label class="lab">Dots</label><div class="opts" data-set="style">${STYLES.map(([v, t]) => `<button type="button" data-v="${v}" title="${t}">${swatchQR({ style: v }, 'QR')}<span>${t}</span></button>`).join('')}</div>
        <label class="lab">Corner frames</label><div class="opts sm" data-set="eyeFrame">${FRAMES_E.map(([v, t]) => `<button type="button" data-v="${v}" title="${t}">${eyeIcon(v, 'square')}<span>${t}</span></button>`).join('')}</div>
        <label class="lab">Corner centres</label><div class="opts sm" data-set="eyeBall">${BALLS.map(([v, t]) => `<button type="button" data-v="${v}" title="${t}">${eyeIcon('none', v)}<span>${t}</span></button>`).join('')}</div></div>
      <div class="dpanel" data-dp="color" hidden><div class="swatches">${[['#101418', '#ffffff'], ['#1f3fff', '#ffffff'], ['#0b6e4f', '#ffffff'], ['#b4261e', '#fff8f0'], ['#6b2fb3', '#ffffff'], ['#0e7490', '#ecfeff'], ['#be185d', '#fff1f7'], ['#101418', '#ffd400']].map(([f, b]) => `<button type="button" class="sw" data-fg="${f}" data-bg="${b}" style="--f:${f};--b:${b}" aria-label="Colours ${f} on ${b}"></button>`).join('')}</div>
        <div class="seg" id="grad">${[['none', 'One colour'], ['linear', 'Gradient'], ['radial', 'Radial']].map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div>
        <div class="cols"><label class="col">Dots<input type="color" id="fg"></label><label class="col" id="fg2w">Second<input type="color" id="fg2"></label><label class="col">Corner frames<input type="color" id="eyeColor"></label><label class="col">Corner centres<input type="color" id="ballColor"></label><label class="col">Background<input type="color" id="bg"></label></div>
        <div class="row"><label class="chk s"><input type="checkbox" id="trans"> Transparent background</label><button type="button" class="lnk" id="eyeReset">Corners same as dots</button></div>
        <p class="warn" id="contrast"></p></div>
      <div class="dpanel" data-dp="logo" hidden><div class="logos"><button type="button" class="lg" data-logo="" aria-label="No logo">${icon('x')}</button>${LOGOS.map(k => `<button type="button" class="lg" data-logo="${k}" aria-label="${k} logo"><img src="${logoData(k, '#101418')}" alt=""></button>`).join('')}<button type="button" class="lg up" id="logoPick">${icon('plus')}<span>Upload</span></button></div><input type="file" id="logoIn" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden>
        <p class="note">With a logo we switch on the strongest error correction, so the code still scans. Always test it with your phone before printing.</p></div>
      <div class="dpanel" data-dp="frame" hidden><div class="opts" data-set="frame">${FRAMES.map(([v, t]) => `<button type="button" data-v="${v}">${frameIcon(v)}<span>${t}</span></button>`).join('')}</div>
        <div class="two"><div class="fld"><label class="lab" for="frameText">Text</label><input id="frameText" maxlength="30" placeholder="SCAN ME"><div class="chips">${['SCAN ME', 'MENU', 'FREE WI-FI', 'ORDER HERE', 'REVIEW US', 'FOLLOW US'].map(t => `<button type="button" data-ft="${t}">${t}</button>`).join('')}</div></div><div class="fld"><label class="lab" for="frameColor">Frame colour</label><input type="color" id="frameColor"></div></div></div>
    </div>
    <div class="gen-r"><div class="sticker">
      <div class="pvtabs seg" id="pvtabs" hidden><button type="button" data-pv="qr" aria-pressed="true">QR code</button><button type="button" data-pv="phone" aria-pressed="false">Phone preview</button></div>
      <div id="pvQR"><div id="preview" class="preview"></div></div>
      <div id="pvPhone" hidden><div class="phone"><iframe id="phone" title="What people see after scanning" sandbox="allow-scripts"></iframe></div><p class="err" id="phoneErr"></p></div>
      <p class="pinfo" id="pinfo"></p><p class="err" id="perr"></p>
      <div id="dlbox"><div class="dlrow"><button class="btn" id="png">${icon('download')} PNG</button><button class="btn ghost" id="svgB">SVG</button><button class="btn ghost" id="pdfB">PDF</button></div>
        <label class="size">Size <input type="range" id="size" min="256" max="4096" step="256" value="1024"><output id="sizeOut">1024 px</output></label></div>
      <button class="btn alt wide" id="saveBtn">${ed ? icon('check') + ' Save changes' : me ? 'Save to My codes' : 'Save and track scans'}</button>
      ${ed && ed.short ? `<div class="short"><code>${esc(ed.short.replace(/^https?:\/\//, ''))}</code><button class="lnk" id="cp">${icon('copy')} Copy</button><a class="lnk" href="${esc(ed.short)}" target="_blank" rel="noopener">Open</a></div>` : ''}
    </div></div></section>`;
}
function bindGenerator() {
  const startLinks = () => { addLinkRow({ label: 'Order online' }); addLinkRow({ label: 'Instagram' }); };
  const setType = t => { if (t !== S.type && !S.editing) { S.file = ''; S.fileName = ''; } S.type = t; $$('.types [data-type]').forEach(b => b.setAttribute('aria-selected', b.dataset.type === t)); $('#fields').innerHTML = FIELDS[t](); bindFields(); if (t === 'links') startLinks();
    if (!S.editing) S.dynamic = PAGE_TYPES.includes(t) || DYNAMIC_ONLY.includes(t) ? true : S.dynamic && !STATIC_ONLY.includes(t); $('.urlonly').hidden = t !== 'url'; changed(); showPv(PAGE_TYPES.includes(t) ? 'phone' : 'qr'); };
  const bindFields = () => { $$('#fields [data-k]').forEach(el => el.addEventListener('input', changed));
    $$('#fields .pal button').forEach(b => b.onclick = () => { const p = b.closest('.pal'); p.querySelector('input').value = b.dataset.c; p.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); changed(); });
    if ($('#addL')) $('#addL').onclick = () => { if ($$('#lrows .lrow').length >= 12) return toast('12 buttons at most'); addLinkRow(); $$('#lrows .ll').pop().focus(); };
    if ($('#here')) $('#here').onclick = () => { if (!navigator.geolocation) return toast('Your browser cannot share its location'); toast('Finding you…'); navigator.geolocation.getCurrentPosition(p => { $('#f_lat').value = p.coords.latitude.toFixed(6); $('#f_lng').value = p.coords.longitude.toFixed(6); changed(); }, () => toast('Location was not shared'), { timeout: 10000 }); };
    if ($('#pick')) { $('#pick').onclick = () => $('#fileIn').click(); $('#fileIn').onchange = e => upload(e.target.files[0]);
      const d = $('#drop'); d.ondragover = e => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over'); d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); upload(e.dataTransfer.files[0]); }; if (S.fileName) $('#fileName').textContent = '✓ ' + S.fileName; } };
  $$('.types [data-type]').forEach(b => b.onclick = () => setType(b.dataset.type));
  $('#fields').innerHTML = FIELDS[S.type](); bindFields(); if (S.type === 'links' && !S.editing) startLinks();
  $('.urlonly').hidden = S.type !== 'url';
  $('#dyn').onchange = e => { S.dynamic = e.target.checked; changed(); };
  $$('.dtabs button').forEach(b => b.onclick = () => { $$('.dtabs button').forEach(x => x.setAttribute('aria-selected', x === b)); $$('.dpanel').forEach(p => p.hidden = p.dataset.dp !== b.dataset.dt); });
  $$('#pvtabs button').forEach(b => b.onclick = () => showPv(b.dataset.pv));
  const D = S.design, sync = () => {
    $('#fg').value = D.fg; $('#fg2').value = D.fg2 || '#1f3fff'; $('#bg').value = D.bg === 'transparent' ? '#ffffff' : D.bg; $('#eyeColor').value = D.eyeColor || D.fg; $('#ballColor').value = D.ballColor || D.eyeColor || D.fg; $('#trans').checked = D.bg === 'transparent';
    $('#fg2w').hidden = D.gradient === 'none'; $$('#grad button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === D.gradient));
    $$('.opts[data-set]').forEach(g => g.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === (g.dataset.set === 'frame' ? (['scan', 'menu', 'wifi'].includes(D.frame) ? 'banner' : D.frame) : D[g.dataset.set]))));
    $$('.lg[data-logo]').forEach(b => b.setAttribute('aria-pressed', b.dataset.logo ? D._logoKey === b.dataset.logo && !!D.logo : !D.logo)); $('#logoPick').setAttribute('aria-pressed', !!D.logo && !D._logoKey);
    $('#frameText').value = D.frameText || ''; $('#frameColor').value = D.frameColor || D.fg;
    const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
    const bgc = D.bg === 'transparent' ? '#ffffff' : D.bg, ws = [D.fg, D.gradient !== 'none' ? D.fg2 : D.fg].map(c => { const a = lum(c), b = lum(bgc); return { r: (Math.max(a, b) + .05) / (Math.min(a, b) + .05), inv: a > b }; });
    $('#contrast').textContent = ws.some(w => w.r < 3) ? '⚠ Low contrast: some phones may not read it. Use darker dots or a lighter background.' : ws.some(w => w.inv) ? '⚠ Light dots on a dark background: most phones read it, some older ones do not.' : D.bg === 'transparent' ? 'Transparent PNG: put it on a light background when you print.' : '';
    changed(); };
  ['fg', 'fg2', 'bg', 'eyeColor', 'ballColor', 'frameColor'].forEach(k => $('#' + k).oninput = e => { D[k] = e.target.value; if (k === 'fg' && D._logoKey) D.logo = logoData(D._logoKey, D.fg); sync(); });
  $('#trans').onchange = e => { D.bg = e.target.checked ? 'transparent' : '#ffffff'; sync(); };
  $('#eyeReset').onclick = () => { D.eyeColor = ''; D.ballColor = ''; sync(); };
  $$('.sw').forEach(b => b.onclick = () => { D.fg = b.dataset.fg; D.bg = b.dataset.bg; D.eyeColor = ''; D.ballColor = ''; D.gradient = 'none'; if (D._logoKey) D.logo = logoData(D._logoKey, D.fg); sync(); });
  $$('#grad button').forEach(b => b.onclick = () => { D.gradient = b.dataset.v; if (D.gradient !== 'none' && (!D.fg2 || D.fg2 === D.fg)) D.fg2 = D.fg === '#1f3fff' ? '#6b2fb3' : '#1f3fff'; sync(); });
  $$('.opts[data-set] button').forEach(b => b.onclick = () => { D[b.parentElement.dataset.set] = b.dataset.v; if (b.parentElement.dataset.set === 'frame' && b.dataset.v !== 'none' && !D.frameText) D.frameText = ({ wifi: 'FREE WI-FI', file: 'MENU', coupon: 'GET OFFER', links: 'FOLLOW US' }[S.type]) || 'SCAN ME'; sync(); });
  $$('.tpl').forEach(b => b.onclick = () => { const keep = { logo: D.logo, _logoKey: D._logoKey, frame: D.frame, frameText: D.frameText }; Object.assign(D, DEFAULT_DESIGN, TEMPLATES[+b.dataset.tpl][1], keep); D.frameColor = ''; if (D._logoKey) D.logo = logoData(D._logoKey, D.fg); sync(); toast(TEMPLATES[+b.dataset.tpl][0] + ' applied'); });
  $$('.lg[data-logo]').forEach(b => b.onclick = () => { D._logoKey = b.dataset.logo; D.logo = b.dataset.logo ? logoData(b.dataset.logo, D.fg) : ''; sync(); });
  $('#logoPick').onclick = () => $('#logoIn').click();
  $('#logoIn').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 2e6) return toast('Use a logo under 2 MB'); D.logo = await shrink(f); D._logoKey = ''; sync(); };
  $('#frameText').oninput = e => { D.frameText = e.target.value; if (D.frame === 'none') D.frame = 'banner'; sync(); };
  $$('.chips [data-ft]').forEach(b => b.onclick = () => { D.frameText = b.dataset.ft; if (D.frame === 'none') D.frame = 'banner'; sync(); });
  $('#size').oninput = e => $('#sizeOut').textContent = e.target.value + ' px';
  $('#png').onclick = () => download('png'); $('#svgB').onclick = () => download('svg'); $('#pdfB').onclick = () => download('pdf'); $('#saveBtn').onclick = () => save();
  if ($('#cp')) $('#cp').onclick = () => navigator.clipboard.writeText(S.editing.short).then(() => toast('Link copied'), () => toast(S.editing.short));
  sync(); showPv(PAGE_TYPES.includes(S.type) ? 'phone' : 'qr');
}
function shrink(file) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => { if (file.type === 'image/svg+xml') return ok(r.result); const img = new Image(); img.onload = () => { const s = Math.min(1, 256 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); ok(cv.toDataURL('image/png')); }; img.onerror = no; img.src = r.result; }; r.readAsDataURL(file); }); }
async function upload(f) {
  if (!f) return; if (!me) { toast('Create a free account to host a menu or PDF'); sessionStorage.setItem('qs_draft', JSON.stringify({ type: 'file', content: read(), design: S.design })); return go('/signup?next=/app/new'); }
  if (f.size > 10e6) return toast('That file is too big (10 MB at most).'); $('#fileName').textContent = 'Uploading…';
  const data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
  try { const j = await api('upload', { body: { name: f.name, data } }); S.file = j.file; S.fileName = j.name; $('#fileName').textContent = '✓ ' + j.name; if (!$('#f_title').value) $('#f_title').value = f.name.replace(/\.[^.]+$/, ''); changed(); }
  catch (e) { $('#fileName').textContent = ''; toast(e.message); }
}

// ---------- pages ----------
const LANDING = {
  '/': { type: 'url', h: 'QR codes that keep working after you print them', p: 'Make a QR code for your website, menu, Wi-Fi or business card. Add your logo and colours. Change where it goes later and see who scans it.' },
  '/wifi-qr-code': { type: 'wifi', h: 'Wi-Fi QR code: guests join with one scan', p: 'Print it on the table or the wall. No more spelling out the password.' },
  '/menu-qr-code': { type: 'file', h: 'Menu QR code for your restaurant or café', p: 'Upload your menu as a PDF or photo. Change prices or dishes any time and the printed code stays the same.' },
  '/vcard-qr-code': { type: 'vcard', h: 'Business card QR code', p: 'One scan saves your name, number, e-mail and website to their phone.' },
  '/whatsapp-qr-code': { type: 'whatsapp', h: 'WhatsApp QR code', p: 'Customers scan and start a chat with you, with your message already typed.' },
  '/link-in-bio-qr-code': { type: 'links', h: 'All your links behind one QR code', p: 'A small mobile page with your ordering, booking and social links. Edit it any time.' },
  '/app-qr-code': { type: 'app', h: 'One QR code for the App Store and Google Play', p: 'iPhones open the App Store, Android phones open Google Play. Automatically.' },
  '/event-qr-code': { type: 'event', h: 'Event QR code', p: 'Guests scan and add your event to their calendar in one tap.' },
  '/coupon-qr-code': { type: 'coupon', h: 'Coupon QR code', p: 'Put a discount on your flyer. People scan, see the offer and copy the code.' },
};
const FOOT = { '/wifi-qr-code': 'Wi-Fi QR code', '/menu-qr-code': 'Menu QR code', '/vcard-qr-code': 'Business card QR code', '/link-in-bio-qr-code': 'Links page QR code', '/app-qr-code': 'App QR code', '/coupon-qr-code': 'Coupon QR code', '/event-qr-code': 'Event QR code', '/whatsapp-qr-code': 'WhatsApp QR code' };
const mock = (kind, data, d, label) => `<div class="mk mk-${kind}"><div class="mkq">${codeSvg(data, d)}</div>${label}</div>`;
function home(L) {
  S.editing = null; S.type = L.type; S.dynamic = PAGE_TYPES.includes(L.type) || DYNAMIC_ONLY.includes(L.type); S.file = ''; S.fileName = ''; S.design = { ...DEFAULT_DESIGN };
  const isRoot = location.pathname === '/';
  $('#view').innerHTML = `<section class="hero wrap"><div class="hero-t"><h1>${esc(L.h)}</h1><p class="lead">${esc(L.p)}</p><div class="row"><a class="btn big" href="#make" id="toMake">Create my QR code</a><span class="hint">Free · no sign-up for static codes</span></div></div>
    <div class="hero-art" aria-hidden="true">${mock('tent', 'https://qrsmith.shipvolta.com/menu-qr-code', { ...DEFAULT_DESIGN, ...TEMPLATES[3][1], frame: 'banner', frameText: 'MENU' }, '<b>Today’s menu</b><small>Scan to order</small>')}${mock('card', 'https://qrsmith.shipvolta.com/vcard-qr-code', { ...DEFAULT_DESIGN, ...TEMPLATES[1][1] }, '<div><b>Ana Lee</b><small>Studio Lee · Design</small></div>')}${mock('poster', 'https://qrsmith.shipvolta.com/wifi-qr-code', { ...DEFAULT_DESIGN, ...TEMPLATES[2][1], frame: 'badge', frameText: 'FREE WI-FI' }, '<b>Guest Wi-Fi</b>')}</div></section>
  <div class="wrap">${generator()}</div>
  ${isRoot ? `<section class="wrap band2"><h2>Static or dynamic?</h2><div class="cmp"><div class="card"><h3>Static <span class="tag">Free forever</span></h3><p>The link or text is printed into the dots. Works forever and needs no account. If your website or menu changes, you print again.</p></div>
    <div class="card hi"><h3>Dynamic <span class="tag yel">${freeDyn()} free · Pro unlimited</span></h3><p>The dots hold a short QRsmith link. Change where it goes whenever you like, pause it, and see how many people scan it, when, and on what phone. <b>If you stop paying, your codes keep working.</b></p></div></div></section>
  <section class="wrap uses"><h2>Made for real things</h2><div class="grid">${[['menu', 'Restaurant menus', 'Update today’s specials without reprinting.', '/menu-qr-code'], ['wifi', 'Guest Wi-Fi', 'Cafés, hotels, holiday lets, offices.', '/wifi-qr-code'], ['vcard', 'Business cards', 'Your contact saved in one scan.', '/vcard-qr-code'], ['links', 'All your links', 'One page for ordering, booking and socials.', '/link-in-bio-qr-code'], ['app', 'App downloads', 'One code for both app stores.', '/app-qr-code'], ['coupon', 'Coupons', 'Discounts on flyers and receipts.', '/coupon-qr-code'], ['event', 'Events', 'Save the date in one tap.', '/event-qr-code'], ['whatsapp', 'WhatsApp orders', 'A chat with you, message ready.', '/whatsapp-qr-code']].map(([i, t, d, h]) => `<a class="use" href="${h}" data-nav>${icon(i)}<b>${t}</b><small>${d}</small></a>`).join('')}</div></section>
  <section class="wrap feats"><h2>Everything the big QR sites charge for</h2><div class="fgrid">${[['chart', 'Scan stats', 'Scans per day and hour, phones, countries, CSV export.'], ['edit', 'Edit after printing', 'Change the link, the menu, the page. The code stays.'], ['lock', 'Password and end date', 'Protect a code, or stop it after a date or a number of scans.'], ['copy', 'Bulk codes', 'Paste a list, get a print sheet of codes.'], ['download', 'Print ready', 'PNG up to 4096 px, vector SVG and PDF.'], ['star', 'Your brand', '7 dot shapes, corner styles, gradients, logo and frames.']].map(([i, t, d]) => `<div class="feat">${icon(i)}<b>${t}</b><p>${d}</p></div>`).join('')}</div></section>` : ''}
  ${pricingHTML()}
  ${isRoot ? `<section class="wrap faq"><h2>Questions</h2>${[['Do the codes expire?', 'No. Static codes work forever. Dynamic codes keep working even if you cancel Pro: you just cannot change them past the free limit or see older stats.'], ['Can I use them for my business?', 'Yes. Print them on anything and sell products with them. No credit line needed.'], ['Will it scan with a logo and colours?', 'Yes. With a logo we switch on the strongest error correction, so part of the code can be covered and it still reads. Keep good contrast and test with your phone before printing.'], ['How big should I print it?', 'At least 2 × 2 cm for close reading. On posters, about one tenth of the distance people stand from it.'], ['What counts as a scan?', 'Every time a phone opens your dynamic code. Link previews from chat apps and bots are not counted. “People” is an estimate of different phones per day.']].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</section>` : ''}
  ${footer()}`;
  $('#toMake').onclick = e => { e.preventDefault(); $('#make').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  bindGenerator(); bindPricing();
}
const footer = () => `<footer class="foot"><div class="wrap fin"><div><a class="brand" href="/" data-nav><img src="/icon.svg" width="26" height="26" alt="">QRsmith</a><p class="hint">QR codes that keep working.</p></div><nav>${Object.entries(FOOT).map(([u, t]) => `<a href="${u}" data-nav>${t}</a>`).join('')}</nav><nav><a href="/pricing" data-nav>Pricing</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav></div></footer>`;
function pricingHTML() { const pro = proPrice();
  return `<section class="wrap pricing" id="pricing"><h2>Simple pricing</h2><div class="plans"><div class="plan"><h3>Free</h3><div class="amt">${money(0)}</div><ul class="ticks"><li>Unlimited static QR codes</li><li>All designs, logos and frames</li><li>PNG, SVG and PDF downloads</li><li>${freeDyn()} dynamic codes, 30 days of stats</li></ul>${me ? '' : '<a class="btn ghost wide" href="/signup" data-nav>Sign up free</a>'}</div>
    <div class="plan pro"><span class="ribbon">Most popular</span><h3>Pro</h3><div class="amt">${money(pro)}<small>/month</small></div><ul class="ticks"><li>Unlimited dynamic codes</li><li>Menus, links pages, coupons, events</li><li>Passwords, end dates, scan limits, UTM</li><li>All-time stats and CSV export</li><li>Bulk codes from a list</li><li>Codes keep working if you cancel</li></ul><button class="btn wide" id="goPro">${me && me.plan === 'pro' ? 'You are on Pro' : 'Go Pro'}</button></div></div></section>`; }
function bindPricing() { if ($('#goPro')) $('#goPro').onclick = () => { if (!me) return go('/signup?next=/app/plan'); if (me.plan === 'pro') return go('/app/plan'); checkout(); }; }
async function checkout() { const b = $('#goPro'); if (b) { b.disabled = true; b.textContent = 'Opening checkout…'; } try { const j = await api('billing/checkout', { body: {} }); location.href = j.url; } catch (e) { toast(e.message); if (b) { b.disabled = false; b.textContent = 'Go Pro'; } } }
function authPage(kind) {
  const q = new URLSearchParams(location.search), next = q.get('next') || '/app';
  const T = { login: ['Welcome back', 'Log in to see your codes and scans.'], signup: ['Create your free account', 'Dynamic codes, scan stats and saved designs.'], forgot: ['Forgot your password?', 'We will e-mail you a link to choose a new one.'], reset: ['Choose a new password', 'At least 8 characters.'] }[kind];
  $('#view').innerHTML = `<section class="auth wrap"><form class="card" id="af"><div class="authq">${QR.svg('https://qrsmith.shipvolta.com/' + kind, { ...optsFor({ ...DEFAULT_DESIGN, ...TEMPLATES[1][1] }), margin: 1 })}</div><h1>${T[0]}</h1><p class="lead">${T[1]}</p>
    ${kind === 'signup' ? '<label class="lab" for="an">Your name</label><input id="an" autocomplete="name" maxlength="80">' : ''}
    ${kind !== 'reset' ? '<label class="lab" for="ae">E-mail</label><input id="ae" type="email" required autocomplete="email">' : ''}
    ${kind !== 'forgot' ? `<label class="lab" for="ap">${kind === 'reset' ? 'New password' : 'Password'}</label><input id="ap" type="password" required minlength="${kind === 'login' ? 1 : 8}" autocomplete="${kind === 'login' ? 'current' : 'new'}-password">` : ''}
    <p class="err" id="aerr" role="alert"></p><p class="okmsg" id="aok" role="status"></p><button class="btn wide">${{ login: 'Log in', signup: 'Create account', forgot: 'Send me a link', reset: 'Save new password' }[kind]}</button>
    <p class="hint center">${kind === 'login' ? '<a href="/forgot" data-nav>Forgot password?</a> · <a href="/signup" data-nav>Create an account</a>' : kind === 'signup' ? 'Already have an account? <a href="/login" data-nav>Log in</a>' : '<a href="/login" data-nav>Back to log in</a>'}</p></form></section>`;
  $('#af').onsubmit = async e => { e.preventDefault(); $('#aerr').textContent = ''; const btn = $('#af .btn'); btn.disabled = true;
    try {
      if (kind === 'forgot') { await api('forgot', { body: { email: $('#ae').value } }); $('#aok').textContent = 'If that e-mail has an account, a link is on its way. Check your inbox (and spam) in a minute.'; return; }
      const j = kind === 'reset' ? await api('reset', { body: { t: q.get('t'), password: $('#ap').value } }) : await api(kind === 'signup' ? 'register' : 'login', { body: { email: $('#ae').value, password: $('#ap').value, name: kind === 'signup' ? $('#an').value : undefined } });
      token = j.token; localStorage.setItem('qs_token', token); me = j.me; nav(); go(next);
    } catch (er) { $('#aerr').textContent = er.message; } finally { btn.disabled = false; } };
}
const DASH = { q: '', folder: '' };
async function dashboard() {
  $('#view').innerHTML = `<section class="wrap app"><div class="row between"><h1>My codes</h1><a class="btn" href="/app/new" data-nav>${icon('plus')} New code</a></div><div id="dash"><p class="hint">Loading…</p></div></section>`;
  const { codes } = await api('codes'); me = await api('me'); nav();
  const folders = [...new Set(codes.map(c => c.folder).filter(Boolean))].sort(), total = codes.reduce((a, c) => a + (c.dynamic ? c.scans : 0), 0);
  const draw = () => { const q = DASH.q.toLowerCase(), list = codes.filter(c => (!DASH.folder || c.folder === DASH.folder) && (!q || (c.name + ' ' + (c.content.url || '') + ' ' + TYPES[c.type]).toLowerCase().includes(q)));
    $('#list').innerHTML = list.length ? list.map(c => `<article class="code"><a class="thumb" href="/app/code/${c.id}" data-nav aria-label="Open ${esc(c.name)}">${QR.svg(c.dynamic ? c.short : payload(c.type, c.content) || ' ', { ...optsFor({ ...DEFAULT_DESIGN, ...c.design }), margin: 1 })}</a>
      <div class="meta"><a href="/app/code/${c.id}" data-nav><b>${esc(c.name)}</b></a><span class="tline">${icon(c.type)} ${TYPES[c.type]} · ${c.dynamic ? 'Dynamic' : 'Static'}${c.paused ? ' <span class="tag red">Paused</span>' : ''}${c.opts.password ? ' ' + icon('lock') : ''}${c.folder ? ` <span class="tag">${esc(c.folder)}</span>` : ''}</span>${c.dynamic ? `<span class="hint ell">${esc(c.type === 'url' ? c.content.url : c.short.replace(/^https?:\/\//, ''))}</span>` : `<span class="hint">Made ${new Date(c.created).toLocaleDateString()}</span>`}</div>
      <div class="scans">${c.dynamic ? `<b>${c.scans}</b><small>scans</small>` : '<small>not counted</small>'}</div>
      <div class="acts"><a class="iconbtn" href="/app/code/${c.id}" data-nav title="${c.dynamic ? 'Stats and edit' : 'Edit'}" aria-label="Edit ${esc(c.name)}">${icon(c.dynamic ? 'chart' : 'edit')}</a><button class="iconbtn" data-copy="${c.id}" title="Make a copy" aria-label="Copy ${esc(c.name)}">${icon('copy')}</button></div></article>`).join('')
      : codes.length ? '<p class="hint">No codes match.</p>' : `<div class="emptybox">${icon('spark', 'big')}<b>No codes yet</b><p>Make a dynamic code for your menu, poster or website. You can change where it goes later.</p><a class="btn" href="/app/new" data-nav>Make my first code</a></div>`;
    $$('[data-copy]').forEach(b => b.onclick = async () => { try { await api(`codes/${b.dataset.copy}/copy`, { body: {} }); toast('Copy made'); dashboard(); } catch (e) { if (e.needPro) proModal(e.message); else toast(e.message); } }); };
  $('#dash').innerHTML = `<div class="kpibar"><div><b>${codes.length}</b><small>codes</small></div><div><b>${codes.filter(c => c.dynamic).length}</b><small>dynamic</small></div><div><b>${total}</b><small>scans in total</small></div>${me.plan === 'pro' ? '<div class="up"><span class="tag yel">Pro</span></div>' : `<div class="up"><small>${me.dynamicUsed} of ${me.dynamicLimit} free dynamic codes used</small><a href="/app/plan" data-nav>Go Pro</a></div>`}</div>
    ${codes.length ? `<div class="filters"><label class="search">${icon('search')}<input id="q" placeholder="Search your codes" aria-label="Search your codes" value="${esc(DASH.q)}"></label>${folders.length ? `<div class="chips">${[['', 'All'], ...folders.map(f => [f, f])].map(([v, t]) => `<button data-f="${esc(v)}" aria-pressed="${DASH.folder === v}">${v ? icon('folder') + ' ' : ''}${esc(t)}</button>`).join('')}</div>` : ''}</div>` : ''}<div id="list" class="codes"></div>`;
  if ($('#q')) $('#q').oninput = e => { DASH.q = e.target.value; draw(); };
  $$('.chips [data-f]').forEach(b => b.onclick = () => { DASH.folder = b.dataset.f; $$('.chips [data-f]').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(); }); draw();
}
function newCode() {
  S.editing = null; S.file = ''; S.fileName = ''; S.design = { ...DEFAULT_DESIGN }; const d = sessionStorage.getItem('qs_draft'), t = new URLSearchParams(location.search).get('type');
  let draft = null; try { draft = d && JSON.parse(d); } catch (_) {}
  S.type = draft ? draft.type : TYPES[t] ? t : 'url'; S.dynamic = !STATIC_ONLY.includes(S.type); if (draft) { S.design = { ...S.design, ...draft.design }; S.file = draft.file || ''; S.fileName = draft.fileName || ''; }
  $('#view').innerHTML = `<section class="wrap app"><h1>New QR code</h1>${generator()}</section>`; bindGenerator(); if (draft) { fill(draft.content || {}); changed(); }
}
let RANGE = 30;
async function codePage(cid) {
  $('#view').innerHTML = `<section class="wrap app"><p><a href="/app" data-nav>← My codes</a></p><div id="cp0" class="hint">Loading…</div></section>`;
  let j; try { j = await api(`codes/${cid}/stats?days=${RANGE}&tz=${new Date().getTimezoneOffset()}`); } catch (e) { $('#cp0').textContent = e.message; return; }
  const c = j.code; S.editing = c; S.type = c.type; S.dynamic = c.dynamic; S.design = { ...DEFAULT_DESIGN, ...c.design }; S.file = c.content.file || ''; S.fileName = '';
  $('#view').innerHTML = `<section class="wrap app"><p><a href="/app" data-nav>← My codes</a></p><div class="row between ttl"><div><h1>${esc(c.name)}</h1><p class="tline">${icon(c.type)} ${TYPES[c.type]} · ${c.dynamic ? 'Dynamic' : 'Static'} · made ${new Date(c.created).toLocaleDateString()}</p></div><div class="row">${c.dynamic ? `<button class="btn ghost small" id="pause">${icon(c.paused ? 'playS' : 'pause')} ${c.paused ? 'Turn on' : 'Pause'}</button>` : ''}<button class="btn ghost small" id="dup">${icon('copy')} Copy</button><button class="btn ghost small danger" id="del">${icon('trash')} Delete</button></div></div>
    ${c.paused ? '<p class="banner-warn">This code is paused. People who scan it see a “paused” page.</p>' : ''}
    ${c.dynamic ? `<div class="stats" id="stats"></div>` : `<p class="note">Static code: scans are not counted. Make a dynamic code to see stats.</p>`}
    <h2 class="sub">${c.dynamic ? 'Where it goes and how it looks' : 'Your code'}</h2><datalist id="folders"></datalist>${generator({ editing: c })}</section>`;
  bindGenerator(); fill(c.content); if (c.type === 'file') $('#fileName').textContent = '✓ current file · upload to replace'; changed();
  api('codes').then(r => { $('#folders') && ($('#folders').innerHTML = [...new Set(r.codes.map(x => x.folder).filter(Boolean))].map(f => `<option value="${esc(f)}">`).join('')); }).catch(() => {});
  if (c.dynamic) drawStats(j);
  $('#del').onclick = () => { modal(`<h3>Delete “${esc(c.name)}”?</h3><p>${c.dynamic ? 'Printed copies will stop working and its stats are deleted.' : 'It is removed from My codes.'} This cannot be undone.</p><div class="row"><button class="btn danger" id="dgo">Delete code</button><button class="btn ghost" onclick="closeModal()">Keep it</button></div>`); $('#dgo').onclick = async () => { await api('codes/' + c.id, { method: 'DELETE' }); closeModal(); toast('Deleted'); go('/app'); }; };
  $('#dup').onclick = async () => { try { const r = await api(`codes/${c.id}/copy`, { body: {} }); toast('Copy made'); go('/app/code/' + r.code.id); } catch (e) { if (e.needPro) proModal(e.message); else toast(e.message); } };
  if ($('#pause')) $('#pause').onclick = async () => { const r = await api(`codes/${c.id}/pause`, { body: { paused: !c.paused } }); toast(r.code.paused ? 'Paused' : 'Turned on'); codePage(c.id); };
}
const flag = cc => /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map(ch => 127397 + ch.charCodeAt(0))) + ' ' + cc : cc;
function drawStats(j) {
  const s = j.stats, max = Math.max(1, ...s.daily.map(d => d[1])), hmax = Math.max(1, ...s.hours);
  const bars = (rows, f = x => x) => rows.length ? rows.slice(0, 6).map(([k, v]) => `<div class="bar"><span>${esc(f(k || 'Unknown'))}</span><i style="--w:${Math.round(v / s.total * 100)}%"></i><b>${v}</b></div>`).join('') : '<p class="hint">No scans yet</p>';
  $('#stats').innerHTML = `<div class="row between"><div class="seg rng">${[7, 30, 90, 365].map(d => `<button data-d="${d}" aria-pressed="${RANGE === d}" ${d > j.maxDays ? 'disabled title="Pro"' : ''}>${d === 365 ? '1 year' : d + ' days'}</button>`).join('')}</div>${me.plan === 'pro' ? `<a class="btn ghost small" href="/api/codes/${j.code.id}/scans.csv" id="csv">${icon('download')} CSV</a>` : `<a href="/app/plan" data-nav class="hint">Longer history and CSV with Pro</a>`}</div>
    <div class="kpis"><div><b>${s.total}</b><small>scans</small></div><div><b>${s.unique}</b><small>people (about)</small></div><div><b>${s.daily.slice(-1)[0][1]}</b><small>today</small></div><div><b>${j.code.scans}</b><small>all time</small></div></div>
    <h4>Scans per day</h4><div class="chart" aria-label="Scans per day">${s.daily.map(([d, v]) => `<i title="${d}: ${v}" style="--h:${Math.round(v / max * 100)}%"></i>`).join('')}</div>
    <h4>Time of day</h4><div class="chart hours" aria-label="Scans by hour">${s.hours.map((v, h) => `<i title="${h}:00 – ${v}" style="--h:${Math.round(v / hmax * 100)}%"></i>`).join('')}</div><div class="hlab"><span>0:00</span><span>6:00</span><span>12:00</span><span>18:00</span><span>23:00</span></div>
    <div class="breakdown"><div><h4>Phones</h4>${bars(s.os)}</div><div><h4>Browsers</h4>${bars(s.browser)}</div><div><h4>Countries</h4>${bars(s.country.filter(r => r[0] !== 'Unknown'), flag)}</div></div>`;
  $$('.rng button').forEach(b => b.onclick = () => { RANGE = +b.dataset.d; codePage(j.code.id); });
  if ($('#csv')) $('#csv').onclick = async e => { e.preventDefault(); const r = await fetch(e.currentTarget.href, { headers: { Authorization: 'Bearer ' + token } }); saveBlob(await r.blob(), 'scans.csv'); };
}
async function bulk() {
  $('#view').innerHTML = `<section class="wrap app"><h1>Bulk codes</h1><p class="lead">Paste one link per line, or <code>name, link</code>. Each line becomes a dynamic code you can change later, and you get a sheet ready to print.</p>
    <div class="card"><textarea id="bl" rows="8" aria-label="Links, one per line" placeholder="Table 1, yourshop.com/menu?table=1&#10;Table 2, yourshop.com/menu?table=2"></textarea><div class="row"><button class="btn" id="bgo">Make codes</button><span class="hint">Up to 500 at once · Pro</span></div></div><div id="bout"></div></section>`;
  $('#bgo').onclick = async () => { try { const j = await api('bulk', { body: { lines: $('#bl').value, design: S.design } }); toast(j.codes.length + ' codes made');
    const sheet = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${4 * 60} ${Math.ceil(j.codes.length / 4) * 70}">${j.codes.map((c, i) => `<g transform="translate(${(i % 4) * 60 + 5} ${Math.floor(i / 4) * 70 + 5})">${QR.svg(c.short, { ...optsFor({ ...DEFAULT_DESIGN, ...c.design }) }).replace('<svg ', '<svg width="50" height="50" ')}<text x="25" y="62" font-size="5" text-anchor="middle" font-family="Arial">${esc(c.name.slice(0, 24))}</text></g>`).join('')}</svg>`;
    $('#bout').innerHTML = `<div class="card"><p><b>${j.codes.length} codes are live.</b></p><div class="row"><button class="btn" id="sheet">${icon('download')} Print sheet (SVG)</button><a class="btn ghost" href="/app" data-nav>See them all</a></div></div>`; $('#sheet').onclick = () => saveBlob(new Blob([sheet], { type: 'image/svg+xml' }), 'qr-sheet.svg');
  } catch (e) { if (e.needPro) proModal(e.message); else toast(e.message); } };
}
async function planPage() {
  const sid = new URLSearchParams(location.search).get('paid');
  if (sid) { try { me = await api('billing/confirm', { body: { session: sid } }); toast('Welcome to Pro!'); history.replaceState(null, '', '/app/plan'); } catch (e) { toast(e.message); } }
  me = await api('me'); nav();
  $('#view').innerHTML = `<section class="wrap app"><h1>Plan and account</h1><div class="card">${me.plan === 'pro' ? `<p>You are on <b>Pro</b> until ${new Date(me.planUntil).toLocaleDateString()}${me.cancelled ? ' (cancelled: it will not renew)' : ', renewing every month'}.</p>${me.cancelled ? '' : '<button class="btn ghost small" id="cancel">Cancel Pro</button>'}<p class="hint">If you cancel, your codes keep working.</p>` : `<p>You are on the <b>Free</b> plan: ${me.dynamicUsed} of ${me.dynamicLimit} dynamic codes used.</p>`}</div>${me.plan === 'pro' ? '' : pricingHTML()}
    <h2 class="sub">Your own short-link domain</h2><div class="card" id="domcard"><p class="hint">Loading…</p></div>
    <h2 class="sub">Account</h2><div class="card"><p>${esc(me.email)}</p><div class="row"><a class="btn ghost small" href="/forgot" data-nav>Change password</a><button class="btn ghost small danger" id="delAcct">Delete my account</button></div></div></section>`;
  domainCard(); bindPricing(); if ($('#cancel')) $('#cancel').onclick = () => { modal(`<h3>Cancel Pro?</h3><p>Pro stays on until the end of this month, then you move to Free. Your codes keep working.</p><div class="row"><button class="btn danger" id="cgo">Cancel Pro</button><button class="btn ghost" onclick="closeModal()">Keep Pro</button></div>`); $('#cgo').onclick = async () => { try { me = await api('billing/cancel', { body: {} }); closeModal(); toast('Pro will end ' + new Date(me.planUntil).toLocaleDateString()); planPage(); } catch (e) { toast(e.message); } }; };
  $('#delAcct').onclick = () => { modal(`<h3>Delete your account?</h3><p>All your codes stop working and their stats are deleted. This cannot be undone.</p><input type="password" id="dpw" placeholder="Your password" aria-label="Your password"><p class="err" id="derr"></p><div class="row"><button class="btn danger" id="dgo">Delete everything</button><button class="btn ghost" onclick="closeModal()">Keep my account</button></div>`);
    $('#dgo').onclick = async () => { try { await api('account/delete', { body: { password: $('#dpw').value } }); token = ''; localStorage.removeItem('qs_token'); me = null; closeModal(); nav(); go('/'); } catch (e) { $('#derr').textContent = e.message; } }; };
}
function pricing() { $('#view').innerHTML = `<section class="hero wrap solo"><div><h1>Plans for every QR code</h1><p class="lead">Static codes are free forever. Go Pro when you want unlimited dynamic codes, menus, passwords and full stats.</p></div></section>` + pricingHTML() + footer(); bindPricing(); }

async function route() {
  const p = location.pathname; let m;
  if (LANDING[p]) return home(LANDING[p]);
  if (p === '/pricing') return pricing();
  if (['/login', '/signup', '/forgot', '/reset'].includes(p)) return authPage(p.slice(1));
  if (p.startsWith('/app') && !me) return go('/login?next=' + encodeURIComponent(p + location.search));
  try {
    if (p === '/app') return await dashboard();
    if (p === '/app/new') return newCode();
    if (p === '/app/bulk') return await bulk();
    if (p === '/app/plan') return await planPage();
    if ((m = p.match(/^\/app\/code\/([\w-]+)$/))) return await codePage(m[1]);
  } catch (e) { toast(e.message); }
  home(LANDING['/']);
}
(async () => { try { INFO = await (await fetch('/api/info')).json(); } catch (_) {} if (token) { try { me = await api('me'); } catch (_) {} } nav(); route(); })();


// ---------- own short-link domain (Pro) ----------
async function domainCard() {
  const box = $('#domcard'); if (!box) return; let D; try { D = await api('me/domain'); } catch (e) { box.innerHTML = '<p class="hint">Could not load.</p>'; return; }
  if (!D.available) { box.innerHTML = '<p class="hint">Coming soon: short links on your own domain, like <b>qr.yourshop.com/abc12</b>.</p>'; return; }
  const d = D.domain, pro = me.plan === 'pro';
  box.innerHTML = !d ? `<p>Put your dynamic codes on your own address, like <b>qr.yourshop.com/abc12</b>. Codes you make after this point to it.</p><div class="row"><input id="dom" placeholder="qr.yourshop.com" autocomplete="off" aria-label="Domain" ${pro ? '' : 'disabled'}><button class="btn small" id="dadd" ${pro ? '' : 'disabled'}>Add</button></div>${pro ? '' : '<p class="note">Part of Pro.</p>'}`
    : d.status === 'active' ? `<p>✓ <b>${esc(d.name)}</b> is live with HTTPS. New dynamic codes use it, and old ones keep working on both addresses.</p><button class="btn ghost small" id="ddel">Remove domain</button>`
    : `<p>Add these DNS records where you manage <b>${esc(d.name)}</b>, then press Check.</p><div class="tblw"><table class="tbl"><tr><th>Type</th><th>Name</th><th>Value</th></tr>${d.records.map(r => `<tr><td>${esc(r.type)}</td><td><code>${esc(r.name)}</code></td><td><code>${esc(r.value)}</code></td></tr>`).join('')}</table></div>
      <p class="hint s">On Cloudflare use "DNS only" (grey cloud). Changes can take a few minutes.</p>${d.error ? `<p class="err">${esc(d.error)}</p>` : ''}<div class="row"><button class="btn small" id="dchk">Check now</button><button class="btn ghost small" id="ddel">Remove</button></div>`;
  $('#dadd') && ($('#dadd').onclick = async () => { try { await api('me/domain', { body: { domain: $('#dom').value } }); domainCard(); } catch (e) { toast(e.message); } });
  $('#dchk') && ($('#dchk').onclick = async () => { $('#dchk').disabled = true; $('#dchk').textContent = 'Checking…'; try { const j = await api('me/domain/verify', { body: {} }); if (j.domain.status === 'active') toast('Your domain is live!'); } catch (e) { toast(e.message); } domainCard(); });
  $('#ddel') && ($('#ddel').onclick = async () => { if (!confirm('Remove this domain? Short links on it stop working (the qrsmith.shipvolta.com links keep working).')) return; await api('me/domain', { method: 'DELETE' }); domainCard(); });
}
