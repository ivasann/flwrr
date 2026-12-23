import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import worker from "../src/index.js";
import { handleBilling } from "../src/billing.js";

const ORIGIN = "https://flwr-api-dev.example";
const migrationsDir = new URL("../migrations/", import.meta.url);

function createFullD1() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  for (const f of [
    "0001_initial.sql",
    "0002_auth.sql",
    "0003_journal_sync.sql",
    "0004_e2ee_sync_billing.sql",
    "0005_deletion_and_sessions.sql",
    "0006_journal_vault.sql",
    "0007_razorpay_orders.sql",
    "0008_dodo_payments.sql"
  ]) {
    sqlite.exec(fs.readFileSync(new URL(f, migrationsDir), "utf8"));
  }
  return {
    sqlite,
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() { return sqlite.prepare(sql).get(...args) ?? null; },
            async all() { return { results: sqlite.prepare(sql).all(...args) }; },
            async run() {
              const res = sqlite.prepare(sql).run(...args);
              return { success: true, meta: { changes: Number(res.changes) } };
            }
          };
        }
      };
    },
    async batch(stmts) {
      sqlite.exec("BEGIN");
      try {
        const out = [];
        for (const s of stmts) out.push(await s.run());
        sqlite.exec("COMMIT");
        return out;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    }
  };
}

const sha256Hex = async buf =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buf)), b => b.toString(16).padStart(2, "0")).join("");

test("Razorpay and Dodo migrations add independent payment tables with enforced constraints", t => {
  const db = createFullD1();
  t.after(() => db.sqlite.close());
  db.sqlite.prepare("INSERT INTO users (id, auth_subject, email) VALUES (?, ?, ?)").run("payment_owner", "google:payment_owner", "payments@example.com");

  const required = [
    "users", "oauth_attempts", "sessions", "account_deletions",
    "journal_vaults", "entitlements", "webhook_events", "razorpay_orders", "dodo_payments"
  ];
  const count = db.sqlite.prepare(
    "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table' AND name IN (" + required.map(() => "?").join(",") + ")"
  ).get(...required).n;
  assert.equal(count, 9);

  const razorColumns = db.sqlite.prepare("PRAGMA table_info('razorpay_orders')").all().map(row => row.name);
  assert.deepEqual(razorColumns, ["order_id", "user_id", "amount", "currency", "status", "payment_id", "created_at", "updated_at"]);
  const razorForeign = db.sqlite.prepare("PRAGMA foreign_key_list('razorpay_orders')").all();
  assert.equal(razorForeign.some(row => row.table === "users" && row.from === "user_id" && row.to === "id"), true);
  assert.equal(db.sqlite.prepare("PRAGMA index_list('razorpay_orders')").all().some(row => row.name === "idx_razorpay_orders_user"), true);

  db.sqlite.prepare("INSERT INTO razorpay_orders (order_id,user_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)")
    .run("rz_order_ok", "payment_owner", 29900, "INR", "created", 1, 1);
  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO razorpay_orders (order_id,user_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)"
  ).run("rz_order_bad_amount", "payment_owner", 0, "INR", "created", 1, 1), /CHECK constraint failed/);
  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO razorpay_orders (order_id,user_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)"
  ).run("rz_order_bad_currency", "payment_owner", 29900, "USD", "created", 1, 1), /CHECK constraint failed/);
  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO razorpay_orders (order_id,user_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?)"
  ).run("rz_order_bad_status", "payment_owner", 29900, "INR", "failed", 1, 1), /CHECK constraint failed/);

  const dodoColumns = db.sqlite.prepare("PRAGMA table_info('dodo_payments')").all().map(row => row.name);
  assert.deepEqual(dodoColumns, ["order_id", "user_id", "product_id", "checkout_session_id", "payment_id", "amount", "currency", "status", "created_at", "updated_at"]);
  const dodoForeign = db.sqlite.prepare("PRAGMA foreign_key_list('dodo_payments')").all();
  assert.equal(dodoForeign.some(row => row.table === "users" && row.from === "user_id" && row.to === "id"), true);
  assert.equal(db.sqlite.prepare("PRAGMA index_list('dodo_payments')").all().some(row => row.name === "idx_dodo_payments_user"), true);
  assert.equal(db.sqlite.prepare("PRAGMA index_list('dodo_payments')").all().some(row => row.name === "idx_dodo_payments_product"), true);

  db.sqlite.prepare("INSERT INTO dodo_payments (order_id,user_id,product_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)")
    .run("dodo_order_ok", "payment_owner", "product_lifetime", 1200, "USD", "created", 1, 1);
  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO dodo_payments (order_id,user_id,product_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)"
  ).run("dodo_order_bad_amount", "payment_owner", "product_lifetime", 0, "USD", "created", 1, 1), /CHECK constraint failed/);
  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO dodo_payments (order_id,user_id,product_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)"
  ).run("dodo_order_bad_currency", "payment_owner", "product_lifetime", 1200, "usd", "created", 1, 1), /CHECK constraint failed/);
  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO dodo_payments (order_id,user_id,product_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)"
  ).run("dodo_order_bad_status", "payment_owner", "product_lifetime", 1200, "USD", "pending", 1, 1), /CHECK constraint failed/);
  assert.throws(() => db.sqlite.prepare(
    "INSERT INTO dodo_payments (order_id,user_id,product_id,amount,currency,status,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)"
  ).run("dodo_order_missing_user", "missing_user", "product_lifetime", 1200, "USD", "created", 1, 1), /FOREIGN KEY constraint failed/);
});

