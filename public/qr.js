// QR code encoder (byte mode, versions 1-40, error correction L/M/Q/H) and an SVG renderer with colours, rounded or dot modules, and a centre logo.
// Works in the browser (window.QR) and in Node (module.exports). Algorithm follows ISO/IEC 18004.
(function (root) {
  const ECL = { L: [1, 0], M: [0, 1], Q: [3, 2], H: [2, 3] }; // [format bits, table row]
  const ECC = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]];
  const BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]];
  const rawModules = v => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
  const dataCodewords = (v, e) => Math.floor(rawModules(v) / 8) - ECC[e][v] * BLOCKS[e][v];
  const gmul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 0xff; };
  function rsDivisor(n) { const r = new Array(n).fill(0); r[n - 1] = 1; let root = 1;
    for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) { r[j] = gmul(r[j], root); if (j + 1 < n) r[j] ^= r[j + 1]; } root = gmul(root, 2); } return r; }
  function rsRemainder(data, div) { const r = div.map(() => 0); for (const b of data) { const f = b ^ r.shift(); r.push(0); div.forEach((c, i) => r[i] ^= gmul(c, f)); } return r; }
  const utf8 = s => typeof TextEncoder !== 'undefined' ? Array.from(new TextEncoder().encode(s)) : Array.from(Buffer.from(s, 'utf8'));

  function encode(text, opts = {}) {
    const bytes = utf8(String(text)); let lvl = opts.ecl && ECL[opts.ecl] ? opts.ecl : 'M';
    let ver = 0;
    for (let v = 1; v <= 40; v++) { const cc = v <= 9 ? 8 : 16; if (4 + cc + bytes.length * 8 <= dataCodewords(v, ECL[lvl][1]) * 8) { ver = v; break; } }
    if (!ver) throw new Error('This is too much text for one QR code. Shorten it (a link works best).');
    for (const up of ['M', 'Q', 'H']) { // use a stronger level when it fits in the same size
      if ('LMQH'.indexOf(up) <= 'LMQH'.indexOf(lvl)) continue; const cc = ver <= 9 ? 8 : 16;
      if (4 + cc + bytes.length * 8 <= dataCodewords(ver, ECL[up][1]) * 8 && opts.boost !== false) lvl = up; }
    const e = ECL[lvl][1], cap = dataCodewords(ver, e) * 8, bits = [];
    const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, ver <= 9 ? 8 : 16); bytes.forEach(b => put(b, 8));
    put(0, Math.min(4, cap - bits.length)); put(0, (8 - bits.length % 8) % 8);
    for (let p = 0xec; bits.length < cap; p ^= 0xec ^ 0x11) put(p, 8);
    const data = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j]; data.push(b); }
    // error correction + interleave
    const nb = BLOCKS[e][ver], el = ECC[e][ver], raw = Math.floor(rawModules(ver) / 8), nShort = nb - raw % nb, shortLen = Math.floor(raw / nb), div = rsDivisor(el), blocks = [];
    for (let i = 0, k = 0; i < nb; i++) { const dat = data.slice(k, k + shortLen - el + (i < nShort ? 0 : 1)); k += dat.length; const ec = rsRemainder(dat, div); if (i < nShort) dat.push(0); blocks.push(dat.concat(ec)); }
    const all = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - el || j >= nShort) all.push(b[i]); });
    // matrix
    const size = ver * 4 + 17, M = [], F = []; for (let y = 0; y < size; y++) { M.push(new Array(size).fill(false)); F.push(new Array(size).fill(false)); }
    const set = (x, y, d) => { M[y][x] = d; F[y][x] = true; };
    for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)), x = cx + dx, y = cy + dy; if (x >= 0 && x < size && y >= 0 && y < size) set(x, y, d !== 2 && d !== 4); } };
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    const al = []; if (ver > 1) { const n = Math.floor(ver / 7) + 2, step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2; al.push(6); for (let pos = size - 7; al.length < n; pos -= step) al.splice(1, 0, pos); }
    al.forEach((a, i) => al.forEach((b, j) => { if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(a + dx, b + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }));
    const fmt = mask => { const d = (ECL[lvl][0] << 3) | mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((d << 10) | r) ^ 0x5412, g = i => ((b >>> i) & 1) === 1;
      for (let i = 0; i <= 5; i++) set(8, i, g(i)); set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8)); for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
      for (let i = 0; i < 8; i++) set(size - 1 - i, 8, g(i)); for (let i = 8; i < 15; i++) set(8, size - 15 + i, g(i)); set(8, size - 8, true); };
    fmt(0);
    if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (ver << 12) | r;
      for (let i = 0; i < 18; i++) { const bit = ((b >>> i) & 1) === 1, a = size - 11 + i % 3, c = Math.floor(i / 3); set(a, c, bit); set(c, a, bit); } }
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) { if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
        if (!F[y][x] && i < all.length * 8) { M[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; } } }
    const maskFn = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
      (x, y) => x * y % 2 + x * y % 3 === 0, (x, y) => (x * y % 2 + x * y % 3) % 2 === 0, (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0];
    const apply = m => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!F[y][x] && maskFn[m](x, y)) M[y][x] = !M[y][x]; };
    const penalty = () => { let p = 0, dark = 0; const line = get => { let run = 1; for (let k = 1; k < size; k++) { if (get(k) === get(k - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; }
        const s = Array.from({ length: size }, (_, k) => get(k) ? 1 : 0).join(''); for (const pat of ['10111010000', '00001011101']) { let at = s.indexOf(pat); while (at >= 0) { p += 40; at = s.indexOf(pat, at + 1); } } };
      for (let y = 0; y < size; y++) line(x => M[y][x]); for (let x = 0; x < size; x++) line(y => M[y][x]);
      for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (M[y][x]) dark++;
      return p + (Math.ceil(Math.abs(dark * 20 - size * size * 10) / (size * size)) - 1) * 10; };
    let best = 0, bestP = Infinity;
    for (let m = 0; m < 8; m++) { apply(m); fmt(m); const pn = penalty(); if (pn < bestP) { bestP = pn; best = m; } apply(m); }
    apply(best); fmt(best);
    return { size, version: ver, ecl: lvl, modules: M, isFinder: (x, y) => (x < 8 && y < 8) || (x >= size - 8 && y < 8) || (x < 8 && y >= size - 8) };
  }

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  let uid = 0;
  // a rectangle with its own radius on each corner [tl, tr, br, bl]
  const rr4 = (x, y, w, h, [a, b, c, d]) => `M${x + a} ${y}H${x + w - b}${b ? `A${b} ${b} 0 0 1 ${x + w} ${y + b}` : ''}V${y + h - c}${c ? `A${c} ${c} 0 0 1 ${x + w - c} ${y + h}` : ''}H${x + d}${d ? `A${d} ${d} 0 0 1 ${x} ${y + h - d}` : ''}V${y + a}${a ? `A${a} ${a} 0 0 1 ${x + a} ${y}` : ''}Z`;
  const circ = (cx, cy, r) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
  // eye frame / eye ball shapes. `pos` 0,1,2 = top-left, top-right, bottom-left, so leaf shapes point outwards.
  function eyeShape(kind, x, y, s, pos, hole) {
    const R = s / 2;
    if (kind === 'circle') return circ(x + R, y + R, R);
    if (kind === 'diamond' && !hole) return `M${x + R} ${y}L${x + s} ${y + R}L${x + R} ${y + s}L${x} ${y + R}Z`;
    let r = [0, 0, 0, 0];
    if (kind === 'rounded') r = [1, 1, 1, 1].map(v => s * .28);
    if (kind === 'leaf') { const big = s * .45; r = pos === 1 ? [0, big, 0, big] : [big, 0, big, 0]; }
    if (kind === 'frame' || kind === 'square' || !kind) r = [0, 0, 0, 0];
    return rr4(x, y, s, s, r);
  }
  // o: fg, fg2 (gradient end), gradient: 'none'|'linear'|'radial', angle, bg ('transparent' allowed), eyeFrame, eyeBall, eyeColor, ballColor,
  //    style: square|rounded|dots|fluid|classy|diamond|bars, logo (data URL), margin, px. `eyes` is the old name for both eye settings.
  function svg(text, o = {}) {
    const q = encode(text, { ecl: o.logo ? 'H' : (o.ecl || 'M') }), n = q.size, m = o.margin == null ? 4 : o.margin, W = n + m * 2, id = 'q' + (++uid) + Math.random().toString(36).slice(2, 6);
    const fg = o.fg || '#000000', bg = o.bg || '#ffffff', style = o.style || 'square';
    const eyeFrame = o.eyeFrame || o.eyes || 'square', eyeBall = o.eyeBall || (o.eyes === 'circle' ? 'circle' : o.eyes) || 'square';
    const eyeC = o.eyeColor || fg, ballC = o.ballColor || eyeC;
    const logoBox = o.logo ? Math.max(5, Math.round(n * 0.18) | 1) : 0, l0 = (n - logoBox) / 2;
    const hidden = (x, y) => logoBox && x >= l0 - 0.5 && x < l0 + logoBox + 0.5 && y >= l0 - 0.5 && y < l0 + logoBox + 0.5;
    const on = (x, y) => x >= 0 && y >= 0 && x < n && y < n && q.modules[y][x] && !q.isFinder(x, y) && !hidden(x, y);
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (!on(x, y)) continue; const X = x + m, Y = y + m;
      const u = on(x, y - 1), dn = on(x, y + 1), l = on(x - 1, y), r = on(x + 1, y);
      if (style === 'dots') d += circ(X + .5, Y + .5, .45);
      else if (style === 'rounded') d += rr4(X + .05, Y + .05, .9, .9, [.28, .28, .28, .28]);
      else if (style === 'fluid') { const k = .5; d += rr4(X, Y, 1, 1, [!u && !l ? k : 0, !u && !r ? k : 0, !dn && !r ? k : 0, !dn && !l ? k : 0]); }
      else if (style === 'classy') d += rr4(X, Y, 1, 1, [!u && !l ? .5 : 0, 0, !dn && !r ? .5 : 0, 0]);
      else if (style === 'diamond') d += `M${X + .5} ${Y - .02}L${X + 1.02} ${Y + .5}L${X + .5} ${Y + 1.02}L${X - .02} ${Y + .5}Z`;
      else if (style === 'bars') d += rr4(X + .1, Y, .8, 1, [!u ? .4 : 0, !u ? .4 : 0, !dn ? .4 : 0, !dn ? .4 : 0]);
      else d += `M${X} ${Y}h1v1h-1z`;
    }
    let defs = '', paint = esc(fg);
    if (o.gradient === 'linear' || o.gradient === 'radial') {
      const a = (+o.angle || 0) * Math.PI / 180, c2 = esc(o.fg2 || fg);
      defs = o.gradient === 'radial' ? `<radialGradient id="${id}g" gradientUnits="userSpaceOnUse" cx="${W / 2}" cy="${W / 2}" r="${W * .6}"><stop offset="0" stop-color="${esc(fg)}"/><stop offset="1" stop-color="${c2}"/></radialGradient>`
        : `<linearGradient id="${id}g" gradientUnits="userSpaceOnUse" x1="${W / 2 - Math.cos(a) * W / 2}" y1="${W / 2 - Math.sin(a) * W / 2}" x2="${W / 2 + Math.cos(a) * W / 2}" y2="${W / 2 + Math.sin(a) * W / 2}"><stop offset="0" stop-color="${esc(fg)}"/><stop offset="1" stop-color="${c2}"/></linearGradient>`;
      paint = `url(#${id}g)`;
    }
    const sameEye = !o.eyeColor && !o.ballColor && defs;
    const eyes = [[0, 0], [n - 7, 0], [0, n - 7]].map(([x, y], pos) => { const X = x + m, Y = y + m;
      const frame = eyeFrame === 'circle' ? circ(X + 3.5, Y + 3.5, 3.5) + circ(X + 3.5, Y + 3.5, 2.5) : eyeShape(eyeFrame, X, Y, 7, pos) + eyeShape(eyeFrame === 'leaf' ? 'leaf' : eyeFrame === 'rounded' ? 'rounded' : 'square', X + 1, Y + 1, 5, pos, true).replace(/A(\S+) \S+ 0 0 1/g, (s0, rad) => `A${Math.max(0, rad * .6)} ${Math.max(0, rad * .6)} 0 0 1`);
      return `<path fill="${sameEye ? paint : esc(eyeC)}" fill-rule="evenodd" d="${frame}"/><path fill="${sameEye ? paint : esc(ballC)}" d="${eyeShape(eyeBall, X + 2, Y + 2, 3, pos)}"/>`; }).join('');
    const logo = logoBox ? `<rect x="${l0 + m - .3}" y="${l0 + m - .3}" width="${logoBox + .6}" height="${logoBox + .6}" rx="1" fill="#fff"/><image href="${esc(o.logo)}" x="${l0 + m + .7}" y="${l0 + m + .7}" width="${logoBox - 1.4}" height="${logoBox - 1.4}" preserveAspectRatio="xMidYMid meet"/>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${W}"${o.px ? ` width="${o.px}" height="${o.px}"` : ''}>${defs ? `<defs>${defs}</defs>` : ''}${bg === 'transparent' ? '' : `<rect width="${W}" height="${W}" fill="${esc(bg)}"/>`}<path fill="${paint}" d="${d}"${style === 'square' ? ' shape-rendering="crispEdges"' : ''}/>${eyes}${logo}</svg>`;
  }
  const api = { encode, svg };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.QR = api;
})(this);
