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

test("Start serves public announcements and account routes", async () => {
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
    if (url.pathname === "/auth/v1/verify" && req.method === "POST") {
      const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
      const user = { id: "9ac06f74-5280-42a8-8fdb-aac325bbbc19", aud: "authenticated" };
      const token = `${encode({ alg: "HS256" })}.${encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.Zml4dHVyZQ`;
      res.end(JSON.stringify({ access_token: token, refresh_token: "fixture", expires_in: 3600, user }));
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

    for (const [path, action] of [
      ["/auth/request-access", "Confirm password"],
      ["/auth/reset-password", "Send reset link"],
    ]) {
      const form = await app.fetch(new Request(`http://localhost${path}`));
      assert.equal(form.status, 200);
      assert.ok((await form.text()).includes(action));
    }

    for (const path of ["/auth/callback", "/auth/confirm?token_hash=fixture&type=invalid", "/auth/update-password"]) {
      const invalid = await app.fetch(new Request(`http://localhost${path}`));
      assert.ok(invalid.status >= 300 && invalid.status < 400);
      assert.equal(new URL(invalid.headers.get("Location"), "http://localhost").pathname, "/login");
      assert.equal(new URL(invalid.headers.get("Location"), "http://localhost").searchParams.get("error"), "invalid_link");
    }

    const confirmed = await app.fetch(new Request(
      "http://localhost/auth/confirm?token_hash=fixture&type=recovery",
    ));
    assert.equal(confirmed.status, 303);
    assert.equal(new URL(confirmed.headers.get("Location")).pathname, "/auth/update-password");
    assert.ok(confirmed.headers.getSetCookie().some((cookie) => /HttpOnly/i.test(cookie)));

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