async function seedSession(db, userId, email, opts = {}) {
  const nowSec = Math.floor(Date.now() / 1000);
  db.sqlite.prepare("INSERT INTO users (id, auth_subject, email) VALUES (?, ?, ?)").run(userId, "google:" + userId, email);
  const rawToken = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
  const tokenHash = await sha256Hex(new TextEncoder().encode(rawToken));
  db.sqlite.prepare("INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    tokenHash,
    userId,
    opts.expiresAt ?? nowSec + 7 * 86400,
    opts.createdAt ?? nowSec
  );
  return { cookie: `__Host-flwr_session=${rawToken}`, tokenHash };
}

test("legacy /api/entries blocks plaintext POST/PATCH for E2EE accounts while allowing reads", async () => {
  const db = createFullD1();
  const { cookie } = await seedSession(db, "u_e2ee_guard", "guard@example.com");
  const env = { DB: db };

  // Pre-E2EE: legacy plaintext write succeeds
  const pre = await worker.fetch(new Request(ORIGIN + "/api/entries", {
    method: "POST",
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ id: "pre_1", title: "Legacy", content: "Text", dateISO: "2026-12-20" })
  }), env);
  assert.equal(pre.status, 201);

  // Enable E2EE by inserting a key bundle
  db.sqlite.prepare(
    `INSERT INTO user_key_bundles (user_id, kdf_algo, kdf_iterations, kdf_salt, wrapped_dek, wrapped_dek_iv, key_version)
     VALUES ('u_e2ee_guard', 'PBKDF2-SHA256', 600000, 'AAAAAAAAAAAAAAAAAAAAAA==', 'BBBBBBBBBBBBBBBBBBBBBB==', 'CCCCCCCCCCCCCCCC', 1)`
  ).run();

  // Plaintext POST and PATCH must be rejected with 409 e2ee_enabled_use_sync
  const postBlocked = await worker.fetch(new Request(ORIGIN + "/api/entries", {
    method: "POST",
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json" },
    body: JSON.stringify({ id: "plain_2", title: "No", content: "Secret", dateISO: "2026-12-20" })
  }), env);
  assert.equal(postBlocked.status, 409);
  assert.equal((await postBlocked.json()).error, "e2ee_enabled_use_sync");

  const patchBlocked = await worker.fetch(new Request(ORIGIN + "/api/entries/pre_1", {
    method: "PATCH",
    headers: { Cookie: cookie, Origin: ORIGIN, "Content-Type": "application/json", "If-Match": '"1"' },
    body: JSON.stringify({ title: "Updated plaintext" })
  }), env);
  assert.equal(patchBlocked.status, 409);

  // Existing entry remains readable for safe migration/export
  const getOk = await worker.fetch(new Request(ORIGIN + "/api/entries/pre_1", {
    headers: { Cookie: cookie }
  }), env);
  assert.equal(getOk.status, 200);
});

