import json
import subprocess
from pathlib import Path
import test_journal as local


class SyncTests(local.StorageTests):
    # Reuse the Phase 4A browser harness, without collecting its tests twice.
    def setUp(self):
        self.worker = subprocess.Popen(['node', '--disable-warning=ExperimentalWarning',
                                        str(Path(__file__).with_name('worker.mjs'))],
                                       stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
        self.addCleanup(self.close_worker)
        self.network = True
        self.unavailable = False
        self.lost = False
        self.calls = []
        super().setUp()
        self.page.set_default_timeout(7000)
        self.page.emulate_media(reduced_motion='reduce')

    def close_worker(self):
        self.worker.stdin.close()
        self.worker.wait(timeout=3)
        self.worker.stdout.close()

    def api(self, path='', method='GET', body=None, headers=None):
        headers = headers or {'X-Flwr-Account': self.user, 'Content-Type': 'application/json'}
        self.worker.stdin.write(json.dumps(dict(path=path, method=method, body=body,
                                                headers=headers, user=self.user)) + '\n')
        self.worker.stdin.flush()
        return json.loads(self.worker.stdout.readline())

    def route(self, route):
        request = route.request
        if not self.network and ('/api/' in request.url or '/auth/' in request.url):
            return route.abort()
        if not request.url.startswith(local.URL + 'api/entries'):
            return super().route(route)
        path = request.url.split('api/entries')[1]
        self.calls.append((request.method, path))
        if self.unavailable:
            return route.fulfill(status=503, json={'error':'unavailable'})
        result = self.api(path, request.method, request.post_data, request.headers)
        if self.lost and request.method != 'GET':
            self.lost = False
            return route.abort()
        route.fulfill(**result)

    def wait(self, text='Synced'):
        self.page.wait_for_function("x=>document.querySelector('#save-status-text').textContent===x", arg=text)

    def start(self):
        self.account()
        self.wait()
        self.assertEqual(len(self.api()['json']['entries']), 1)

    def edit(self, text, page=None):
        (page or self.page).evaluate("""text=>{
          const body=document.querySelector('#editor-body');
          body.value=text;body.dispatchEvent(new Event('input'));
        }""", text)

    def reconnect(self):
        self.network = True
        self.page.evaluate("window.dispatchEvent(new Event('online'))")
        self.wait()

    def remote(self, method='PATCH'):
        return self.api('/same', method, json.dumps({'content':'other'}) if method=='PATCH' else None,
                        {'If-Match':'"1"', 'Content-Type':'application/json', 'X-Flwr-Account':'alpha'})

    def test_offline_coalescing_restart_and_star(self):
        self.start()
        self.network = False
        self.page.evaluate("window.dispatchEvent(new Event('focus'))")
        self.page.wait_for_function('!document.body.inert')
        for text in ['one', 'two', 'final']:
            self.edit(text)
        self.click('#star-toggle-btn')
        self.wait('Offline — saved locally')
        self.assertEqual(json.loads(self.read(local.A))[0]['content'], 'final')
        self.network = True
        self.page.reload()
        self.wait()
        entry = self.api('/same')['json']['entry']
        self.assertTrue(entry['starred'])
        self.assertEqual(entry['content'], 'final')
        self.assertEqual(self.calls.count(('PATCH','/same')), 1)

    def test_restart_with_only_persistent_browser_storage(self):
        self.start()
        self.network = False
        self.edit('survives restart')
        self.wait('Offline — saved locally')
        persisted = self.page.context.storage_state()
        self.page.close()
        fresh = self.browser.new_context(storage_state=persisted, service_workers='block')
        self.addCleanup(fresh.close)
        self.page = fresh.new_page()
        self.page.set_default_timeout(7000)
        self.page.add_init_script('window.tailwind={}')
        self.page.route('**/*', self.route)
        self.network = True
        self.account()
        self.wait()
        self.assertEqual(self.api('/same')['json']['entry']['content'], 'survives restart')

    def test_conflict_and_reconnect(self):
        self.start()
        self.network = False
        self.edit('mine')
        self.wait('Offline — saved locally')
        self.assertEqual(self.remote()['status'], 200)
        self.reconnect()
        rows = self.api()['json']['entries']
        self.assertEqual({r['content'] for r in rows}, {'mine','other'})
        self.assertTrue(any('Recovered copy' in r['title'] for r in rows))

    def test_delete_and_lost_ack(self):
        self.start()
        self.lost = True
        self.click('#delete-entry-btn')
        self.wait('Offline — saved locally')
        self.reconnect()
        self.assertEqual(self.api()['json']['entries'], [])
        self.assertEqual(self.calls.count(('DELETE','/same')), 1)
        self.assertEqual(self.read(local.A), '[]')

    def test_remote_delete_during_edit(self):
        self.start()
        self.assertEqual(self.remote('DELETE')['status'], 200)
        self.edit('keep')
        self.wait()
        rows = self.api()['json']['entries']
        self.assertEqual(len(rows), 1)
        self.assertNotEqual(rows[0]['id'], 'same')
        self.assertEqual(rows[0]['content'], 'keep')

    def test_expired_and_changed_session(self):
        self.start()
        self.user = None
        with self.page.expect_navigation():
            self.edit('queued')
        self.user = 'beta'
        self.account()
        self.wait()
        self.assertEqual(self.api()['json']['entries'], [])
        self.user = 'alpha'
        self.account()
        self.wait()
        self.assertEqual(self.api('/same')['json']['entry']['content'], 'queued')

    def test_pagination_and_duplicate_id(self):
        for n in range(22):
            body = dict(id=str(n) if n else 'same', title='cloud', dateISO='2026-01-01', position=n)
            self.assertEqual(self.api('', 'POST', json.dumps(body))['status'], 201)
        self.account()
        self.wait()
        self.assertIn(('GET','?offset=20'), self.calls)
        self.assertEqual(len(json.loads(self.read(local.A))), 23)
        self.assertEqual(self.api('/same')['json']['entry']['title'], 'cloud')

    def test_two_tabs_offline(self):
        self.start()
        other = self.page.context.new_page()
        other.add_init_script('window.tailwind={}')
        other.route('**/*', self.route)
        other.goto(local.URL+'?auth=ok')
        other.wait_for_function("document.querySelector('#save-status-text').textContent==='Synced'")
        self.network = False
        self.edit('first')
        self.edit('second', other)
        self.wait('Offline — saved locally')
        self.reconnect()
        self.assertEqual({r['content'] for r in self.api()['json']['entries']}, {'first','second'})


    def test_server_error_retries_without_false_ack(self):
        self.start()
        self.unavailable = True
        self.edit('retry')
        self.wait('Sync failed')
        self.assertEqual(self.api('/same')['json']['entry']['content'], 'private')
        self.unavailable = False
        self.wait()
        self.assertEqual(self.api('/same')['json']['entry']['content'], 'retry')

    def test_interrupted_create_is_idempotent(self):
        self.lost = True
        self.account()
        self.wait('Offline — saved locally')
        self.page.reload()
        self.wait()
        self.assertEqual(len(self.api()['json']['entries']), 1)
        self.assertEqual(self.calls.count(('POST', '')), 1)

    def test_guest_and_local_annotations_never_sent(self):
        self.page.goto(local.URL)
        self.click('#fx-guest')
        self.edit('guest only')
        self.page.wait_for_timeout(750)
        self.assertEqual(self.calls, [])
        self.page.evaluate("""key=>{
          const rows=JSON.parse(localStorage[key]);
          rows[0].marks=[{text:'local annotation'}];
          rows[0].pinned=true;
          localStorage[key]=JSON.stringify(rows);
        }""", local.A)
        self.account()
        self.wait()
        remote = self.api('/same')['json']['entry']
        self.assertTrue(remote['pinned'])
        self.assertNotIn('marks', remote)
        self.assertEqual(remote['content'], 'private')
        self.assertEqual(json.loads(self.read(local.A))[0]['marks'][0]['text'], 'local annotation')

    def test_changed_account_cannot_drain_old_queue(self):
        self.start()
        self.user = 'beta'
        with self.page.expect_navigation():
            self.edit('alpha only')
        self.assertEqual(self.api()['json']['entries'], [])
        self.assertEqual(json.loads(self.read(local.A))[0]['content'], 'alpha only')
        self.assertNotIn(('PATCH', '/same'), self.calls)


def load_tests(loader, tests, pattern):
    return loader.suiteClass(SyncTests(name) for name in SyncTests.__dict__ if name.startswith('test_'))
