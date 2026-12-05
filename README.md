# MarineXperts

An English-first website for the MarineXperts student ROV team at AAST Alamein.

## Preview

Open `index.html` for the public homepage, `schools.html` for the school galleries, and `behind-the-waves.html` for the video gallery. The private Board Studio is served only by the Cloudflare Worker at `/admin`; it is intentionally not included in the public GitHub Pages deployment. To preview the static site locally, run `python -m http.server 8080` and open `http://localhost:8080/`.

## Board Studio security and media

Cloudflare Access protects the Worker’s `/admin*` and `/api/board*` paths. The Worker independently validates each Access JWT signature, issuer, expiration, and Access audience, then checks the verified email against the private `BOARD_EMAILS` Worker secret before returning the admin HTML or handling a board action. The public website uses only the read-only `/api/public/gallery` route, which selects published and ready media. D1 is accessed only through the Worker; no client credentials or public upload preset are used.

Use the two board email addresses already provided when creating the Access policies and setting `BOARD_EMAILS`. Enter them in Cloudflare’s dashboard and secret prompt only; do not put them in this repository, a Pages variable, or public documentation.

Board Studio mirrors the three school mosaics and the Behind the Waves gallery. It accepts HEIC/JPG/PNG images up to 10 MB and MOV/MP4 videos up to 50 MB. Cloudflare Images and Stream provide browser-compatible transformed delivery. Video upload URLs expire after 15 minutes; Stream processing can take a short while. The Worker verifies the stored video size before allowing publication and removes an upload reported above 50 MB. Stream video duration is limited to 30 minutes. Unpublished media is not returned by the public API. A delivery URL already issued may remain usable for up to one hour after unpublishing.

## Cloudflare setup

The project scaffolds the Worker and Pages integration but cannot provision Cloudflare resources or deploy without your Cloudflare account. You signed in to Cloudflare with GitHub; continue in that account’s dashboard and terminal. Do not send API tokens or signing keys in chat.

### 1. Create the D1 database and prepare Worker values

From the repository root, authorize Wrangler (it may open a browser to sign in to the Cloudflare account):

```powershell
npx wrangler login
```

In the Cloudflare dashboard, open **Workers & Pages → D1 SQL Database**, create a database named `marine-xperts-media`, and copy its database ID.

In the root `wrangler.jsonc`, replace:

- `d1_databases[0].database_id` with the ID returned by Wrangler.
- `ACCESS_TEAM_DOMAIN` with the team’s `<team>.cloudflareaccess.com` domain (no scheme).
- `ACCESS_AUD` with the audience tags for both Access applications created in step 4, separated by commas.
- `CF_ACCOUNT_ID` with the Cloudflare account ID.
- `CF_IMAGES_ACCOUNT_HASH` with the Images delivery account hash.
- `STREAM_CUSTOMER_CODE` with the Stream customer code used in `customer-<code>.cloudflarestream.com`.
- `PUBLIC_SITE_ORIGIN` with the public website’s **origin only**, such as `https://<account>.github.io` or `https://<your-custom-domain>` (no repository path or trailing slash).

Enable Cloudflare Images and Stream in the account. In Images, create or retain the `public` delivery variant and ensure it does **not** bypass signed-URL requirements. Find the Images signing key in the Images settings; it is a private Worker secret, not the Images account hash. Cloudflare Stream ingests and transcodes the uploaded MOV/MP4 videos.

Create a Cloudflare API token scoped to this account with **Cloudflare Images:Edit** and **Stream:Edit** permissions. Keep the token private.

### 2. Apply the database migration and deploy the Worker

Build the private Worker asset directory, apply the D1 migration remotely, and deploy. The build script recreates the ignored `worker-assets/` output; make changes in the source files, not that generated folder.

```powershell
python scripts/build-worker-assets.py
npx wrangler d1 migrations apply marine-xperts-media --remote
npx wrangler deploy
```

Wrangler prints the Worker URL, normally `https://marinexperts-board-studio.<workers-subdomain>.workers.dev`. Keep this URL for the Access application and public-site configuration. The Worker uses the D1 binding in `wrangler.jsonc`; do not expose D1 credentials to the browser.

