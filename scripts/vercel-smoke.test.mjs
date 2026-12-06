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

  const backend = createServer((request, response) => {
    const { pathname } = new URL(request.url, "http://localhost");
    response.setHeader("Content-Type", "application/json");
    if (pathname === "/rest/v1/ward_settings") {
      response.end(JSON.stringify([{ ward_name: "Vercel Fixture" }]));
    } else if (pathname === "/rest/v1/announcements") {
      response.end("[]");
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

  const cron = await app.fetch(new Request(`${origin}${config.crons[0].path}`));
  assert.equal(cron.status, 401);
});
