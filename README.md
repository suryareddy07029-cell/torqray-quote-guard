# TorqRay — Liquid Glass AI Repair Quote Guard

**AI Vehicle Intelligence & Repair Quote Auditor** for Cars & Motorcycles, built with **Liquid Frosted Glassmorphism** and a **3-Palette Live Accent Switcher** on Cloudflare Workers Static Assets, Cloudflare D1, and the Gemini Multimodal API.

## Brand Modules

- **Module 01 — TorqRay Quote Guard (Live):** Instant AI forensic audits for workshop estimates, parts markups, and overlapping labor.
- **Module 02 — TorqRay X-Ray (Next):** Guided pre-purchase visual walkaround + engine idle sound scanner.
- **Module 03 — TorqRay Pro & OBD2 (Roadmap):** Bluetooth diagnostic co-pilot & branded inspection sheets for independent garages.

## Quick Deploy (Termux / Mobile + GitHub Actions)

1. Unzip and push to GitHub:
   ```bash
   unzip torqray-quote-guard-v1.zip
   cd torqray-quote-guard
   git init -b main
   git add .
   git commit -m "Launch TorqRay Quote Guard v1"
   git remote add origin https://github.com/<YOUR_USERNAME>/torqray-quote-guard.git
   git push -u origin main
   ```
2. Add `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` in **GitHub Repo → Settings → Secrets and variables → Actions**.
3. Add `GEMINI_API_KEY` as a Secret in **Cloudflare Dashboard → Workers & Pages → torqray-quote-guard → Settings → Variables and Secrets**.
4. Verify `https://torqray-quote-guard.<your-subdomain>.workers.dev/api/health` returns `{"ok": true, "app": "TorqRay", ...}`.
