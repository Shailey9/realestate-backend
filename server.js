/* ============================================================
   Gurugram Realty — API server
   GET  /api/dashboard       real homepage data (stats, featured, localities, exchange offers)
   GET  /api/properties      list / filter / paginate (owner contact stripped)
   GET  /api/properties/:id  single property (bonus)
   POST /api/properties      submit a property (multipart, image upload, validated)
   ============================================================ */
'use strict';
const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const store = require('./store');
const { validateProperty } = require('./validate');

const UPLOAD_DIR = path.join(__dirname, 'uploads');
const FRONTEND_DIR = path.join(__dirname, '..');
const LOG_DIR = path.join(__dirname, 'logs');
const LOG_FILE = path.join(LOG_DIR, 'api.log');
const MAX_FILES = 10;
const MAX_FILE_SIZE = 8 * 1024 * 1024; // 8 MB

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });
if (!fs.existsSync(LOG_DIR)) fs.mkdirSync(LOG_DIR, { recursive: true });

/* ---- request logger: prints to console + appends to logs/api.log ---- */
function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const t = new Date().toISOString().slice(11, 19);
    const s = res.statusCode;
    const isApi = req.originalUrl.startsWith('/api');
    const plain = `${t}  ${String(s)}  ${req.method.padEnd(4)} ${req.originalUrl}  ${ms.toFixed(1)}ms`;
    // colour for terminal: 2xx green, 3xx cyan, 4xx yellow, 5xx red; API calls bold
    const col = s >= 500 ? 31 : s >= 400 ? 33 : s >= 300 ? 36 : 32;
    const tag = isApi ? '\x1b[1mAPI\x1b[0m ' : '    ';
    console.log(`${tag}\x1b[90m${t}\x1b[0m \x1b[${col}m${String(s)}\x1b[0m ${req.method.padEnd(4)} ${req.originalUrl} \x1b[90m${ms.toFixed(1)}ms\x1b[0m`);
    try { fs.appendFileSync(LOG_FILE, plain + '\n'); } catch { /* ignore */ }
  });
  next();
}

/* ---- helpers ---- */
const baseUrl = (req) => `${req.protocol}://${req.get('host')}`;

function cleanupFiles(files) {
  (files || []).forEach((f) => { try { fs.unlinkSync(f.path); } catch { /* ignore */ } });
}

const firstNum = (s) => { const m = String(s || '').match(/\d+/); return m ? Number(m[0]) : 0; };

function tagFor(p) {
  if (p.listingType === 'Exchange' || p.openToExchange) return 'Exchange';
  if (p.listingType === 'Rent' || p.listingType === 'Lease') return 'For Rent';
  if (/Office|Shop|Commercial/i.test(p.category || '')) return 'Commercial';
  if (/Plot|Land/i.test(p.category || '')) return 'Plot';
  return 'For Sale';
}

function areaText(p) {
  if (p.builtUp) return `${Number(p.builtUp).toLocaleString('en-IN')} sq.ft`;
  if (p.plotArea) return `${Number(p.plotArea).toLocaleString('en-IN')} sq.yd`;
  if (p.carpet) return `${Number(p.carpet).toLocaleString('en-IN')} sq.ft`;
  return '';
}

function shortCat(c) {
  return String(c || '').replace(' / Flat', '').replace(' / Land', '').replace(' / Villa', '');
}

function toCard(p) {
  const price = p.price || '';
  const unitMatch = price.match(/\/\s*(mo|month|yr|year)/i);
  return {
    id: p.id,
    tag: tagFor(p),
    price: price.replace(/\/\s*(mo|month|yr|year)/i, '').trim(),
    unit: unitMatch ? '/' + unitMatch[1].toLowerCase() : '',
    title: [p.bhk, shortCat(p.category)].filter(Boolean).join(' ') || p.addrLine || 'Property',
    loc: p.locality || '',
    beds: firstNum(p.bhk),
    baths: firstNum(p.bathrooms),
    area: areaText(p),
    img: (p.photos && p.photos[0] && p.photos[0].url) || null,
  };
}

function toSwap(p) {
  let topup = 'even swap';
  if (/pay/i.test(p.exchangeTopup || '')) topup = 'pays ' + (p.exchangeBudget || 'the difference');
  else if (/receive/i.test(p.exchangeTopup || '')) topup = 'receives ' + (p.exchangeBudget || 'the difference');
  const wantsType = p.exchangeFor && p.exchangeFor !== 'Open to any' ? shortCat(p.exchangeFor) : 'property';
  const wantsCfg = p.exchangeConfig && p.exchangeConfig !== 'Any' ? p.exchangeConfig : '';
  return {
    id: p.id,
    aL: 'Has', aT: [p.bhk, shortCat(p.category)].filter(Boolean).join(' ') || shortCat(p.category), aLoc: p.locality || '',
    bL: 'Wants', bT: [wantsCfg, wantsType].filter(Boolean).join(' '), bLoc: p.exchangeLocality || 'Open to areas',
    topup,
  };
}

function publicView(p) {
  // strip owner contact PII from anything public
  const { ownerPhone, ownerEmail, ...rest } = p;
  return { ...rest, card: toCard(p) };
}

