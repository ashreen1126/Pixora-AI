# Pixora AI — Intelligent Multi-Provider Image Generation Studio

**Pixora AI** is a full-stack AI image-generation studio built with HTML5, CSS3, Vanilla JavaScript, Node.js, and Express. It features a centralized multi-provider registry, live authentication and model availability verification, honest status reporting across 7 states, a searchable `localStorage` gallery, and strict server-side credential protection.

---

## Features

- **Centralized 5-Provider Registry** served dynamically from `GET /api/providers` & `GET /api/providers/status`:
  - **Cloudflare Workers AI** (`@cf/black-forest-labs/flux-1-schnell`) — fast edge inference, Base64 JPEG output.
  - **FLUX via fal.ai** (`fal-ai/flux/dev` & `fal-ai/flux/schnell`) — async Queue API with polling and multi-image support.
  - **Leonardo AI** (REST API v1: Lightning XL & Kino XL) — native `negative_prompt` support, async polling, multi-image support.
  - **OpenAI GPT Image** (`gpt-image-2.5-flare` & `gpt-image-2.5-sunburst`) — replaces retired DALL·E 3 (May 12, 2026); URL & Base64 PNG output.
  - **Midjourney** — honestly marked **Unsupported API** (*"No supported API connection available"*).
- **7 Standardized Honest Connection States:**
  - `Connected` · `Unverified` · `Missing API Key` · `Authentication Failed` · `Quota Exhausted` · `Service Unavailable` · `Unsupported API`
- **Complete Image Generation Workspace:**
  - Interactive provider switcher tabs + synced dropdown, dynamic model selector, prompt editor with character counter (`0 / 1000`), **Random Prompt** button, 14 curated art styles, 5 visual aspect ratio frames (`1:1`, `16:9`, `9:16`, `4:3`, `3:4`), quality/speed/steps selector, image count (`1–4` where supported), and negative prompt field with per-model support notes.
  - Result panel with **Full-Size Lightbox Preview**, **Download** (`.jpg` / `.png` via direct data-URI download or CORS-safe allowlisted `/api/download` proxy), **Copy Prompt**, **Regenerate**, and multi-image result grid.
- **Gallery & History (`localStorage`):**
  - Search by prompt/provider/style, filter by provider, filter by art style, view generation date/time, preview, download, delete individual items, or clear all history.
  - Explicitly warns if browser storage quota is exceeded (never fakes persistence).
- **Security Hardening:**
  - Server-side `.env` credentials only (ignored by `.gitignore`), zero secrets in frontend JS or API responses, credential redaction in errors, Helmet CSP (0 inline handlers), rate limiting, `100kb` JSON body limit, allowlisted model IDs, HTTPS URL & magic-byte validation, and SSRF-safe fal.ai queue URL checking.

---

## Technology Stack

- **Frontend:** HTML5, CSS3 (Custom Properties, Glassmorphism, Grid/Flexbox), Vanilla JavaScript
- **Backend:** Node.js, Express
- **HTTP Client:** Axios
- **Security & Middleware:** `dotenv`, `helmet`, `express-rate-limit`
- **Persistence:** Browser `localStorage`
- **Dev Tooling:** `nodemon`

---

## Folder Structure

```text
Pixora-AI/
├── public/
│   ├── index.html              # Full UI (Home, Explore, AI Tools, Workspace, Gallery, About, Lightbox)
│   ├── style.css               # Dark glassmorphism responsive design system
│   ├── script.js               # Dynamic registry client, generation, filters, downloads & gallery
│   └── images/
│       └── hero-artwork.jpg    # Hero studio design visual
├── backend/
│   ├── server.js               # Express server, security middleware, routes & download proxy
│   └── generate.js             # Centralized provider registry, auth probes & generation modules
├── .env                        # Local secrets (NEVER commit to Git)
├── .env.example                # Safe variable template
├── .gitignore                  # Excludes node_modules/, .env, logs, etc.
├── package.json
└── README.md
```

---

## Installation & Setup (Windows PowerShell)

1. Navigate to the project folder:
   ```powershell
   cd "C:\Users\ashreen fathima\OneDrive\Documents\Pixora-AI"
   ```

2. Install dependencies:
   ```powershell
   npm.cmd install
   ```

3. Configure `.env` (leave unused keys blank; see `.env.example`):
   ```env
   PORT=3000
   CLOUDFLARE_ACCOUNT_ID=your_account_id
   CLOUDFLARE_API_TOKEN=your_api_token
   FAL_KEY=your_fal_key
   LEONARDO_API_KEY=your_leonardo_key
   OPENAI_API_KEY=your_openai_key
   ```

4. Start the application:
   ```powershell
   npm.cmd start
   ```
   *(For auto-reload during development: `npm.cmd run dev`)*

5. Open **http://localhost:3000** in your browser.

---

## API Provider Configuration Notes

- **Cloudflare Workers AI:** Requires both `CLOUDFLARE_ACCOUNT_ID` and a `CLOUDFLARE_API_TOKEN` with **Workers AI** permissions. Uses `@cf/black-forest-labs/flux-1-schnell` (1:1 square output, 4–8 steps, 1 image per request).
- **FLUX (fal.ai):** Requires `FAL_KEY` **and** an active fal.ai credit balance. Read-only auth checks can pass even when generation is blocked by an exhausted balance.
- **Leonardo AI:** Requires `LEONARDO_API_KEY` and available API tokens.
- **OpenAI GPT Image:** Requires `OPENAI_API_KEY` with API billing enabled on `platform.openai.com`. **A ChatGPT consumer subscription does not include OpenAI API access or credits.**
- **Midjourney:** No official public API exists; Pixora AI displays **Unsupported API** honestly.

---

## API Endpoints

- `GET /api/health` — Server health & provider count.
- `GET /api/providers` — Centralized provider catalog, styles, aspect ratios, and config status (`?verify=true` runs live auth checks).
- `GET /api/providers/status` — Dedicated live status endpoint (`?force=true` bypasses 60s cache).
- `POST /api/generate` — Validates inputs against provider capabilities and executes real generation.
- `GET /api/download` — Allowlisted CORS-safe HTTPS image download proxy.

---

## Known Limitations

- Cloudflare Workers AI `@cf/black-forest-labs/flux-1-schnell` produces 1:1 square images (1 per call) without a native `negative_prompt` field.
- Browser `localStorage` gallery history is local to the browser (~5 MB limit) and not synced across devices.
- Midjourney cannot be integrated without an authorized official public API.

---

## License

MIT License — built as a college demonstration project.