test("resumable account deletion survives interrupted R2 cleanup and finishes cleanly on retry", async () => {
  const db = createFullD1();
  const { cookie } = await seedSession(db, "u_del_resume", "del@example.com");
  const r2Map = new Map([
    ["u_del_resume/blobs/b1", new Uint8Array([1])],
    ["u_del_resume/blobs/b2", new Uint8Array([2])]
  ]);
  db.sqlite.prepare("INSERT INTO encrypted_blobs (id, user_id, r2_key, size_bytes, sha256, iv) VALUES ('b1', 'u_del_resume', 'u_del_resume/blobs/b1', 1, ?, 'AAAAAAAAAAAAAAAA')").run("0".repeat(64));
  db.sqlite.prepare("INSERT INTO encrypted_blobs (id, user_id, r2_key, size_bytes, sha256, iv) VALUES ('b2', 'u_del_resume', 'u_del_resume/blobs/b2', 1, ?, 'AAAAAAAAAAAAAAAA')").run("1".repeat(64));

  let failOnce = true;
  const mockR2 = {
    async delete(key) {
      if (key.endsWith("b2") && failOnce) {
        failOnce = false;
        throw new Error("Simulated R2 outage");
      }
      r2Map.delete(key);
    }
  };
  const env = { DB: db, BLOBS: mockR2 };

  // First attempt fails on second blob and returns resumable 503
  const r1 = await worker.fetch(new Request(ORIGIN + "/api/account", {
    method: "DELETE",
    headers: { Cookie: cookie, Origin: ORIGIN, "X-Flwr-Confirm-Delete": "DELETE-MY-ACCOUNT" }
  }), env);
  assert.equal(r1.status, 503);
  const j1 = await r1.json();
  assert.equal(j1.resumable, true);
  assert.equal(j1.remainingBlobs, 1);

  // Legacy entries blocked with 423 while deletion is in progress
  const blocked = await worker.fetch(new Request(ORIGIN + "/api/entries", {
    headers: { Cookie: cookie }
  }), env);
  assert.equal(blocked.status, 423);

  // Retry completes cleanly
  const r2 = await worker.fetch(new Request(ORIGIN + "/api/account", {
    method: "DELETE",
    headers: { Cookie: cookie, Origin: ORIGIN, "X-Flwr-Confirm-Delete": "DELETE-MY-ACCOUNT" }
  }), env);
  assert.equal(r2.status, 200);
  assert.equal((await r2.json()).status, "completed");
  assert.equal(r2Map.size, 0);
  assert.equal(db.sqlite.prepare("SELECT id FROM users WHERE id = 'u_del_resume'").get(), undefined);
  assert.equal(db.sqlite.prepare("SELECT status FROM account_deletions WHERE user_id = 'u_del_resume'").get().status, "completed");
});

test("sliding session renewal extends expiring session and enforces 30-day absolute lifetime", async () => {
  const db = createFullD1();
  const nowSec = Math.floor(Date.now() / 1000);
  const env = {
    DB: db,
    GOOGLE_CLIENT_ID: "cid",
    GOOGLE_CLIENT_SECRET: "csec",
    GOOGLE_REDIRECT_URI: ORIGIN + "/auth/google/callback"
  };

  // Session with 1 day left, created 5 days ago -> should renew and send Set-Cookie
  const near = await seedSession(db, "u_renew", "renew@example.com", {
    expiresAt: nowSec + 86400,
    createdAt: nowSec - 5 * 86400
  });
  const rRenew = await worker.fetch(new Request(ORIGIN + "/auth/me", {
    headers: { Cookie: near.cookie }
  }), env);
  assert.equal(rRenew.status, 200);
  assert.match(rRenew.headers.get("Set-Cookie") || "", /__Host-flwr_session=/);
  const renewedRow = db.sqlite.prepare("SELECT expires_at FROM sessions WHERE token_hash = ?").get(near.tokenHash);
  assert.ok(renewedRow.expires_at > nowSec + 5 * 86400);

  // Session older than 30 days absolute max -> rejected 401 and deleted even with future expires_at
  const old = await seedSession(db, "u_abs_old", "old@example.com", {
    expiresAt: nowSec + 86400,
    createdAt: nowSec - 31 * 86400
  });
  const rOld = await worker.fetch(new Request(ORIGIN + "/auth/me", {
    headers: { Cookie: old.cookie }
  }), env);
  assert.equal(rOld.status, 401);
  assert.equal(db.sqlite.prepare("SELECT token_hash FROM sessions WHERE token_hash = ?").get(old.tokenHash), undefined);
});

