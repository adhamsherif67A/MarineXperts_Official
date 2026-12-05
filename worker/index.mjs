const ACCESS_HEADER = "Cf-Access-Jwt-Assertion";
const IMAGE_LIMIT = 10 * 1024 * 1024;
const VIDEO_LIMIT = 50 * 1024 * 1024;
const UPLOAD_TTL_MS = 15 * 60 * 1000;
const DELIVERY_TTL_SECONDS = 60 * 60;
const GALLERIES = new Set([
  "school-ils",
  "school-fls",
  "school-zas",
  "behind-the-waves",
]);
const FILE_TYPES = {
  ".jpg": { mediaType: "image", mimeType: "image/jpeg", provider: "images" },
  ".jpeg": { mediaType: "image", mimeType: "image/jpeg", provider: "images" },
  ".png": { mediaType: "image", mimeType: "image/png", provider: "images" },
  ".heic": { mediaType: "image", mimeType: "image/heic", provider: "images" },
  ".mp4": { mediaType: "video", mimeType: "video/mp4", provider: "stream" },
  ".mov": { mediaType: "video", mimeType: "video/quicktime", provider: "stream" },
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

async function cloudflareApi(path, env, init = {}) {
  if (!env.CF_API_TOKEN || !env.CF_ACCOUNT_ID) {
    throw new HttpError(503, "Cloudflare media storage is not configured.");
  }
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.CF_API_TOKEN}`,
      ...(init.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new HttpError(502, "Cloudflare returned an unreadable response.");
  }
  if (!response.ok || payload.success !== true) {
    const message = (payload.errors || [])
      .map((error) => error.message)
      .filter(Boolean)
      .join("; ");
    throw new HttpError(502, message || "Cloudflare media operation failed.");
  }
  return payload.result;
}

function providerPath(item) {
  const id = encodeURIComponent(item.asset_id);
  return item.provider === "images" ? `/images/v1/${id}` : `/stream/${id}`;
}

async function deleteProviderAsset(item, env) {
  await cloudflareApi(providerPath(item), env, { method: "DELETE" });
}

async function updateUploadStatus(item, env) {
  if (item.provider === "images") {
    const result = await cloudflareApi(`/images/v1/${encodeURIComponent(item.asset_id)}`, env);
    const ready = result.draft === false || (Array.isArray(result.variants) && result.variants.length > 0);
    const nextStatus = ready ? "ready" : "processing";
    await env.DB.prepare("UPDATE board_media SET upload_status = ? WHERE id = ?")
      .bind(nextStatus, item.id)
      .run();
    return { ...item, upload_status: nextStatus };
  }

  const result = await cloudflareApi(`/stream/${encodeURIComponent(item.asset_id)}`, env);
  const actualSize = Number(result.size);
  if (Number.isFinite(actualSize) && actualSize > VIDEO_LIMIT) {
    await deleteProviderAsset(item, env);
    await env.DB.prepare("DELETE FROM board_media WHERE id = ?")
      .bind(item.id)
      .run();
    throw new HttpError(413, "The uploaded video exceeds 50 MB and was removed.");
  }
  if (result.status?.errorReason) {
    await env.DB.prepare("UPDATE board_media SET upload_status = 'failed', is_published = 0 WHERE id = ?")
      .bind(item.id)
      .run();
    return { ...item, upload_status: "failed" };
  }

  const verifiedSize = Number.isSafeInteger(actualSize) && actualSize > 0;
  const nextStatus = result.readyToStream && verifiedSize ? "ready" : "processing";
  if (verifiedSize) {
    await env.DB.prepare("UPDATE board_media SET upload_status = ?, file_size_bytes = ? WHERE id = ?")
      .bind(nextStatus, actualSize, item.id)
      .run();
    return { ...item, upload_status: nextStatus, file_size_bytes: actualSize };
  }
  await env.DB.prepare("UPDATE board_media SET upload_status = ? WHERE id = ?")
    .bind(nextStatus, item.id)
    .run();
  return { ...item, upload_status: nextStatus };
}

async function imageDeliveryUrl(assetId, env) {
  if (!env.CF_IMAGES_ACCOUNT_HASH || !env.CF_IMAGES_SIGNING_KEY) {
    throw new HttpError(503, "Private image delivery is not configured.");
  }
  const url = new URL(`https://imagedelivery.net/${env.CF_IMAGES_ACCOUNT_HASH}/${assetId}/public`);
  const expiry = Math.floor(Date.now() / 1000) + DELIVERY_TTL_SECONDS;
  url.searchParams.set("exp", String(expiry));
  const signatureInput = `${url.pathname}?${url.searchParams.toString()}`;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.CF_IMAGES_SIGNING_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signatureInput)),
  );
  url.searchParams.set(
    "sig",
    Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join(""),
  );
  return url.toString();
}

