import assert from "node:assert/strict";
import { test } from "node:test";
import { unstable_startWorker } from "wrangler";

test("authenticates, parses the BCV rates and caches only successful responses", async (t) => {
  const headers = { "x-device-id": "test-device", "x-api-key": "test-key" };
  let originRequests = 0;
  const worker = await unstable_startWorker({
    config: "wrangler.toml",
    envFiles: [],
    bindings: {
      ALLOWED_DEVICES: { type: "secret_text", value: '{"test-device":"test-key"}' },
      RATE_LIMITER: { type: "ratelimit", namespace_id: "672001", simple: { limit: 3, period: 60 } },
    },
    dev: {
      persist: false,
      watch: false,
      inspector: false,
      outboundService(request) {
        assert.equal(request.url, "https://www.bcv.org.ve/");
        originRequests += 1;
        if (originRequests === 1) return new Response(null, { status: 503 });
        return new Response(`
          <div id="dolar"><div>USD</div><div><strong>1.234,5678</strong></div></div>
          <div id="euro"><div>EUR</div><div><strong>456,7890</strong></div></div>
          <span class="date-display-single" content="2026-01-28T23:00:00-04:00"></span>
        `, { headers: { "content-type": "text/html" } });
      },
    },
  });
  t.after(() => worker.dispose());
  const url = await worker.url;
  const request = (path, options) => worker.fetch(new URL(path, url), options);

  const denied = await request("/rate");
  assert.equal(denied.status, 401);
  assert.equal(originRequests, 0);

  const unavailable = await request("/rate", { headers });
  assert.equal(unavailable.status, 502);

  const fresh = await request("/rate", { headers });
  assert.equal(fresh.status, 200);
  assert.equal(fresh.headers.get("x-cache"), "MISS");
  assert.equal(fresh.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await fresh.json(), {
    current: { usd: 1234.5678, eur: 456.789, date: "2026-01-28", valueDate: "2026-01-28" },
  });

  const cached = await request("/", { headers });
  assert.equal(cached.headers.get("x-cache"), "HIT");
  assert.equal(originRequests, 2);
  assert.equal((await request("/rate", { headers })).status, 429);
  assert.equal((await request("/rate")).status, 401);
  assert.equal((await request("/__bcv_rate_cache")).status, 404);
});
