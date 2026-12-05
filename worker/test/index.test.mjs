import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import test from "node:test";
import worker, { verifyAccessJwt } from "../index.mjs";

const originalFetch = globalThis.fetch;
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const keyId = "board-studio-test-key";
const accessKey = {
  ...publicKey.export({ format: "jwk" }),
  kid: keyId,
  alg: "RS256",
  use: "sig",
};
const env = {
  ACCESS_TEAM_DOMAIN: "team.example.cloudflareaccess.com",
  ACCESS_AUD: "admin-audience,api-audience",
  BOARD_EMAILS: "approved-board@example.test,second-board@example.test",
};

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function signedToken(claimOverrides = {}, headerOverrides = {}) {
  const now = Math.floor(Date.now() / 1000);
  const header = { alg: "RS256", typ: "JWT", kid: keyId, ...headerOverrides };
  const claims = {
    iss: `https://${env.ACCESS_TEAM_DOMAIN}`,
    aud: "admin-audience",
    email: "approved-board@example.test",
    exp: now + 300,
    nbf: now - 10,
    ...claimOverrides,
  };
  const content = `${encode(header)}.${encode(claims)}`;
  const signature = sign("RSA-SHA256", Buffer.from(content), privateKey).toString("base64url");
  return `${content}.${signature}`;
}

function requestWithToken(token) {
  return new Request("https://board.example.workers.dev/api/board", {
    method: "POST",
    headers: { "Cf-Access-Jwt-Assertion": token },
  });
}

test("valid Access JWT must match issuer, an app audience, and the board allowlist", async (t) => {
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  assert.equal(await verifyAccessJwt(requestWithToken(signedToken()), env), "approved-board@example.test");
});

test("Access JWTs outside the board allowlist are rejected", async (t) => {
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  await assert.rejects(
    verifyAccessJwt(requestWithToken(signedToken({ email: "member@example.test" })), env),
    { message: "This account is not authorized for Board Studio." },
  );
});

test("Access JWTs for another audience are rejected", async (t) => {
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  await assert.rejects(
    verifyAccessJwt(requestWithToken(signedToken({ aud: "unrelated-audience" })), env),
    { message: "Cloudflare Access assertion is expired or invalid." },
  );
});

test("the admin asset is not returned when the Access assertion is missing", async () => {
  let assetRequests = 0;
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/admin"),
    { ...env, ASSETS: { fetch: async () => { assetRequests += 1; return new Response("admin"); } } },
  );
  assert.equal(response.status, 401);
  assert.equal(assetRequests, 0);
});

test("authorized admin assets are marked private and not cacheable", async () => {
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/admin", {
      headers: { "Cf-Access-Jwt-Assertion": signedToken() },
    }),
    {
      ...env,
      ASSETS: { fetch: async () => new Response("private admin shell") },
    },
  );
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /private, no-store/);
});

test("public gallery reads require published ready records and need no board login", async () => {
  let query = "";
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/public/gallery", {
      headers: { origin: "https://marine.example.test" },
    }),
    {
      PUBLIC_SITE_ORIGIN: "https://marine.example.test",
      DB: {
        prepare(value) {
          query = value;
          return { all: async () => ({ results: [] }) };
        },
      },
    },
  );
  assert.equal(response.status, 200);
  assert.match(query, /is_published = 1 AND upload_status = 'ready'/);
  assert.equal(response.headers.get("access-control-allow-origin"), "https://marine.example.test");
  assert.deepEqual((await response.json()).items, []);
});

test("upload validation enforces format and the image size limit before creating a provider upload", async () => {
  let providerCalls = 0;
  globalThis.fetch = async () => {
    providerCalls += 1;
    return Response.json({ success: true, result: { id: "unused", uploadURL: "https://upload.example.test" } });
  };
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/board", {
      method: "POST",
      headers: { "content-type": "application/json", "Cf-Access-Jwt-Assertion": signedToken() },
      body: JSON.stringify({
        action: "upload-url",
        galleryKey: "school-ils",
        filename: "photo.heic",
        fileSize: 10 * 1024 * 1024 + 1,
      }),
    }),
    { ...env, CF_API_TOKEN: "test-token", CF_ACCOUNT_ID: "test-account" },
  );
  assert.equal(response.status, 413);
  assert.equal(providerCalls, 0);
});