test("Dodo checkout ignores client-supplied user IDs and legacy Polar webhook rejects mismatched identifiers", async () => {
  const db = createFullD1();
  const { cookie } = await seedSession(db, "u_buyer", "buyer@example.com");
  const secretRaw = "flwr-test-secret-bytes-32-chars!";
  const secret = "whsec_" + btoa(secretRaw);
  let sentBody = null;
  const env = {
    DB: db,
    DODO_PAYMENTS_API_KEY: "dodo_test_mock",
    DODO_PRODUCT_ID: "prod_flwr",
    DODO_PAYMENTS_WEBHOOK_KEY: secret,
    DODO_PAYMENTS_ENABLED: "true",
    POLAR_PRODUCT_ID: "prod_flwr",
    POLAR_BENEFIT_ID: "ben_flwr",
    POLAR_ORGANIZATION_ID: "org_flwr",
    POLAR_WEBHOOK_SECRET: secret
  };

  // Checkout metadata must come from the authenticated user, NOT attacker_id.
  const rCheckout = await handleBilling(
    new Request(ORIGIN + "/api/billing/checkout", {
      method: "POST",
      headers: { Cookie: cookie, Origin: ORIGIN, "X-Flwr-Account": "u_buyer", "Content-Type": "application/json" },
      body: JSON.stringify({ userId: "attacker_id", external_customer_id: "attacker_id" })
    }),
    env,
    async (url, opts) => {
      sentBody = JSON.parse(opts.body);
      assert.equal(url, "https://test.dodopayments.com/checkouts");
      return Response.json({
        session_id: "cks_test_flwr",
        checkout_url: "https://test.checkout.dodopayments.com/session/cks_test_flwr"
      });
    }
  );
  assert.equal(rCheckout.status, 200);
  assert.equal(sentBody.metadata.flwr_user_id, "u_buyer");
  assert.equal(sentBody.metadata.flwr_product_id, "prod_flwr");
  assert.equal(sentBody.metadata.flwr_order_id.length > 0, true);
  assert.deepEqual(sentBody.product_cart, [{ product_id: "prod_flwr", quantity: 1 }]);

  // Webhook with conflicting external_id vs metadata.flwr_user_id must fail closed
  const ts = String(Math.floor(Date.now() / 1000));
  const body = JSON.stringify({
    type: "order.paid",
    data: {
      id: "ord_mismatch",
      organization_id: "org_flwr",
      product_id: "prod_flwr",
      customer: { external_id: "u_buyer" },
      metadata: { flwr_user_id: "other_user" }
    }
  });
  const keyBytes = Uint8Array.from(atob(secret.slice(6)), c => c.charCodeAt(0));
  const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = "v1," + btoa(String.fromCharCode(...new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`evt_mm.${ts}.${body}`))
  )));
  const rWh = await handleBilling(new Request(ORIGIN + "/api/billing/webhooks/polar", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": "evt_mm",
      "webhook-timestamp": ts,
      "webhook-signature": sig
    },
    body
  }), env);
  assert.equal(rWh.status, 200);
  assert.equal((await rWh.json()).reason, "account_id_mismatch");
  assert.equal(db.sqlite.prepare("SELECT id FROM entitlements WHERE user_id = 'u_buyer'").get(), undefined);
});

test('Cloud client encryption, wrong passphrase, account isolation and racing updates',async()=>{
 const DB=createFullD1();
 DB.sqlite.exec(fs.readFileSync(new URL("0006_journal_vault.sql",migrationsDir),"utf8"));
 const {cookie}=await seedSession(DB,"user-one","one@example.com");
 const env={DB,GOOGLE_CLIENT_ID:'x',GOOGLE_CLIENT_SECRET:'y',GOOGLE_REDIRECT_URI:ORIGIN+'/auth/google/callback'};
 const call=(path,opts={})=>worker.fetch(new Request(ORIGIN+path,{...opts,headers:{Origin:ORIGIN,Cookie:cookie,...opts.headers}}),env);
 const scripts=['vault.js','accounts.js'].map(f=>fs.readFileSync(new URL('../../frontend/'+f,import.meta.url),'utf8')).join('\n');
 const client=Function('fetch','confirm',scripts+';return Cloud')(call,()=>true);
 await client.ready();
 assert.equal(client.user.id,'user-one');
 let rows=[{id:'one',title:'secret title',content:'private text',updatedAt:1}];
 const sync=(pass,entries)=>client.sync(pass,entries,Array.isArray,async data=>{rows=data});
 await sync('secret test pass',rows);
 const url='/api/journal-vault',headers={'X-Flwr-Account':'user-one'};
 const first=await (await call(url,{headers})).json();
 assert.equal(first.revision,1);
 assert.doesNotMatch(first.envelope,/secret title|private text|secret test pass/);
 assert.equal((await call(url,{headers:{'X-Flwr-Account':'other'}})).status,403);
 await assert.rejects(sync('incorrect passphrase',[]),/Wrong passphrase/);
 assert.deepEqual(await (await call(url,{headers})).json(),first);
 await sync('secret test pass',[]);
 assert.equal(rows[0].content,'private text');
 assert.equal((await (await call(url,{headers})).json()).revision,1,'unchanged sync must skip PUT');
 await sync('secret test pass',[{...rows[0],content:'new text',updatedAt:2}]);
 assert.equal((await (await call(url,{headers})).json()).revision,2);
 const write=body=>call(url,{method:'PUT',headers:{...headers,'If-Match':'2'},body});
 assert.equal((await write(first.envelope.slice(0,-5))).status,400);
 assert.deepEqual((await Promise.all([write(first.envelope),write(first.envelope)])).map(r=>r.status).sort(),[200,409]);
});

