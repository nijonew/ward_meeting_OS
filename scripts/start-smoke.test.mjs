import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import test from "node:test";

const announcement = {
  id: "fixture-announcement",
  title: "Fixture announcement",
  body: "A public notice for this test.",
  start_date: null,
  start_time: null,
  end_date: null,
  end_time: null,
  recurrence: null,
};

test("Start renders public announcements through a read-only anonymous request", async () => {
  const requests = [];
  const upstream = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    requests.push({ method: req.method, url });
    res.setHeader("Content-Type", "application/json");
    if (url.pathname === "/rest/v1/ward_settings") {
      res.end(JSON.stringify([{ ward_name: "Fixture" }]));
      return;
    }
    if (url.pathname === "/rest/v1/announcements") {
      res.end(JSON.stringify([
        announcement,
        { ...announcement, id: "expired", title: "Expired notice", start_date: "2000-01-01" },
        { ...announcement, id: "ongoing", title: "Ongoing notice", start_date: "2000-01-01", recurrence: "weekly" },
      ]));
      return;
    }
    res.writeHead(404).end("{}");
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");

  const previousUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const previousKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = `http://127.0.0.1:${upstream.address().port}`;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "fixture-key";

  try {
    const { default: app } = await import("../dist/server/server.mjs");
    const response = await app.fetch(new Request("http://localhost/announcements/public"));
    const html = await response.text();

    assert.equal(response.status, 200);
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    assert.match(html, /Fixture Ward/);
    assert.match(html, /Fixture announcement/);
    assert.match(html, /Ongoing notice/);
    assert.doesNotMatch(html, /Expired notice/);
    assert.deepEqual(requests.map(({ method, url }) => [method, url.pathname]).sort(), [
      ["GET", "/rest/v1/announcements"],
      ["GET", "/rest/v1/ward_settings"],
    ]);
    const request = requests.find(({ url }) => url.pathname === "/rest/v1/announcements");
    assert.equal(request.url.searchParams.get("status"), "eq.published");
    assert.doesNotMatch(request.url.searchParams.get("select"), /submitted_by/);

    const login = await app.fetch(new Request("http://localhost/login"));
    assert.equal(login.status, 200);
    assert.match(await login.text(), /autocomplete="current-password"/i);

    const missing = await app.fetch(new Request("http://localhost/unknown-page"));
    assert.equal(missing.status, 404);
  } finally {
    if (previousUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = previousUrl;
    if (previousKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = previousKey;
    await new Promise((resolve, reject) => upstream.close((error) => error ? reject(error) : resolve()));
  }
});
