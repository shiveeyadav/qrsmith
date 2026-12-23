// QRsmith front end: the generator (works without an account), dashboard, editing, scan stats, plans.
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
document.addEventListener('click', e => { const a = e.target.closest('a[data-nav]'); if (a && !e.metaKey && !e.ctrlKey) { e.preventDefault(); go(a.getAttribute('href')); } });
addEventListener('popstate', () => route());
const money = n => new Intl.NumberFormat(undefined, { style: 'currency', currency: (INFO.currency || 'usd').toUpperCase(), maximumFractionDigits: n % 1 ? 2 : 0 }).format(n);
const proPrice = () => (INFO.plans.find(p => p.id === 'pro') || { price: 7 }).price;
function nav() { $('#nav').innerHTML = me ? `<a href="/app" data-nav>My codes</a><a href="/app/new" data-nav class="btn small">＋ New code</a><button class="lnk" id="mm" aria-haspopup="true">${esc(me.email.split('@')[0])} ▾</button>`
  : `<a href="/pricing" data-nav>Pricing</a><a href="/login" data-nav>Log in</a><a href="/signup" data-nav class="btn small">Sign up free</a>`;
  if ($('#mm')) $('#mm').onclick = e => { e.stopPropagation(); $('.menu')?.remove(); document.body.insertAdjacentHTML('beforeend', `<div class="menu"><a href="/app" data-nav>My codes</a><a href="/app/bulk" data-nav>Bulk codes</a><a href="/app/plan" data-nav>Plan${me.plan === 'pro' ? ' · Pro' : ''}</a><button id="lo">Log out</button></div>`);
    $('#lo').onclick = async () => { try { await api('logout', { body: {} }); } catch (_) {} token = ''; localStorage.removeItem('qs_token'); me = null; nav(); go('/'); }; };
}
document.addEventListener('click', e => { if (!e.target.closest('.menu,#mm')) $('.menu')?.remove(); });

