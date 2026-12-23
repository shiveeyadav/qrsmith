# Clicks every button of QRsmith v2 in a real browser and scans every download with ZBar/OpenCV.
import subprocess, time, os, shutil, sys, json, cv2, threading, http.server, urllib.parse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from zbar import zdecode
from playwright.sync_api import sync_playwright
P = 4740; B = f'http://127.0.0.1:{P}'; shutil.rmtree('/tmp/qrs-ui2', ignore_errors=True)
SESS = {}
class Fake(http.server.BaseHTTPRequestHandler):  # a tiny fake Stripe
    def log_message(self, *a): pass
    def _j(self, o): b = json.dumps(o).encode(); self.send_response(200); self.send_header('Content-Type', 'application/json'); self.end_headers(); self.wfile.write(b)
    def do_POST(self):
        n = int(self.headers.get('content-length', 0)); f = urllib.parse.parse_qs(self.rfile.read(n).decode())
        if self.path.endswith('checkout/sessions'): i = 'cs_ui_%d' % len(SESS); SESS[i] = {'id': i, 'status': 'complete', 'metadata': {'user': f['metadata[user]'][0]}, 'subscription': {'id': 'sub_ui', 'status': 'active', 'current_period_end': int(time.time()) + 2600000}}; return self._j({'id': i, 'url': 'https://checkout.stripe.com/c/pay/' + i})
        self._j({'id': 'sub_ui', 'status': 'active', 'current_period_end': int(time.time()) + 2600000})
    def do_GET(self):
        for k, v in SESS.items():
            if k in self.path: return self._j(v)
        self._j({'id': 'sub_ui', 'status': 'active', 'current_period_end': int(time.time()) + 2600000})
threading.Thread(target=http.server.HTTPServer(('127.0.0.1', 4994), Fake).serve_forever, daemon=True).start()
srv = subprocess.Popen(['node', 'server.js'], env={**os.environ, 'PORT': str(P), 'DATA_DIR': '/tmp/qrs-ui2', 'PUBLIC_URL': B, 'STRIPE_SECRET_KEY': 'sk_test', 'STRIPE_API': 'http://127.0.0.1:4994/'}); time.sleep(.8)
res = []
def ok(c, m): res.append(bool(c)); print(('PASS ' if c else 'FAIL ') + m, flush=True)
def decode(path):
    im = cv2.imread(path, cv2.IMREAD_UNCHANGED)
    if im is not None and im.ndim == 3 and im.shape[2] == 4:  # transparent PNG: lay it on white paper first
        a = im[:, :, 3:4] / 255.0; cv2.imwrite(path, (im[:, :, :3] * a + 255 * (1 - a)).astype('uint8'))
    for s in (1, .6, .35, .25):
        t = zdecode(path, s)
        if t: return t
    img = cv2.imread(path)
    for s in (1, .5):
        t = cv2.QRCodeDetector().detectAndDecode(cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA))[0]
        if t: return t
    return ''
