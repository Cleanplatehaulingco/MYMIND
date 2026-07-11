# Render Deployment Guide

Use **Render Web Service** for Revenue Atlas AI.

Do **not** choose Static Site for the main app. The workbench is not only HTML/CSS/JS; it also needs the Node server in `server/index.js` for `/api/*` endpoints, lead scoring, reports, calculator assist, compliance review, and the JSON-backed demo store.

## Fastest path from the Render dashboard

1. Click **New**.
2. Choose **Web Service**.
3. Connect the GitHub repo that contains this project.
4. Use these settings:
   - **Runtime:** Node
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - **Health Check Path:** `/api/healthz`
   - **Environment Variable:** `NODE_ENV=production`
   - **Environment Variable:** `DATA_PATH=/var/data/store.json`
5. Add a persistent disk:
   - **Name:** `revenue-atlas-data`
   - **Mount path:** `/var/data`
   - **Size:** `1 GB`
6. Deploy.
7. After deploy, open:
   - `/api/healthz` to confirm the server is healthy.
   - `/` or `/app.html` to use the personal CRM and dialer workspace.
   - `/app.html` to demo the workbench.
   - `/` to view the public landing page.

## Blueprint path

This repo includes `render.yaml`. If you use **New → Blueprint**, Render can read the service settings, health check, env vars, and persistent disk from the file.

Manual Web Service is still fine and is the clearest option from the screenshot.

## If Render says `package.json` is missing

That means Render is deploying the wrong commit/branch or wrong root directory. Check the log line that says `Checking out commit ... in branch ...`. If it points at the initial repository commit, merge the current app PR into `main` or change the Render service branch to the branch that contains `package.json`, then redeploy. See `docs/render-troubleshooting.md`.

If Render specifically says **Deploy failed for `7060b13: Initialize repository`**, follow `docs/render-fix-now.md`.

## Why the persistent disk matters

The demo server writes lead state, imports, approvals, outcomes, campaigns, and audit events to `DATA_PATH`. Without a disk, Render instances use ephemeral storage and demo data can reset during restarts or deploys.

## Important production note

The current JSON store is good for demos, pilots, and founder validation. Before real multi-tenant production, replace it with Postgres, add tenant authentication, configure encrypted secrets, and enforce agency/carrier compliance review.