async function streamDeliveryUrls(assetId, env) {
  if (!env.STREAM_CUSTOMER_CODE) throw new HttpError(503, "Private video delivery is not configured.");
  const result = await cloudflareApi(`/stream/${encodeURIComponent(assetId)}/token`, env, { method: "POST" });
  if (typeof result.token !== "string") throw new HttpError(502, "Cloudflare did not return a video playback token.");
  const base = `https://customer-${env.STREAM_CUSTOMER_CODE}.cloudflarestream.com/${result.token}`;
  return {
    delivery_url: `${base}/iframe`,
    poster_url: `${base}/thumbnails/thumbnail.jpg`,
  };
}

async function presentMedia(item, env) {
  let delivery = {};
  if (item.upload_status === "ready") {
    delivery = item.provider === "images"
      ? { delivery_url: await imageDeliveryUrl(item.asset_id, env) }
      : await streamDeliveryUrls(item.asset_id, env);
  }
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
    ...delivery,
  };
}

async function createUploadUrl(body, env, request) {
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
  let uploadUrl;
  let providerId;

  if (provider === "images") {
    const form = new FormData();
    form.set("requireSignedURLs", "true");
    form.set("expiry", new Date(Date.now() + UPLOAD_TTL_MS).toISOString());
    const result = await cloudflareApi("/images/v2/direct_upload", env, { method: "POST", body: form });
    providerId = result.id;
    uploadUrl = result.uploadURL;
  } else {
    const publicHost = new URL(env.PUBLIC_SITE_ORIGIN).hostname;
    const adminHost = new URL(request.url).hostname;
    const result = await cloudflareApi("/stream/direct_upload", env, {
      method: "POST",
      body: JSON.stringify({
        requireSignedURLs: true,
        expiry: new Date(Date.now() + UPLOAD_TTL_MS).toISOString(),
        maxDurationSeconds: 1800,
        allowedOrigins: [...new Set([publicHost, adminHost])],
      }),
    });
    providerId = result.uid;
    uploadUrl = result.uploadURL;
  }

  if (typeof providerId !== "string" || typeof uploadUrl !== "string") {
    throw new HttpError(502, "Cloudflare did not create an upload URL.");
  }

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
      providerId,
      filename,
      fileType.mimeType,
      fileSize,
      caption,
      altText,
      Number(nextOrder?.next_order || 0),
    ).run();
  } catch (error) {
    try {
      await cloudflareApi(
        provider === "images"
          ? `/images/v1/${encodeURIComponent(providerId)}`
          : `/stream/${encodeURIComponent(providerId)}`,
        env,
        { method: "DELETE" },
      );
    } catch (cleanupError) {
      console.error("Could not clean up an unused Cloudflare upload asset.", cleanupError);
    }
    throw error;
  }

  return { mediaId: id, uploadUrl, mediaType: fileType.mediaType };
}

async function listBoardMedia(env) {
  const result = await env.DB.prepare(
    "SELECT * FROM board_media ORDER BY gallery_key, display_order, created_at",
  ).all();
  const items = result.results || [];
  const updated = [];
  for (const item of items) {
    if (item.upload_status === "processing") {
      try {
        updated.push(await updateUploadStatus(item, env));
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 413) throw error;
        updated.push({ ...item, upload_status: "failed", is_published: 0 });
      }
    } else {
      updated.push(item);
    }
  }
  return Promise.all(updated.map((item) => presentMedia(item, env)));
}

async function handleBoardAction(request, env) {
  if (request.method !== "POST") throw new HttpError(405, "Use POST for Board Studio actions.");
  await verifyAccessJwt(request, env);
  const body = await readJson(request);
  switch (body.action) {
    case "list":
      return json({ items: await listBoardMedia(env) });
    case "upload-url":
      return json(await createUploadUrl(body, env, request), 201);
    case "complete": {
      const id = typeof body.id === "string" ? body.id : "";
      const item = await env.DB.prepare("SELECT * FROM board_media WHERE id = ?").bind(id).first();
      if (!item) throw new HttpError(404, "Upload record not found.");
      const updated = await updateUploadStatus(item, env);
      return json({ item: await presentMedia(updated, env) }, updated.upload_status === "ready" ? 200 : 202);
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
  const id = typeof body.id === "string" ? body.id : "";
  const item = await env.DB.prepare("SELECT * FROM board_media WHERE id = ?").bind(id).first();
  if (!item) throw new HttpError(404, "Media item not found.");
  await deleteProviderAsset(item, env);
  await env.DB.prepare("DELETE FROM board_media WHERE id = ?").bind(id).run();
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
    { items: await Promise.all((result.results || []).map((item) => presentMedia(item, env))) },
    200,
    {
      "access-control-allow-origin": env.PUBLIC_SITE_ORIGIN,
      "vary": "Origin",
    },
  );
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
