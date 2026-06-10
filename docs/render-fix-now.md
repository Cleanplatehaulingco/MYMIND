# Fix Render Deploy Failed for `7060b13: Initialize repository`

Render is failing because it is deploying this commit:

```text
7060b13 Initialize repository
```

That commit only contains `.gitkeep`. It does **not** contain `package.json`, `server/index.js`, `render.yaml`, or the Revenue Atlas AI app files. Render cannot run `npm install` from that commit, so the deploy fails before the app starts.

## The exact fix

You need Render to deploy a commit that contains the app files. The current app commit is newer than `7060b13` and contains the full MVP.

### Option A — best fix: merge the app PR into `main`

1. Open GitHub.
2. Go to the current Revenue Atlas AI pull request.
3. Click **Merge pull request**.
4. Confirm the merge into `main`.
5. Go back to Render.
6. Open the failed Web Service.
7. Click **Manual Deploy**.
8. Click **Clear build cache & deploy**.
9. In the new logs, confirm Render is **not** checking out `7060b13` anymore.

### Option B — temporary fix: deploy the app branch

Use this if you do not want to merge into `main` yet.

1. Open the Render Web Service.
2. Go to **Settings**.
3. Find the Git branch setting.
4. Change the branch from `main` to the branch that contains `package.json` and the app files.
5. Save.
6. Click **Manual Deploy** → **Clear build cache & deploy**.

## How to know it is fixed

A good Render deploy will not fail at `npm install`. It should see these files at the repo root:

- `package.json`
- `server/index.js`
- `render.yaml`
- `data/seed.json`
- `data/life-insurance-resources.json`

After the deploy succeeds, open:

- `/api/healthz`
- `/app.html`
- `/`

## If it still fails

Check the first deploy log lines. If the log still says:

```text
Checking out commit 7060b13... in branch main
```

then Render is still on the empty initial commit. The app code has not reached the branch Render is deploying.
