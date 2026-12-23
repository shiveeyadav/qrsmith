# QRsmith

QR code generator with logos, colours and shapes, plus **dynamic QR codes** you can change after printing, with scan stats. A clone of QR-Code-Generator.com / QR Code Monkey / Beaconstac.

- Free: unlimited static codes (URL, Wi-Fi, contact card, WhatsApp, e-mail, call, SMS, text), PNG/SVG, logo, label frames; 2 dynamic codes with 30 days of stats.
- Pro ($7/month via Stripe): unlimited dynamic codes, menu/PDF codes, all-time stats, CSV export, bulk codes.
- Promise: dynamic codes keep working if Pro is cancelled.

Zero dependencies (Node 18+). The QR encoder (`public/qr.js`) is written from scratch.

## Env
`PUBLIC_URL`, `DATA_DIR`, `STRIPE_SECRET_KEY`, `RESEND_API_KEY`, `MAIL_FROM`, optional `PRO_PRICE`, `CURRENCY`, `FREE_DYNAMIC`.

## Tests
`node tools/api-test.js` (38 checks) · `python3 tools/ui-test.py` (decodes every downloaded QR with ZBar + OpenCV).