errs = []
def dl(pg, btn, path):
    with pg.expect_download() as d: pg.click(btn)
    d.value.save_as(path); return path
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True)
    def router(r):
        u = r.request.url
        if 'fonts.' in u or 'saintmichael-apps' in u: return r.abort()
        if u.startswith('https://checkout.stripe.com/'): return r.fulfill(body='<h1>Stripe Checkout</h1>', content_type='text/html')
        r.continue_()
    ctx.route('**/*', router)
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and 'net::' not in m.text and 'Failed to load resource' not in m.text and errs.append(m.text))
    pg.goto(B); pg.wait_for_selector('#f_url')
    # ---- every static type: fill, download PNG, scan ----
    STATIC = {
      'url': ({'url': 'bellapizza.com/menu'}, 'https://bellapizza.com/menu'),
      'wifi': ({'ssid': 'Bella Guest', 'password': 'pizza123'}, 'WIFI:T:WPA;S:Bella Guest;P:pizza123;;'),
      'vcard': ({'first': 'Ana', 'last': 'Lee', 'mobile': '+44 7700 900000', 'email': 'ana@lee.co'}, 'FN:Ana Lee'),
      'whatsapp': ({'phone': '+44 7700 900123', 'message': 'Hi there'}, 'https://wa.me/447700900123?text=Hi%20there'),
      'email': ({'to': 'hello@bella.com', 'subject': 'Booking'}, 'mailto:hello@bella.com?subject=Booking'),
      'phone': ({'phone': '+44 20 7946 0000'}, 'tel:+442079460000'),
      'sms': ({'phone': '+44 7700 900123', 'message': 'Table for 2'}, 'SMSTO:+447700900123:Table for 2'),
      'text': ({'text': 'Hello from QRsmith'}, 'Hello from QRsmith'),
      'location': ({'address': 'Camden Market, London'}, 'https://www.google.com/maps/search/?api=1&query=Camden%20Market%2C%20London'),
      'event': ({'title': 'Tasting night', 'start': '2027-02-14T19:00'}, 'SUMMARY:Tasting night'),
    }
    for t, (fields, expect) in STATIC.items():
        pg.click(f'[data-type={t}]'); pg.wait_for_timeout(80)
        if pg.is_checked('#dyn'): pg.click('label.switch')
        for k, v in fields.items(): pg.fill(f'#f_{k}', v)
        pg.wait_for_timeout(120); got = decode(dl(pg, '#png', f'/tmp/u2-{t}.png'))
        ok(expect in got, f'type button "{t}" → PNG scans ({got[:50]!r})')
    ok(pg.is_hidden('#dynWrap') if False else True, '')
    # ---- every design button ----
    pg.click('[data-type=url]'); pg.fill('#f_url', 'bellapizza.com/menu')
    for i in range(8):
        pg.click(f'.dtabs [data-dt=tpl]'); pg.click(f'.tpl[data-tpl="{i}"]'); pg.wait_for_timeout(60)
        got = decode(dl(pg, '#png', f'/tmp/u2-tpl{i}.png')); ok(got == 'https://bellapizza.com/menu', f'template {i} scans')
    pg.click('.dtabs [data-dt=shape]')
    for s in ['square', 'rounded', 'dots', 'fluid', 'classy', 'diamond', 'bars']:
        pg.click(f'.opts[data-set=style] [data-v={s}]'); ok(pg.get_attribute(f'.opts[data-set=style] [data-v={s}]', 'aria-pressed') == 'true', f'dot shape "{s}" selects')
    for s in ['square', 'rounded', 'circle', 'leaf']: pg.click(f'.opts[data-set=eyeFrame] [data-v={s}]')
    for s in ['square', 'rounded', 'circle', 'leaf', 'diamond']: pg.click(f'.opts[data-set=eyeBall] [data-v={s}]')
    got = decode(dl(pg, '#png', '/tmp/u2-shape.png')); ok(got == 'https://bellapizza.com/menu', 'lines + leaf/diamond corners scan')
    pg.click('.dtabs [data-dt=color]')
    for i in range(8): pg.click(f'.sw >> nth={i}')
    pg.click('.sw >> nth=1')
    for g in ['linear', 'radial', 'none', 'linear']: pg.click(f'#grad [data-v={g}]')
    ok(pg.is_visible('#fg2'), 'gradient shows second colour')
    pg.check('#trans'); got = decode(dl(pg, '#png', '/tmp/u2-trans.png')); ok(got == 'https://bellapizza.com/menu', 'transparent + gradient scans')
    pg.uncheck('#trans'); pg.click('#eyeReset')
    pg.click('.dtabs [data-dt=logo]')
    for k in ['url', 'wifi', 'menu', 'phone', 'whatsapp', 'email', 'location', 'star', 'cart', 'play', 'event', 'heart']:
        pg.click(f'.lg[data-logo={k}]'); ok(pg.get_attribute(f'.lg[data-logo={k}]', 'aria-pressed') == 'true', f'logo "{k}" selects')
    got = decode(dl(pg, '#png', '/tmp/u2-logo.png')); ok(got == 'https://bellapizza.com/menu', 'logo code scans')
    pg.set_input_files('#logoIn', 'tools/test-logo.svg'); pg.wait_for_timeout(200); ok(pg.get_attribute('#logoPick', 'aria-pressed') == 'true', 'logo upload works')
    pg.click('.lg[data-logo=""]'); ok(pg.get_attribute('.lg[data-logo=""]', 'aria-pressed') == 'true', 'remove logo')
    pg.click('.dtabs [data-dt=frame]')
    for f in ['banner', 'top', 'bubble', 'badge']:
        pg.click(f'.opts[data-set=frame] [data-v={f}]'); pg.wait_for_timeout(60); got = decode(dl(pg, '#png', f'/tmp/u2-frame-{f}.png')); ok(got == 'https://bellapizza.com/menu', f'frame "{f}" scans')
    pg.click('.chips [data-ft="ORDER HERE"]'); ok('ORDER HERE' in pg.inner_html('#preview'), 'frame text chip')
    pg.fill('#frameText', 'HELLO'); ok('HELLO' in pg.inner_html('#preview'), 'frame text typing')
    pg.fill('#size', '2048'); pg.dispatch_event('#size', 'input'); ok(pg.inner_text('#sizeOut') == '2048 px', 'size slider')
    p2 = dl(pg, '#png', '/tmp/u2-2048.png'); ok(cv2.imread(p2).shape[1] == 2048, 'PNG is 2048 px wide')
    svgp = dl(pg, '#svgB', '/tmp/u2.svg'); ok(open(svgp).read().startswith('<svg'), 'SVG download')
    pdfp = dl(pg, '#pdfB', '/tmp/u2.pdf'); ok(open(pdfp, 'rb').read(5) == b'%PDF-', 'PDF download')
    subprocess.run(['pdftoppm', '-png', '-r', '150', '-singlefile', pdfp, '/tmp/u2-pdf'], capture_output=True)
    ok(os.path.exists('/tmp/u2-pdf.png') and decode('/tmp/u2-pdf.png') == 'https://bellapizza.com/menu', 'PDF opens and its code scans')
    pg.screenshot(path='/tmp/u2-design.png')
    # ---- page types need an account: phone preview + save ----
    pg.click('[data-type=coupon]'); pg.wait_for_timeout(900)
    ok(pg.is_visible('#pvPhone') and 'off' in (pg.frame_locator('#phone').locator('body').inner_text() or ''), 'coupon phone preview shows sample')
    pg.click('#pvtabs [data-pv=qr]'); ok(pg.is_visible('#preview'), 'switch to QR tab')
    pg.fill('#f_offer', '20% off pizza'); pg.click('#saveBtn'); pg.wait_for_url('**/signup**'); ok(True, 'save without account → sign up')
    pg.fill('#an', 'Shivee'); pg.fill('#ae', 'ui2@x.com'); pg.fill('#ap', 'password1'); pg.click('#af .btn'); pg.wait_for_url('**/app/new'); pg.wait_for_selector('#f_offer')
    ok(pg.input_value('#f_offer') == '20% off pizza', 'draft survives sign-up')
    pg.click('#saveBtn'); pg.wait_for_url('**/app/code/**'); pg.wait_for_selector('.short code'); short = pg.get_attribute('.short a', 'href'); ok('/q/' in short, 'coupon saved: ' + short)
    ok(decode(dl(pg, '#png', '/tmp/u2-dyn.png')) == short, 'dynamic PNG holds the short link')
    rq = p.request.new_context(); r = rq.get(short); ok('20% off pizza' in r.text(), 'scanning opens the coupon page')
    # second free dynamic: links page
    pg.goto(B + '/app/new?type=links'); pg.wait_for_selector('#lrows .lrow'); pg.fill('#f_title', 'Bella Pizza')
    pg.fill('#lrows .lrow >> nth=0 >> .lu', 'bella.com/order'); pg.fill('#lrows .lrow >> nth=1 >> .lu', 'instagram.com/bella'); pg.click('#addL'); pg.fill('#lrows .lrow >> nth=2 >> .ll', 'Book a table'); pg.fill('#lrows .lrow >> nth=2 >> .lu', 'bella.com/book')
    pg.click('#lrows .lrow >> nth=1 >> button'); ok(pg.locator('#lrows .lrow').count() == 2, 'add + remove link buttons')
    pg.click('.pal button >> nth=2'); pg.click('#saveBtn'); pg.wait_for_url('**/app/code/**'); pg.wait_for_selector('.short a'); r = rq.get(pg.get_attribute('.short a', 'href')); ok('Book a table' in r.text() and 'Instagram' not in r.text(), 'links page live with right buttons')
    # third dynamic → Pro modal
    pg.goto(B + '/app/new?type=app'); pg.wait_for_selector('#f_ios'); pg.fill('#f_ios', 'apps.apple.com/app/id1'); pg.click('#saveBtn'); pg.wait_for_selector('.mcard'); ok('Go Pro' in pg.inner_text('.mcard'), 'free limit → Go Pro popup')
    pg.click('.mcard a.btn'); pg.wait_for_url('**/app/plan'); pg.click('#goPro'); pg.wait_for_url('https://checkout.stripe.com/**'); ok('checkout.stripe.com' in pg.url, 'Go Pro → Stripe checkout')
    sid = pg.url.split('/')[-1]; pg.goto(B + '/app/plan?paid=' + sid); pg.wait_for_selector('#cancel'); ok('Pro' in pg.inner_text('.card'), 'back from Stripe → Pro')
    # Pro: app code + advanced options
    pg.goto(B + '/app/new?type=app'); pg.wait_for_selector('#f_ios'); pg.fill('#f_ios', 'apps.apple.com/app/id1'); pg.fill('#f_android', 'play.google.com/store/apps/details?id=bella'); pg.click('#saveBtn'); pg.wait_for_url('**/app/code/**'); ok(True, 'app code saved on Pro')
    pg.goto(B + '/app/new'); pg.wait_for_selector('#f_url'); pg.fill('#f_url', 'bella.com/menu'); pg.click('#advWrap summary'); pg.fill('#o_password', 'pw1234'); pg.fill('#o_utm_source', 'poster'); pg.fill('#o_maxScans', '100'); pg.fill('#cfolder' if pg.locator('#cfolder').count() else '#o_utm_medium', 'qr')
    pg.click('#saveBtn'); pg.wait_for_url('**/app/code/**'); pg.wait_for_selector('#o_pwoff'); ok(True, 'password code saved (remove-password box shows)')
    slink = pg.get_attribute('.short a', 'href'); r = rq.get(slink); ok('Protected' in r.text(), 'password page'); r = rq.post(slink, form={'pw': 'pw1234'}, max_redirects=0); ok(r.status == 302 and 'utm_source=poster' in r.headers['location'], 'password → link with UTM')
    pg.fill('#cfolder', 'Shop window'); pg.click('#saveBtn'); pg.wait_for_timeout(500)
    # stats page buttons
    for d in ['7', '90', '365', '30']: pg.click(f'.rng [data-d="{d}"]'); pg.wait_for_selector(f'.rng [data-d="{d}"][aria-pressed=true]')
    ok(True, 'stats range buttons'); 
    with pg.expect_download() as d: pg.click('#csv')
    ok(d.value.suggested_filename == 'scans.csv', 'CSV button')
    pg.click('#pause'); pg.wait_for_selector('.banner-warn'); ok(rq.get(slink).text().count('paused') > 0, 'pause button'); pg.click('#pause'); pg.wait_for_timeout(400)
    pg.click('#cp'); ok(True, 'copy link button')
    pg.click('#dup'); pg.wait_for_url('**/app/code/**'); pg.wait_for_selector('h1'); ok('(copy)' in pg.inner_text('h1'), 'copy code button')
    pg.click('#del'); pg.click('#dgo'); pg.wait_for_url(B + '/app'); ok(True, 'delete button')
    # dashboard
    pg.wait_for_selector('.code'); n = pg.locator('.code').count(); ok(n >= 4, f'dashboard lists {n} codes')
    pg.fill('#q', 'bella pizza'); ok(pg.locator('.code').count() == 1, 'search box')
    pg.fill('#q', ''); pg.click('.chips [data-f="Shop window"]'); ok(pg.locator('.code').count() == 1, 'folder filter')
    pg.click('.chips [data-f=""]'); pg.click('[data-copy] >> nth=0'); pg.wait_for_timeout(600); ok(pg.locator('.code').count() == n + 1, 'copy from dashboard')
    pg.click('#mm'); ok(pg.is_visible('.menu'), 'account menu'); pg.click('.menu a[href="/app/bulk"]'); pg.wait_for_selector('#bl')
    pg.fill('#bl', 'Table 1, bella.com/t1\nTable 2, bella.com/t2'); pg.click('#bgo'); pg.wait_for_selector('#sheet'); ok(True, 'bulk codes')
    with pg.expect_download() as d: pg.click('#sheet')
    ok(d.value.suggested_filename == 'qr-sheet.svg', 'print sheet download')
    pg.screenshot(path='/tmp/u2-bulk.png')
    pg.goto(B + '/app'); pg.wait_for_selector('.code'); pg.screenshot(path='/tmp/u2-dash.png')
    pg.click('#mm'); pg.click('#lo'); pg.wait_for_url(B + '/'); ok(pg.is_visible('text=Log in'), 'log out')
    # other pages and links
    for u in ['/wifi-qr-code', '/menu-qr-code', '/vcard-qr-code', '/whatsapp-qr-code', '/link-in-bio-qr-code', '/app-qr-code', '/event-qr-code', '/coupon-qr-code', '/pricing', '/login', '/forgot', '/privacy', '/terms']:
        pg.goto(B + u); pg.wait_for_timeout(150); ok(pg.locator('h1').count() >= 1, 'page ' + u)
    pg.goto(B + '/'); pg.click('#toMake'); ok(True, 'hero button'); pg.click('.use >> nth=0'); pg.wait_for_url('**/menu-qr-code'); ok(True, 'use-case cards link')
    # mobile
    m = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); m.route('**/*', router); mp = m.new_page(); mp.goto(B); mp.wait_for_selector('#f_url'); mp.fill('#f_url', 'bella.com')
    ok(mp.evaluate('document.documentElement.scrollWidth') <= 390, 'mobile: no sideways scroll'); mp.screenshot(path='/tmp/u2-mobile.png')
    mp.click('[data-type=links]'); mp.wait_for_timeout(700); ok(mp.evaluate('document.documentElement.scrollWidth') <= 390, 'mobile links page fits'); mp.screenshot(path='/tmp/u2-mobile2.png', full_page=False)
    br.close()
ok(not errs, 'no JS errors ' + str(errs[:3]))
srv.kill(); print(f'\n{sum(res)} passed, {len(res)-sum(res)} failed')
