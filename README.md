# MarineXperts

An English-first website for the MarineXperts student ROV team at AAST Alamein.

## Preview

Open `index.html` for the public homepage, `schools.html` for the school galleries, and `behind-the-waves.html` for the video gallery. The private Board Studio is served only by the Cloudflare Worker at `/admin`; it is intentionally not included in the public GitHub Pages deployment. To preview the static site locally, run `python -m http.server 8080` and open `http://localhost:8080/`.

## Board Studio security and media

The private Board Studio is served by the Cloudflare Worker at `/admin`; it is excluded from GitHub Pages. Cloudflare Access protects `/admin*` and `/api/board*`. The Worker independently verifies the Access JWT, then enforces the private `BOARD_EMAILS` allowlist. The R2 bucket is private: public delivery goes through Worker routes that only return published, ready records from D1. No public upload preset or client-side Cloudflare credential is used.

The admin mirrors the three school mosaics and the Behind the Waves gallery. It accepts HEIC/JPG/PNG images up to 10 MB and MOV/MP4 videos up to 50 MB. Files are stored unchanged; HEIC and MOV browser playback support varies. Convert those sources to JPG or MP4 before upload when reliable cross-browser display is required. Only published media is publicly delivered; a browser may retain an already fetched asset briefly after unpublishing.

The Worker enforces project caps of 1 GiB active storage, 100,000 R2 Class A operations, and 1,000,000 R2 Class B operations per month. Cloudflare currently advertises an R2 free allowance of 10 GB-month storage, 1 million Class A operations, and 10 million Class B operations, shared account-wide. These project caps protect only this project; other account usage can exhaust the shared allowance and cause charges if billing is enabled. Cloudflare does not provide a per-bucket hard billing cap. Therefore this setup cannot guarantee $0 without checking the account’s remaining allowance and billing settings first. Do not create the bucket or deploy until you confirm the account-wide free allowance is available and no charge can be incurred. No paid Images or Stream products are used.

Use the two board email addresses already provided in both Cloudflare Access policies and the `BOARD_EMAILS` secret. Enter them only in Cloudflare; never put them in this repository, Pages variables, or public documentation.

## Cloudflare setup

Wrangler is a project development dependency. From the repository root, sign in with only the permissions needed for this Worker and D1:

```powershell
npm install
npm test
npx wrangler login --scopes account:read --scopes user:read --scopes workers_scripts:write --scopes d1:write
```

If Wrangler's browser authorization does not return to the terminal, the login is incomplete; `npx wrangler whoami` must succeed before deployment. Do not approve billing permissions or add a payment method for this project.

### 1. Confirm account cost limits, then create storage

In the Cloudflare dashboard, first check the account’s current R2 usage and billing configuration. The free allowance is shared with every bucket and project in that account. If available free usage and zero-charge controls cannot be confirmed, stop here; do not create or upload media to R2.

After confirming the free allowance, create:

- A D1 database named `marine-xperts-media` under **Workers & Pages → D1 SQL Database**; copy its database ID into `d1_databases[0].database_id` in `wrangler.jsonc`.
- A private R2 bucket named `marine-xperts-media` under **R2 Object Storage**. Do not enable a public bucket URL or add an open upload policy; the Worker binding is `MEDIA_BUCKET`.

The `wrangler.jsonc` values to fill are `database_id`, `ACCESS_TEAM_DOMAIN` (the `<team>.cloudflareaccess.com` team domain), `ACCESS_AUD` (the audience tags for the two Access applications below, comma-separated), and `PUBLIC_SITE_ORIGIN` (the exact public website origin, without a repository path or trailing slash).

### 2. Apply the migration and deploy the Worker

Build the private admin assets, apply the D1 schema, and deploy:

```powershell
npm run build:worker-assets
npx wrangler d1 migrations apply marine-xperts-media --remote
npx wrangler deploy
```

The deployment prints the Worker URL, typically `https://marinexperts-board-studio.<workers-subdomain>.workers.dev`. The Worker needs only the D1 and R2 bindings in `wrangler.jsonc`; it does not need Images/Stream credentials or a Cloudflare API token.

Add the private board allowlist at Wrangler’s prompt:

```powershell
npx wrangler secret put BOARD_EMAILS
```

Enter both approved board addresses, separated by commas. The secret is stored by Cloudflare and never in tracked files.

### 3. Restrict the admin with Cloudflare Access

In **Zero Trust → Settings → Authentication**, enable **One-time PIN**. Under **Access → Applications**, create two **Self-hosted** applications for the Worker hostname:

1. `MarineXperts Board Studio`, path `/admin*`.
2. `MarineXperts Board API`, path `/api/board*` (this includes private uploads and previews).

For both applications, add an **Allow** policy containing only the two supplied board email addresses, and enable One-time PIN. Do not add public, everyone, or organization-wide bypass policies. Leave `/api/public/gallery` and `/api/public/media/*` public; the Worker enforces published-only delivery.

Copy both application AUD tags into `ACCESS_AUD`, set `ACCESS_TEAM_DOMAIN`, and redeploy with `npx wrangler deploy`. Access policy membership and the Worker `BOARD_EMAILS` secret are independent checks.

### 4. Configure and publish the public site

Set the public Worker origin and Pages URL in `assets/site-config.js`:

```js
window.MX_CONFIG = Object.freeze({
  mediaApiUrl: 'https://<worker-hostname>',
  publicSiteUrl: 'https://<account>.github.io/MarineXperts_Official/'
});
```

`mediaApiUrl` has no trailing slash. `publicSiteUrl` may include the repository path; its origin must match `PUBLIC_SITE_ORIGIN` in `wrangler.jsonc`. These values are public, but the board email list is not.

Rebuild and redeploy the Worker so its private admin shell receives the current config:

```powershell
npm run build:worker-assets
npx wrangler deploy
```

In GitHub repository settings, enable **Pages → Build and deployment → GitHub Actions**. `.github/workflows/deploy-pages.yml` publishes the static public pages and excludes `admin.html` and `admin.js`. Run **Actions → Deploy public MarineXperts site** after the repository changes are on the configured branch.

### 5. Board access

Only after the Worker, Pages site, and Access policies are deployed, share `https://<worker-hostname>/admin` with board members. They sign in with an approved email and the emailed One-time PIN. Non-board members cannot receive the admin shell or use board actions. The admin URL is not live until those external setup steps are completed.

## Installable website

The site includes a web app manifest, MarineXperts home screen icons, and a service worker for a cached offline shell. Phone installation requires a secure HTTPS URL (or localhost during development); a LAN address served over plain HTTP cannot install it as a web app.

## Confirmed content

- Founded in 2024 at AAST Alamein.
- Mako: third place and Best Marketing Display at the 2025 MATE ROV competition in Egypt.
- Orca: second place at the 2026 MATE ROV competition in Egypt.
- IEEE HKN YESIST12: second place in 2025; qualified to represent at finals in Malaysia.
- Public team page represents the board only; school visits and workshops have their own page.