test("a private MOV upload reservation uses signed Stream upload settings", async (t) => {
  let providerRequest;
  const inserted = [];
  globalThis.fetch = async (input, init) => {
    providerRequest = { url: String(input), init };
    return Response.json({ success: true, result: { uid: "stream-uid", uploadURL: "https://upload.example.test/one-time" } });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const database = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            first: async () => ({ next_order: 0 }),
            run: async () => { inserted.push({ sql, values }); },
          };
        },
      };
    },
  };
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/board", {
      method: "POST",
      headers: { "content-type": "application/json", "Cf-Access-Jwt-Assertion": signedToken() },
      body: JSON.stringify({
        action: "upload-url",
        galleryKey: "behind-the-waves",
        filename: "ocean.mov",
        fileSize: 4 * 1024 * 1024,
        caption: "Underwater view",
        altText: "",
      }),
    }),
    {
      ...env,
      CF_API_TOKEN: "test-token",
      CF_ACCOUNT_ID: "test-account",
      PUBLIC_SITE_ORIGIN: "https://marine.example.test",
      DB: database,
    },
  );
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.mediaType, "video");
  assert.match(providerRequest.url, /\/stream\/direct_upload$/);
  const uploadOptions = JSON.parse(providerRequest.init.body);
  assert.equal(uploadOptions.requireSignedURLs, true);
  assert.equal(uploadOptions.maxDurationSeconds, 1800);
  assert.deepEqual(uploadOptions.allowedOrigins, ["marine.example.test", "board.example.workers.dev"]);
  assert.equal(inserted[0].values[4], "stream-uid");
  assert.equal(inserted[0].values[5], "ocean.mov");
});

test("oversized videos reported by Stream are deleted and cannot be published", async (t) => {
  const providerCalls = [];
  let removedFromDatabase = false;
  globalThis.fetch = async (input, init) => {
    providerCalls.push({ url: String(input), method: init.method || "GET" });
    const result = init.method === "DELETE" ? {} : { size: 60 * 1024 * 1024, readyToStream: true };
    return Response.json({ success: true, result });
  };
  t.after(() => { globalThis.fetch = originalFetch; });
  const item = {
    id: "media-id",
    asset_id: "stream-uid",
    provider: "stream",
    upload_status: "processing",
  };
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/board", {
      method: "POST",
      headers: { "content-type": "application/json", "Cf-Access-Jwt-Assertion": signedToken() },
      body: JSON.stringify({ action: "complete", id: item.id }),
    }),
    {
      ...env,
      CF_API_TOKEN: "test-token",
      CF_ACCOUNT_ID: "test-account",
      DB: {
        prepare(sql) {
          return {
            bind() {
              return {
                first: async () => item,
                run: async () => { if (sql.startsWith("DELETE")) removedFromDatabase = true; },
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 413);
  assert.equal(removedFromDatabase, true);
  assert.deepEqual(providerCalls.map(call => call.method), ["GET", "DELETE"]);
});

test("an image cannot be published without alternative text", async () => {
  let updates = 0;
  const row = {
    id: "media-id",
    media_type: "image",
    upload_status: "ready",
    caption: "",
    alt_text: "",
    is_published: 0,
  };
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/board", {
      method: "POST",
      headers: { "content-type": "application/json", "Cf-Access-Jwt-Assertion": signedToken() },
      body: JSON.stringify({ action: "update", id: "media-id", isPublished: true }),
    }),
    {
      ...env,
      DB: {
        prepare(sql) {
          return {
            bind() {
              return {
                first: async () => row,
                run: async () => { updates += 1; },
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 400);
  assert.equal(updates, 0);
});
