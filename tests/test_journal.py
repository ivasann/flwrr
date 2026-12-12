"""Run with python -m unittest discover -s tests (requires playwright and Chromium)."""
import json
import os
import unittest
from pathlib import Path
from playwright.sync_api import sync_playwright

HTML = Path(__file__).resolve().parents[1] / 'frontend/index.html'
GUEST = 'flwr_journal_entries_v1'
A, B = [GUEST + ':user:' + uid for uid in ('alpha', 'beta')]
URL = 'http://localhost/'


def entries(text):
    return json.dumps([dict(id='same', title=text, content=text, dateISO='2026-12-12')], indent=2)


class StorageTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.driver = sync_playwright().start()
        cls.browser = cls.driver.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'))

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.driver.stop()

    def setUp(self):
        self.user = 'alpha'
        self.errors = []
        context = self.browser.new_context(service_workers="block")
        self.addCleanup(context.close)
        self.page = context.new_page()
        self.page.set_default_timeout(3000)
        self.page.on('pageerror', lambda e: self.errors.append(str(e)))
        self.page.add_init_script('window.tailwind = {}')
        self.page.route('**/*', self.route)
        self.page.goto(URL + 'seed')
        self.page.evaluate('data=>Object.assign(localStorage,data)',
                           {GUEST: entries('guest'), A: entries('private')})

    def tearDown(self):
        self.assertEqual(self.errors, [])

    def route(self, route):
        url = route.request.url
        if url == URL + 'auth/me':
            if self.user:
                route.fulfill(json={'user': dict(id=self.user, email='same@example.org')})
            else:
                route.fulfill(status=401, json={})
        elif url == URL + 'auth/logout':
            self.user = None
            route.fulfill(json={})
        elif url == URL + 'seed':
            route.fulfill(content_type='text/html', body='<html></html>')
        elif url.startswith(URL) and route.request.is_navigation_request():
            route.fulfill(path=HTML)
        else:
            route.abort()

    def read(self, key):
        return self.page.evaluate('key=>localStorage.getItem(key)', key)

    def account(self):
        self.page.goto(URL + '?auth=ok&id=beta')
        self.page.wait_for_selector('#fx-auth:not([open])', state='attached')

    def click(self, selector):
        self.page.locator(selector).first.evaluate('el=>el.click()')

    def test_switch_flush_and_empty_new_account(self):
        self.account()
        self.assertEqual(self.page.input_value('#editor-body'), 'private')
        with self.page.expect_navigation():
            self.page.evaluate("""()=>{
                const body=document.querySelector('#editor-body');
                body.value='last edit';
                body.dispatchEvent(new Event('input'));
                document.querySelector('.fx-signout').click();
            }""")
        self.assertIsNone(self.user)
        self.assertEqual(self.page.input_value('#editor-body'), '')
        self.user = 'beta'
        self.account()
        self.assertTrue(self.page.is_disabled('#editor-body'))
        self.click('#new-entry-btn')
        self.page.wait_for_timeout(400)
        self.assertEqual(json.loads(self.read(B))[0]['content'], '')
        self.assertEqual(json.loads(self.read(A))[0]['content'], 'last edit')
        self.assertEqual(self.read(GUEST), entries('guest'))

    def test_unverified_callback_and_guest(self):
        self.user = None
        self.page.evaluate("sessionStorage.flwr_account_session_v1='open'")
        self.page.goto(URL + '?auth=ok&id=alpha')
        self.page.wait_for_selector('#fx-account-preview button')
        self.assertEqual(self.page.input_value('#editor-body'), '')
        self.click('#fx-guest')
        self.assertEqual(self.page.input_value('#editor-body'), 'guest')
        with self.page.expect_navigation():
            self.click('.fx-signout')
        self.assertEqual(self.read(GUEST), entries('guest'))
        self.assertEqual(self.read(A), entries('private'))

    def test_stale_preview_and_session_change(self):
        self.page.goto(URL)
        self.page.wait_for_selector('#fx-account-preview button')
        self.user = 'beta'
        self.click('#fx-account-preview button')
        self.page.wait_for_selector('#fx-auth:not([open])', state='attached')
        self.assertTrue(self.page.is_disabled('#editor-body'))
        self.user = 'alpha'
        with self.page.expect_navigation():
            self.page.evaluate("window.dispatchEvent(new Event('focus'))")
        self.page.wait_for_selector('#fx-auth[open]')
        self.assertEqual(self.page.input_value('#editor-title'), '')

    def test_failed_write_blocks_logout_until_retry(self):
        self.account()
        self.page.evaluate("""()=>{
          window.original=Storage.prototype.setItem;
          Storage.prototype.setItem=()=>{throw Error('quota')};
          const body=document.querySelector('#editor-body');
          body.value='recover';body.dispatchEvent(new Event('input'));
        }""")
        self.page.wait_for_timeout(400)
        self.click('.fx-signout')
        self.assertEqual(self.page.input_value('#editor-body'), 'recover')
        self.assertEqual(self.read(A), entries('private'))
        self.page.evaluate('() => {Storage.prototype.setItem=window.original}')
        with self.page.expect_navigation():
            self.click('.fx-signout')
        self.assertEqual(json.loads(self.read(A))[0]['content'], 'recover')

    def test_corrupt_account_is_not_overwritten(self):
        self.page.evaluate("key=>localStorage.setItem(key,'bad')", A)
        self.account()
        self.click('#new-entry-btn')
        self.assertEqual(self.read(A), 'bad')
        self.assertEqual(self.read(GUEST), entries('guest'))

    def test_backup_restore_and_reset_are_scoped(self):
        self.account()
        self.page.evaluate('key=>localStorage.setItem(key,"[]")', B)
        with self.page.expect_download() as download:
            self.click('#export-json-btn')
        backup = json.loads(download.value.path().read_text())
        self.assertEqual(backup['entries'], json.loads(entries('private')))
        self.assertEqual(backup['library'], [])
        names = self.page.evaluate('async()=> (await indexedDB.databases()).map(db=>db.name)')
        self.assertEqual(names, ['flwr-paper-portal-v1:user:alpha'])
        self.page.on('dialog', lambda dialog: dialog.accept())
        self.page.set_input_files('#import-json-input', {
            'name': 'restore.json', 'mimeType': 'application/json',
            'buffer': entries('restored').encode()
        })
        self.page.wait_for_function("document.querySelector('#editor-body').value==='restored'")
        self.assertEqual(json.loads(self.read(A)), json.loads(entries('restored')))
        self.click('#reset-demo-btn')
        self.assertEqual(json.loads(self.read(A))[0]['id'], 'entry-1')
        self.assertEqual(self.read(B), '[]')
        self.assertEqual(self.read(GUEST), entries('guest'))

    def test_logout_in_other_tab_rechecks_session(self):
        self.account()
        other = self.page.context.new_page()
        other.add_init_script("window.tailwind = {}")
        other.route('**/*', self.route)
        other.goto(URL + '?auth=ok')
        other.wait_for_selector('#fx-auth:not([open])', state='attached')
        with self.page.expect_navigation():
            other.locator('.fx-signout').first.evaluate('el=>el.click()')
        self.page.wait_for_selector('#fx-auth[open]')
        self.assertEqual(self.page.input_value('#editor-body'), '')
        self.assertEqual(self.read(A), entries('private'))

    def test_failed_flush_during_account_change_conceals_edits(self):
        self.account()
        self.user = 'beta'
        self.page.evaluate("""()=>{
          window.original=Storage.prototype.setItem;
          Storage.prototype.setItem=()=>{throw Error('quota')};
          const body=document.querySelector('#editor-body');
          body.value='unsaved';body.dispatchEvent(new Event('input'));
          window.dispatchEvent(new Event('focus'));
        }""")
        retry = self.page.get_by_text('Unsaved edits.', exact=False)
        retry.wait_for()
        self.assertTrue(self.page.evaluate('document.body.inert'))
        self.assertIsNone(self.read(B))
        self.page.evaluate('() => {Storage.prototype.setItem=window.original}')
        with self.page.expect_navigation():
            retry.evaluate('el=>el.click()')
        self.assertEqual(json.loads(self.read(A))[0]['content'], 'unsaved')
        self.assertIsNone(self.read(B))

    def test_pdf_passage_stays_in_verified_journal(self):
        self.account()
        mark = dict(id='m', page=1, text='Excerpt', saved=True, explanation='', lines=[])
        book = dict(id='pdf', name='Book', pages=1, page=1, updated=1, marks=[mark])
        # Only metadata and the saved passage are exercised, without rendering PDF pages.
        backup = dict(format='flwr-backup', version=2, entries=[],
                      library=[dict(book=book, base64='JVBERi0xLjQK')])
        self.page.on('dialog', lambda dialog: dialog.accept())
        self.page.set_input_files('#import-json-input', {
            'name': 'library.json', 'mimeType': 'application/json',
            'buffer': json.dumps(backup).encode()
        })
        self.page.locator('[data-passages]:enabled', has_text='Passages · 1').wait_for(state='attached')
        self.click('[data-passages]')
        self.page.locator('.passage button', has_text='Keep in journal').evaluate('el=>el.click()')
        self.assertIn('Excerpt', json.loads(self.read(A))[0]['content'])
        self.assertEqual(self.read(GUEST), entries('guest'))
        self.user = 'beta'
        self.account()
        with self.page.expect_download() as download:
            self.click('#export-json-btn')
        self.assertEqual(json.loads(download.value.path().read_text())['library'], [])
        self.assertIsNone(self.read(B))
