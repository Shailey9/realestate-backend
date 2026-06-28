# Deploying the Gurugram Realty backend (free, for testing)

Standalone Node/Express API. The frontend lives in a separate repo (`realestate`, on Netlify)
and calls this API via `window.GR_API_BASE`.

## Free-tier caveats (fine for testing)
- Render free service **sleeps after ~15 min idle**; next request wakes it (~30–60s cold start).
- Filesystem is **ephemeral** — submitted properties + uploaded images **reset on every
  redeploy/restart/sleep** (store reseeds on boot). For durable data, add a Render persistent
  disk (paid) or a managed DB later.

## Steps (Render + GitHub)
1. Push this folder to **https://github.com/Shailey9/realestate-backend.git** (see below).
2. On **https://render.com** → **New + → Blueprint** → pick `realestate-backend` → **Apply**.
   Render reads `render.yaml`, runs `npm install`, starts `node server.js`.
3. After build, you get a URL like `https://realestate-backend.onrender.com`:
   - `/api/health`    → `{"ok":true}`
   - `/api/dashboard` → live JSON
   - `/`              → API status JSON (no frontend in this repo)
4. **Point the frontend at it:** in the `realestate` repo, edit `index.html`:
   ```html
   <script>window.GR_API_BASE = 'https://realestate-backend.onrender.com';</script>
   ```
   Commit + let Netlify redeploy. CORS is already open, so the Netlify site can call this API.

## Push
```bash
cd /home/sahiljain/realestate-backend
git push -u origin main      # remote already set to realestate-backend.git
```

## Run / test locally
```bash
npm install
npm start      # http://localhost:4000  (serves API; '/' returns status JSON)
npm test       # ~670-case suite
```
