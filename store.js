/* ============================================================
   Gurugram Realty — JSON file data store (no native deps)
   Atomic writes, in-memory cache, seeded on first run.
   Swap this module for SQLite/Postgres later without touching routes.
   ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'properties.json');

/* business metrics that aren't derived from submissions (editable) */
const SETTINGS = { happyFamilies: 1850, sectorsCovered: 32, yearsOfTrust: 15 };

const U = (id) => `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=1400&q=80`;
const imgs = (...ids) => ids.map((id) => ({ url: U(id) }));

function seed() {
  const now = Date.now();
  const mk = (i, o) => Object.assign({
    id: 'seed-' + (i + 1),
    createdAt: new Date(now - i * 3600_000).toISOString(),
    status: 'active', featured: true,
    ownerName: 'Gurugram Realty', ownerPhone: '9999900000', ownerEmail: '', ownerType: 'Agent / Broker',
    city: 'Gurugram', state: 'Haryana', pincode: '', landmark: '',
    bhk: '', bathrooms: '', balconies: '', furnishing: '', builtUp: '', carpet: '', plotArea: '',
    floorNo: '', totalFloors: '', facing: '', ageProperty: '', possession: '', possessionDate: '',
    ownership: '', parking: '', maintenance: '', negotiable: false, amenities: [],
    openToExchange: false, exchangeFor: '', exchangeConfig: '', exchangeLocality: '',
    exchangeDirection: '', exchangeTopup: '', exchangeBudget: '', exchangeNotes: '', description: '',
  }, o);

  return [
    mk(0, {
      addrLine: 'DLF The Crest, Tower B', locality: 'Golf Course Road', listingType: 'Sell',
      category: 'Apartment / Flat', bhk: '3 BHK', bathrooms: '3', balconies: '2', builtUp: '1750',
      carpet: '1480', floorNo: '18', totalFloors: '38', furnishing: 'Semi-furnished', facing: 'North-East',
      ageProperty: '1-5 yrs', possession: 'Ready to move', ownership: 'Freehold', parking: '2 Covered',
      price: '₹2.4 Cr', maintenance: '4500', negotiable: true,
      amenities: ['Lift', 'Power Backup', '24x7 Security', 'Swimming Pool', 'Gym', 'Club House', 'Park / Garden'],
      description: 'A bright, high-floor 3 BHK in one of Golf Course Road’s most sought-after towers, with skyline views, a large wrap-around balcony and premium club amenities a lift ride away.',
      photos: imgs('1512917774080-9991f1c4c750', '1600585154340-be6161a56a0c', '1568605114967-8130f3a36994', '1605276374104-dee2a0ed3cd6'),
      openToExchange: true, exchangeFor: 'Independent House / Villa', exchangeConfig: '4 BHK',
      exchangeLocality: 'Sushant Lok', exchangeDirection: 'Upgrade (bigger / costlier)',
      exchangeTopup: 'I can pay the difference', exchangeBudget: 'up to 1.5 Cr',
    }),
    mk(1, {
      addrLine: 'Central Park Resorts', locality: 'Sector 54', listingType: 'Rent',
      category: 'Apartment / Flat', bhk: '2 BHK', bathrooms: '2', balconies: '1', builtUp: '1250',
      floorNo: '9', totalFloors: '22', furnishing: 'Fully furnished', facing: 'East',
      ageProperty: '5-10 yrs', possession: 'Ready to move', parking: '1 Covered',
      price: '₹85,000/mo', maintenance: '3000',
      amenities: ['Lift', 'Power Backup', '24x7 Security', 'Gym', 'Kids Play Area', 'Modular Kitchen'],
      description: 'Fully-furnished 2 BHK in a resort-style gated society on the Golf Course Road extension — move-in ready with modular kitchen, ACs and wardrobes.',
      photos: imgs('1568605114967-8130f3a36994', '1600585154340-be6161a56a0c', '1512917774080-9991f1c4c750'),
    }),
    mk(2, {
      addrLine: 'Sushant Lok Phase 1', locality: 'Sushant Lok', listingType: 'Sell',
      category: 'Independent House / Villa', bhk: '4 BHK', bathrooms: '5', balconies: '3', plotArea: '320',
      builtUp: '4200', floorNo: '', totalFloors: '3', furnishing: 'Semi-furnished', facing: 'East',
      ageProperty: '5-10 yrs', possession: 'Ready to move', ownership: 'Freehold', parking: 'Covered + Open',
      price: '₹5.1 Cr', negotiable: true,
      amenities: ['Power Backup', '24x7 Security', 'Park / Garden', 'CCTV', 'Gated Community', 'Vaastu Compliant'],
      description: 'Sprawling independent villa on a 320 sq.yd freehold plot with private lawn, modular kitchen and four en-suite bedrooms — a rare end-unit in Sushant Lok.',
      photos: imgs('1605276374104-dee2a0ed3cd6', '1600585154340-be6161a56a0c', '1545324418-cc1a3fa10c00', '1512917774080-9991f1c4c750'),
      openToExchange: true, exchangeFor: 'Apartment / Flat', exchangeConfig: '3 BHK',
      exchangeLocality: 'Golf Course Ext', exchangeDirection: 'Downgrade (smaller / free up cash)',
      exchangeTopup: 'I expect to receive the difference', exchangeBudget: '',
    }),
    mk(3, {
      addrLine: 'Cyber City, DLF Phase 2', locality: 'DLF Phase 2', listingType: 'Lease',
      category: 'Office Space', bathrooms: '2', builtUp: '1100', floorNo: '11', totalFloors: '20',
      furnishing: 'Fully furnished', possession: 'Ready to move', parking: '2 Covered', price: '₹1.2 Cr',
      maintenance: '12000',
      amenities: ['Lift', 'Power Backup', '24x7 Security', 'CCTV', 'Visitor Parking'],
      description: 'Plug-and-play furnished office in the heart of Cyber City with 24x7 access, power backup and metro connectivity at the doorstep.',
      photos: imgs('1497366754035-f200968a6e72', '1600596542815-ffad4c1539a9', '1545324418-cc1a3fa10c00'),
    }),
    mk(4, {
      addrLine: 'Premium Builder Floor', locality: 'DLF Phase 4', listingType: 'Sell',
      category: 'Builder Floor', bhk: '4 BHK', bathrooms: '4', balconies: '2', builtUp: '2400',
      floorNo: '2', totalFloors: '4', furnishing: 'Unfurnished', facing: 'West',
      ageProperty: 'New (0-1 yr)', possession: 'Ready to move', ownership: 'Freehold', parking: '1 Covered',
      price: '₹3.6 Cr', negotiable: true,
      amenities: ['Power Backup', '24x7 Security', 'Modular Kitchen', 'Park / Garden', 'CCTV'],
      description: 'Brand-new, never-occupied builder floor with private terrace rights, imported fittings and a stilt parking — in the leafy lanes of DLF Phase 4.',
      photos: imgs('1600596542815-ffad4c1539a9', '1512917774080-9991f1c4c750', '1600585154340-be6161a56a0c'),
      openToExchange: true, exchangeFor: 'Independent House / Villa', exchangeConfig: 'Any',
      exchangeLocality: 'Sushant Lok', exchangeDirection: 'Similar value (lateral swap)',
      exchangeTopup: 'Prefer an even swap', exchangeBudget: '',
    }),
    mk(5, {
      addrLine: 'Residential Plot', locality: 'Sector 57', listingType: 'Sell',
      category: 'Plot / Land', plotArea: '250', facing: 'North', ownership: 'Freehold',
      possession: 'Ready to move', price: '₹2.0 Cr', negotiable: true,
      amenities: ['Gated Community', 'Park / Garden', 'Water Supply 24x7'],
      description: 'Approved 250 sq.yd residential plot in a gated sector with wide roads, parks and clear freehold title — ready to build your dream home.',
      photos: imgs('1500382017468-9049fed747ef', '1545324418-cc1a3fa10c00'),
    }),
  ];
}

