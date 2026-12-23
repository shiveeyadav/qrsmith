# QRsmith

QR code generator with logos, colours and shapes, plus **dynamic QR codes** you can change after printing, with scan stats. A clone of QR-Code-Generator.com / QR Code Monkey / Beaconstac.

- 14 code types: website, links page (link-in-bio), menu/PDF, contact card, Wi-Fi, WhatsApp, app download (iPhone → App Store, Android → Google Play), location, event (add to calendar), coupon, e-mail, call, SMS, text.
- Design: 8 templates, 7 dot shapes, 4 corner frames, 5 corner centres, gradients, transparent background, 12 built-in logos or your own, 4 frames with text. PNG up to 4096 px, SVG, PDF.
- Free: unlimited static codes and all designs; 2 dynamic codes with 30 days of stats.
- Pro ($7/month via Stripe): unlimited dynamic codes, passwords, end dates, scan limits, UTM tags, different links for iPhone/Android, all-time stats with time of day, CSV export, bulk codes with a print sheet, folders.
- Promise: dynamic codes keep working if Pro is cancelled.

Zero dependencies (Node 18+). The QR encoder (`public/qr.js`) is written from scratch.

## Env
`PUBLIC_URL`, `DATA_DIR`, `STRIPE_SECRET_KEY`, `RESEND_API_KEY`, `MAIL_FROM`, optional `PRO_PRICE`, `CURRENCY`, `FREE_DYNAMIC`.

## Tests
`node tools/api-test.js` (38) · `node tools/api2-test.js` (42, fake Stripe) · `python3 tools/ui2-test.py` (103: clicks every button and scans every download with ZBar + OpenCV).