test("billing rejects stale or missing account binding and untrusted Dodo checkout URLs", async () => {
  const DB = createFullD1();
  const {cookie} = await seedSession(DB, "buyer", "buyer@example.com");
  const env = {
    DB, DODO_PAYMENTS_API_KEY:"dodo_test_mock", DODO_PRODUCT_ID:"product",
    DODO_PAYMENTS_WEBHOOK_KEY:"whsec_dGVzdA==", DODO_PAYMENTS_ENABLED:"true"
  };
  let calls = 0;
  const mock = async () => {
    calls++;
    return Response.json({session_id:"cks_test_1",checkout_url:"https://test.checkout.dodopayments.com/session/cks_test_1"});
  };
  const request = (path, account) => new Request(ORIGIN + "/api/billing/" + path, {
    method:path==="checkout"?"POST":"GET",
    headers:{Cookie:cookie,Origin:ORIGIN,...(account?{"X-Flwr-Account":account}:{})}
  });
  for(const path of ["checkout","entitlement"])for(const id of [null,"someone_else"]){
    assert.equal((await handleBilling(request(path,id),env,mock)).status,403);
  }
  assert.equal(calls,0);
  assert.equal((await handleBilling(request("checkout","buyer"),env,async()=> {
    calls++;
    return Response.json({session_id:"cks_test_bad",checkout_url:"https://test.checkout.dodopayments.com.example.com/"});
  })).status,502);
  assert.equal(calls,1);
  DB.sqlite.close();
});

test('two vault clients preserve offline edits, failed local apply, deletions and account boundaries',async t=>{
 const DB=createFullD1();
 t.after(()=>DB.sqlite.close());
 DB.sqlite.exec(fs.readFileSync(new URL('0006_journal_vault.sql',migrationsDir),'utf8'));
 const a=await seedSession(DB,'owner','owner@example.com');
 const b=await seedSession(DB,'other','other@example.com');
 const env={DB,GOOGLE_CLIENT_ID:'x',GOOGLE_CLIENT_SECRET:'y',GOOGLE_REDIRECT_URI:ORIGIN+'/auth/google/callback'};
 const scripts=['vault.js','accounts.js'].map(f=>fs.readFileSync(new URL('../../frontend/'+f,import.meta.url),'utf8')).join('\n');
 const call=(session,path,options={})=>worker.fetch(new Request(ORIGIN+path,{...options,headers:{Cookie:session.cookie,Origin:ORIGIN,...options.headers}}),env);
 async function device(){
   const client=Function('fetch','confirm',scripts+';return Cloud')(call.bind(null,a),()=>true);
   await client.ready();
   let key,rows=[];
   return async(local=rows,apply=data=>{rows=data})=>{
     await client.sync(key||'private test phrase',local,Array.isArray,apply,k=>{key=k});
     return structuredClone(rows);
   };
 }
 const A=await device(), B=await device();
 const [draft]=await A([{id:'1',title:'secret',content:'original',updatedAt:1}]);
 await B();
 await A([{...draft,content:'newer',updatedAt:3}]);
 await assert.rejects(B(undefined,()=>{throw Error('disk full')}),/disk full/);
 assert.equal((await B())[0].content,'newer');
 await A([{...draft,content:'left',updatedAt:4}]);
 const both=await B([{...draft,content:'right',updatedAt:5}]);
 assert.deepEqual(both.map(e=>e.content).sort(),['left','right']);
 await A([{id:'1',deleted:true,deletedAt:new Date(6).toISOString()}]);
 assert.ok((await B()).find(e=>e.id==='1').deleted);
 assert.ok((await (await device())()).find(e=>e.id==='1').deleted);
 const headers={'X-Flwr-Account':'owner'};
 assert.equal((await call(b,'/api/journal-vault',{headers})).status,403);
 assert.equal((await call(b,'/auth/logout',{headers,method:'POST'})).status,403);
 assert.equal((await call(b,'/auth/me')).status,200);
 assert.equal((await call(a,'/auth/logout',{headers,method:'POST'})).status,200);
 assert.equal((await call(a,'/api/journal-vault',{headers})).status,401);
 assert.doesNotMatch(DB.sqlite.prepare('SELECT envelope FROM journal_vaults').get().envelope,/secret|original|private test phrase/);
});

