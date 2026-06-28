# Gurugram Realty — Backend API

Node + Express API for the Gurugram Realty site. Pure-JS dependencies only (no native
modules): `express`, `cors`, `multer`. Data is persisted to a JSON file with atomic writes
(`data/properties.json`), seeded on first run. Swap `store.js` for SQLite/Postgres later
without touching the routes.

## Run

```bash
cd server
npm install
npm start          # http://localhost:4000  (set PORT to change)
npm run dev        # auto-restart on changes
npm test           # ~670 negative + positive + integration cases
```

The server **also serves the frontend** (the `index.html`, `/css`, `/js` one level up), so in
production you can deploy this single Node app and everything is same-origin — the frontend's
`fetch('/api/...')` just works. (The static Netlify deploy keeps working too: when `/api` is
unreachable, the frontend falls back to built-in demo data.)

## Endpoints

### `GET /api/dashboard`
Real data for the homepage.
```json
{
  "stats": { "propertiesListed": 6, "happyFamilies": 1850, "sectorsCovered": 32, "yearsOfTrust": 15 },
  "featuredListings": [ { "id","tag","price","unit","title","loc","beds","baths","area","img" } ],
  "exchangeOffers":   [ { "id","aL","aT","aLoc","bL","bT","bLoc","topup" } ],
  "localities":       [ "Golf Course Road", "DLF Phase 5", ... ]
}
```

### `GET /api/properties`
List / filter / paginate. Owner phone & email are **never** returned.

Query params (all optional): `q`, `listingType`, `category`, `locality`, `openToExchange=true`,
`sort=newest|oldest`, `page` (≥1), `limit` (1–50, default 12). Invalid values are clamped, never error.
```json
{ "data": [ { ...property, "card": {...} } ], "total": 7, "page": 1, "limit": 12, "pages": 1 }
```

### `GET /api/properties/:id`
Single active property (owner contact stripped). `404` if not found.

### `POST /api/properties`
Submit a property. Accepts **`multipart/form-data`** (with `photos` image files, up to 10 × 8 MB)
or **`application/json`**. Server-side validation mirrors the form.

- `201` → `{ ok: true, id, data }` (contact stripped, image URLs under `/uploads/...`)
- `422` → `{ error: "validation", errors: { field: message, ... } }`
- `400` → `{ error: "upload" | "bad_json", message }` (non-image, too many/large files, malformed JSON)

Required: `ownerName`, `ownerPhone` (10 digits), `addrLine`, `locality`,
`listingType` (Sell/Rent/Lease/Exchange), `category`, `price`, `consent` (true).

## Validation (`validate.js`)
Pure, side-effect-free `validateProperty(body) -> { valid, errors, value }`. Enforces required
fields, 10-digit phone, strict email, 6-digit pincode, numeric ranges, enum whitelists for all
dropdowns, length caps, and amenity limits. Hardened against non-object input and prototype
pollution (verified by the test suite).

## Tests
`npm test` runs `test/run-tests.js` — ~670 cases across three layers:
1. **Unit** — every required/optional field's negative variants (bad phone/email/pincode formats,
   invalid enums, out-of-range/non-numeric numbers, length caps) + matching positives.
2. **Fuzz / robustness** — ~170 random/junk payloads, non-object inputs, and prototype-pollution
   attempts; the validator must never throw and must not pollute `Object.prototype`.
3. **HTTP integration** — live Express app: malformed JSON, unknown routes/methods, pagination
   clamping, multipart upload limits (non-image / too many / oversized), and a privacy sweep
   confirming owner contact is never leaked.

## Deploying the full stack
Push `REP/` to any Node host (Render, Railway, Fly.io, a VPS). Start command `node server/server.js`,
publish dir is the repo root. Persist `server/data/` and `server/uploads/` with a volume. Then either
serve the frontend from this app (default) or, if the frontend stays on Netlify, set
`window.GR_API_BASE` in `index.html` to this API's origin.
