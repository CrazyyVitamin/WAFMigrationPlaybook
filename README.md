# 🛡️ WAF Migration Playbook

An interactive, cross-cloud **Web Application Firewall (WAF) Migration Tracker** built with React + Vite. Guides security engineers through a structured 6-phase migration process with expandable CLI commands, progress tracking, and rule mapping tables.

---

## ✨ Features

| Feature | Details |
|---|---|
| **Migration Paths** | AWS → Azure, AWS → GCP, Azure → AWS, Azure → GCP, GCP → AWS, On-Prem → AWS, On-Prem → Azure |
| **5-Phase Checklist** | Discovery & Audit · Rule Mapping · Setup · Parallel Run · Cutover |
| **Inline CLI Commands** | Each task expands to show real AWS/Azure CLI, Terraform, and k6 commands |
| **Progress Tracking** | Per-phase progress bars + overall migration completion percentage |
| **Rule Mapping Table** | AWS WAF → Azure WAF equivalent rule mapping with DIRECT / PARTIAL / MANUAL badges |
| **Dark Terminal Theme** | JetBrains Mono font, `#0a0e1a` background, indigo/sky gradient accents |

---

## 🚀 Quick Start with Docker Compose

### Prerequisites

- [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed and running

### Run

```bash
# Clone / navigate to the project
cd UnderstandingWaf

# Build and start (first run takes ~1–2 minutes to build)
docker compose up -d

# Open in browser
open http://localhost:3000        # macOS
start http://localhost:3000       # Windows
xdg-open http://localhost:3000   # Linux
```

### Stop

```bash
docker compose down
```

### Rebuild after code changes

```bash
docker compose up -d --build
```

### View logs

```bash
docker compose logs -f waf-playbook
```

### Check container health

```bash
docker compose ps
```

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────┐
│               Docker Compose                    │
│                                                 │
│   ┌─────────────────────────────────────────┐   │
│   │  waf-playbook  (port 3000 → 80)         │   │
│   │                                         │   │
│   │   ┌──────────────────────────────────┐  │   │
│   │   │  nginx:1.25-alpine               │  │   │
│   │   │  ├── Gzip compression            │  │   │
│   │   │  ├── SPA fallback routing        │  │   │
│   │   │  ├── 1-year cache (hashed assets)│  │   │
│   │   │  └── Security headers            │  │   │
│   │   └──────────────────────────────────┘  │   │
│   │                                         │   │
│   │   Static files from Vite build:         │   │
│   │   /usr/share/nginx/html/dist/           │   │
│   └─────────────────────────────────────────┘   │
└─────────────────────────────────────────────────┘
```

### Multi-Stage Dockerfile

| Stage | Base Image | Purpose |
|---|---|---|
| `builder` | `node:20-alpine` | Install deps & run `vite build` |
| `runner` | `nginx:1.25-alpine` | Serve static output (~50 MB final image) |

---

## 🛠️ Local Development (without Docker)

```bash
# Install dependencies
npm install

# Start dev server with hot reload
npm run dev
# → http://localhost:5173

# Production build
npm run build

# Preview production build locally
npm run preview
# → http://localhost:4173
```

---

## 📁 Project Structure

```
UnderstandingWaf/
├── src/
│   ├── App.jsx          # Main WAF Migration Playbook component
│   ├── main.jsx         # React entry point
│   └── index.css        # Global reset & base styles
├── index.html           # HTML shell with SEO meta tags
├── vite.config.js       # Vite config (host: 0.0.0.0 for Docker)
├── package.json         # Node dependencies & scripts
├── Dockerfile           # Multi-stage build (node → nginx)
├── docker-compose.yml   # Compose service definition
├── nginx.conf           # Nginx SPA config with caching & security headers
├── .dockerignore        # Excludes node_modules, dist from build context
└── README.md            # This file
```

---

## 🔒 Security Headers (nginx)

The Nginx config adds the following response headers out of the box:

```
X-Frame-Options: SAMEORIGIN
X-Content-Type-Options: nosniff
X-XSS-Protection: 1; mode=block
Referrer-Policy: strict-origin-when-cross-origin
```

---

## 🗺️ Migration Path Coverage

| Path | Status |
|---|---|
| **AWS → Azure** | ✅ Fully implemented (5 phases, 25 tasks, 8-rule mapping) |
| **AWS → GCP** | ✅ Fully implemented (5 phases, 25 tasks, 8-rule mapping) |
| **Azure → AWS** | ✅ Fully implemented (5 phases, 25 tasks, 8-rule mapping) |
| **Azure → GCP** | ✅ Fully implemented (5 phases, 25 tasks, 8-rule mapping) |
| **GCP → AWS** | ✅ Fully implemented (5 phases, 25 tasks, 8-rule mapping) |
| **On-Prem → AWS** | ✅ Fully implemented (5 phases, 25 tasks, 8-rule mapping) |
| **On-Prem → Azure** | ✅ Fully implemented (5 phases, 25 tasks, 8-rule mapping) |
| **On-Prem → GCP** | ✅ Fully implemented (5 phases, 25 tasks, 8-rule mapping) |

---

## 📦 Tech Stack

| Layer | Technology |
|---|---|
| UI Framework | React 18 |
| Build Tool | Vite 6 |
| Styling | Vanilla CSS (inline + global) |
| Font | JetBrains Mono + Syne (Google Fonts) |
| Container | Docker (multi-stage) |
| Web Server | Nginx 1.25 Alpine |
| Orchestration | Docker Compose |

---

## 📄 License

MIT — use freely for internal migration projects.
