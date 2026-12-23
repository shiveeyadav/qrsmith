// Writes QR codes as PNG via SVG -> (python renders) and checks them with OpenCV's decoder.
const QR = require('../public/qr.js'), fs = require('fs');
const cases = [];
const texts = ['https://qrsmith.shipvolta.com/q/abc123', 'hello', 'WIFI:T:WPA;S:Cafe Delhi;P:chai1234;;', 'Ünïcødé ✓ नमस्ते', 'x'.repeat(100), 'https://example.com/' + 'a'.repeat(300), 'B'.repeat(900), 'C'.repeat(1800)];
for (const t of texts) for (const ecl of ['L', 'M', 'Q', 'H']) { try { const q = QR.encode(t, { ecl, boost: false }); cases.push({ t, ecl, v: q.version, m: q.modules.map(r => r.map(b => b ? 1 : 0)) }); } catch (e) { cases.push({ t, ecl, err: e.message }); } }
fs.writeFileSync('/tmp/qrcases.json', JSON.stringify(cases));
fs.writeFileSync('/tmp/qr-styled.svg', QR.svg('https://qrsmith.shipvolta.com/q/demo', { fg: '#1d3557', style: 'rounded', eyes: 'circle', px: 600 }));
fs.writeFileSync('/tmp/qr-dots.svg', QR.svg('https://qrsmith.shipvolta.com/q/demo', { fg: '#7b2cbf', eyeColor: '#e63946', style: 'dots', eyes: 'rounded', px: 600 }));
console.log('cases', cases.length);