// ---------- what goes inside the code ----------
const TYPES = { url: ['🔗', 'Website'], file: ['📄', 'Menu / PDF'], wifi: ['📶', 'Wi-Fi'], vcard: ['👤', 'Contact card'], whatsapp: ['💬', 'WhatsApp'], email: ['✉️', 'E-mail'], phone: ['📞', 'Call'], sms: ['📱', 'SMS'], text: ['🔤', 'Text'] };
const STATIC_ONLY = ['wifi', 'text'], DYNAMIC_ONLY = ['file'];
const wEsc = v => String(v || '').replace(/([\\;,:"])/g, '\\$1');
const vEsc = v => String(v || '').replace(/([\\;,])/g, '\\$1');
function payload(type, c) {
  switch (type) {
    case 'url': { const u = (c.url || '').trim(); return u ? (/^[a-z][a-z0-9+.-]*:/i.test(u) ? u : 'https://' + u) : ''; }
    case 'text': return c.text || '';
    case 'wifi': return c.ssid ? `WIFI:T:${c.security || 'WPA'};S:${wEsc(c.ssid)};${c.security === 'nopass' ? '' : `P:${wEsc(c.password)};`}${c.hidden ? 'H:true;' : ''};` : '';
    case 'vcard': return (c.first || c.last || c.org) ? ['BEGIN:VCARD', 'VERSION:3.0', `N:${vEsc(c.last)};${vEsc(c.first)};;;`, `FN:${vEsc([c.first, c.last].filter(Boolean).join(' ') || c.org)}`, c.org && `ORG:${vEsc(c.org)}`, c.title && `TITLE:${vEsc(c.title)}`, c.phone && `TEL;TYPE=WORK,VOICE:${vEsc(c.phone)}`, c.mobile && `TEL;TYPE=CELL:${vEsc(c.mobile)}`, c.email && `EMAIL:${vEsc(c.email)}`, c.website && `URL:${vEsc(c.website)}`, c.address && `ADR;TYPE=WORK:;;${vEsc(c.address)};;;;`, 'END:VCARD'].filter(Boolean).join('\n') : '';
    case 'email': return c.to ? `mailto:${c.to}${c.subject || c.body ? '?' + [c.subject && 'subject=' + encodeURIComponent(c.subject), c.body && 'body=' + encodeURIComponent(c.body)].filter(Boolean).join('&') : ''}` : '';
    case 'phone': return c.phone ? 'tel:' + c.phone.replace(/[^\d+]/g, '') : '';
    case 'sms': return c.phone ? `SMSTO:${c.phone.replace(/[^\d+]/g, '')}:${c.message || ''}` : '';
    case 'whatsapp': { const n = (c.phone || '').replace(/[^\d]/g, ''); return n ? `https://wa.me/${n}${c.message ? '?text=' + encodeURIComponent(c.message) : ''}` : ''; }
    case 'file': return '';
  } return '';
}
const F = (k, label, o = {}) => `<label class="lab" for="f_${k}">${label}${o.hint ? ` <span class="hint">${o.hint}</span>` : ''}</label>${o.area ? `<textarea id="f_${k}" data-k="${k}" rows="${o.rows || 3}" maxlength="${o.max || 1000}" placeholder="${esc(o.ph || '')}"></textarea>` : o.select ? `<select id="f_${k}" data-k="${k}">${o.select.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select>` : `<input id="f_${k}" data-k="${k}" type="${o.type || 'text'}" maxlength="${o.max || 200}" placeholder="${esc(o.ph || '')}" ${o.mode ? `inputmode="${o.mode}"` : ''} autocomplete="off">`}`;
const FIELDS = {
  url: () => F('url', 'Website address', { ph: 'example.com/menu', type: 'url', max: 2000, mode: 'url' }),
  text: () => F('text', 'Text', { area: true, ph: 'Any text, up to about a paragraph', max: 1500 }),
  wifi: () => `<div class="two">${F('ssid', 'Wi-Fi name', { ph: 'Cafe Guest' })}${F('password', 'Password', { ph: 'Leave empty if there is none' })}</div><div class="two">${F('security', 'Security', { select: [['WPA', 'WPA / WPA2 / WPA3'], ['WEP', 'WEP'], ['nopass', 'No password']] })}<label class="chk"><input type="checkbox" data-k="hidden" id="f_hidden"> Hidden network</label></div><p class="hint">Guests point their camera at it and join, no typing. Wi-Fi codes are always static: the password is inside the code.</p>`,
  vcard: () => `<div class="two">${F('first', 'First name')}${F('last', 'Last name')}</div><div class="two">${F('org', 'Company')}${F('title', 'Job title')}</div><div class="two">${F('mobile', 'Mobile', { type: 'tel', mode: 'tel' })}${F('phone', 'Work phone', { type: 'tel', mode: 'tel' })}</div><div class="two">${F('email', 'E-mail', { type: 'email' })}${F('website', 'Website')}</div>${F('address', 'Address')}`,
  whatsapp: () => `${F('phone', 'WhatsApp number', { hint: 'with country code', ph: '44 7700 900123', type: 'tel', mode: 'tel' })}${F('message', 'Message they start with', { area: true, rows: 2, ph: 'Hi! I would like to order…', max: 500 })}`,
  email: () => `${F('to', 'Send to', { type: 'email', ph: 'hello@yourshop.com' })}${F('subject', 'Subject')}${F('body', 'Message', { area: true, rows: 2 })}`,
  phone: () => F('phone', 'Phone number', { type: 'tel', mode: 'tel', ph: '+44 20 7946 0000' }),
  sms: () => `${F('phone', 'Phone number', { type: 'tel', mode: 'tel' })}${F('message', 'Message', { area: true, rows: 2, max: 500 })}`,
  file: () => `${F('title', 'Title shown above it', { ph: 'Lunch menu' })}<div class="drop" id="drop"><input type="file" id="fileIn" accept="application/pdf,image/png,image/jpeg,image/webp" hidden><b>Upload your menu, flyer or PDF</b><span class="hint">PDF, PNG, JPG or WEBP · up to 10 MB</span><button type="button" class="btn ghost small" id="pick">Choose file</button><span id="fileName" class="hint"></span></div><p class="hint">Change the menu any time later: the printed code stays the same.</p>`,
};
const read = () => { const c = {}; $$('#fields [data-k]').forEach(el => c[el.dataset.k] = el.type === 'checkbox' ? el.checked : el.value); if (S.file) c.file = S.file; return c; };
const fill = c => $$('#fields [data-k]').forEach(el => { const v = c[el.dataset.k]; if (v === undefined) return; if (el.type === 'checkbox') el.checked = !!v; else el.value = v; });

// ---------- generator state ----------
const S = { type: 'url', dynamic: false, file: '', fileName: '', design: { fg: '#101418', bg: '#ffffff', eyeColor: '#101418', style: 'square', eyes: 'square', logo: '', frame: 'none', frameText: '' }, editing: null };
const FRAMES = { none: '', scan: 'SCAN ME', menu: 'MENU', wifi: 'FREE WI-FI' };
function framed(svg, d, px) { // optional label band under the code
  const label = d.frame && d.frame !== 'none' ? (d.frameText || FRAMES[d.frame]) : ''; if (!label) return svg;
  const inner = svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, ''), vb = +svg.match(/viewBox="0 0 ([\d.]+)/)[1], pad = vb * .06, W = vb + pad * 2, H = vb + pad * 2 + vb * .2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"${px ? ` width="${px}" height="${Math.round(px * H / W)}"` : ''}><rect width="${W}" height="${H}" rx="${vb * .06}" fill="${esc(d.fg)}"/><rect x="${pad}" y="${pad}" width="${vb}" height="${vb}" rx="${vb * .03}" fill="${esc(d.bg)}"/><g transform="translate(${pad} ${pad})">${inner}</g><text x="${W / 2}" y="${vb + pad * 2 + vb * .12}" text-anchor="middle" font-family="Archivo, Arial, sans-serif" font-weight="800" font-size="${vb * .11}" letter-spacing="${vb * .008}" fill="${esc(d.bg)}">${esc(label)}</text></svg>`;
}
function currentData() { if (S.dynamic || DYNAMIC_ONLY.includes(S.type)) return S.editing && S.editing.short ? S.editing.short : location.origin + '/q/preview'; return payload(S.type, read()); }
function render() {
  const data = currentData(), box = $('#preview'); if (!box) return;
  if (!data) { box.innerHTML = `<div class="empty">Your QR code shows up here as you type.</div>`; $('#dl').hidden = true; return; }
  try { box.innerHTML = framed(QR.svg(data, { ...S.design }), S.design); $('#dl').hidden = false; $('#perr').textContent = '';
    const q = QR.encode(data, { ecl: S.design.logo ? 'H' : 'M' }); $('#pinfo').textContent = `${q.size}×${q.size} squares · ${data.length} characters${q.size > 57 ? ' · lots of data: a short link scans faster' : ''}`;
  } catch (e) { box.innerHTML = ''; $('#perr').textContent = e.message; $('#dl').hidden = true; }
  const dynOK = !STATIC_ONLY.includes(S.type);
  $('#dynWrap').hidden = !dynOK || DYNAMIC_ONLY.includes(S.type); if (!dynOK) S.dynamic = false; if (DYNAMIC_ONLY.includes(S.type)) S.dynamic = true;
  $('#dyn').checked = S.dynamic; $('#dynNote').innerHTML = S.dynamic ? `Dynamic: the code holds a short link. Change where it goes any time and see every scan.${me ? '' : ' <b>Needs a free account.</b>'}` : 'Static: what you typed is inside the code. Free forever, but it can never be changed or tracked.';
}
async function download(kind) {
  if ((S.dynamic || DYNAMIC_ONLY.includes(S.type)) && !(S.editing && S.editing.short)) return save(true);
  const svg = framed(QR.svg(currentData(), { ...S.design }), S.design), name = 'qr-' + (S.editing ? (S.editing.slug || S.editing.id) : S.type);
  if (kind === 'svg') return saveBlob(new Blob([svg], { type: 'image/svg+xml' }), name + '.svg');
  const img = new Image(), url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })); await new Promise((ok, no) => { img.onload = ok; img.onerror = no; img.src = url; });
  const px = +($('#size') ? $('#size').value : 1024), cv = document.createElement('canvas'); cv.width = px; cv.height = Math.round(px * img.height / img.width); const x = cv.getContext('2d'); x.imageSmoothingEnabled = false; x.drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url);
  cv.toBlob(b => saveBlob(b, name + '.png'), 'image/png');
}
const saveBlob = (b, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); toast('Downloaded ' + name); };
async function save(thenDownload) {
  if (!me) { sessionStorage.setItem('qs_draft', JSON.stringify({ type: S.type, dynamic: true, content: read(), design: S.design, file: S.file, fileName: S.fileName })); toast('Create a free account to keep dynamic codes'); return go('/signup?next=/app/new'); }
  const btn = $('#saveBtn'); btn && (btn.disabled = true);
  try { const body = { type: S.type, dynamic: S.dynamic || DYNAMIC_ONLY.includes(S.type), name: $('#cname') ? $('#cname').value : '', content: read(), design: S.design };
    const j = S.editing ? await api('codes/' + S.editing.id, { method: 'PUT', body }) : await api('codes', { body });
    S.editing = j.code; toast(S.editing.dynamic ? 'Saved. Your code is live.' : 'Saved'); sessionStorage.removeItem('qs_draft');
    if (location.pathname !== '/app/code/' + j.code.id) { history.replaceState(null, '', '/app/code/' + j.code.id); return codePage(j.code.id); } render();
  } catch (e) { if (e.needPro) proModal(e.message); else toast(e.message); } finally { btn && (btn.disabled = false); }
}
function proModal(msg) { modal(`<h3>Go Pro</h3><p>${esc(msg)}</p><ul class="ticks"><li>Unlimited dynamic codes</li><li>Scan stats for all time, CSV export</li><li>Bulk codes from a list</li></ul><div class="row"><a class="btn" href="/app/plan" data-nav onclick="closeModal()">See Pro · ${money(proPrice())}/month</a><button class="btn ghost" onclick="closeModal()">Not now</button></div>`); }
function modal(html) { closeModal(); document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="modal"><div class="mcard" role="dialog" aria-modal="true">${html}</div></div>`); $('#modal').onclick = e => { if (e.target.id === 'modal') closeModal(); }; }
function closeModal() { $('#modal')?.remove(); }
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

function generator(opts = {}) {
  const t = opts.type || S.type;
  return `<section class="gen ${opts.compact ? 'compact' : ''}">
    <div class="gen-l">
      ${opts.editing ? `<label class="lab" for="cname">Name (only you see it)</label><input id="cname" maxlength="80" value="${esc(opts.editing.name)}">` : ''}
      <div class="types" role="tablist" aria-label="What should the code open?" ${opts.editing ? 'hidden' : ''}>${Object.entries(TYPES).map(([k, [ic, nm]]) => `<button type="button" role="tab" data-type="${k}" aria-selected="${k === t}">${ic}<span>${nm}</span></button>`).join('')}</div>
      <div id="fields" class="fields"></div>
      <div class="dynbox" id="dynWrap"><label class="switch"><input type="checkbox" id="dyn"><span></span> Make it dynamic</label><p class="hint" id="dynNote"></p></div>
      <details class="design" ${opts.editing ? '' : 'open'}><summary>Design</summary>
        <div class="swatches">${[['#101418', '#ffffff'], ['#1f3fff', '#ffffff'], ['#0b6e4f', '#ffffff'], ['#b4261e', '#fff8f0'], ['#6b2fb3', '#ffffff'], ['#ffffff', '#101418']].map(([f, b]) => `<button type="button" class="sw" data-fg="${f}" data-bg="${b}" style="--f:${f};--b:${b}" aria-label="Colours ${f} on ${b}"></button>`).join('')}</div>
        <div class="three"><label class="lab">Dots<input type="color" id="fg"></label><label class="lab">Corners<input type="color" id="eyeColor"></label><label class="lab">Background<input type="color" id="bg"></label></div>
        <div class="seg" id="style" aria-label="Dot shape">${['square', 'rounded', 'dots'].map(s => `<button type="button" data-v="${s}">${s[0].toUpperCase() + s.slice(1)}</button>`).join('')}</div>
        <div class="seg" id="eyes" aria-label="Corner shape">${['square', 'rounded', 'circle'].map(s => `<button type="button" data-v="${s}">${s === 'circle' ? 'Round' : s[0].toUpperCase() + s.slice(1)} corners</button>`).join('')}</div>
        <div class="two"><div><label class="lab">Logo in the middle</label><input type="file" id="logoIn" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden><div class="row"><button type="button" class="btn ghost small" id="logoPick">Add logo</button><button type="button" class="lnk" id="logoX" hidden>Remove</button></div></div>
          <div><label class="lab" for="frame">Label under it</label><select id="frame">${Object.entries({ none: 'None', scan: 'SCAN ME', menu: 'MENU', wifi: 'FREE WI-FI' }).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></div></div>
        <p class="hint" id="contrast"></p>
      </details>
    </div>
    <div class="gen-r"><div class="sticker"><div id="preview" class="preview"></div><p class="hint" id="pinfo"></p><p class="err" id="perr"></p>
      <div id="dl"><div class="row"><button class="btn" id="png">Download PNG</button><button class="btn ghost" id="svgB">SVG</button><select id="size" aria-label="PNG size"><option value="512">512 px</option><option value="1024" selected>1024 px</option><option value="2048">2048 px (print)</option></select></div></div>
      ${opts.editing ? `<button class="btn wide" id="saveBtn">Save changes</button>` : `<button class="btn alt wide" id="saveBtn">${me ? 'Save to my codes' : 'Save · track scans'}</button>`}
      ${opts.editing && opts.editing.short ? `<div class="short"><span>Points to</span><code>${esc(opts.editing.short)}</code><button class="lnk" id="cp">Copy</button></div>` : ''}
    </div></div></section>`;
}
function bindGenerator() {
  const setType = t => { S.type = t; $$('.types [data-type]').forEach(b => b.setAttribute('aria-selected', b.dataset.type === t)); $('#fields').innerHTML = FIELDS[t](); bindFields(); render(); };
  const bindFields = () => { $$('#fields [data-k]').forEach(el => el.addEventListener('input', render)); if ($('#pick')) { $('#pick').onclick = () => $('#fileIn').click(); $('#fileIn').onchange = e => upload(e.target.files[0]);
      const d = $('#drop'); d.ondragover = e => { e.preventDefault(); d.classList.add('over'); }; d.ondragleave = () => d.classList.remove('over'); d.ondrop = e => { e.preventDefault(); d.classList.remove('over'); upload(e.dataTransfer.files[0]); }; if (S.fileName) $('#fileName').textContent = '✓ ' + S.fileName; } };
  $$('.types [data-type]').forEach(b => b.onclick = () => setType(b.dataset.type));
  $('#fields').innerHTML = FIELDS[S.type](); bindFields();
  $('#dyn').onchange = e => { S.dynamic = e.target.checked; render(); };
  const syncDesign = () => { $('#fg').value = S.design.fg; $('#bg').value = S.design.bg; $('#eyeColor').value = S.design.eyeColor; $('#frame').value = S.design.frame || 'none';
    $$('#style button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.design.style)); $$('#eyes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === S.design.eyes)); $('#logoX').hidden = !S.design.logo;
    const lum = h => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
    const L1 = lum(S.design.fg), L2 = lum(S.design.bg), ratio = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05);
    $('#contrast').textContent = ratio < 3 ? '⚠ Low contrast: some phones may not read it. Use a darker dot colour.' : L1 > L2 ? '⚠ Light dots on a dark background: most phones read it, some older ones do not.' : ''; render(); };
  ['fg', 'bg', 'eyeColor'].forEach(k => $('#' + k).oninput = e => { S.design[k] = e.target.value; if (k === 'fg' && S.design.eyeColor === S.design._fg) S.design.eyeColor = e.target.value; S.design._fg = S.design.fg; syncDesign(); });
  $$('.sw').forEach(b => b.onclick = () => { S.design.fg = S.design.eyeColor = b.dataset.fg; S.design.bg = b.dataset.bg; syncDesign(); });
  $$('#style button').forEach(b => b.onclick = () => { S.design.style = b.dataset.v; syncDesign(); });
  $$('#eyes button').forEach(b => b.onclick = () => { S.design.eyes = b.dataset.v; syncDesign(); });
  $('#frame').onchange = e => { S.design.frame = e.target.value; render(); };
  $('#logoPick').onclick = () => $('#logoIn').click(); $('#logoX').onclick = () => { S.design.logo = ''; syncDesign(); };
  $('#logoIn').onchange = async e => { const f = e.target.files[0]; if (!f) return; if (f.size > 2e6) return toast('Use a logo under 2 MB'); S.design.logo = await shrink(f); syncDesign(); };
  $('#png').onclick = () => download('png'); $('#svgB').onclick = () => download('svg'); $('#saveBtn').onclick = () => save();
  if ($('#cp')) $('#cp').onclick = () => { navigator.clipboard.writeText(S.editing.short).then(() => toast('Link copied')); };
  S.design._fg = S.design.fg; syncDesign();
}
function shrink(file) { return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => { if (file.type === 'image/svg+xml') return ok(r.result); const img = new Image(); img.onload = () => { const s = Math.min(1, 256 / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * s); cv.height = Math.round(img.height * s); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); ok(cv.toDataURL('image/png')); }; img.onerror = no; img.src = r.result; }; r.readAsDataURL(file); }); }
async function upload(f) {
  if (!f) return; if (!me) { toast('Create a free account to host a menu or PDF'); sessionStorage.setItem('qs_draft', JSON.stringify({ type: 'file', dynamic: true, content: read(), design: S.design })); return go('/signup?next=/app/new'); }
  if (f.size > 10e6) return toast('That file is too big (10 MB at most).'); $('#fileName').textContent = 'Uploading…';
  const data = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
  try { const j = await api('upload', { body: { name: f.name, data } }); S.file = j.file; S.fileName = j.name; $('#fileName').textContent = '✓ ' + j.name; if (!$('#f_title').value) $('#f_title').value = f.name.replace(/\.[^.]+$/, ''); render(); }
  catch (e) { $('#fileName').textContent = ''; toast(e.message); }
}