### 3. Add Worker secrets

Run each command from the repository root. Wrangler prompts for the value without requiring it in a command-line argument:

```powershell
npx wrangler secret put CF_API_TOKEN
npx wrangler secret put CF_IMAGES_SIGNING_KEY
npx wrangler secret put BOARD_EMAILS
```

Enter the Cloudflare API token and Images signing key at their prompts. For `BOARD_EMAILS`, enter both approved board email addresses on one line, separated by commas. Use the same two addresses in both Access policies in the next step. These secret values stay in Cloudflare and are never written to tracked files.

### 4. Protect the admin and board API with Cloudflare Access

In **Zero Trust → Settings → Authentication**, enable **One-time PIN** if it is not already enabled. Then go to **Access → Applications** and create two **Self-hosted** applications using the Worker hostname printed in step 2:

1. Application name `MarineXperts Board Studio`; public hostname `<worker-hostname>`; path `/admin*`.
2. Application name `MarineXperts Board API`; the same hostname; path `/api/board*`.

For each application, create an **Allow** policy that includes the two board email addresses already provided. Enable **One-time PIN** as the login method. Do not add a public, everyone, or organization-wide bypass policy. Do **not** create an Access application for `/api/public/gallery`; that route is intentionally public and read-only.

Copy the **Application Audience (AUD) Tag** from each application into `ACCESS_AUD` in `wrangler.jsonc`, separated by a comma. Set `ACCESS_TEAM_DOMAIN` to the team domain shown in Zero Trust. The Worker accepts only those configured audience tags and still applies its own email allowlist check. Redeploy after editing the config:

```powershell
npx wrangler deploy
```

The Access policies and Worker secret are separate checks; the same approved emails must be present in both places.

### 5. Configure the public GitHub Pages site

Edit `assets/site-config.js` and set:

```js
window.MX_CONFIG = Object.freeze({
  mediaApiUrl: 'https://<worker-hostname>',
  publicSiteUrl: 'https://<account>.github.io/MarineXperts_Official/'
});
```

Use the actual Worker URL and Pages URL for the repository (or your chosen custom domain). `mediaApiUrl` is the Worker origin with no trailing slash; `publicSiteUrl` is the public site URL and may include the repository path. The exact origin of `publicSiteUrl` must match `PUBLIC_SITE_ORIGIN` in `wrangler.jsonc`. These two URLs are public configuration; never put the API token, Images signing key, or board email list here.

Rebuild and redeploy the Worker so its private admin shell receives the updated site URL, then configure Pages:

```powershell
python scripts/build-worker-assets.py
npx wrangler deploy
```

In the repository’s GitHub settings, enable **Pages → Build and deployment → GitHub Actions**. The workflow in `.github/workflows/deploy-pages.yml` deploys the public static pages and deliberately excludes `admin.html` and `admin.js`. When ready, publish the repository changes to the configured branch, then open **Actions → Deploy public MarineXperts site → Run workflow** to publish the Pages site.

### 6. Open Board Studio

After both deployments and the Access applications are configured, send board members the Worker admin link:

```text
https://<worker-hostname>/admin
```

They sign in using the approved email address and the One-time PIN Cloudflare emails them. Members who are not present in both Access policies and the Worker `BOARD_EMAILS` secret receive no admin page or board API access. The public site continues to work without signing in and can only display published media.

## Installable website

The site includes a web app manifest, MarineXperts home screen icons, and a service worker for a cached offline shell. Phone installation requires a secure HTTPS URL (or localhost during development); a LAN address served over plain HTTP cannot install it as a web app.

## Confirmed content

- Founded in 2024 at AAST Alamein.
- Mako: third place and Best Marketing Display at the 2025 MATE ROV competition in Egypt.
- Orca: second place at the 2026 MATE ROV competition in Egypt.
- IEEE HKN YESIST12: second place in 2025; qualified to represent at finals in Malaysia.
- Public team page represents the board only; school visits and workshops have their own page.
