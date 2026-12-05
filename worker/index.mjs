const ACCESS_HEADER = "Cf-Access-Jwt-Assertion";
const IMAGE_LIMIT = 10 * 1024 * 1024;
const VIDEO_LIMIT = 50 * 1024 * 1024;
const STORAGE_LIMIT = 1024 * 1024 * 1024;
const CLASS_A_LIMIT = 100_000;
const CLASS_B_LIMIT = 1_000_000;
const GALLERIES = new Set([
  "school-ils",
  "school-fls",
  "school-zas",
  "behind-the-waves",
]);
const FILE_TYPES = {
  ".jpg": { mediaType: "image", mimeType: "image/jpeg", provider: "r2" },
  ".jpeg": { mediaType: "image", mimeType: "image/jpeg", provider: "r2" },
  ".png": { mediaType: "image", mimeType: "image/png", provider: "r2" },
  ".heic": { mediaType: "image", mimeType: "image/heic", provider: "r2" },
  ".mp4": { mediaType: "video", mimeType: "video/mp4", provider: "r2" },
  ".mov": { mediaType: "video", mimeType: "video/quicktime", provider: "r2" },
};

let accessKeysCache;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...headers,
    },
  });
}

function base64UrlToBytes(value) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function decodeJwtPart(value) {
  return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
}

async function getAccessKeys(teamDomain) {
  const now = Date.now();
  if (accessKeysCache && accessKeysCache.teamDomain === teamDomain && accessKeysCache.expiresAt > now) {
    return accessKeysCache.keys;
  }

  const response = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!response.ok) throw new HttpError(503, "Unable to verify Cloudflare Access identity.");
  const body = await response.json();
  if (!Array.isArray(body.keys)) throw new HttpError(503, "Cloudflare Access returned invalid signing keys.");

  accessKeysCache = { teamDomain, keys: body.keys, expiresAt: now + 5 * 60 * 1000 };
  return body.keys;
}

export async function verifyAccessJwt(request, env) {
  const token = request.headers.get(ACCESS_HEADER);
  if (!token) throw new HttpError(401, "Sign in with an authorized board account.");

  const parts = token.split(".");
  if (parts.length !== 3) throw new HttpError(401, "Invalid Cloudflare Access assertion.");
  let header;
  let claims;
  try {
    header = decodeJwtPart(parts[0]);
    claims = decodeJwtPart(parts[1]);
  } catch {
    throw new HttpError(401, "Invalid Cloudflare Access assertion.");
  }
  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new HttpError(401, "Invalid Cloudflare Access assertion.");
  }

  const teamDomain = String(env.ACCESS_TEAM_DOMAIN || "").replace(/^https?:\/\//, "").replace(/\/+$/, "");
  const audiences = String(env.ACCESS_AUD || "")
    .split(/[,\s;]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
  if (!teamDomain || !audiences.length) throw new HttpError(503, "Board Studio Access is not configured.");

  const keys = await getAccessKeys(teamDomain);
  let jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) {
    accessKeysCache = undefined;
    const refreshedKeys = await getAccessKeys(teamDomain);
    jwk = refreshedKeys.find((key) => key.kid === header.kid && key.kty === "RSA");
  }
  if (!jwk) throw new HttpError(401, "Invalid Cloudflare Access signing key.");

  let valid = false;
  try {
    const publicKey = await crypto.subtle.importKey(
      "jwk",
      jwk,
      { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
      false,
      ["verify"],
    );
    valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      publicKey,
      base64UrlToBytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
  } catch {
    valid = false;
  }

  const now = Math.floor(Date.now() / 1000);
  const claimAudiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (
    !valid ||
    claims.iss !== `https://${teamDomain}` ||
    !claimAudiences.some((audience) => audiences.includes(audience)) ||
    typeof claims.exp !== "number" ||
    claims.exp <= now ||
    (typeof claims.nbf === "number" && claims.nbf > now) ||
    typeof claims.email !== "string"
  ) {
    throw new HttpError(401, "Cloudflare Access assertion is expired or invalid.");
  }

  const email = claims.email.trim().toLowerCase();
  const boardEmails = String(env.BOARD_EMAILS || "")
    .split(/[,\s;]+/)
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (!boardEmails.includes(email)) {
    throw new HttpError(403, "This account is not authorized for Board Studio.");
  }
  return email;
}

async function readJson(request) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 64 * 1024) throw new HttpError(413, "Request is too large.");
  try {
    const value = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("Expected an object");
    }
    return value;
  } catch {
    throw new HttpError(400, "Request body must be valid JSON.");
  }
}