let cache = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}
function load() {
  if (cache) return cache;
  ensureDir();
  if (fs.existsSync(DATA_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
      cache = Array.isArray(parsed) ? parsed : [];
    } catch { cache = []; }
  } else {
    cache = seed();
    persist();
  }
  return cache;
}
function persist() {
  ensureDir();
  const tmp = DATA_FILE + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2));
  fs.renameSync(tmp, DATA_FILE); // atomic on same filesystem
}

/* ---- public API ---- */
function all() { return load().slice(); }
function active() { return load().filter(p => p.status === 'active'); }
function getById(id) { return load().find(p => p.id === id) || null; }

function insert(record) {
  const list = load();
  const row = Object.assign({
    id: crypto.randomUUID ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'),
    createdAt: new Date().toISOString(),
    status: 'active',
    featured: false,
  }, record);
  list.unshift(row); // newest first
  persist();
  return row;
}

function distinctLocalities() {
  const set = new Set();
  for (const p of active()) if (p.locality) set.add(String(p.locality).trim());
  return [...set].filter(Boolean);
}

function stats() {
  return {
    propertiesListed: active().length,
    happyFamilies: SETTINGS.happyFamilies,
    sectorsCovered: SETTINGS.sectorsCovered,
    yearsOfTrust: SETTINGS.yearsOfTrust,
  };
}

/* test helper — reset the store to a clean seeded state */
function _resetForTests() {
  cache = seed();
  try { persist(); } catch { /* ignore */ }
  return cache;
}

module.exports = { all, active, getById, insert, distinctLocalities, stats, SETTINGS, _resetForTests, DATA_FILE };
