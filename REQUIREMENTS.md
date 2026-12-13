# Project Requirements & Setup Commands

## 1. System Prerequisites
Install these tools on your PC before running the project:
- **Node.js**: `v20.x` LTS or newer (includes `npm` `v10+`) — https://nodejs.org/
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
All JavaScript packages are pinned in `frontend/package.json` and `frontend/package-lock.json`:

**Runtime Dependencies**
- `react` (`^19.3.1`)
- `react-dom` (`^19.3.1`)
- `react-router-dom` (`^7.18.7`)

**Development Dependencies**
- `vite` (`^8.4.0`)
- `@vitejs/plugin-react` (`^6.3.0`)
- `eslint` (`^10.15.0`)
- `@eslint/js` (`^10.0.1`)
- `eslint-plugin-react-hooks` (`^7.1.1`)
- `eslint-plugin-react-refresh` (`^0.5.8`)
- `globals` (`^17.14.0`)
- `@types/react` / `@types/react-dom` (`^19.3.0`)

---

## 3. Download, Install & Run Commands (Any PC)

```bash
# 1. Clone the repository
git clone https://github.com/pratttikkKk/Internship_project_B2B-SaaS.git
cd Internship_project_B2B-SaaS

# 2. Switch to the working branch (or pull latest)
git checkout feature/Pratik

# 3. Download/install all required packages
npm run setup
# (or: cd frontend && npm ci)

# 4. Run ESLint and verify production build
npm run lint
npm run build

# 5. Start the development server
npm run dev
```

Open in browser:
- Default workspace: `http://localhost:5173`
- ACME subdomain (Week 1 Wildcard UI): `http://acme.localhost:5173`
- Globex subdomain (Week 1 Wildcard UI): `http://globex.localhost:5173`