function currentMonth() {
  return new Date().toISOString().slice(0, 7);
}

async function reserveMonthlyOperation(env, column, limit) {
  if (column !== "class_a_ops" && column !== "class_b_ops") {
    throw new Error("Unsupported R2 operation counter.");
  }
  const initialA = column === "class_a_ops" ? 1 : 0;
  const initialB = column === "class_b_ops" ? 1 : 0;
  const result = await env.DB.prepare(
    `INSERT INTO board_monthly_usage (usage_month, class_a_ops, class_b_ops)
     VALUES (?, ?, ?)
     ON CONFLICT(usage_month) DO UPDATE SET ${column} = ${column} + 1
     WHERE ${column} < ?`,
  ).bind(currentMonth(), initialA, initialB, limit).run();
  if (result.meta?.changes !== 1) {
    throw new HttpError(429, "This project reached its monthly free-tier operation cap.");
  }
}

async function reserveStorage(env, bytes) {
  const result = await env.DB.prepare(
    `INSERT INTO board_storage_usage (id, active_bytes) VALUES (1, ?)
     ON CONFLICT(id) DO UPDATE SET active_bytes = active_bytes + excluded.active_bytes
     WHERE active_bytes + excluded.active_bytes <= ?`,
  ).bind(bytes, STORAGE_LIMIT).run();
  if (result.meta?.changes !== 1) {
    throw new HttpError(413, "The project reached its 1 GB storage cap. Delete older media before uploading more.");
  }
}

async function releaseStorage(env, bytes) {
  await env.DB.prepare(
    "UPDATE board_storage_usage SET active_bytes = MAX(0, active_bytes - ?) WHERE id = 1",
  ).bind(bytes).run();
}

async function presentMedia(item, origin, privateBoard = false) {
  const mediaUrl = privateBoard
    ? `${origin}/api/board/media/${encodeURIComponent(item.id)}`
    : `${origin}/api/public/media/${encodeURIComponent(item.asset_id)}`;
  return {
    id: item.id,
    gallery_key: item.gallery_key,
    media_type: item.media_type,
    filename: item.filename,
    mime_type: item.mime_type,
    file_size_bytes: item.file_size_bytes,
    caption: item.caption,
    alt_text: item.alt_text,
    display_order: item.display_order,
    upload_status: item.upload_status,
    is_published: Boolean(item.is_published),
    created_at: item.created_at,
    ...(item.upload_status === "ready" ? { delivery_url: mediaUrl } : {}),
  };
}