// ---------- pages ----------
const LANDING = {
  '/': { type: 'url', h: 'QR codes that keep working after you print them', p: 'Make a QR code for your website, menu, Wi-Fi or business card. Add your logo and colours. Change where it goes later, and see who scans it.' },
  '/wifi-qr-code': { type: 'wifi', h: 'Wi-Fi QR code: guests join with one scan', p: 'Print it on the table or the wall. No more spelling out the password.' },
  '/menu-qr-code': { type: 'file', h: 'Menu QR code for your restaurant or café', p: 'Upload your menu as a PDF or photo. Change prices or dishes any time, the printed code stays the same.' },
  '/vcard-qr-code': { type: 'vcard', h: 'Business card QR code', p: 'One scan saves your name, number, e-mail and website to their phone.' },
  '/whatsapp-qr-code': { type: 'whatsapp', h: 'WhatsApp QR code', p: 'Customers scan and start a chat with you, with your message already typed.' },
};
function home(L) {
  S.editing = null; S.type = L.type; S.dynamic = L.type === 'file'; S.file = ''; S.fileName = '';
  $('#view').innerHTML = `<section class="hero wrap"><h1>${esc(L.h)}</h1><p class="lead">${esc(L.p)}</p></section><div class="wrap">${generator()}</div>
  <section class="wrap why"><h2>Static or dynamic?</h2><div class="cmp"><div class="card"><h3>Static <span class="tag">Free forever</span></h3><p>The link or text is written into the dots. Works forever, needs no account. But if your website or menu changes, you have to print again.</p></div>
    <div class="card hi"><h3>Dynamic <span class="tag yel">${INFO.plans.length ? INFO.plans[0].dynamic : 2} free · Pro unlimited</span></h3><p>The dots hold a short QRsmith link. Change where it goes whenever you like, pause it, and see how many people scan it, when, and on what phone. <b>If you stop paying, your codes keep working.</b></p></div></div></section>
  <section class="wrap uses"><h2>What people make with it</h2><div class="grid">${[['🍽️', 'Restaurant menus', 'Update today\'s specials without reprinting.', '/menu-qr-code'], ['📶', 'Wi-Fi for guests', 'Cafés, hotels, Airbnbs, offices.', '/wifi-qr-code'], ['🪪', 'Business cards', 'Your contact saved in one scan.', '/vcard-qr-code'], ['💬', 'WhatsApp orders', 'A chat with you, message ready.', '/whatsapp-qr-code'], ['🪧', 'Posters and flyers', 'See which poster brings people in.', '/'], ['📦', 'Packaging', 'Manuals, videos and reorders.', '/']].map(([i, t, d, h]) => `<a class="use" href="${h}" data-nav><span>${i}</span><b>${t}</b><small>${d}</small></a>`).join('')}</div></section>
  ${pricingHTML()}
  <section class="wrap faq"><h2>Questions</h2>${[['Do the codes expire?', 'No. Static codes work forever. Dynamic codes keep working even if you cancel Pro: you just cannot change them past the free limit or see older stats.'], ['Can I use them for my business?', 'Yes. Print them on anything, sell products with them, no credit line needed.'], ['Will it scan with a logo?', 'Yes. When you add a logo we switch on the strongest error correction, so up to a third of the code can be covered and it still reads. Test it with your phone before printing.'], ['How big should I print it?', 'At least 2 × 2 cm for close reading, bigger on posters: roughly one tenth of how far away people stand.']].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</section>
  <footer class="foot wrap"><span>© QRsmith</span><a href="/pricing" data-nav>Pricing</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>`;
  bindGenerator(); bindPricing();
  const draft = sessionStorage.getItem('qs_draft'); if (draft && me) { }
}
function pricingHTML() { const pro = proPrice(), free = INFO.plans.find(p => p.id === 'free') || { dynamic: 2 };
  return `<section class="wrap pricing" id="pricing"><h2>Pricing</h2><div class="plans"><div class="plan"><h3>Free</h3><div class="amt">${money(0)}</div><ul class="ticks"><li>Unlimited static QR codes</li><li>Logo, colours, shapes, labels</li><li>PNG and SVG, print size</li><li>${free.dynamic} dynamic codes with 30 days of stats</li></ul>${me ? '' : '<a class="btn ghost wide" href="/signup" data-nav>Sign up free</a>'}</div>
    <div class="plan pro"><h3>Pro</h3><div class="amt">${money(pro)}<small>/month</small></div><ul class="ticks"><li>Unlimited dynamic codes</li><li>Menus and PDFs you can update</li><li>All-time scan stats, CSV export</li><li>Bulk codes from a list</li><li>Codes keep working if you cancel</li></ul><button class="btn wide" id="goPro">${me && me.plan === 'pro' ? 'You are on Pro' : 'Go Pro'}</button></div></div></section>`; }