test("Production checkout enforces ₹299 India and $12 international base price", async () => {
  const DB = createFullD1();
  const {cookie} = await seedSession(DB,"buyer","buyer@example.com");
  const origin = "https://flwr.space";
  const razorpayEnv = {
    DB, RAZORPAY_PAYMENTS_ENABLED:"true", RAZORPAY_KEY_ID:"rzp_test_key",
    RAZORPAY_KEY_SECRET:"test_secret", RAZORPAY_WEBHOOK_SECRET:"test_webhook"
  };
  const indiaRequest = shown => {
    const req = new Request(origin+"/api/billing/checkout",{method:"POST",headers:{
      cookie,origin,"X-Flwr-Account":"buyer","X-Flwr-Price":shown
    }});
    req.cf = {country:"IN"};
    return req;
  };
  let sent;
  const stale = await handleBilling(indiaRequest("usd:1"),razorpayEnv,async()=>{
    throw new Error("stale quote must not reach Razorpay");
  });
  assert.equal(stale.status,409);
  const india = await handleBilling(indiaRequest("inr:29900"),razorpayEnv,async(url,opts)=>{
    assert.equal(url,"https://api.razorpay.com/v1/orders");
    sent=JSON.parse(opts.body);
    return Response.json({id:"order_test_india",amount:29900,currency:"INR",status:"created"});
  });
  assert.equal(india.status,200);
  assert.equal(sent.amount,29900);
  assert.equal(sent.currency,"INR");

  const intl = new Request(origin+"/api/billing/checkout",{method:"POST",headers:{
    cookie,origin,"X-Flwr-Account":"buyer","X-Flwr-Price":"usd:1200"
  }});
  intl.cf = {country:"US"};
  let dodoPayload;
  const dodo = await handleBilling(intl,{
    DB,DODO_PAYMENTS_API_KEY:"dodo_test_mock",DODO_PRODUCT_ID:"lifetime",
    DODO_PAYMENTS_WEBHOOK_KEY:"whsec_dGVzdA==",DODO_PAYMENTS_ENABLED:"true"
  },async(url,opts)=>{
    assert.equal(url,"https://test.dodopayments.com/checkouts");
    dodoPayload=JSON.parse(opts.body);
    return Response.json({session_id:"cks_test_intl",checkout_url:"https://test.checkout.dodopayments.com/session/cks_test_intl"});
  });
  assert.equal(dodo.status,200);
  assert.deepEqual(dodoPayload.product_cart,[{product_id:"lifetime",quantity:1}]);
  assert.equal(dodoPayload.billing_currency,undefined);
});

test("Razorpay checkout calls the Worker fetch with its global receiver", async t => {
  const DB = createFullD1();
  const {cookie} = await seedSession(DB, "buyer", "buyer@example.com");
  const origin = "https://flwr.space";
  const req = new Request(origin+"/api/billing/checkout", {method:"POST", headers:{
    cookie,origin,"X-Flwr-Account":"buyer","X-Flwr-Price":"inr:29900"
  }});
  req.cf = {country:"IN"};
  const transport = t.mock.method(globalThis,"fetch",async function(url,opts){
    if(this!==globalThis) throw new TypeError("Illegal invocation");
    assert.equal(url,"https://api.razorpay.com/v1/orders");
    assert.equal(opts.headers.Authorization,"Basic "+btoa("rzp_test_key:test_secret"));
    return Response.json({id:"order_test_global",amount:29900,currency:"INR",status:"created"});
  });
  const response = await handleBilling(req,{
    DB,RAZORPAY_PAYMENTS_ENABLED:"true",RAZORPAY_KEY_ID:"rzp_test_key",
    RAZORPAY_KEY_SECRET:"test_secret",RAZORPAY_WEBHOOK_SECRET:"test_webhook"
  });
  assert.equal(transport.mock.callCount(),1);
  assert.equal(response.status,200);
});
