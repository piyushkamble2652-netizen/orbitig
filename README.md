# OrbitIG — 3D Solar System Instagram Creator OS

**Live Production App:** https://orbitig.axiom-co.workers.dev

OrbitIG is an interactive **3D Solar System Creator Operating System** for running an Instagram page end-to-end. Your Instagram account sits at the center as a radiant, animated WebGL Star, orbited by **8 bespoke procedurally textured 3D planets** — each opening into a calm, 3-layer editorial workspace.

---

## Core Architecture

- **Central Star = Official Meta Instagram Login (`graph.instagram.com/v22.0`)**: Connects your own Creator/Business Instagram account directly via Meta OAuth 2.0 or a 60-day Meta Dashboard token to sync your profile, Reels, and private Insights (`reach`, `saved`, `shares`, `views`, `ig_reels_avg_watch_time`) — zero scraping of your main account.
- **Competitors & Swipe Vault = Agent-Reach + Cloud Web Fetcher**: Dedicated to researching niche competitors (`03 RIVALS`) and dissecting cross-platform inspiration URLs (`04 SWIPE` — Instagram, YouTube, X, Reddit, Web).
- **Dual Theme Observatory**:
  - **Dark Cosmic Observatory** (velvet indigo-obsidian + frosted glass)
  - **Light Luminous Prism** (pearl cerulean/lavender/rose-peach atmospheric glow)
- **8 Connected Creator OS Planets**:
  1. **Brand DNA** — Auto-detected niche, audience, tone, pillars & hashtags (customizable)
  2. **Reel Analytics** — Private Meta Insights, Recharts trends & viral outlier detection
  3. **Competitors** — Niche rival tracking, outlier teardowns & 1-click *Steal Structure*
  4. **Swipe Vault** — Paste any Reel/YouTube/X/Reddit link to dissect & remix
  5. **Reel Ideas** — Viral-scored idea queue + BYOK/Heuristic AI generator
  6. **Script Studio** — Distraction-free teleprompter canvas (Hook 0–3s spotlight, spoken-duration estimator @ 150 WPM, collapsible B-Roll / Hook / DNA helpers)
  7. **Drafts Pipeline** — Focused 3-stage flow (with full 6-stage Kanban toggle), checklists & caption composer
  8. **Calendar & Hooks Vault** — Monthly publishing schedule + editorial winning hooks library

---

## Tech Stack

- **Frontend:** React 18, TypeScript, Vite, Three.js (custom GLSL shaders + procedural planet textures), Recharts, Lucide Icons, `Bricolage Grotesque` + `Fraunces` + `Plus Jakarta Sans` + `JetBrains Mono`
- **Production Backend:** Cloudflare Workers (`Hono`) + Cloudflare D1 (SQLite) + Workers Static Assets
- **Local Development Backend:** Node.js 24 (`node:sqlite` + Express) + optional local `Panniantong/Agent-Reach` CLI bridge

---

## Quick Start (Local Development)

```bash
npm install
npm run dev
```

- Frontend: `http://localhost:5173`
- Local API: `http://127.0.0.1:4175`

### Typecheck, Test & Deploy to Cloudflare Workers

```bash
npm run typecheck
npm run test
npm run cf:deploy
```

---

## Connecting Your Real Instagram Account (Meta Login)

1. Switch your Instagram account to a free **Creator** or **Business** account.
2. Create an app in [Meta for Developers](https://developers.facebook.com/apps/) and add **Instagram → API setup with Instagram login**.
3. Either:
   - **Fastest (60-Day Token):** Click **Generate token** in Meta App Dashboard and paste it into OrbitIG's **`+ Plug In → Login with Instagram (Meta)`** modal.
   - **Full OAuth Popup:** Add `https://orbitig.axiom-co.workers.dev/api/integrations/meta/oauth/callback` as your **Valid OAuth Redirect URI** in Meta App Dashboard, save your Instagram App ID + Secret in OrbitIG, and click **Continue with Instagram**.

---

## Contributing

The `main` branch is protected — direct pushes are disabled. To suggest improvements:

1. Fork this repository
2. Create a feature branch (`git checkout -b feat/your-idea`)
3. Commit your changes and open a **Pull Request** targeting `main`
