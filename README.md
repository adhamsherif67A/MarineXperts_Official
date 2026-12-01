# MarineXperts — local concept

An English-first website concept for the MarineXperts student ROV team at AAST Alamein.

## Preview

Open `index.html` for the public homepage and `schools.html` for the dedicated school visits page. To preview on a phone connected to the same Wi-Fi, run `python -m http.server 8080 --bind 0.0.0.0` and open `http://<computer-ip>:8080/`.

## Installable website

The site includes a web app manifest, MarineXperts home screen icons, and a service worker for a cached offline shell. Phone installation requires a secure HTTPS URL (or localhost during development); a LAN address served over plain HTTP cannot install as a web app. A GitHub Pages workflow is ready; select **Settings → Pages → Source: GitHub Actions** once to publish the public pages over HTTPS. The admin prototype is intentionally left out of the public deployment until it has real sign-in and access control.

## Prototype scope

This is still a static front-end concept. Google sign-in, board permissions, shared uploads, persistent publishing, member records, and email notifications need a configured backend before they can work across devices.

## Confirmed content

- Founded in 2024 at AAST Alamein.
- Mako: third place and Best Marketing Display at the 2025 MATE ROV competition in Egypt.
- Orca: second place at the 2026 MATE ROV competition in Egypt.
- IEEE HKN YESIST12: second place in 2025; qualified to represent at finals in Malaysia.
- Public team page represents the board only; school visits and workshops have their own page.
