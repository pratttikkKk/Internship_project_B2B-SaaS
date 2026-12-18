# Project Requirements & Setup Commands

## 1. System Prerequisites
Install these tools on your PC before running the project:
- **Node.js**: `v20.x` LTS or newer (includes `npm` `v10+`) — https://nodejs.org/
- **MongoDB**: Local MongoDB Community Server (`127.0.0.1:27017`) or MongoDB Atlas URI
- **Git**: latest version — https://git-scm.com/
- **Browser**: Chrome, Edge, or Firefox (supports `*.localhost` wildcard subdomains out of the box)

Verify your environment:
```bash
node -v
npm -v
git --version
```

---

## 2. Application Dependencies
- **Backend** (`backend/package.json`): `express`, `mongoose`, `dotenv` (dev/test: `jest`, `supertest`)
- **Frontend** (`frontend/package.json`): `react`, `react-dom`, `react-router-dom` (dev: `vite`, `@vitejs/plugin-react`, `eslint`)

---

## 3. Download, Install, Seed & Run Commands (Any PC)

```bash
# 1. Clone the repository and fetch all branches
git clone https://github.com/pratttikkKk/Internship_project_B2B-SaaS.git
cd Internship_project_B2B-SaaS
git fetch --all

# 2. Switch to the integrated branch (or merge it into your feature branch)
git checkout feature/Pratik
git pull origin feature/Pratik

# 3. Install backend + frontend dependencies, create backend/.env, and seed MongoDB
npm run setup

# 4. Run tests, lint, and production build checks
npm test
npm run lint
npm run build

# 5. Start both Express backend (port 4000) and Vite frontend (port 5173)
npm run dev
```

Open in browser:
- Platform Root Portal: `http://localhost:5173`
- ACME Subdomain (Week 1 Wildcard UI): `http://acme.localhost:5173`
- Globex Subdomain (Week 1 Wildcard UI): `http://globex.localhost:5173`
- Company A / Company B: `http://company-a.localhost:5173` / `http://company-b.localhost:5173`
- Demo Login Password for seeded owners: `Admin@123456!` (e.g. `admin@acme.com`, `admin@globex.com`)
