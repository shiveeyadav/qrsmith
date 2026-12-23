# UI test: generator downloads must decode with OpenCV; signup, dynamic code, stats page, mobile layout.
import subprocess, time, os, shutil, cv2, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from zbar import zdecode
from playwright.sync_api import sync_playwright
P = 4711; B = f'http://127.0.0.1:{P}'; shutil.rmtree('/tmp/qrs-ui', ignore_errors=True)
srv = subprocess.Popen(['node', 'server.js'], env={**os.environ, 'PORT': str(P), 'DATA_DIR': '/tmp/qrs-ui', 'PUBLIC_URL': B}); time.sleep(.7)
res = []
def ok(c, m): res.append(c); print(('PASS ' if c else 'FAIL ') + m)
def decode(path):
    for s in (1, .6, .35, .25):
        t = zdecode(path, s)
        if t: return t
    img = cv2.imread(path)
    for s in (1, .5, .35, 1.5):
        im = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
        for d in (cv2.QRCodeDetector(), cv2.QRCodeDetectorAruco()):
            t, _, _ = d.detectAndDecode(im)
            if t: return t
        g = cv2.copyMakeBorder(im, 40, 40, 40, 40, cv2.BORDER_CONSTANT, value=(255, 255, 255))
        t, _, _ = cv2.QRCodeDetector().detectAndDecode(g)
        if t: return t
    return ''
errs = []
with sync_playwright() as p:
    br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = br.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True)
    ctx.route('**/*', lambda r: r.abort() if ('fonts.' in r.request.url or 'saintmichael-apps' in r.request.url) else r.continue_())
    pg = ctx.new_page(); pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: m.type == 'error' and 'net::' not in m.text and errs.append(m.text))
    pg.goto(B); pg.wait_for_selector('#f_url')
    pg.fill('#f_url', 'example.com/hello'); pg.wait_for_timeout(150)
    ok(pg.locator('#preview svg').count() == 1, 'preview renders')
    with pg.expect_download() as d: pg.click('#png')
    d.value.save_as('/tmp/q1.png'); t = decode('/tmp/q1.png'); ok(t == 'https://example.com/hello', f'PNG decodes: {t!r}')
    # styled: blue dots, rounded, round corners, logo, label
    pg.click('.sw[data-fg="#1f3fff"]'); pg.click('#style button[data-v=dots]'); pg.click('#eyes button[data-v=circle]')
    pg.set_input_files('#logoIn', 'tools/test-logo.svg'); pg.wait_for_timeout(300); pg.select_option('#frame', 'scan'); pg.wait_for_timeout(150)
    pg.screenshot(path='/tmp/qs-home.png')
    with pg.expect_download() as d: pg.click('#png')
    d.value.save_as('/tmp/q2.png'); t = decode('/tmp/q2.png'); ok(t == 'https://example.com/hello', f'styled+logo+label decodes: {t!r}')
    # wifi
    pg.click('[data-type=wifi]'); pg.fill('#f_ssid', 'Cafe Guest'); pg.fill('#f_password', 'pa;ss'); pg.wait_for_timeout(150)
    ok(pg.locator('#dynWrap').is_hidden(), 'wifi hides dynamic switch')
    with pg.expect_download() as d: pg.click('#png')
    d.value.save_as('/tmp/q3.png'); t = decode('/tmp/q3.png'); ok(t == 'WIFI:T:WPA;S:Cafe Guest;P:pa\\;ss;;', f'wifi decodes: {t!r}')
    # vcard
    pg.click('[data-type=vcard]'); pg.fill('#f_first', 'Ana'); pg.fill('#f_last', 'Lee'); pg.fill('#f_mobile', '+44 7700 900000'); pg.wait_for_timeout(150)
    with pg.expect_download() as d: pg.click('#svgB')
    d.value.save_as('/tmp/q4.svg'); subprocess.run(['google-chrome', '--headless', '--no-sandbox', '--screenshot=/tmp/q4.png', '--window-size=800,800', 'file:///tmp/q4.svg'], capture_output=True)
    t = decode('/tmp/q4.png'); ok('FN:Ana Lee' in t, 'SVG vcard decodes')
    # dynamic needs account
    pg.click('[data-type=url]'); pg.fill('#f_url', 'shop.example.com'); pg.check('#dyn', force=True); pg.click('#saveBtn'); pg.wait_for_url('**/signup**')
    ok('/signup' in pg.url, 'dynamic sends visitor to signup')
    pg.fill('#an', 'Test'); pg.fill('#ae', 'ui@x.com'); pg.fill('#ap', 'password1'); pg.click('#af .btn'); pg.wait_for_url('**/app/new'); pg.wait_for_selector('#f_url')
    ok(pg.input_value('#f_url') == 'shop.example.com', 'draft kept after signup')
    pg.click('#saveBtn'); pg.wait_for_url('**/app/code/**'); pg.wait_for_selector('.short code')
    short = pg.inner_text('.short code'); ok(short.startswith(B + '/q/'), 'saved dynamic code: ' + short)
    with pg.expect_download() as d: pg.click('#png')
    d.value.save_as('/tmp/q5.png'); t = decode('/tmp/q5.png'); ok(t == short, 'dynamic PNG holds short link')
    # scan it from a "phone"
    rq = p.request.new_context(user_agent='Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1')
    rr = rq.get(short, max_redirects=0); ok(rr.status == 302 and rr.headers['location'] == 'https://shop.example.com', 'scan redirects to destination'); rq.dispose()
    # edit destination
    pg.fill('#f_url', 'shop.example.com/sale'); pg.click('#saveBtn'); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_selector('#stats .kpis'); ok(pg.locator('.kpis b').first.inner_text() == '1', 'stats show 1 scan')
    ok(pg.input_value('#f_url') == 'https://shop.example.com/sale', 'edit saved')
    pg.screenshot(path='/tmp/qs-stats.png', full_page=True)
    pg.goto(B + '/app'); pg.wait_for_selector('.code'); ok(pg.locator('.code').count() == 1, 'dashboard lists code'); pg.screenshot(path='/tmp/qs-dash.png')
    pg.goto(B + '/menu-qr-code'); pg.wait_for_selector('#drop'); ok(pg.locator('#pick').count() == 1, 'menu landing has upload')
    pg.set_input_files('#fileIn', '/tmp/q1.png'); pg.wait_for_selector('#fileName:has-text("✓")'); pg.click('#saveBtn'); pg.wait_for_url('**/app/code/**'); ok(True, 'menu code saved from landing')
    m = br.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2); m.route('**/*', lambda r: r.abort() if ('fonts.' in r.request.url or 'saintmichael-apps' in r.request.url) else r.continue_())
    mp = m.new_page(); mp.goto(B); mp.wait_for_selector('#f_url'); mp.fill('#f_url', 'example.com'); mp.wait_for_timeout(200)
    sw = mp.evaluate('document.documentElement.scrollWidth'); ok(sw <= 390, f'mobile no sideways scroll ({sw})'); mp.screenshot(path='/tmp/qs-mobile.png')
    br.close()
ok(not errs, 'no JS errors ' + str(errs[:3]))
srv.kill(); print(f'\n{sum(res)} passed, {len(res)-sum(res)} failed')