async function createUploadUrl(body, env, request) {
  if (!env.MEDIA_BUCKET) throw new HttpError(503, "R2 media storage is not configured.");
  const galleryKey = typeof body.galleryKey === "string" ? body.galleryKey : "";
  const filename = typeof body.filename === "string" ? body.filename.trim() : "";
  const fileSize = Number(body.fileSize);
  const extension = filename.includes(".")
    ? `.${filename.split(".").pop().toLowerCase()}`
    : "";
  const fileType = FILE_TYPES[extension];
  if (!GALLERIES.has(galleryKey)) throw new HttpError(400, "Choose an available gallery.");
  if (!fileType) throw new HttpError(415, "Choose a JPG, PNG, HEIC, MOV, or MP4 file.");
  if (!filename || filename.length > 255 || /[\\/\u0000-\u001f]/.test(filename)) {
    throw new HttpError(400, "The filename is invalid.");
  }
  const maxBytes = fileType.mediaType === "image" ? IMAGE_LIMIT : VIDEO_LIMIT;
  if (!Number.isSafeInteger(fileSize) || fileSize <= 0 || fileSize > maxBytes) {
    throw new HttpError(413, fileType.mediaType === "image"
      ? "Images must be 10 MB or smaller."
      : "Videos must be 50 MB or smaller.");
  }
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  const altText = typeof body.altText === "string" ? body.altText.trim() : "";
  if (caption.length > 300 || altText.length > 300) {
    throw new HttpError(400, "Captions and alt text must be 300 characters or fewer.");
  }

  const nextOrder = await env.DB.prepare(
    "SELECT COALESCE(MAX(display_order), -1) + 1 AS next_order FROM board_media WHERE gallery_key = ?",
  ).bind(galleryKey).first();
  const id = crypto.randomUUID();
  const provider = fileType.provider;
  const objectKey = `${currentMonth()}/${crypto.randomUUID()}`;
  await reserveStorage(env, fileSize);

  try {
    await env.DB.prepare(
      `INSERT INTO board_media
        (id, gallery_key, media_type, provider, asset_id, filename, mime_type,
         file_size_bytes, caption, alt_text, display_order, upload_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
    ).bind(
      id,
      galleryKey,
      fileType.mediaType,
      provider,
      objectKey,
      filename,
      fileType.mimeType,
      fileSize,
      caption,
      altText,
      Number(nextOrder?.next_order || 0),
    ).run();
  } catch (error) {
    await releaseStorage(env, fileSize);
    throw error;
  }

  return {
    mediaId: id,
    uploadUrl: `${new URL(request.url).origin}/api/board/upload/${encodeURIComponent(id)}`,
    mediaType: fileType.mediaType,
  };
}

function sizeCheckedStream(stream, expectedSize) {
  let bytesSeen = 0;
  return stream.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      bytesSeen += chunk.byteLength;
      if (bytesSeen > expectedSize) throw new HttpError(413, "The uploaded file exceeds its reserved size.");
      controller.enqueue(chunk);
    },
    flush() {
      if (bytesSeen !== expectedSize) throw new HttpError(400, "The uploaded file size did not match its reservation.");
    },
  }));
}

async function handleBoardUpload(request, env, id) {
  if (request.method !== "PUT") throw new HttpError(405, "Use PUT to upload media.");
  await verifyAccessJwt(request, env);
  const item = await env.DB.prepare("SELECT * FROM board_media WHERE id = ?").bind(id).first();
  if (!item) throw new HttpError(404, "Upload record not found.");
  if (item.upload_status !== "pending") throw new HttpError(409, "This upload has already been completed.");
  if (!request.body) throw new HttpError(400, "The upload body is empty.");
  const contentType = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (contentType !== item.mime_type) throw new HttpError(415, "The uploaded file type did not match its reservation.");

  await reserveMonthlyOperation(env, "class_a_ops", CLASS_A_LIMIT);
  let objectStored = false;
  try {
    await env.MEDIA_BUCKET.put(item.asset_id, sizeCheckedStream(request.body, item.file_size_bytes), {
      httpMetadata: { contentType: item.mime_type, contentDisposition: "inline" },
    });
    objectStored = true;
    await env.DB.prepare("UPDATE board_media SET upload_status = 'ready' WHERE id = ?")
      .bind(id).run();
    return json({ ok: true });
  } catch (error) {
    let safeToReleaseStorage = !objectStored;
    if (objectStored) {
      try {
        await reserveMonthlyOperation(env, "class_a_ops", CLASS_A_LIMIT);
        await env.MEDIA_BUCKET.delete(item.asset_id);
        safeToReleaseStorage = true;
      } catch (cleanupError) {
        console.error("Could not remove an R2 object after upload finalization failed.", cleanupError);
      }
    }
    await env.DB.prepare("UPDATE board_media SET upload_status = 'failed', is_published = 0 WHERE id = ?")
      .bind(id).run();
    if (safeToReleaseStorage) await releaseStorage(env, item.file_size_bytes);
    throw error;
  }
}

async function listBoardMedia(env, origin) {
  const result = await env.DB.prepare(
    "SELECT * FROM board_media ORDER BY gallery_key, display_order, created_at",
  ).all();
  const items = result.results || [];
  return Promise.all(items.map((item) => presentMedia(item, origin, true)));
}

async function handleBoardAction(request, env) {
  if (request.method !== "POST") throw new HttpError(405, "Use POST for Board Studio actions.");
  await verifyAccessJwt(request, env);
  const body = await readJson(request);
  switch (body.action) {
    case "list":
      return json({ items: await listBoardMedia(env, new URL(request.url).origin) });
    case "upload-url":
      return json(await createUploadUrl(body, env, request), 201);
    case "complete": {
      const id = typeof body.id === "string" ? body.id : "";
      const item = await env.DB.prepare("SELECT * FROM board_media WHERE id = ?").bind(id).first();
      if (!item) throw new HttpError(404, "Upload record not found.");
      if (item.upload_status !== "ready") throw new HttpError(409, "The upload is not complete.");
      return json({ item: await presentMedia(item, new URL(request.url).origin, true) });
    }
    case "update":
      return updateMedia(body, env);
    case "reorder":
      return reorderMedia(body, env);
    case "delete":
      return removeMedia(body, env);
    default:
      throw new HttpError(400, "Unknown Board Studio action.");
  }
}

async function updateMedia(body, env) {
  const id = typeof body.id === "string" ? body.id : "";
  const item = await env.DB.prepare("SELECT * FROM board_media WHERE id = ?").bind(id).first();
  if (!item) throw new HttpError(404, "Media item not found.");

  const caption = typeof body.caption === "string" ? body.caption.trim() : item.caption;
  const altText = typeof body.altText === "string" ? body.altText.trim() : item.alt_text;
  const isPublished = typeof body.isPublished === "boolean" ? body.isPublished : Boolean(item.is_published);
  if (caption.length > 300 || altText.length > 300) {
    throw new HttpError(400, "Captions and alt text must be 300 characters or fewer.");
  }
  if (isPublished && item.upload_status !== "ready") {
    throw new HttpError(409, "Wait until the upload has finished processing before publishing.");
  }
  if (isPublished && item.media_type === "image" && !altText) {
    throw new HttpError(400, "Add alt text before publishing an image.");
  }

  await env.DB.prepare(
    "UPDATE board_media SET caption = ?, alt_text = ?, is_published = ? WHERE id = ?",
  ).bind(caption, altText, isPublished ? 1 : 0, id).run();
  const updated = await env.DB.prepare("SELECT * FROM board_media WHERE id = ?").bind(id).first();
  return json({ item: await presentMedia(updated, env) });
}

async function reorderMedia(body, env) {
  const id = typeof body.id === "string" ? body.id : "";
  if (body.direction !== "up" && body.direction !== "down") {
    throw new HttpError(400, "Choose whether to move the item up or down.");
  }
  const item = await env.DB.prepare("SELECT * FROM board_media WHERE id = ?").bind(id).first();
  if (!item) throw new HttpError(404, "Media item not found.");
  const result = await env.DB.prepare(
    "SELECT id, display_order FROM board_media WHERE gallery_key = ? ORDER BY display_order, created_at",
  ).bind(item.gallery_key).all();
  const ordered = result.results || [];
  const index = ordered.findIndex((entry) => entry.id === id);
  const neighborIndex = body.direction === "up" ? index - 1 : index + 1;
  if (index < 0 || neighborIndex < 0 || neighborIndex >= ordered.length) return json({ ok: true });
  const first = ordered[index];
  const second = ordered[neighborIndex];
  await env.DB.batch([
    env.DB.prepare("UPDATE board_media SET display_order = ? WHERE id = ?")
      .bind(second.display_order, first.id),
    env.DB.prepare("UPDATE board_media SET display_order = ? WHERE id = ?")
      .bind(first.display_order, second.id),
  ]);
  return json({ ok: true });
}

async function removeMedia(body, env) {
  if (!env.MEDIA_BUCKET) throw new HttpError(503, "R2 media storage is not configured.");
  const id = typeof body.id === "string" ? body.id : "";
  const item = await env.DB.prepare("SELECT * FROM board_media WHERE id = ?").bind(id).first();
  if (!item) throw new HttpError(404, "Media item not found.");
  await reserveMonthlyOperation(env, "class_a_ops", CLASS_A_LIMIT);
  await env.MEDIA_BUCKET.delete(item.asset_id);
  await env.DB.prepare("DELETE FROM board_media WHERE id = ?").bind(id).run();
  await releaseStorage(env, item.file_size_bytes);
  return json({ ok: true });
}

async function handlePublicGallery(request, env) {
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "access-control-allow-origin": env.PUBLIC_SITE_ORIGIN,
        "access-control-allow-methods": "GET, OPTIONS",
        "access-control-allow-headers": "content-type",
        "access-control-max-age": "86400",
        "vary": "Origin",
      },
    });
  }
  if (request.method !== "GET") throw new HttpError(405, "Use GET for published gallery media.");
  const origin = request.headers.get("origin");
  if (origin && origin !== env.PUBLIC_SITE_ORIGIN) {
    throw new HttpError(403, "This website is not allowed to read published media.");
  }
  const result = await env.DB.prepare(
    `SELECT * FROM board_media
     WHERE is_published = 1 AND upload_status = 'ready'
     ORDER BY gallery_key, display_order, created_at`,
  ).all();
  return json(
    { items: await Promise.all((result.results || []).map((item) => presentMedia(item, new URL(request.url).origin))) },
    200,
    {
      "access-control-allow-origin": env.PUBLIC_SITE_ORIGIN,
      "vary": "Origin",
    },
  );
}

function mediaResponse(object, headers = {}, status = 200) {
  const responseHeaders = new Headers(headers);
  object.writeHttpMetadata?.(responseHeaders);
  responseHeaders.set("etag", object.httpEtag);
  responseHeaders.set("x-content-type-options", "nosniff");
  return new Response(object.body, { status, headers: responseHeaders });
}

function parseByteRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return false;
  let start;
  let end;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return false;
    start = Math.max(0, size - suffixLength);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start >= size || end < start) {
    return false;
  }
  end = Math.min(end, size - 1);
  return { start, end, length: end - start + 1 };
}

function publicOriginAllowed(request, env) {
  const origin = request.headers.get("origin");
  return !origin || origin === env.PUBLIC_SITE_ORIGIN;
}

async function handlePublicMedia(request, env, assetId) {
  if (request.method !== "GET") throw new HttpError(405, "Use GET for published media.");
  if (!publicOriginAllowed(request, env)) throw new HttpError(403, "This website is not allowed to read published media.");
  if (!env.MEDIA_BUCKET) throw new HttpError(503, "R2 media storage is not configured.");
  const item = await env.DB.prepare(
    `SELECT asset_id, file_size_bytes FROM board_media
     WHERE asset_id = ? AND is_published = 1 AND upload_status = 'ready'`,
  ).bind(assetId).first();
  if (!item) throw new HttpError(404, "Published media was not found.");
  const range = parseByteRange(request.headers.get("range"), item.file_size_bytes);
  if (range === false) {
    return new Response(null, {
      status: 416,
      headers: {
        "content-range": `bytes */${item.file_size_bytes}`,
        "access-control-allow-origin": env.PUBLIC_SITE_ORIGIN,
        "access-control-expose-headers": "Accept-Ranges, Content-Range, Content-Length, ETag",
        "cache-control": "no-store",
      },
    });
  }
  await reserveMonthlyOperation(env, "class_b_ops", CLASS_B_LIMIT);
  const object = await env.MEDIA_BUCKET.get(
    assetId,
    range ? { range: { offset: range.start, length: range.length } } : undefined,
  );
  if (!object) throw new HttpError(404, "Published media was not found.");
  const headers = {
    "access-control-allow-origin": env.PUBLIC_SITE_ORIGIN,
    "cache-control": "public, max-age=300",
    "vary": "Origin",
    "accept-ranges": "bytes",
  };
  if (range) {
    headers["content-range"] = `bytes ${range.start}-${range.end}/${item.file_size_bytes}`;
    headers["content-length"] = String(range.length);
  } else {
    headers["content-length"] = String(item.file_size_bytes);
  }
  return mediaResponse(object, headers, range ? 206 : 200);
}

async function handleBoardMedia(request, env, id) {
  if (request.method !== "GET") throw new HttpError(405, "Use GET to preview board media.");
  await verifyAccessJwt(request, env);
  if (!env.MEDIA_BUCKET) throw new HttpError(503, "R2 media storage is not configured.");
  const item = await env.DB.prepare(
    "SELECT asset_id, file_size_bytes FROM board_media WHERE id = ? AND upload_status = 'ready'",
  ).bind(id).first();
  if (!item) throw new HttpError(404, "Board media was not found.");
  const range = parseByteRange(request.headers.get("range"), item.file_size_bytes);
  if (range === false) {
    return new Response(null, {
      status: 416,
      headers: { "content-range": `bytes */${item.file_size_bytes}`, "cache-control": "no-store" },
    });
  }
  await reserveMonthlyOperation(env, "class_b_ops", CLASS_B_LIMIT);
  const object = await env.MEDIA_BUCKET.get(
    item.asset_id,
    range ? { range: { offset: range.start, length: range.length } } : undefined,
  );
  if (!object) throw new HttpError(404, "Board media was not found.");
  const headers = {
    "cache-control": "private, no-store, max-age=0",
    "accept-ranges": "bytes",
    "content-length": String(range ? range.length : item.file_size_bytes),
  };
  if (range) headers["content-range"] = `bytes ${range.start}-${range.end}/${item.file_size_bytes}`;
  return mediaResponse(object, headers, range ? 206 : 200);
}

async function serveAdminAsset(request, env) {
  await verifyAccessJwt(request, env);
  const url = new URL(request.url);
  const assetPath = url.pathname === "/admin" || url.pathname === "/admin/"
    ? "/admin.html"
    : url.pathname;
  const response = await env.ASSETS.fetch(new Request(new URL(assetPath, url.origin), request));
  const headers = new Headers(response.headers);
  headers.set("cache-control", "private, no-store, max-age=0");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/public/gallery") {
        return await handlePublicGallery(request, env);
      }
      if (url.pathname.startsWith("/api/public/media/")) {
        return await handlePublicMedia(request, env, decodeURIComponent(url.pathname.slice("/api/public/media/".length)));
      }
      if (url.pathname.startsWith("/api/board/upload/")) {
        return await handleBoardUpload(request, env, decodeURIComponent(url.pathname.slice("/api/board/upload/".length)));
      }
      if (url.pathname.startsWith("/api/board/media/")) {
        return await handleBoardMedia(request, env, decodeURIComponent(url.pathname.slice("/api/board/media/".length)));
      }
      if (url.pathname.startsWith("/api/board")) {
        return await handleBoardAction(request, env);
      }
      if (url.pathname === "/admin" || url.pathname.startsWith("/admin/") || url.pathname === "/admin.html") {
        return await serveAdminAsset(request, env);
      }
      if (url.pathname === "/admin.js") {
        return await serveAdminAsset(request, env);
      }
      return env.ASSETS.fetch(request);
    } catch (error) {
      if (error instanceof HttpError) return json({ error: error.message }, error.status);
      console.error("Board Studio request failed.", error);
      return json({ error: "Board Studio could not complete the request. Please try again." }, 500);
    }
  },
};