function bindPricing() { if ($('#goPro')) $('#goPro').onclick = () => { if (!me) return go('/signup?next=/app/plan'); if (me.plan === 'pro') return go('/app/plan'); checkout(); }; }
async function checkout() { try { const j = await api('billing/checkout', { body: {} }); location.href = j.url; } catch (e) { toast(e.message); } }
function authPage(kind) {
  const q = new URLSearchParams(location.search), next = q.get('next') || '/app';
  const T = { login: ['Log in', 'Welcome back.'], signup: ['Create your free account', 'Dynamic codes, scan stats and saved designs.'], forgot: ['Forgot your password?', 'We will e-mail you a link to choose a new one.'], reset: ['Choose a new password', 'At least 8 characters.'] }[kind];
  $('#view').innerHTML = `<section class="auth wrap"><form class="card" id="af"><h1>${T[0]}</h1><p class="lead">${T[1]}</p>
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
async function dashboard() {
  $('#view').innerHTML = `<section class="wrap app"><div class="row between"><h1>My codes</h1><a class="btn" href="/app/new" data-nav>＋ New code</a></div><div id="usage"></div><div id="list" class="codes"><p class="hint">Loading…</p></div></section>`;
  const { codes } = await api('codes'); me = await api('me'); nav();
  $('#usage').innerHTML = me.plan === 'pro' ? '' : `<p class="usage">${me.dynamicUsed} of ${me.dynamicLimit} free dynamic codes used. <a href="/app/plan" data-nav>Go Pro</a> for unlimited codes and all-time stats.</p>`;
  $('#list').innerHTML = codes.length ? codes.map(c => `<article class="code"><a class="thumb" href="/app/code/${c.id}" data-nav>${QR.svg(c.dynamic ? c.short : payload(c.type, c.content) || ' ', { ...c.design, margin: 1 })}</a>
    <div class="meta"><a href="/app/code/${c.id}" data-nav><b>${esc(c.name)}</b></a><span class="hint">${TYPES[c.type][0]} ${TYPES[c.type][1]} · ${c.dynamic ? `<span class="tag">Dynamic</span>${c.paused ? ' <span class="tag red">Paused</span>' : ''}` : 'Static'}</span>${c.dynamic ? `<span class="hint">${esc(c.type === 'url' ? c.content.url : c.short)}</span>` : ''}</div>
    <div class="scans">${c.dynamic ? `<b>${c.scans}</b><small>scans</small>` : '<small>not tracked</small>'}</div><a class="btn ghost small" href="/app/code/${c.id}" data-nav>${c.dynamic ? 'Stats & edit' : 'Open'}</a></article>`).join('')
    : `<div class="emptybox"><b>No codes yet.</b><p>Make a dynamic code for your menu, poster or website. You can change where it goes later.</p><a class="btn" href="/app/new" data-nav>Make my first code</a></div>`;
}
function newCode() {
  S.editing = null; S.file = ''; S.fileName = ''; const d = sessionStorage.getItem('qs_draft'), t = new URLSearchParams(location.search).get('type');
  let draft = null; try { draft = d && JSON.parse(d); } catch (_) {}
  S.type = draft ? draft.type : TYPES[t] ? t : 'url'; S.dynamic = !STATIC_ONLY.includes(S.type); if (draft) { S.design = { ...S.design, ...draft.design }; S.file = draft.file || ''; S.fileName = draft.fileName || ''; }
  $('#view').innerHTML = `<section class="wrap app"><h1>New QR code</h1>${generator()}</section>`; bindGenerator(); if (draft) { fill(draft.content || {}); render(); }
}
async function codePage(cid) {
  $('#view').innerHTML = `<section class="wrap app"><p><a href="/app" data-nav>← My codes</a></p><div id="cp0" class="hint">Loading…</div></section>`;
  let j; try { j = await api(`codes/${cid}/stats?days=30`); } catch (e) { $('#cp0').textContent = e.message; return; }
  const c = j.code; S.editing = c; S.type = c.type; S.dynamic = c.dynamic; S.design = { ...S.design, ...c.design }; S.file = c.content.file || ''; S.fileName = '';
  $('#view').innerHTML = `<section class="wrap app"><p><a href="/app" data-nav>← My codes</a></p><div class="row between"><h1>${esc(c.name)}</h1>${c.dynamic ? `<div class="row"><button class="btn ghost small" id="pause">${c.paused ? '▶ Turn on' : '⏸ Pause'}</button><button class="btn ghost small danger" id="del">Delete</button></div>` : '<button class="btn ghost small danger" id="del">Delete</button>'}</div>
    ${c.dynamic ? `<div class="stats" id="stats"></div>` : `<p class="hint">Static code: scans are not counted. Make a dynamic code to see stats.</p>`}
    <h2 class="sub">${c.dynamic ? 'Where it goes and how it looks' : 'Your code'}</h2>${generator({ editing: c, type: c.type })}</section>`;
  bindGenerator(); fill(c.content); if (c.type === 'file') $('#fileName').textContent = '✓ current file (upload to replace)'; render();
  if (c.dynamic) drawStats(j); $('#del').onclick = async () => { if (!confirm(c.dynamic ? 'Delete this code? Printed copies will stop working.' : 'Delete this code?')) return; await api('codes/' + c.id, { method: 'DELETE' }); toast('Deleted'); go('/app'); };
  if ($('#pause')) $('#pause').onclick = async () => { const r = await api(`codes/${c.id}/pause`, { body: { paused: !c.paused } }); toast(r.code.paused ? 'Paused: scans show a "paused" page' : 'Turned on'); codePage(c.id); };
}
function drawStats(j) {
  const s = j.stats, max = Math.max(1, ...s.daily.map(d => d[1])), bars = (rows) => rows.length ? rows.slice(0, 6).map(([k, v]) => `<div class="bar"><span>${esc(k || 'Unknown')}</span><i style="--w:${Math.round(v / s.total * 100)}%"></i><b>${v}</b></div>`).join('') : '<p class="hint">No scans yet</p>';
  $('#stats').innerHTML = `<div class="kpis"><div><b>${s.total}</b><small>scans (${j.days} days)</small></div><div><b>${s.unique}</b><small>people (about)</small></div><div><b>${s.daily.slice(-1)[0][1]}</b><small>today</small></div><div class="kpi-a">${me.plan === 'pro' ? `<a class="btn ghost small" href="/api/codes/${j.code.id}/scans.csv" id="csv">Export CSV</a>` : `<a href="/app/plan" data-nav class="hint">All-time stats and CSV with Pro</a>`}</div></div>
    <div class="chart" aria-label="Scans per day">${s.daily.map(([d, v]) => `<i title="${d}: ${v}" style="--h:${Math.round(v / max * 100)}%"></i>`).join('')}</div>
    <div class="breakdown"><div><h4>Phones</h4>${bars(s.os)}</div><div><h4>Devices</h4>${bars(s.device)}</div><div><h4>Countries</h4>${bars(s.country.filter(r => r[0] !== 'Unknown').length ? s.country : [])}</div></div>`;
  if ($('#csv')) $('#csv').onclick = async e => { e.preventDefault(); const r = await fetch(e.target.href, { headers: { Authorization: 'Bearer ' + token } }); saveBlob(await r.blob(), 'scans.csv'); };
}
async function bulk() {
  $('#view').innerHTML = `<section class="wrap app"><h1>Bulk codes</h1><p class="lead">Paste one link per line, or <code>name, link</code>. Each line becomes a dynamic code you can change later.</p>
    <textarea id="bl" rows="8" placeholder="Table 1, example.com/menu?t=1&#10;Table 2, example.com/menu?t=2"></textarea><div class="row"><button class="btn" id="bgo">Make codes</button></div><div id="bout"></div></section>`;
  $('#bgo').onclick = async () => { try { const j = await api('bulk', { body: { lines: $('#bl').value, design: S.design } }); toast(j.codes.length + ' codes made');
    const sheet = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${4 * 60} ${Math.ceil(j.codes.length / 4) * 70}">${j.codes.map((c, i) => `<g transform="translate(${(i % 4) * 60 + 5} ${Math.floor(i / 4) * 70 + 5})">${QR.svg(c.short, { ...c.design, px: 50 }).replace('<svg ', '<svg width="50" height="50" ')}<text x="25" y="62" font-size="5" text-anchor="middle" font-family="Arial">${esc(c.name.slice(0, 24))}</text></g>`).join('')}</svg>`;
    $('#bout').innerHTML = `<p>${j.codes.length} codes are live. <button class="btn ghost small" id="sheet">Download print sheet (SVG)</button> <a href="/app" data-nav>See them all</a></p>`; $('#sheet').onclick = () => saveBlob(new Blob([sheet], { type: 'image/svg+xml' }), 'qr-sheet.svg');
  } catch (e) { if (e.needPro) proModal(e.message); else toast(e.message); } };
}
async function planPage() {
  const sid = new URLSearchParams(location.search).get('paid');
  if (sid) { try { me = await api('billing/confirm', { body: { session: sid } }); toast('Welcome to Pro!'); history.replaceState(null, '', '/app/plan'); } catch (e) { toast(e.message); } }
  me = await api('me'); nav();
  $('#view').innerHTML = `<section class="wrap app"><h1>Your plan</h1><div class="card">${me.plan === 'pro' ? `<p>You are on <b>Pro</b> until ${new Date(me.planUntil).toLocaleDateString()}${me.cancelled ? ' (cancelled: it will not renew)' : ', renewing every month'}.</p>${me.cancelled ? '' : '<button class="btn ghost small" id="cancel">Cancel Pro</button>'}<p class="hint">If you cancel, your codes keep working.</p>` : `<p>You are on the <b>Free</b> plan: ${me.dynamicUsed} of ${me.dynamicLimit} dynamic codes used.</p>`}</div>${me.plan === 'pro' ? '' : pricingHTML()}
    <h2 class="sub">Account</h2><div class="card"><p>${esc(me.email)}</p><button class="btn ghost small danger" id="delAcct">Delete my account</button></div></section>`;
  bindPricing(); if ($('#cancel')) $('#cancel').onclick = async () => { if (!confirm('Cancel Pro at the end of this month? Your codes keep working.')) return; try { me = await api('billing/cancel', { body: {} }); toast('Pro will end ' + new Date(me.planUntil).toLocaleDateString()); planPage(); } catch (e) { toast(e.message); } };
  $('#delAcct').onclick = () => { modal(`<h3>Delete your account?</h3><p>All your codes stop working and their stats are deleted. This cannot be undone.</p><input type="password" id="dpw" placeholder="Your password"><p class="err" id="derr"></p><div class="row"><button class="btn danger" id="dgo">Delete everything</button><button class="btn ghost" onclick="closeModal()">Keep my account</button></div>`);
    $('#dgo').onclick = async () => { try { await api('account/delete', { body: { password: $('#dpw').value } }); token = ''; localStorage.removeItem('qs_token'); me = null; closeModal(); nav(); go('/'); } catch (e) { $('#derr').textContent = e.message; } }; };
}
function pricing() { $('#view').innerHTML = pricingHTML() + `<footer class="foot wrap"><span>© QRsmith</span><a href="/privacy">Privacy</a><a href="/terms">Terms</a></footer>`; bindPricing(); }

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
