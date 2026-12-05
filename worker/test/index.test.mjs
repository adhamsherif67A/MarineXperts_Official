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

test("upload validation enforces the image size limit before reserving storage", async (t) => {
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  let storageReservations = 0;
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
    {
      ...env,
      MEDIA_BUCKET: {},
      DB: {
        prepare() {
          return {
            bind() {
              return {
                run: async () => { storageReservations += 1; return { meta: { changes: 1 } }; },
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 413);
  assert.equal(storageReservations, 0);
});

test("an authorized MOV reservation creates an R2 upload route and reserves storage", async (t) => {
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  const inserted = [];
  let storageReserved = false;
  const database = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            first: async () => ({ next_order: 0 }),
            run: async () => {
              if (sql.includes("board_storage_usage")) storageReserved = true;
              inserted.push({ sql, values });
              return { meta: { changes: 1 } };
            },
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
      MEDIA_BUCKET: {},
      PUBLIC_SITE_ORIGIN: "https://marine.example.test",
      DB: database,
    },
  );
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.mediaType, "video");
  assert.match(body.uploadUrl, /^https:\/\/board\.example\.workers\.dev\/api\/board\/upload\//);
  assert.equal(storageReserved, true);
  assert.equal(inserted.find(entry => entry.sql.includes("INSERT INTO board_media")).values[5], "ocean.mov");
});

test("R2 uploads are board-authenticated and stream only the reserved number of bytes", async (t) => {
  let storedBytes = new Uint8Array();
  const statements = [];
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  const item = {
    id: "media-id",
    asset_id: "2026-12/object-key",
    mime_type: "video/quicktime",
    file_size_bytes: 4,
    upload_status: "pending",
  };
  const response = await worker.fetch(
    new Request(`https://board.example.workers.dev/api/board/upload/${item.id}`, {
      method: "PUT",
      headers: {
        "content-type": item.mime_type,
        "Cf-Access-Jwt-Assertion": signedToken(),
      },
      body: new Uint8Array([0, 1, 2, 3]),
    }),
    {
      ...env,
      MEDIA_BUCKET: {
        async put(_key, body) {
          storedBytes = new Uint8Array(await new Response(body).arrayBuffer());
        },
      },
      DB: {
        prepare(sql) {
          statements.push(sql);
          return {
            bind() {
              return {
                first: async () => item,
                run: async () => ({ meta: { changes: 1 } }),
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual([...storedBytes], [0, 1, 2, 3]);
  assert.ok(statements.some(sql => sql.includes("UPDATE board_media SET upload_status = 'ready'")));
});

test("public R2 reads are limited to published media and consume a monthly read allowance", async (t) => {
  let quotaReservations = 0;
  let objectReads = 0;
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/public/media/2026-12%2Fobject-key", {
      headers: { origin: "https://marine.example.test" },
    }),
    {
      ...env,
      PUBLIC_SITE_ORIGIN: "https://marine.example.test",
      MEDIA_BUCKET: {
        async get() {
          objectReads += 1;
          return {
            body: new Blob(["photo"]),
            httpEtag: "etag",
            writeHttpMetadata(headers) { headers.set("content-type", "image/jpeg"); },
          };
        },
      },
      DB: {
        prepare(sql) {
          return {
            bind() {
              return {
                first: async () => sql.includes("is_published = 1")
                  ? { asset_id: "2026-12/object-key", file_size_bytes: 5 }
                  : null,
                run: async () => { quotaReservations += 1; return { meta: { changes: 1 } }; },
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "image/jpeg");
  assert.equal(response.headers.get("access-control-allow-origin"), "https://marine.example.test");
  assert.equal(quotaReservations, 1);
  assert.equal(objectReads, 1);
});

test("public video delivery supports byte ranges for browser playback and seeking", async (t) => {
  let requestedRange;
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/public/media/video-key", {
      headers: { origin: "https://marine.example.test", range: "bytes=2-4" },
    }),
    {
      ...env,
      PUBLIC_SITE_ORIGIN: "https://marine.example.test",
      MEDIA_BUCKET: {
        async get(_key, options) {
          requestedRange = options.range;
          return {
            body: new Blob(["cde"]),
            httpEtag: "video-etag",
            writeHttpMetadata(headers) { headers.set("content-type", "video/mp4"); },
          };
        },
      },
      DB: {
        prepare(sql) {
          return {
            bind() {
              return {
                first: async () => sql.includes("is_published = 1")
                  ? { asset_id: "video-key", file_size_bytes: 6 }
                  : null,
                run: async () => ({ meta: { changes: 1 } }),
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 206);
  assert.deepEqual(requestedRange, { offset: 2, length: 3 });
  assert.equal(response.headers.get("content-range"), "bytes 2-4/6");
  assert.equal(response.headers.get("content-length"), "3");
  assert.equal(await response.text(), "cde");
});

test("unpublished R2 objects are never returned by the public media route", async (t) => {
  let objectReads = 0;
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/public/media/private-object"),
    {
      ...env,
      MEDIA_BUCKET: { async get() { objectReads += 1; return null; } },
      DB: {
        prepare() {
          return {
            bind() {
              return { first: async () => null };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 404);
  assert.equal(objectReads, 0);
});

test("R2 media reads stop before exceeding the project monthly quota", async (t) => {
  let objectReads = 0;
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/public/media/object-key"),
    {
      ...env,
      MEDIA_BUCKET: { async get() { objectReads += 1; return null; } },
      DB: {
        prepare() {
          return {
            bind() {
              return {
                first: async () => ({ asset_id: "object-key" }),
                run: async () => ({ meta: { changes: 0 } }),
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 429);
  assert.equal(objectReads, 0);
});

test("board deletion removes the private R2 object and frees its reserved storage", async (t) => {
  const operations = [];
  globalThis.fetch = async () => Response.json({ keys: [accessKey] });
  t.after(() => { globalThis.fetch = originalFetch; });
  const item = {
    id: "media-id",
    asset_id: "2026-12/object-key",
    file_size_bytes: 4096,
  };
  const response = await worker.fetch(
    new Request("https://board.example.workers.dev/api/board", {
      method: "POST",
      headers: { "content-type": "application/json", "Cf-Access-Jwt-Assertion": signedToken() },
      body: JSON.stringify({ action: "delete", id: item.id }),
    }),
    {
      ...env,
      MEDIA_BUCKET: {
        async delete(key) { operations.push(`r2-delete:${key}`); },
      },
      DB: {
        prepare(sql) {
          return {
            bind(...values) {
              return {
                first: async () => item,
                run: async () => {
                  operations.push(sql.includes("board_storage_usage") ? "storage-release" : "database-write");
                  return { meta: { changes: 1 } };
                },
              };
            },
          };
        },
      },
    },
  );
  assert.equal(response.status, 200);
  assert.deepEqual(operations, [
    "database-write",
    `r2-delete:${item.asset_id}`,
    "database-write",
    "storage-release",
  ]);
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
