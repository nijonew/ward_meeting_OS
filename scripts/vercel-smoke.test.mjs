import assert from "node:assert/strict";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import test from "node:test";

const output = new URL("../.vercel/output/", import.meta.url);
const readJson = async (path, base = output) => JSON.parse(await readFile(new URL(path, base), "utf8"));

test("Vercel output serves the Start app and includes its assets and schedule", async (t) => {
  const config = await readJson("config.json");
  const checkedInConfig = await readJson("../vercel.json", import.meta.url);
  assert.equal(config.version, 3);
  assert.deepEqual(config.crons, checkedInConfig.crons);

  const destination = config.routes.find(({ src, dest }) => src === "/(.*)" && dest)?.dest;
  assert.match(destination, /^\/[\w-]+$/);
  const serverPackage = new URL(`functions${destination}.func/`, output);
  const functionConfig = await readJson(".vc-config.json", serverPackage);
  assert.equal(functionConfig.runtime, "nodejs24.x");

  const user = { id: "35b53f92-6bd2-4c81-8107-6afaed7feba0", email: "member@example.test", aud: "authenticated" };
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const token = `${encode({ alg: "HS256" })}.${encode({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })}.Zml4dHVyZQ`;
  const backend = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    response.setHeader("Content-Type", "application/json");
    if (pathname === "/rest/v1/ward_settings") {
      response.end(JSON.stringify([{ ward_name: "Vercel Fixture" }]));
    } else if (["/rest/v1/announcements", "/rest/v1/meetings", "/rest/v1/meeting_type_members"].includes(pathname)) {
      response.end("[]");
    } else if (pathname === "/rest/v1/profiles" && request.headers.authorization === `Bearer ${token}`) {
      response.end(JSON.stringify([{ display_name: "Verified Member", email: user.email }]));
    } else if (pathname === "/rest/v1/people" && request.headers.authorization === `Bearer ${token}`) {
      response.end(JSON.stringify([{
        id: user.id, name: "Verified Member", callings: [{ active: true, calling_features: [{ feature_key: "ward_council_viewing" }] }],
      }]));
    } else if (pathname === "/auth/v1/verify" && request.method === "POST") {
      response.end(JSON.stringify({ access_token: token, refresh_token: "fixture", expires_in: 3600, user }));
    } else if (pathname === "/auth/v1/user" && request.headers.authorization === `Bearer ${token}`) {
      response.end(JSON.stringify(user));
    } else {
      response.writeHead(404).end("{}");
    }
  });
  await new Promise((resolve, reject) => {
    backend.once("error", reject);
    backend.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => backend.close());
  const environment = {
    SUPABASE_URL: `http://127.0.0.1:${backend.address().port}`,
    SUPABASE_ANON_KEY: "fixture-key",
    CRON_SECRET: "fixture-cron-secret",
  };
  for (const [name, value] of Object.entries(environment)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }

  const { default: app } = await import(new URL(functionConfig.handler, serverPackage));
  const origin = "https://ward-os.example.test";
  const response = await app.fetch(new Request(`${origin}/announcements/public`));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  const html = await response.text();
  assert.match(html, /<title>Announcements<\/title>/);
  assert.match(html, />Vercel Fixture Ward<\/a>/);
  const season = html.match(/data-season="(default|christmas|easter)"/)?.[1];
  assert.ok(season);
  for (const icon of ["icon", "apple-touch-icon"]) {
    const path = `/icons/${icon}-${season}.png`;
    assert.ok(html.includes(`href="${path}"`), path);
    assert.ok((await stat(new URL(`static${path}`, output))).isFile(), path);
  }
  const assets = [...new Set(Array.from(html.matchAll(/(?:href|src)="(\/assets\/[^"]+)"/g), ([, asset]) => asset))];
  assert.ok(assets.some((asset) => asset.endsWith(".css")));
  assert.ok(assets.some((asset) => asset.endsWith(".js")));
  for (const asset of assets) assert.ok((await stat(new URL(`static${asset}`, output))).isFile(), asset);

  // `vercel.json`'s own `crons` is deliberately empty (dropped to
  // unblock deployment -- see that commit's own message) -- the real
  // sweep endpoint still exists and is still auth-gated, it's just no
  // longer triggered on Vercel's own schedule, so this checks the
  // route directly instead of deriving its path from `config.crons`.
  const cron = await app.fetch(new Request(`${origin}/api/cron/sweep-announcements`));
  assert.equal(cron.status, 401);

  const dashboard = await app.fetch(new Request(`${origin}/meetings/35b53f92-6bd2-4c81-8107-6afaed7feba0/planning`));
  const login = new URL(dashboard.headers.get("Location"), origin);
  assert.equal(login.pathname, "/login");
  assert.equal(login.searchParams.get("next"), "/meetings/35b53f92-6bd2-4c81-8107-6afaed7feba0/planning");

  const confirmation = await app.fetch(new Request(`${origin}/auth/confirm?token_hash=fixture&type=recovery`));
  assert.equal(confirmation.status, 303);
  assert.equal(confirmation.headers.get("Location"), `${origin}/auth/update-password`);
  assert.equal(confirmation.headers.get("Cache-Control"), "private, no-store");
  assert.equal(confirmation.headers.get("Referrer-Policy"), "no-referrer");
  const [sessionCookie] = confirmation.headers.getSetCookie();
  assert.match(sessionCookie, /^sb-.*-auth-token=/);
  const attributes = sessionCookie.split("; ").slice(1);
  assert.ok(attributes.includes("Secure"));
  assert.ok(attributes.includes("HttpOnly"));
  assert.ok(attributes.includes("SameSite=Lax"));

  const passwordUrl = confirmation.headers.get("Location");
  const rejected = await app.fetch(new Request(passwordUrl));
  assert.equal(new URL(rejected.headers.get("Location"), origin).searchParams.get("error"), "invalid_link");
  const passwordForm = await app.fetch(new Request(passwordUrl, { headers: { Cookie: sessionCookie.split(";", 1)[0] } }));
  assert.equal(passwordForm.status, 200);
  assert.equal(passwordForm.headers.get("Cache-Control"), "private, no-store");
  const passwordHtml = await passwordForm.text();
  assert.match(passwordHtml, /<title>Set a new password<\/title>/);
  assert.match(passwordHtml, />Save password<\/button>/);

  const home = () => app.fetch(new Request(origin));
  const [memberHome, publicHome] = await Promise.all([
    app.fetch(new Request(origin, { headers: { Cookie: sessionCookie.split(";", 1)[0] } })),
    home(),
  ]);
  assert.equal(memberHome.status, 200);
  assert.equal(memberHome.headers.get("Cache-Control"), "private, no-store");
  assert.match(await memberHome.text(), /href="\/submit\/agenda-item"/);
  for (const publicResponse of [publicHome, await home()]) {
    assert.equal(publicResponse.status, 200);
    assert.doesNotMatch(await publicResponse.text(), /href="\/submit\/agenda-item"|ward_council_viewing|member@example\.test/);
  }
});
