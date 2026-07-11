# Render Troubleshooting

## Build failed: `Could not read package.json`

If Render logs show something like this:

```text
Checking out commit 7060b136357ed988890c67c117b9ff0866861143 in branch main
Running build command 'npm install'
npm error enoent Could not read package.json
npm error path /opt/render/project/src/package.json
```

then Render is not deploying the commit that contains Revenue Atlas AI.

In this repository, the initial commit only had `.gitkeep`. The app files, including `package.json`, `server/index.js`, `render.yaml`, and the workbench UI, were added in later commits. If Render checks out the initial commit, `npm install` correctly fails because there is no `package.json` yet.

## Fix

Use one of these options:

1. **Best path:** merge the current PR into `main`, then click **Manual Deploy → Clear build cache & deploy** in Render.
2. **Temporary path:** change the Render service branch from `main` to the branch that contains the app files, then redeploy.
3. **Verification path:** in Render logs, confirm the checkout commit is the latest app commit, not the initial repository commit.

## What the successful deploy should see

When Render is pointed at the correct commit/branch, these files must exist at the repo root:

- `package.json`
- `server/index.js`
- `render.yaml`
- `data/seed.json`
- `data/life-insurance-resources.json`

Run this locally before deploying to verify the files Render needs are present:

```bash
npm run deploy:check
```

The expected Render settings are:

- **Service type:** Web Service
- **Runtime:** Node
- **Build command:** `npm install`
- **Start command:** `npm start`
- **Health check path:** `/api/healthz`
- **Persistent disk mount path:** `/var/data`
- **Environment variable:** `DATA_PATH=/var/data/store.json`

## Post-deploy checks

After a successful deploy, open:

- `/api/healthz` — should return `{ "ok": true, ... }`.
- `/app.html` — should open the Lead Revival Workbench.
- `/` — should open the personal CRM workspace.
- `/` — should open the public landing page.

## Exact current failure

For the exact `7060b13: Initialize repository` failure, use `docs/render-fix-now.md`.
