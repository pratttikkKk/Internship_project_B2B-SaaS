# TenantOS — Multi-Tenant B2B SaaS Platform

Collaborative internship project implementing a multi-tenant B2B SaaS web application.

## Current Status (Week 1 — Frontend & Wildcard Routing)
- **Wildcard UI (Completed):** React Router reads `window.location.host` (and optional `?tenant=` query parameter) to resolve the active tenant and render the corresponding tenant login screen (`TenantOS`, `ACME Technologies`, `Globex Solutions`), including unknown-subdomain fallback handling.
- **Dashboard & Workspace Pages (Frontend Demo Mode):** Protected routes for `/dashboard`, `/tenants`, `/users`, `/projects`, `/analytics`, and `/settings` running with sample client-side data (backend integration will be connected in upcoming weeks).
- **CI Ready:** Includes GitHub Actions workflow (`.github/workflows/ci.yml`) that runs `npm ci`, `eslint`, and `vite build` on pushes and pull requests.

---

## Project Structure

```text
Internship_project_B2B-SaaS/
├── .github/
│   └── workflows/
│       └── ci.yml                  # GitHub Actions CI (lint, build, artifact upload)
├── frontend/
│   ├── public/                     # Static public assets
│   ├── src/
│   │   ├── assets/                 # Images and SVG assets
│   │   ├── components/             # Layout, Navbar, Sidebar, ProtectedRoute, Statcard
│   │   ├── config/
│   │   │   └── tenantconfig.js     # Tenant branding metadata (acme, globex, default)
│   │   ├── pages/                  # Login, Dashboard, Tenants, Users, Projects, Analytics, Settings
│   │   ├── services/
│   │   │   └── tenantservice.js    # Wildcard host & subdomain tenant resolution
│   │   ├── App.jsx                 # React Router routes
│   │   ├── index.css               # Global styles & light/dark theme variables
│   │   └── main.jsx                # React entrypoint
│   ├── eslint.config.js            # ESLint flat configuration
│   ├── index.html
│   ├── package.json
│   ├── package-lock.json
│   └── vite.config.js              # Vite configuration with wildcard .localhost support
├── .gitignore
├── package.json                    # Root helper scripts
├── REQUIREMENTS.md                 # Prerequisites, dependency list, and setup commands
└── README.md
```

---

## Quick Start (Run on Any PC)

> See [REQUIREMENTS.md](./REQUIREMENTS.md) for system prerequisites and full dependency details.

### 1. Clone & Install
```bash
git clone https://github.com/pratttikkKk/Internship_project_B2B-SaaS.git
cd Internship_project_B2B-SaaS
git checkout feature/Pratik
npm run setup
```
*(If `npm ci` fails because `package-lock.json` is out of sync in your environment, run `npm --prefix frontend install`.)*

### 2. Start the App
```bash
npm run dev
```

### 3. Test Week 1 Wildcard Subdomain Routing
Once Vite starts on port `5173`, test tenant login screens using any of the following methods:
- **Subdomain URLs (Recommended):**
  - Default TenantOS: `http://localhost:5173`
  - ACME Technologies: `http://acme.localhost:5173`
  - Globex Solutions: `http://globex.localhost:5173`
  - Unknown subdomain fallback test: `http://demo.localhost:5173`
- **Query Parameter:** `http://localhost:5173/?tenant=acme` or `http://localhost:5173/?tenant=globex`
- **In-Page Switcher:** Click the tenant preview pills at the bottom of the login card.

After signing in (any valid email format and password in frontend demo mode), you are routed to `/dashboard`.

---

## Available Scripts (from Repo Root)

| Command | Description |
| --- | --- |
| `npm run setup` | Clean-installs `frontend` dependencies (`npm ci`) |
| `npm run dev` | Starts Vite development server (`http://localhost:5173`) |
| `npm run lint` | Runs ESLint across `frontend/src` |
| `npm run build` | Builds production bundle into `frontend/dist` |
| `npm run preview` | Previews the production build locally |

---

## Git Workflow (Team Collaboration)

```bash
git status
git checkout feature/Pratik
git add .
git commit -m "feat: structure frontend project and complete week 1 wildcard UI"
git push -u origin feature/Pratik
```
