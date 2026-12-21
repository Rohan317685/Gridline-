"""Local-only email and authenticator flow. Run with the Wrangler test mailbox."""
import base64
import hashlib
import hmac
import json
import re
import shutil
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, HTTPServer
from queue import Queue

from playwright.sync_api import sync_playwright

mail = Queue()

class Inbox(BaseHTTPRequestHandler):
    def do_POST(self):
        message = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        mail.put(re.search(r'\b\d{6}\b', message['text'])[0])
        self.send_response(200)
        self.end_headers()

def otp(secret, tick):
    mac = hmac.digest(base64.b32decode(secret),tick.to_bytes(8,'big'),hashlib.sha1)
    pos = mac[-1] & 15
    return f"{(int.from_bytes(mac[pos:pos+4],'big') & 0x7fffffff) % 1000000:06d}"

with HTTPServer(('127.0.0.1',8799),Inbox) as server, sync_playwright() as pw:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'), args=['--enable-unsafe-swiftshader'])
    p=browser.new_page()
    p.set_default_timeout(7000)
    p.on('pageerror', lambda e:print('ERROR',e))
    p.goto('http://localhost:8787')
    p.click('#advance')
    p.click('[data-step-demo="1"]')
    p.click('button[aria-label="Add one"] >> nth=0')
    assert p.locator('.demoRows b').first.inner_text()=='51'
    p.click('[data-step-demo="2"]')
    p.wait_for_selector('#example canvas')
    p.click('#loginOpen')
    start=time.monotonic()
    address=uuid.uuid4().hex+'@example.com'
    p.fill('#address',address)
    p.click('#mailForm button')
    p.wait_for_selector('#authCode')
    def submit(code):
        p.fill('#authCode',code)
        p.click('#verify')
    submit(mail.get(timeout=3))
    p.wait_for_selector('#add')
    assert p.text_content('#who')==address
    cd=p.context.new_cdp_session(p)
    cd.send('WebAuthn.enable')
    cd.send('WebAuthn.addVirtualAuthenticator',{'options':{'protocol':'ctap2','transport':'internal','hasResidentKey':True,'hasUserVerification':True,'isUserVerified':True,'automaticPresenceSimulation':True}})
    p.click('#account summary')
    with p.expect_navigation(wait_until='domcontentloaded'):
        p.click('#another')
    p.wait_for_selector('#account:not([open])')
    p.click('#account summary')
    p.click('#factor')
    p.wait_for_selector('#authCode')
    secret=p.text_content('#secret')
    tick=int(time.time())//30
    submit(otp(secret,tick))
    p.wait_for_selector('#done')
    codes=p.inner_text('#codes').splitlines()
    assert len(codes)==8
    p.click('#done')
    def login_again():
        p.click('#account summary')
        p.click('#logout')
        p.click('#loginOpen')
        p.click('#signin')
        p.wait_for_selector('#authCode')
        assert not p.is_visible('#add')
    login_again()
    submit(otp(secret,tick+1))
    p.wait_for_selector('#add')
    # Respect the normal resend interval and confirm email login uses 2FA too.
    p.click('#account summary')
    p.click('#logout')
    p.click('#loginOpen')
    time.sleep(max(0,start+62-time.monotonic()))
    p.fill('#address',address)
    p.click('#mailForm button')
    p.wait_for_selector('#authCode')
    submit(mail.get(timeout=3))
    p.wait_for_selector('#authTitle:text("Two-factor authentication")')
    assert not p.is_visible('#add')
    submit(codes[0])
    p.click('#account summary')
    p.click('#factor')
    with p.expect_navigation(wait_until='domcontentloaded'):
        submit(codes[1])
    p.wait_for_selector('#add')
    p.wait_for_selector('#account:not([open])')
    assert p.text_content('#factor')=='Enable 2FA'
    print('Demo, email registration, add passkey, authenticator, recovery and disabling OK')
