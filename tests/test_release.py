"""Run with python -m unittest discover -s tests (Playwright, Chromium, reportlab)."""
import functools
import http.server
import json
import os
import tempfile
import threading
import unittest
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from reportlab.pdfgen import canvas


FRONTEND = Path(__file__).resolve().parents[1] / "frontend"
STORAGE = "flwr_journal_entries_v1"


class Server(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class BrowserTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = functools.partial(Server, directory=str(FRONTEND))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}/"
        cls.worker = sync_playwright().start()
        cls.browser = cls.worker.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
        cls.tmp = tempfile.TemporaryDirectory()
        cls.pdf = Path(cls.tmp.name) / "Sea notes.pdf"
        doc = canvas.Canvas(str(cls.pdf), pagesize=(450, 600))
        for num in range(1, 5):
            doc.setFont("Helvetica", 19)
            doc.drawString(40, 505, "A line about the sea and the sky.")
            doc.drawString(40, 455, f"Page number {num}")
            doc.showPage()
        doc.save()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.worker.stop()
        cls.server.shutdown()
        cls.server.server_close()
        cls.tmp.cleanup()

    def setUp(self):
        self.errors = []
        self.contexts = []

    def tearDown(self):
        for context in self.contexts:
            context.close()
        self.assertEqual(self.errors, [])

    def page(self, w=1366, h=850, scheme="light", motion="no-preference"):
        context = self.browser.new_context(
            viewport={"width": w, "height": h}, is_mobile=w < 768, has_touch=w < 768,
            color_scheme=scheme, reduced_motion=motion)
        self.contexts.append(context)
        p = context.new_page()
        p.set_default_timeout(4500)
        p.on("pageerror", lambda e: self.errors.append(str(e)))
        p.on("response", lambda r: self.errors.append((r.status, r.url)) if r.status >= 400 else None)
        p.goto(self.url)
        p.evaluate("document.fonts.ready")
        return p

    def enter(self, p):
        p.click("#fx-enter")
        expect(p.locator("#fx-auth")).to_be_hidden()
        expect(p.locator("#garden-grid button")).to_have_count(72)

    @staticmethod
    def read(p):
        return json.loads(p.evaluate("k=>localStorage.getItem(k)", STORAGE))

    def type_entry(self, p, title="A journal", body="A small entry"):
        p.fill("#editor-title", title)
        p.press("#editor-title", "Enter")
        expect(p.locator("#editor-body")).to_be_focused()
        p.keyboard.insert_text(body)

    def test_fresh_start_layout_focus_and_resume(self):
        for w,h in [(320,568),(390,844),(640,820),(768,845),(1024,768),(1440,900)]:
            with self.subTest(width=w):
                p = self.page(w,h,"dark" if w in (320,768) else "light")
                self.assertIsNone(p.evaluate("k=>localStorage.getItem(k)", STORAGE))
                self.assertTrue(p.locator(".scenery .view[aria-hidden=false] img.day").evaluate("e=>e.naturalWidth>300"))
                self.assertTrue(p.locator("#fx-auth").evaluate("e=>e.scrollWidth<=e.clientWidth+1"))
                self.enter(p)
                self.assertEqual(len(self.read(p)),1)
                self.type_entry(p,"A long title which wraps to a new line on a small phone","hello there")
                self.assertTrue(p.locator("#editor-title").evaluate("e=>e.scrollWidth<=e.clientWidth+1"))
                self.assertTrue(p.locator("#editor-body").evaluate("e=>e.clientHeight>90"))
                self.assertTrue(p.locator("#editor-pane>footer>div").evaluate("e=>e.scrollWidth<=e.clientWidth+1"))
                p.click("#focus-mode-btn")
                expect(p.locator("#mobile-header" if w<768 else "#fm-panel")).to_be_hidden()
                p.press("#editor-body","Escape")
                expect(p.locator("#mobile-header" if w<768 else "#fm-panel")).to_be_visible()
                p.reload()
                expect(p.locator("#editor-body")).to_have_value("hello there")
                expect(p.locator("#editor-body")).to_be_visible()

    def test_typing_no_duplicates_or_list_rebuild(self):
        p = self.page()
        self.enter(p)
        p.focus("#editor-body")
        p.evaluate("""()=>{
          window.duplicates=0;
          window.card=document.querySelector('.fm-card');
          window.tile=document.querySelector('#garden-grid button');
          new MutationObserver(records=>{
            for(const row of records)for(const el of row.addedNodes)
              if(el.classList?.contains('fx-glyph'))duplicates++;
          }).observe(document.body,{subtree:true,childList:true});
        }""")
        message = "Back in the city, I found my way"
        p.keyboard.type(message)
        self.assertTrue(p.evaluate("""()=>window.duplicates===0 && card.isConnected && tile.isConnected
            && !document.querySelector('#fm-text-overlay')
            && getComputedStyle(document.querySelector('#editor-body')).caretColor!=='rgba(0, 0, 0, 0)'"""))
        p.keyboard.press("Home")
        p.keyboard.insert_text("నమస్కారం 🌺 ")
        p.keyboard.press("End")
        p.keyboard.press("Backspace")
        target = "నమస్కారం 🌺 " + message[:-1]
        expect(p.locator("#editor-body")).to_have_value(target)
        p.reload()
        self.assertEqual(self.read(p)[0]["content"], target)
        expect(p.locator("#editor-body")).to_have_value(target)

    def test_composition_undo_and_long_entry(self):
        p = self.page(motion="reduce")
        self.enter(p)
        p.focus("#editor-body")
        cdp = p.context.new_cdp_session(p)
        cdp.send("Input.imeSetComposition", {"text":"にほん","selectionStart":3,"selectionEnd":3})
        cdp.send("Input.insertText", {"text":"日本語"})
        expect(p.locator("#editor-body")).to_have_value("日本語")
        p.keyboard.insert_text(" another thought")
        p.keyboard.press("Control+z")
        self.assertNotIn("another",p.input_value("#editor-body"))
        long_text = "A paragraph to wrap and scroll.\n"*1600
        p.press("#editor-body","Control+a")
        p.keyboard.insert_text(long_text)
        p.press("#editor-body","Control+End")
        p.keyboard.type("At the end.")
        p.click("#new-entry-btn")
        p.locator(".fm-card").last.click()
        self.assertTrue(p.input_value("#editor-body")==long_text+"At the end.")
        self.assertEqual(p.locator("#editor-body").evaluate("e=>e.getAnimations().length"),0)
        self.assertEqual(p.locator("#editor-body").evaluate("e=>e.scrollTop"),0)

    def test_edit_search_pin_duplicate_favourite_delete_undo(self):
        p = self.page()
        self.enter(p)
        self.type_entry(p,"First","Tea and rain")
        p.click("#new-entry-btn")
        self.type_entry(p,"Second","On a train")
        p.locator(".fx-touch").last.click()
        p.locator('.fx-open [title="Pin"]').click()
        expect(p.locator(".fm-card h3").first).to_have_text("First")
        p.locator(".fm-card").first.click()
        p.click("#star-toggle-btn")
        p.click('[data-nav="favourites"]')
        expect(p.locator(".fm-card")).to_have_count(1)
        p.click('[data-nav="search"]')
        p.fill("#search-input","TRAIN")
        expect(p.locator(".fm-card h3")).to_have_text("Second")
        p.click("#clear-filter-btn")
        p.click("#more-menu-btn")
        p.click("#duplicate-entry-btn")
        expect(p.locator("#editor-title")).to_have_value("First (Copy)")
        p.click("#more-menu-btn")
        p.click("#delete-entry-btn")
        expect(p.locator(".fx-undo")).to_be_visible()
        self.assertEqual(len(self.read(p)),2)
        p.click(".fx-undo button")
        self.assertEqual(len(self.read(p)),3)
        p.locator(".fx-touch").last.click()
        p.locator('.fx-open [title="Rename"]').click()
        p.fill(".fx-rename","Renamed")
        p.press(".fx-rename","Enter")
        self.assertIn("Renamed",[e["title"] for e in self.read(p)])

    def test_keyboard_reorder_persists(self):
        p = self.page()
        self.enter(p)
        self.type_entry(p,"One")
        p.click("#new-entry-btn")
        self.type_entry(p,"Two")
        p.locator(".fm-card").first.press("Alt+ArrowDown")
        self.assertEqual([e["title"] for e in self.read(p)], ["One","Two"])
        p.click('[data-nav="search"]')
        p.fill("#search-input","small")
        p.locator(".fm-card").first.press("Alt+ArrowDown")
        self.assertEqual([e["title"] for e in self.read(p)], ["One","Two"])
        p.reload()
        expect(p.locator(".fm-card h3").first).to_have_text("One")

    def test_mark_passage_shift_and_delete(self):
        p = self.page()
        self.enter(p)
        self.type_entry(p,body="rain and tea")
        p.locator("#editor-body").evaluate("e=>e.setSelectionRange(9,12)")
        p.click("#mark-passage")
        p.click('[data-act="mark"]')
        self.assertEqual(self.read(p)[0]["marks"][0]["text"],"tea")
        p.focus("#editor-body")
        p.keyboard.press("Control+Home")
        p.keyboard.type("sun, ")
        expect(p.locator("#save-status-text")).to_have_text("Saved in this browser")
        self.assertEqual(self.read(p)[0]["marks"][0]["start"],14)
        p.locator("#editor-body").evaluate("e=>e.setSelectionRange(14,17)")
        p.click("#mark-passage")
        p.click('[data-act="remove"]')
        self.assertEqual(self.read(p)[0]["marks"],[])

    def test_existing_data_and_examples_preserved(self):
        p = self.page()
        legacy = [{"id":"my-entry","title":"Mine","dateISO":"2024-02-29","content":"Untouched","starred":True}]
        p.evaluate("([k,data])=>localStorage.setItem(k,JSON.stringify(data))",[STORAGE, legacy])
        p.reload()
        self.enter(p)
        self.assertEqual(self.read(p),legacy)
        p.click("#settings-btn")
        p.click("#reset-demo-btn")
        self.assertEqual(self.read(p)[0],legacy[0])
        p.click("#reset-demo-btn")
        self.assertEqual(len(self.read(p)),5)
        p.press("#close-settings-btn","Escape")
        expect(p.locator("#settings-modal")).to_be_hidden()

    def test_two_tabs_no_silent_overwrite(self):
        p = self.page()
        self.enter(p)
        self.type_entry(p,body="First saved draft")
        expect(p.locator("#save-status-text")).to_have_text("Saved in this browser")
        other = p.context.new_page()
        other.goto(self.url)
        self.enter(other)
        other.fill("#editor-body","Another tab")
        expect(other.locator("#save-status-text")).to_have_text("Saved in this browser")
        expect(p.locator("#save-status-text")).to_have_text("Changed in another tab")
        p.fill("#editor-body","Newest local draft")
        p.click("#settings-btn")
        with p.expect_download() as download:
            p.click("#export-all-md-btn")
        self.assertIn("Newest local draft",download.value.path().read_text())
        self.assertEqual(self.read(other)[0]["content"],"Another tab")

    def test_inline_rename_conflict_is_exportable(self):
        p=self.page()
        self.enter(p)
        self.type_entry(p,"First title","Original body")
        expect(p.locator("#save-status-text")).to_have_text("Saved in this browser")
        other=p.context.new_page()
        other.goto(self.url)
        self.enter(other)
        p.locator(".fm-card h3").dblclick()
        p.fill(".fx-rename","My local title")
        other.fill("#editor-body","Newer body from tab two")
        expect(p.locator("#save-status-text")).to_have_text("Changed in another tab")
        expect(p.locator(".fx-rename")).to_have_value("My local title")
        p.press(".fx-rename","Enter")
        expect(p.locator("#editor-title")).to_have_value("My local title")
        p.click("#settings-btn")
        with p.expect_download() as saved:
            p.click("#export-json-btn")
        backup=json.loads(saved.value.path().read_text())
        self.assertEqual(backup['entries'][0]['title'],"My local title")
        self.assertEqual(self.read(other)[0]['content'],"Newer body from tab two")
        self.assertEqual(self.read(other)[0]['title'],"First title")

    def test_rename_blur_opens_clicked_entry(self):
        p=self.page()
        self.enter(p)
        self.type_entry(p,"First","First body")
        p.click("#new-entry-btn")
        p.locator(".fm-card h3").first.dblclick()
        p.fill(".fx-rename","Second")
        p.locator(".fm-card").last.click()
        expect(p.locator("#editor-body")).to_have_value("First body")
        self.assertEqual(self.read(p)[0]["title"],"Second")

    def test_invalid_storage_recovery(self):
        p = self.page()
        p.evaluate("k=>localStorage.setItem(k, 'not JSON')", STORAGE)
        p.reload()
        self.enter(p)
        expect(p.locator("#settings-modal")).to_be_visible()
        self.assertEqual(p.evaluate("k=>localStorage.getItem(k)", STORAGE), "not JSON")
        p.on("dialog",lambda d:d.accept())
        p.set_input_files("#import-json-input",{"name":"restore.json","mimeType":"application/json","buffer":b"[]"})
        expect(p.locator("#modal-feedback")).to_contain_text("Restored")
        self.assertEqual(self.read(p),[])

    def test_welcome_interactions_and_modes(self):
        p = self.page()
        p.route("**/api/premium.json",lambda route: route.fulfill(json={"premium":True}))
        p.reload()
        expect(p.locator('.studio-options')).to_have_js_property('disabled',False)
        p.click("#fx-theme")
        self.assertTrue(p.evaluate("document.documentElement.classList.contains('fm-night')"))
        p.click("#cover-news")
        expect(p.locator("#fx-release-log")).to_contain_text("v0.3.0")
        p.click(".fx-release-close")
        p.click("#cover-about")
        p.click("#fx-next")
        p.click('#fx-colors [title="Sepia"]')
        p.locator(".fx-auth-word").first.click()
        expect(p.locator(".fx-auth-word").first).to_have_attribute("aria-pressed","true")
        p.locator("details").last.locator("summary").click()
        p.fill("#fx-name","Ravi")
        p.click("#personalise button")
        expect(p.locator("#greeting")).to_contain_text("Ravi")
        self.enter(p)
        p.click("#settings-btn")
        p.locator('select[aria-label="Color mode"]').select_option("light")
        for i in range(14):
            p.locator('select[aria-label="Entry appearance"]').select_option(str(i))
            expect(p.locator("#entries-list")).to_have_attribute("data-appearance",str(i))
        p.click("#close-settings-btn")
        p.click(".sidebar-footer .fx-signout")
        expect(p.locator("#greeting")).to_contain_text("Ravi")
        self.assertFalse(p.evaluate("document.documentElement.classList.contains('fm-night')"))

    def test_welcome_scenes_pause_and_restore(self):
        p=self.page(390,844)
        self.assertEqual(p.locator('.scenery img').count(),6)
        self.assertTrue(p.locator('.scenery img').evaluate_all("imgs=>imgs.every(i=>i.complete && i.naturalWidth>300)"))
        self.assertEqual(p.eval_on_selector(".scenery img.day","e=>getComputedStyle(e).filter"),'saturate(0.7)')
        expect(p.locator('#pause')).to_be_hidden()
        p.click('#fx-theme')
        p.get_by_role('button',name='Dock',exact=True).click()
        p.click('#pause')
        expect(p.locator('#pause')).to_have_attribute('aria-label','Play scene')
        p.reload()
        expect(p.get_by_role('button',name='Dock',exact=True)).to_have_attribute('aria-pressed','true')
        self.enter(p)
        expect(p.locator('.scenery')).to_have_count(0)

    def test_free_writing_and_paid_settings_are_separate(self):
        p=self.page()
        p.evaluate("""()=>{
          localStorage.setItem('flwr_appearance_motion_v1',JSON.stringify({appearance:12,mode:'dark'}));
          localStorage.setItem('flwr_palette_v1','pine');
        }""")
        p.reload()
        self.enter(p)
        self.type_entry(p,body="Free text stays free.")
        expect(p.locator('#entries-list')).to_have_attribute('data-appearance','0')
        self.assertFalse(p.eval_on_selector('html',"e=>e.hasAttribute('data-theme')"))
        expect(p.locator('#meadow')).to_be_hidden()
        p.click('#settings-btn')
        expect(p.locator('.studio-options')).to_have_js_property('disabled',True)
        expect(p.locator('.studio-options select').first).to_be_disabled()
        expect(p.locator('#try-premium')).to_be_hidden()
        expect(p.locator('a.studio-cta')).to_be_hidden()
        expect(p.locator('#export-json-btn')).to_be_enabled()
        p.select_option('[aria-label="Color mode"]','light')
        p.uncheck('[aria-label="Writing animations"]')
        p.click('#close-settings-btn')
        p.click('.fm-card')
        p.wait_for_timeout(70)
        self.assertEqual(p.eval_on_selector('#editor-body','e=>e.getAnimations().length'),0)
        self.assertEqual(p.evaluate("JSON.parse(localStorage.getItem('flwr_appearance_motion_v1')).appearance"),12)

    def test_return_to_same_entry_and_fast_typing(self):
        for w in [390,1366]:
            p=self.page(w)
            self.enter(p)
            self.type_entry(p,body="First line.")
            if w<768:p.click('#mobile-list-btn')
            p.click('.fm-card')
            p.wait_for_function("document.querySelector('#editor-body').getAnimations().some(a=>a.id==='entry-reveal')")
            p.focus('#editor-body')
            p.keyboard.press('Control+End')
            p.keyboard.type(' Now')
            self.assertTrue(p.eval_on_selector('#ink-trace',"e=>e.getAnimations().some(a=>a.id==='writing-pulse')"))
            self.assertEqual(p.eval_on_selector('#editor-body','e=>e.getAnimations().length'),0)
            expect(p.locator('#editor-body')).to_have_value("First line. Now")

    def test_premium_palette_glass_and_meadow(self):
        p=self.page()
        p.route("**/api/premium.json",lambda route: route.fulfill(json={"premium":True}))
        p.reload()
        self.enter(p)
        p.click('#settings-btn')
        for key in ('pine','midnight','mono','tokyo','solar'):
            p.click('[data-swatch="'+key+'"]')
            expect(p.locator('html')).to_have_attribute('data-theme',key)
        for mode in ['dark','light']:
            p.select_option('select[aria-label="Color mode"]',mode)
            for index in range(10,14):
                p.select_option('select[aria-label="Entry appearance"]',str(index))
                colors=p.eval_on_selector('#entries-list',"""e=>{
                  const style=getComputedStyle(e);
                  return [style.backgroundImage,style.backgroundColor,
                    e.querySelector('.fm-card').style.getPropertyValue('--fm-card-ink')];
                }""")
                if index==10:
                    self.assertIn('radial-gradient',colors[0])
                    self.assertEqual(colors[1],'rgb(29, 50, 53)' if mode=='dark' else 'rgb(241, 247, 243)')
                else:
                    self.assertEqual(colors[0],'none')
                    card=p.locator('.fm-card').first
                    self.assertEqual(card.evaluate('e=>getComputedStyle(e).backdropFilter'),'none')
                    pseudo='::before' if index==11 else '::after'
                    self.assertNotEqual(card.evaluate('(e,p)=>getComputedStyle(e,p).backgroundImage',pseudo),'none')
                self.assertNotIn('229, 233, 227',colors[0])
                self.assertEqual(colors[2],'var(--ink)')
        p.click('#close-settings-btn')
        pixels=lambda:p.eval_on_selector('#meadow canvas','e=>e.toDataURL()')
        initial=pixels()
        p.wait_for_timeout(350)
        self.assertNotEqual(pixels(),initial)
        p.click('#meadow')
        initial=pixels()
        p.wait_for_timeout(250)
        self.assertEqual(pixels(),initial)
        p.reload()
        expect(p.locator('html')).to_have_attribute('data-theme','solar')
        expect(p.locator('#entries-list')).to_have_attribute('data-appearance','13')
        p.emulate_media(reduced_motion="reduce")
        expect(p.locator('#meadow')).to_be_disabled()

    def test_inline_rename_and_card_actions(self):
        for w in (1366,390):
            p=self.page(w)
            self.enter(p)
            p.fill('#editor-body','Keep this text.')
            p.click('#new-entry-btn' if w>=768 else '#mobile-new-btn')
            p.fill('#editor-title','Other page')
            if w<768:p.click('#mobile-list-btn')
            target=p.locator('.fm-card h3').last
            expect(target).to_have_text('A fresh page')
            if w<768:
                target.tap()
                target.tap()
            else:
                target.dblclick()
            expect(p.locator('.fx-rename')).to_be_focused()
            p.fill('.fx-rename','Morning walk')
            p.press('.fx-rename','Enter')
            expect(target).to_have_text('Morning walk')
            p.locator('.fm-card').last.press('F2')
            p.fill('.fx-rename','Skip this')
            p.press('.fx-rename','Escape')
            expect(target).to_have_text('Morning walk')
            p.locator('.fx-touch').last.click()
            menu=p.locator('.fx-open .fx-actions')
            expect(menu).to_be_visible()
            self.assertEqual(menu.locator('button').all_text_contents(),['Pin','Favourite','Rename','Duplicate','Export .md','Delete'])
            self.assertTrue(menu.evaluate('e=>e.getBoundingClientRect().bottom<=innerHeight'))
            p.keyboard.press('Escape')
            expect(menu).to_have_count(0)
            target.click()
            expect(p.locator('#editor-body')).to_have_value('Keep this text.')
            p.reload()
            self.assertEqual(self.read(p)[-1]['title'],'Morning walk')

    def test_paid_desk_pals_and_new_entry_styles(self):
        p=self.page()
        self.enter(p)
        expect(p.locator('#journal-pal')).to_be_hidden()
        p.route('**/api/premium.json',lambda route: route.fulfill(json={'premium':True}))
        p.reload()
        p.click('#settings-btn')
        for key in ('bunny','cat','off','bear'):
            p.click('.pal-picker [data-pal="'+key+'"]')
            if key=='off':expect(p.locator('#journal-pal')).to_be_hidden()
            else:expect(p.locator('#journal-pal')).to_have_attribute('data-pal',key)
        for index in [0,1,3,4,5,2]:
            p.select_option('[data-setting="button"]',str(index))
            for selector in ['#new-entry-btn','#mobile-new-btn','.button-sample']:
                expect(p.locator(selector)).to_have_attribute('data-style',str(index))
        p.click('#close-settings-btn')
        self.assertIn('polygon',p.eval_on_selector('#new-entry-btn','e=>getComputedStyle(e).clipPath'))
        p.reload()
        expect(p.locator('#journal-pal')).to_have_attribute('data-pal','bear')
        expect(p.locator('#new-entry-btn')).to_have_attribute('data-style','2')
        p.click('#journal-pal')
        self.assertTrue(p.eval_on_selector('#journal-pal svg','e=>e.getAnimations().length>0'))
        p.emulate_media(reduced_motion='reduce')
        p.wait_for_timeout(600)
        p.click('#journal-pal')
        self.assertFalse(p.eval_on_selector('#journal-pal svg','e=>e.getAnimations().length>0'))

    def test_pricing_and_bundle_selection(self):
        p=self.page()
        p.click("#cover-pricing")
        expect(p.locator('#pricing .plan-buy')).to_be_hidden()
        expect(p.locator('#pricing .plan-try')).to_be_hidden()
        expect(p.locator('#pricing .plan-apply')).to_be_hidden()
        p.click('#pricing summary')
        expected=['Botanical','Slide','Origami Fold','Magnetic Capsule','Lunar Phase',
                  'Wordmark','Mushroom','Magnetic Constellation','Particle Drift','Living Ink','Classic']
        self.assertEqual(p.locator('#pricing dd').all_text_contents(),expected+['350 ms'])
        p.click('.use-free')
        self.type_entry(p,body='Keep my words.')
        p.route("**/api/premium.json",lambda route: route.fulfill(json={"premium":True}))
        p.reload()
        p.click('#settings-btn')
        p.select_option('[aria-label="Color mode"]','dark')
        p.uncheck('[aria-label="Writing animations"]')
        for bundle in ['tokyo','solar','midnight','pine','mono','apple']:
            choice=p.locator('.bundle-bank [data-bundle="'+bundle+'"]')
            choice.click()
            expect(choice).to_have_attribute('aria-pressed','true')
        self.assertEqual(p.locator('.studio-options select').evaluate_all('els=>els.map(e=>e.selectedOptions[0].textContent)'),expected)
        p.reload()
        expect(p.locator('#entries-list')).to_have_attribute('data-appearance','7')
        expect(p.locator('#editor-body')).to_have_value('Keep my words.')
        p.click('#settings-btn')
        expect(p.locator('[aria-label="Color mode"]')).to_have_value('dark')
        expect(p.locator('[aria-label="Writing animations"]')).not_to_be_checked()
        expect(p.locator('.bundle-bank [data-bundle="apple"]')).to_have_attribute('aria-pressed','true')
        p.select_option('[aria-label="Open entry"]','1')
        expect(p.locator('.bundle-label small')).to_have_text('Custom')

    def test_bundle_scratchpad_is_private_and_temporary(self):
        for width in [320,1366]:
            p=self.page(width)
            p.click("#cover-pricing")
            p.click('#pricing [data-bundle="pine"]')
            p.click('.sample-toggle')
            expect(p.locator(".bundle-sample")).to_have_attribute("data-mode","dark")
            self.assertFalse(p.evaluate("document.documentElement.classList.contains('fm-night')"))
            line=p.locator('.sample-line input')
            line.press_sequentially("A private thought")
            expect(p.locator('.sample-ink')).to_have_attribute('data-stroke','3')
            p.click('#pricing [data-bundle="tokyo"]')
            expect(line).to_have_value("A private thought")
            expect(p.locator('.sample-ink')).to_have_attribute('data-stroke','2')
            self.assertTrue(p.eval_on_selector('#pricing','e=>e.scrollWidth<=e.clientWidth+1'))
            p.click('.plans-close')
            expect(line).to_have_value("")
            self.assertIsNone(p.evaluate("k=>localStorage.getItem(k)",STORAGE))
            self.assertIsNone(p.evaluate("localStorage.getItem('flwr_palette_v1')"))
            self.assertNotIn("A private thought",p.evaluate("JSON.stringify([localStorage,sessionStorage])"))

    def test_premium_writing_pulses_and_matching_pals(self):
        p=self.page()
        p.route("**/api/premium.json",lambda r:r.fulfill(json={"premium":True}))
        p.reload()
        self.enter(p)
        expected=""
        for key,stroke,pal in [('pine',3,'bear'),('tokyo',2,'cat'),('apple',0,'bunny'),('mono',1,'cat')]:
            p.click('#settings-btn')
            p.select_option('[aria-label="Color mode"]','dark')
            p.click('.bundle-bank [data-bundle="'+key+'"]')
            p.click('#close-settings-btn')
            expect(p.locator('#journal-pal')).to_have_attribute('data-pal',pal)
            self.assertTrue(p.evaluate("""()=>{
              const root=document.documentElement;
              return getComputedStyle(root).getPropertyValue('--nav').trim()===document.querySelector('#flwr-theme-color').content &&
                getComputedStyle(document.querySelector('#new-entry-btn')).backgroundColor!=='rgb(164, 169, 177)'
            }"""))
            p.focus('#editor-body')
            p.keyboard.press('Control+End')
            p.keyboard.type(key)
            expected+=key
            expect(p.locator('#editor-body')).to_have_value(expected)
            self.assertEqual(p.eval_on_selector('#editor-body','e=>e.getAnimations().length'),0)
            if stroke==1:
                self.assertEqual(p.eval_on_selector('#ink-trace','e=>e.getAnimations().length'),0)
            else:
                expect(p.locator('#ink-trace')).to_have_attribute('data-stroke',str(stroke))
        p.click('#settings-btn')
        p.click('.pal-picker [data-pal="off"]')
        p.click('.bundle-bank [data-bundle="pine"]')
        p.click('#close-settings-btn')
        expect(p.locator('#journal-pal')).to_be_hidden()
        p.emulate_media(reduced_motion='reduce')
        p.focus('#editor-body')
        p.keyboard.type("quiet")
        self.assertEqual(p.eval_on_selector('#ink-trace','e=>e.getAnimations().length'),0)

    def test_pricing_polar_link_and_license(self):
        p=self.page(390,844)
        def provider(route):
            route.fulfill(json={"premium":route.request.method=="POST","checkout":"https://polar.sh/buy/test-only"})
        p.route('**/api/premium.json',provider)
        p.reload()
        p.click('#cover-pricing')
        expect(p.locator('.plan-buy')).to_have_attribute('href','https://polar.sh/buy/test-only')
        p.click('#pricing [data-bundle="midnight"]')
        p.eval_on_selector('.plan-buy',"""btn=>{
            btn.addEventListener('click',e=>e.preventDefault(),{once:true});btn.click()
        }""")
        p.click('.plan-restore')
        p.fill('.access-form input','sample-key')
        p.click('.access-form button')
        expect(p.locator('html')).to_have_attribute('data-theme','midnight')
        expect(p.locator('.bundle-bank [data-bundle="midnight"]')).to_have_attribute('aria-pressed','true')
        p.click('.view-pricing')
        expect(p.locator('.plan-buy')).to_be_hidden()
        p.click('#pricing [data-bundle="pine"]')
        p.click('.plan-apply')
        expect(p.locator('html')).to_have_attribute('data-theme','pine')

    def test_purchase_activation_then_remove(self):
        p=self.page(320,568)
        received=[]
        def fixture(route):
            req=route.request
            received.append((req.method,req.post_data))
            route.fulfill(json={"premium":req.method=="POST","checkout":"https://polar.sh/buy/test-only"})
        p.route("**/api/premium.json",fixture)
        p.reload()
        self.enter(p)
        p.click('#mobile-menu-btn')
        expect(p.locator('#settings-btn')).to_be_in_viewport()
        p.click('#settings-btn')
        expect(p.locator('a.studio-cta')).to_have_attribute('href','https://polar.sh/buy/test-only')
        p.click('.studio-actions .restore-key')
        p.fill('.access-form input','sample-key')
        p.click('.access-form button')
        expect(p.locator('.studio-options')).to_have_js_property('disabled',False)
        expect(p.locator('.studio-options select').first).to_be_enabled()
        self.assertIn(('POST','{"key":"sample-key"}'),received)
        self.assertNotIn('sample-key',p.evaluate('JSON.stringify(localStorage)'))
        p.click('.forget')
        expect(p.locator('.studio-options')).to_have_js_property('disabled',True)
        expect(p.locator('.studio-options select').first).to_be_disabled()
        self.assertEqual(received[-1][0],'DELETE')

    def test_offline_shell_save_and_cache_boundaries(self):
        p = self.page(390,844)
        self.enter(p)
        self.type_entry(p,"A thought","Tea")
        p.wait_for_function("!!navigator.serviceWorker.controller")
        p.evaluate("fetch('/?private=excluded')")
        p.context.set_offline(True)
        p.reload()
        expect(p.locator("#editor-body")).to_have_value("Tea")
        p.fill("#editor-body","Edited offline")
        p.reload()
        expect(p.locator("#editor-body")).to_have_value("Edited offline")
        self.assertTrue(p.locator("#mobile-header").is_visible())
        self.assertTrue(p.evaluate("document.fonts.check('18px \"Gilda Display\"')"))
        cached = p.evaluate("""async()=>{const c=await caches.open((await caches.keys())[0]);
                             return (await c.keys()).map(r=>r.url)}""")
        self.assertTrue(any(url.endswith("journal.css") for url in cached))
        self.assertFalse(any("?" in url or "/api/" in url or "/auth/" in url for url in cached))
        p.goto(self.url+"changelog.html")
        expect(p.locator("article").first).to_contain_text("v0.3.0")

    def read_pdf(self, p):
        p.click("#open-library")
        p.locator("[data-import]").wait_for()
        expect(p.locator("[data-import]")).to_be_enabled()
        p.locator("input[data-file]").set_input_files(self.pdf)
        expect(p.locator("[data-next]")).to_be_enabled()
        expect(p.locator("[data-status]")).not_to_contain_text("Opening")
        text = p.locator(".textLayer span").first
        expect(text).to_contain_text("A line about")
        # Drag over the real PDF text, including at mobile widths.
        r = text.bounding_box()
        x, y = r["x"], r["y"] + r["height"]/2
        p.mouse.move(x+1,y)
        p.mouse.down()
        p.mouse.move(x+r["width"]-1,y,steps=10)
        p.mouse.up()
        expect(p.locator("[data-tools]")).to_be_visible()
        p.click("[data-journal]")
        expect(p.locator("#editor-body")).to_have_value("A line about the sea and the sky.\n— Sea notes · Page 1\n")
        expect(p.locator("#editor-body")).to_be_visible()

    def test_mobile_pdf_and_return_to_entries(self):
        for w in [320,390]:
            p = self.page(w,780)
            self.read_pdf(p)
            p.click("#leaf-writing-bar [data-read]")
            expect(p.locator("[data-next]")).to_be_enabled()
            p.click("[data-next]")
            expect(p.locator("[data-jump]")).to_have_value("2")
            p.click("#mobile-list-btn")
            expect(p.locator("#entries-list")).to_be_visible()
            expect(p.locator("#leaf-index")).to_be_hidden()
            p.click(".fm-card")
            expect(p.locator("#editor-body")).to_have_value("A line about the sea and the sky.\n— Sea notes · Page 1\n")

    def test_pdf_annotations_and_full_backup_round_trip(self):
        p = self.page()
        self.read_pdf(p)
        p.click("[data-back]")
        p.click("#settings-btn")
        with p.expect_download() as event:
            p.click("#export-json-btn")
        backup = event.value.path()
        data = json.loads(backup.read_text())
        self.assertEqual(len(data["entries"]),1)
        self.assertEqual(len(data["library"]),1)
        self.assertTrue(data["library"][0]["book"]["marks"][0]["saved"])
        other = self.page()
        self.enter(other)
        other.click("#settings-btn")
        other.on("dialog",lambda d:d.accept())
        other.set_input_files("#import-json-input",backup)
        expect(other.locator("#modal-feedback")).to_contain_text("Restored")
        self.assertEqual(self.read(other),data["entries"])
        other.click("#close-settings-btn")
        other.click("#paper-portal-launch")
        other.click(".book")
        expect(other.locator(".pencil path").first).to_be_attached()
        other.click("[data-plus]")
        expect(other.locator("[data-zoom]")).not_to_have_text("100%")
        other.click("[data-night]")
        expect(other.locator("[data-night]")).to_have_attribute("aria-pressed","true")
        other.click("[data-passages]")
        expect(other.locator("[data-items]")).to_contain_text("A line about the sea")

    def test_invalid_pdf_and_bad_backup_keep_entries(self):
        p = self.page(390,844)
        self.enter(p)
        self.type_entry(p,"Original","Keep me")
        p.click("#mobile-menu-btn")
        p.click("#paper-portal-launch")
        expect(p.locator("[data-import]")).to_be_enabled()
        p.locator("input[data-file]").set_input_files({"name":"bad.pdf","mimeType":"application/pdf","buffer":b"Bad"})
        expect(p.locator("[data-index-status]")).to_contain_text("not a valid PDF")
        p.click("#mobile-list-btn")
        p.click("#mobile-menu-btn")
        p.click("#settings-btn")
        p.set_input_files("#import-json-input",{"name":"bad.json","mimeType":"application/json","buffer":b"[{}]"})
        expect(p.locator("#modal-feedback")).to_contain_text("Restore not completed")
        self.assertEqual(self.read(p)[0]["content"],"Keep me")

    def test_punctuation_and_calculator(self):
        p = self.page()
        self.enter(p)
        p.focus("#editor-body")
        p.keyboard.type("Really??")
        expect(p.locator("#ghost-ink")).to_be_hidden()
        p.keyboard.type(" ??")
        expect(p.locator("#ghost-ink")).to_be_visible()
        p.fill("#ghost-ink input","12+7")
        p.press("#ghost-ink input","Enter")
        expect(p.locator(".gi-answer")).to_contain_text("19")
        p.click("#ghost-ink [data-keep]")
        self.assertIn("19",p.input_value("#editor-body"))
        self.assertTrue(p.input_value("#editor-body").startswith("Really??"))