/* ---- multer ---- */
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, UPLOAD_DIR),
  filename: (req, file, cb) => {
    const ext = (path.extname(file.originalname) || '').slice(0, 10).replace(/[^.\w]/g, '');
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`);
  },
});
const upload = multer({
  storage,
  limits: { files: MAX_FILES, fileSize: MAX_FILE_SIZE },
  fileFilter: (req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) cb(null, true);
    else cb(Object.assign(new Error('Only image files are allowed'), { status: 400 }));
  },
});

function createApp() {
  const app = express();
  app.set('trust proxy', true);
  app.use(requestLogger);
  app.use(cors());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));

  app.use('/uploads', express.static(UPLOAD_DIR));

  // Serve the frontend ONLY when it sits next to the server (monorepo / local dev).
  // In the standalone backend repo the frontend lives elsewhere (Netlify), so we skip this
  // and expose a small status page at '/'.
  const hasFrontend = fs.existsSync(path.join(FRONTEND_DIR, 'index.html'));
  if (hasFrontend) {
    app.use('/css', express.static(path.join(FRONTEND_DIR, 'css')));
    app.use('/js', express.static(path.join(FRONTEND_DIR, 'js')));
    app.get('/', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'index.html')));
    app.get('/property.html', (req, res) => res.sendFile(path.join(FRONTEND_DIR, 'property.html')));
  } else {
    app.get('/', (req, res) => res.json({
      service: 'gurugram-realty-api', status: 'ok',
      endpoints: ['/api/health', '/api/dashboard', '/api/properties', '/api/properties/:id'],
    }));
  }

  /* ---- health ---- */
  app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

  /* ---- dashboard ---- */
  app.get('/api/dashboard', (req, res) => {
    const list = store.active();
    const featured = list.slice(0, 6).map((p) => { const c = toCard(p); c.img = c.img; return c; });
    const exchangeOffers = list.filter((p) => p.openToExchange).slice(0, 6).map(toSwap);
    const base = ['Golf Course Road', 'DLF Phase 5', 'Sector 54', 'Sushant Lok', 'Cyber City',
      'Sohna Road', 'MG Road', 'Sector 57', 'South City', 'Nirvana Country', 'Sector 29', 'Palam Vihar', 'New Gurugram'];
    const localities = [...new Set([...store.distinctLocalities(), ...base])];
    res.json({ stats: store.stats(), featuredListings: featured, exchangeOffers, localities });
  });

  /* ---- list / filter ---- */
  app.get('/api/properties', (req, res) => {
    let list = store.active();
    const q = String(req.query.q || '').trim().toLowerCase();
    const listingType = String(req.query.listingType || '').trim();
    const category = String(req.query.category || '').trim();
    const locality = String(req.query.locality || '').trim().toLowerCase();
    const openToExchange = req.query.openToExchange;

    if (listingType) list = list.filter((p) => p.listingType === listingType);
    if (category) list = list.filter((p) => p.category === category);
    if (locality) list = list.filter((p) => String(p.locality || '').toLowerCase().includes(locality));
    if (openToExchange === 'true' || openToExchange === '1') list = list.filter((p) => !!p.openToExchange);
    if (q) {
      list = list.filter((p) => [p.addrLine, p.locality, p.category, p.description, p.bhk]
        .some((f) => String(f || '').toLowerCase().includes(q)));
    }

    const sort = String(req.query.sort || 'newest');
    list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    if (sort === 'oldest') list.reverse();

    let page = parseInt(req.query.page, 10); if (!Number.isFinite(page) || page < 1) page = 1;
    let limit = parseInt(req.query.limit, 10); if (!Number.isFinite(limit) || limit < 1) limit = 12;
    if (limit > 50) limit = 50;

    const total = list.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    const data = list.slice((page - 1) * limit, (page - 1) * limit + limit).map(publicView);
    res.json({ data, total, page, limit, pages });
  });

  /* ---- single ---- */
  app.get('/api/properties/:id', (req, res) => {
    const p = store.getById(req.params.id);
    if (!p || p.status !== 'active') return res.status(404).json({ error: 'not_found' });
    res.json({ data: publicView(p) });
  });

  /* ---- submit ---- */
  app.post('/api/properties', (req, res) => {
    upload.array('photos', MAX_FILES)(req, res, (err) => {
      if (err) {
        cleanupFiles(req.files);
        const status = err.status || 400;
        return res.status(status).json({ error: 'upload', message: err.message || 'Upload failed' });
      }
      const { valid, errors, value } = validateProperty(req.body);
      if (!valid) {
        cleanupFiles(req.files); // don't keep images for a rejected submission
        return res.status(422).json({ error: 'validation', errors });
      }
      const photos = (req.files || []).map((f) => ({
        filename: f.filename,
        url: `${baseUrl(req)}/uploads/${f.filename}`,
        originalName: f.originalname,
        size: f.size,
      }));
      const row = store.insert({ ...value, photos });
      res.status(201).json({ ok: true, id: row.id, data: publicView(row) });
    });
  });

  /* ---- unknown API route ---- */
  app.use('/api', (req, res) => res.status(404).json({ error: 'not_found', path: req.path }));

  /* ---- error handler (bad JSON, etc.) ---- */
  app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'bad_json', message: 'Malformed JSON body' });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'payload_too_large' });
    }
    const status = err.status || 500;
    res.status(status).json({ error: 'server_error', message: status === 500 ? 'Internal error' : err.message });
  });

  return app;
}

const app = createApp();

if (require.main === module) {
  const PORT = process.env.PORT || 4000;
  // bind to 0.0.0.0 so cloud proxies (Render etc.) can reach it over IPv4
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gurugram Realty API running on port ${PORT}`);
    console.log(`  GET  /api/dashboard`);
    console.log(`  GET  /api/properties`);
    console.log(`  POST /api/properties`);
    console.log(`Request logs -> console (above) and ${LOG_FILE}`);
    console.log(`Watch live with:  tail -f ${LOG_FILE}`);
  });
}

module.exports = { app, createApp };
