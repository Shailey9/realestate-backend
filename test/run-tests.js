/* ============================================================
   Gurugram Realty — negative-case test suite (~500+ cases)
   Layers:
     A. Unit tests against validateProperty (field-level negatives + positives)
     B. Fuzz / robustness (arbitrary junk must never throw, no proto pollution)
     C. Full HTTP integration negatives against the live Express app
   Run: node test/run-tests.js
   ============================================================ */
'use strict';
const assert = require('assert');
const V = require('../validate');
const { validateProperty, NUMERIC_FIELDS } = V;
const { createApp } = require('../server');
const store = require('../store');

let pass = 0, fail = 0, total = 0;
const failures = [];
function check(name, cond) {
  total++;
  if (cond) pass++;
  else { fail++; failures.push(name); }
}
function noThrow(name, fn) {
  total++;
  try { fn(); pass++; } catch (e) { fail++; failures.push(`${name} :: threw ${e && e.message}`); }
}

const base = () => ({
  ownerName: 'Asha Verma', ownerPhone: '9876543210', addrLine: 'Tower A, Sector X',
  locality: 'Sector 99', listingType: 'Sell', category: 'Apartment / Flat',
  price: '₹1.2 Cr', consent: 'on',
});
const withField = (f, v) => { const b = base(); if (v === undefined) delete b[f]; else b[f] = v; return b; };
const invalidField = (label, body, field) => {
  const r = validateProperty(body);
  check(label, r.valid === false && !!r.errors[field]);
};
const validBody = (label, body) => {
  const r = validateProperty(body);
  check(label, r.valid === true);
  if (!r.valid) failures.push(`  (expected valid) ${label}: ${JSON.stringify(r.errors)}`);
};

/* ============================================================
   A. UNIT — required fields missing / empty / whitespace / too long
   ============================================================ */
const requiredText = ['ownerName', 'addrLine', 'locality', 'price'];
for (const f of requiredText) {
  invalidField(`required ${f} undefined`, withField(f, undefined), f);
  invalidField(`required ${f} null`, withField(f, null), f);
  invalidField(`required ${f} empty`, withField(f, ''), f);
  invalidField(`required ${f} spaces`, withField(f, '     '), f);
  invalidField(`required ${f} tabs/newlines`, withField(f, '\t\n  '), f);
}
invalidField('required listingType empty', withField('listingType', ''), 'listingType');
invalidField('required listingType undefined', withField('listingType', undefined), 'listingType');
invalidField('required category empty', withField('category', ''), 'category');
invalidField('required category undefined', withField('category', undefined), 'category');
invalidField('required ownerPhone empty', withField('ownerPhone', ''), 'ownerPhone');
invalidField('required ownerPhone undefined', withField('ownerPhone', undefined), 'ownerPhone');

/* consent falsy variants */
for (const c of ['', '0', 'false', 'no', 'off', undefined, null, false, 0, 'False', 'NO']) {
  invalidField(`consent falsy [${String(c)}]`, withField('consent', c), 'consent');
}

/* ============================================================
   A. UNIT — phone formats
   ============================================================ */
const badPhones = [];
for (const len of [1, 2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 13, 14, 15]) badPhones.push('9'.repeat(len));
badPhones.push('abcdefghij', '98765-4321', '+919876543210', '98765 4321', '98765.4321',
  'nineone123', '98765432a1', '()9876543', '98765432101234', '12,3456789', '#987654321',
  '٩٨٧٦٥٤٣٢١٠', '9876543210 ext', 'tel:9876543210');
for (const p of badPhones) invalidField(`phone bad [${p}]`, withField('ownerPhone', p), 'ownerPhone');
/* valid phones (internal spaces are normalised away) */
for (const p of ['9876543210', '0000000000', '1234567890', '  9876543210  ', '9876 543 210']) validBody(`phone ok [${p.trim()}]`, withField('ownerPhone', p));

/* ============================================================
   A. UNIT — email formats
   ============================================================ */
const badEmails = ['plainaddress', '@no-local.com', 'no-at.example.com', 'spaces in@x.com',
  'two@@at.com', 'trailing@dot.', 'a@b', 'a@b@c.com', 'name@.com', 'name@com', '@.com',
  'a b@c.com', 'a@ b.com', 'a@b .com', 'a@b,c.com', 'a@-.com'.replace('-', ' '), 'café@@x.y',
  'x@x@x', 'john..doe@x', 'john@x..y'.replace('..', ' '), '"q"@x', '<a@b.com>', 'a@b.c d',
  'a@b.com;rm -rf'];
for (const e of badEmails) invalidField(`email bad [${e}]`, withField('ownerEmail', e), 'ownerEmail');
for (const e of ['a@b.co', 'john.doe@example.in', 'x+y@z.io', '']) validBody(`email ok [${e}]`, withField('ownerEmail', e));

/* ============================================================
   A. UNIT — pincode
   ============================================================ */
const badPins = [];
for (const len of [1, 2, 3, 4, 5, 7, 8, 9, 10]) badPins.push('1'.repeat(len));
badPins.push('12a456', 'abcdef', '12 345', '1234e5', '-12345', '12.345', '१२३४५६', '12345!', '0x1234');
for (const p of badPins) invalidField(`pincode bad [${p}]`, withField('pincode', p), 'pincode');
for (const p of ['122001', '000000', '999999', '']) validBody(`pincode ok [${p}]`, withField('pincode', p));

/* ============================================================
   A. UNIT — listingType / category invalid values
   ============================================================ */
for (const v of ['sell', 'SELL', 'Buy', 'Sale', 'lease', 'rentt', 'xyz', '0', 'null', 'Sell;', 'EXCHANGE', 'rent']) {
  invalidField(`listingType bad [${v}]`, withField('listingType', v), 'listingType');
}
for (const v of V.LISTING_TYPES) validBody(`listingType ok [${v}]`, withField('listingType', v));
for (const v of ['apartment', 'Flat', 'Villa', 'plot', 'house', 'office', 'random', 'Apartment/Flat', 'commercial']) {
  invalidField(`category bad [${v}]`, withField('category', v), 'category');
}
for (const v of V.CATEGORIES) validBody(`category ok [${v}]`, withField('category', v));

/* ============================================================
   A. UNIT — optional enum fields invalid + valid
   ============================================================ */
const enumFields = {
  ownerType: V.OWNER_TYPES, bhk: V.BHK, furnishing: V.FURNISHING, facing: V.FACING,
  possession: V.POSSESSION, ownership: V.OWNERSHIP, ageProperty: V.AGE,
  exchangeFor: V.EXCHANGE_FOR, exchangeConfig: V.EXCHANGE_CONFIG,
  exchangeDirection: V.EXCHANGE_DIRECTION, exchangeTopup: V.EXCHANGE_TOPUP,
};
for (const [field, allowed] of Object.entries(enumFields)) {
  const junks = [field + '_bad', 'ZZZ', allowed[0].toLowerCase() + 'x', '12345', 'null', '<script>', 'true'];
  for (const j of junks) invalidField(`enum ${field} bad [${j}]`, withField(field, j), field);
  for (const v of allowed) validBody(`enum ${field} ok [${v}]`, withField(field, v));
  validBody(`enum ${field} empty ok`, withField(field, ''));
}

/* ============================================================
   A. UNIT — numeric fields
   ============================================================ */
for (const [field, rule] of Object.entries(NUMERIC_FIELDS)) {
  const junk = ['abc', '1.2.3', 'Infinity', '1e400', 'NaN', '--1', '1,000', 'foo', '0x10z'];
  const neg = field === 'floorNo' ? '-50' : '-5';
  const over = String((rule.max != null ? rule.max : 1e7) + 1);
  for (const j of junk) invalidField(`num ${field} bad [${j}]`, withField(field, j), field);
  invalidField(`num ${field} negative [${neg}]`, withField(field, neg), field);
  invalidField(`num ${field} over-max [${over}]`, withField(field, over), field);
  validBody(`num ${field} ok [12]`, withField(field, '12'));
  validBody(`num ${field} empty ok`, withField(field, ''));
  validBody(`num ${field} zero ok`, withField(field, '0'));
}
validBody('floorNo min -10 ok', withField('floorNo', '-10'));
invalidField('floorNo -11 invalid', withField('floorNo', '-11'), 'floorNo');

/* ============================================================
   A. UNIT — length caps
   ============================================================ */
invalidField('ownerName too long', withField('ownerName', 'a'.repeat(121)), 'ownerName');
validBody('ownerName at 120 ok', withField('ownerName', 'a'.repeat(120)));
invalidField('addrLine too long', withField('addrLine', 'a'.repeat(301)), 'addrLine');
invalidField('locality too long', withField('locality', 'a'.repeat(121)), 'locality');
invalidField('price too long', withField('price', 'a'.repeat(41)), 'price');
invalidField('email too long', withField('ownerEmail', 'a'.repeat(160) + '@b.com'), 'ownerEmail');
invalidField('description too long', withField('description', 'a'.repeat(2001)), 'description');
validBody('description at 2000 ok', withField('description', 'a'.repeat(2000)));
invalidField('landmark too long', withField('landmark', 'a'.repeat(201)), 'landmark');
invalidField('exchangeNotes too long', withField('exchangeNotes', 'a'.repeat(1001)), 'exchangeNotes');
for (const f of ['city', 'state', 'possessionDate', 'parking', 'exchangeLocality', 'exchangeBudget']) {
  invalidField(`passthrough ${f} too long`, withField(f, 'a'.repeat(201)), f);
}

/* ============================================================
   A. UNIT — amenities
   ============================================================ */
invalidField('amenities too many', withField('amenities', Array.from({ length: 41 }, (_, i) => 'A' + i)), 'amenities');
invalidField('amenities non-string', withField('amenities', [1, 2, 3]), 'amenities');
invalidField('amenities item too long', withField('amenities', ['ok', 'x'.repeat(61)]), 'amenities');
validBody('amenities 40 ok', withField('amenities', Array.from({ length: 40 }, (_, i) => 'A' + i)));
validBody('amenities single string ok', withField('amenities', 'Lift'));
validBody('amenities empty string ok', withField('amenities', ''));
validBody('amenities empty array ok', withField('amenities', []));

/* ============================================================
   A. UNIT — array-valued fields (multipart can send arrays) -> first element used
   ============================================================ */
validBody('array listingType uses first', withField('listingType', ['Sell', 'junk']));
validBody('array ownerPhone uses first', withField('ownerPhone', ['9876543210']));
invalidField('array listingType bad first', withField('listingType', ['junk', 'Sell']), 'listingType');

/* ============================================================
   A. UNIT — multi-error payloads
   ============================================================ */
for (let i = 0; i < 15; i++) {
  const b = base();
  b.ownerName = ''; b.ownerPhone = '12'; b.price = ''; b.listingType = 'nope' + i; b.category = 'bad' + i;
  const r = validateProperty(b);
  check(`multi-error payload #${i}`, r.valid === false && Object.keys(r.errors).length >= 4);
}

/* ============================================================
   B. FUZZ / ROBUSTNESS — must never throw; result shape stable; no proto pollution
   ============================================================ */
const nonObjects = [null, undefined, [], 42, 'string', true, NaN, Symbol.iterator, () => {}, 0];
for (const x of nonObjects) {
  noThrow(`non-object input [${String(x)}]`, () => {
    const r = validateProperty(x);
    assert(typeof r === 'object' && typeof r.valid === 'boolean' && r.errors && r.value);
    assert(r.valid === false); // nothing required present
  });
}

/* prototype pollution attempts */
const polluters = [
  JSON.parse('{"__proto__":{"polluted":true}}'),
  JSON.parse('{"constructor":{"prototype":{"polluted":true}}}'),
  { __proto__: { polluted: true }, ownerName: 'x' },
  { 'constructor.prototype.polluted': true },
];
for (let i = 0; i < polluters.length; i++) {
  noThrow(`proto-pollution attempt #${i}`, () => { validateProperty(polluters[i]); });
}
check('Object.prototype not polluted', ({}).polluted === undefined);

/* random junk fuzz */
function rand(n) { return Math.floor((Math.sin(n) * 10000 % 1 + 1) * 1e6) % 9973; } // deterministic-ish
const junkValues = ['', ' ', 'x'.repeat(5000), '😀🔥', '<script>alert(1)</script>', '"; DROP TABLE x;--',
  '../../etc/passwd', ' null', '{}', '[]', String(Number.MAX_SAFE_INTEGER), '-99999999',
  'NaN', 'Infinity', 'true', 'false', '0', null, undefined, 12345, [1, 2], { a: 1 }, '   spaced   '];
const allFields = ['ownerName', 'ownerPhone', 'ownerEmail', 'addrLine', 'locality', 'pincode',
  'listingType', 'category', 'bhk', 'bathrooms', 'balconies', 'builtUp', 'carpet', 'plotArea',
  'floorNo', 'totalFloors', 'facing', 'furnishing', 'price', 'maintenance', 'amenities',
  'openToExchange', 'exchangeFor', 'description', 'consent', 'city', 'parking'];
for (let i = 0; i < 160; i++) {
  const b = {};
  const nFields = 1 + (rand(i + 1) % allFields.length);
  for (let k = 0; k < nFields; k++) {
    const f = allFields[rand(i * 7 + k + 3) % allFields.length];
    b[f] = junkValues[rand(i * 13 + k + 5) % junkValues.length];
  }
  noThrow(`fuzz #${i}`, () => {
    const r = validateProperty(b);
    assert(typeof r.valid === 'boolean' && r.errors && r.value);
  });
}

/* ============================================================
   B. POSITIVE — full valid payload with everything populated
   ============================================================ */
validBody('full valid payload', {
  ownerName: 'Rohit Sharma', ownerPhone: '9876543210', ownerEmail: 'rohit@example.com',
  ownerType: 'Owner', addrLine: 'DLF The Crest, Tower B', locality: 'Golf Course Road',
  city: 'Gurugram', state: 'Haryana', pincode: '122002', landmark: 'near Cyber Hub',
  listingType: 'Exchange', category: 'Apartment / Flat', bhk: '3 BHK', bathrooms: '3',
  balconies: '2', furnishing: 'Semi-furnished', builtUp: '1750', carpet: '1450', plotArea: '',
  floorNo: '12', totalFloors: '24', facing: 'North-East', ageProperty: '1-5 yrs',
  possession: 'Ready to move', ownership: 'Freehold', parking: '2 Covered',
  price: '₹2.4 Cr', maintenance: '4500', negotiable: 'on',
  amenities: ['Lift', 'Gym', '24x7 Security'], openToExchange: 'on',
  exchangeFor: 'Independent House / Villa', exchangeConfig: '4 BHK', exchangeLocality: 'Sushant Lok',
  exchangeDirection: 'Upgrade (bigger / costlier)', exchangeTopup: 'I can pay the difference',
  exchangeBudget: 'up to 1.5 Cr', exchangeNotes: 'ready to move only', description: 'Lovely home.',
  consent: 'on',
});

/* ============================================================
   C. HTTP INTEGRATION — live server negatives
   ============================================================ */
async function http() {
  store._resetForTests();
  const app = createApp();
  const srv = app.listen(0);
  await new Promise(r => srv.once('listening', r));
  const PORT = srv.address().port;
  const BASE = `http://127.0.0.1:${PORT}`;
  const J = (p) => BASE + p;

  async function expectStatus(label, promise, status) {
    try {
      const r = await promise;
      check(`${label} -> ${status}`, r.status === status);
      if (r.status !== status) failures.push(`  ${label}: got ${r.status}`);
      return r;
    } catch (e) { check(`${label} -> ${status}`, false); failures.push(`  ${label}: ${e.message}`); return null; }
  }
  const postJSON = (body) => fetch(J('/api/properties'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });
  const validJSON = () => base();

  /* reads */
  await expectStatus('GET health', fetch(J('/api/health')), 200);
  const dash = await (await fetch(J('/api/dashboard'))).json();
  check('dashboard has stats', dash && dash.stats && typeof dash.stats.propertiesListed === 'number');
  check('dashboard featured array', Array.isArray(dash.featuredListings));
  check('dashboard exchangeOffers array', Array.isArray(dash.exchangeOffers));
  check('dashboard localities array', Array.isArray(dash.localities));
  const baseline = dash.stats.propertiesListed;

  const listResp = await (await fetch(J('/api/properties'))).json();
  check('list has data array', Array.isArray(listResp.data));
  check('list has pagination', listResp.total >= 0 && listResp.page === 1 && listResp.pages >= 1);
  check('list strips ownerPhone', listResp.data.every(p => !('ownerPhone' in p)));
  check('list strips ownerEmail', listResp.data.every(p => !('ownerEmail' in p)));

  /* pagination clamping / weird queries */
  const clamp = await (await fetch(J('/api/properties?limit=9999'))).json();
  check('limit clamped to 50', clamp.limit === 50);
  const neg = await (await fetch(J('/api/properties?limit=-5&page=-1'))).json();
  check('negative page->1', neg.page === 1);
  check('negative limit->default 12', neg.limit === 12);
  const farPage = await (await fetch(J('/api/properties?page=99999'))).json();
  check('far page returns empty data', farPage.data.length === 0);
  await expectStatus('weird query no crash', fetch(J('/api/properties?limit=abc&page=xyz&sort=lol')), 200);
  await expectStatus('q junk no crash', fetch(J('/api/properties?q=%27%22%3E%3Cscript%3E')), 200);
  await expectStatus('invalid listingType filter no crash', fetch(J('/api/properties?listingType=NOPE')), 200);
  const exOnly = await (await fetch(J('/api/properties?openToExchange=true'))).json();
  check('openToExchange filter', exOnly.data.every(p => p.openToExchange === true));

  /* not found / bad routes & methods */
  await expectStatus('GET unknown id', fetch(J('/api/properties/does-not-exist')), 404);
  await expectStatus('GET unknown api route', fetch(J('/api/nope')), 404);
  await expectStatus('DELETE properties', fetch(J('/api/properties'), { method: 'DELETE' }), 404);
  await expectStatus('PUT property', fetch(J('/api/properties/x'), { method: 'PUT' }), 404);
  await expectStatus('PATCH dashboard', fetch(J('/api/dashboard'), { method: 'PATCH' }), 404);

  /* malformed JSON body */
  await expectStatus('malformed JSON', postJSON('{ this is not json '), 400);

  /* validation negatives over HTTP (JSON) */
  await expectStatus('POST empty body', postJSON({}), 422);
  await expectStatus('POST missing phone', postJSON(withField('ownerPhone', undefined)), 422);
  await expectStatus('POST bad phone', postJSON(withField('ownerPhone', '123')), 422);
  await expectStatus('POST bad listingType', postJSON(withField('listingType', 'Buy')), 422);
  await expectStatus('POST bad category', postJSON(withField('category', 'house')), 422);
  await expectStatus('POST no consent', postJSON(withField('consent', '')), 422);
  await expectStatus('POST bad email', postJSON(withField('ownerEmail', 'nope')), 422);
  await expectStatus('POST bad pincode', postJSON(withField('pincode', '123')), 422);
  await expectStatus('POST bad numeric', postJSON(withField('bathrooms', '-3')), 422);
  await expectStatus('POST bad enum bhk', postJSON(withField('bhk', '9 BHK')), 422);
  const errBody = await (await postJSON({})).json();
  check('422 returns errors object', errBody.error === 'validation' && errBody.errors && errBody.errors.ownerName);

  /* valid JSON POST */
  const okResp = await postJSON(validJSON());
  check('POST valid JSON -> 201', okResp.status === 201);
  const okJson = await okResp.json();
  check('created has id', okJson.ok && typeof okJson.id === 'string');
  check('created strips ownerPhone', okJson.data && !('ownerPhone' in okJson.data));
  check('created strips ownerEmail', !('ownerEmail' in (okJson.data || {})));

  /* dashboard reflects the new property */
  const dash2 = await (await fetch(J('/api/dashboard'))).json();
  check('dashboard count incremented', dash2.stats.propertiesListed === baseline + 1);

  /* multipart cases (FormData/Blob available in Node 18) */
  if (typeof FormData !== 'undefined' && typeof Blob !== 'undefined') {
    // valid multipart with an image
    const fdOk = new FormData();
    Object.entries(base()).forEach(([k, v]) => fdOk.append(k, v));
    fdOk.append('photos', new Blob([Buffer.from([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' }), 'a.jpg');
    await expectStatus('POST multipart valid', fetch(J('/api/properties'), { method: 'POST', body: fdOk }), 201);

    // non-image upload rejected
    const fdBad = new FormData();
    Object.entries(base()).forEach(([k, v]) => fdBad.append(k, v));
    fdBad.append('photos', new Blob(['hello'], { type: 'text/plain' }), 'a.txt');
    await expectStatus('POST multipart non-image', fetch(J('/api/properties'), { method: 'POST', body: fdBad }), 400);

    // too many files (>10)
    const fdMany = new FormData();
    Object.entries(base()).forEach(([k, v]) => fdMany.append(k, v));
    for (let i = 0; i < 12; i++) fdMany.append('photos', new Blob([Buffer.from([0xff, 0xd8])], { type: 'image/jpeg' }), `f${i}.jpg`);
    await expectStatus('POST multipart too many files', fetch(J('/api/properties'), { method: 'POST', body: fdMany }), 400);

    // oversized file (>8MB)
    const fdBig = new FormData();
    Object.entries(base()).forEach(([k, v]) => fdBig.append(k, v));
    fdBig.append('photos', new Blob([new Uint8Array(8 * 1024 * 1024 + 1024)], { type: 'image/png' }), 'big.png');
    await expectStatus('POST multipart oversized', fetch(J('/api/properties'), { method: 'POST', body: fdBig }), 400);

    // multipart invalid fields rejected (and uploaded file cleaned)
    const fdInvalid = new FormData();
    fdInvalid.append('ownerName', '');
    fdInvalid.append('ownerPhone', 'abc');
    await expectStatus('POST multipart invalid fields', fetch(J('/api/properties'), { method: 'POST', body: fdInvalid }), 422);
  } else {
    failures.push('  (skipped multipart cases — FormData/Blob unavailable)');
  }

  /* privacy sweep: no contact info anywhere in public list after submissions */
  const finalList = await (await fetch(J('/api/properties?limit=50'))).json();
  check('no ownerPhone leaked in list', finalList.data.every(p => !('ownerPhone' in p) && !('ownerEmail' in p)));

  await new Promise(r => srv.close(r));
}

/* ============================================================ run */
(async () => {
  try {
    await http();
  } catch (e) {
    failures.push('HTTP suite crashed: ' + (e && e.stack || e));
    fail++;
  }
  // restore a clean seeded store after the run
  try { store._resetForTests(); } catch {}

  console.log('\n========================================');
  console.log(`  TOTAL: ${total}   PASS: ${pass}   FAIL: ${fail}`);
  console.log('========================================');
  if (failures.length) {
    console.log('\nFailures:');
    failures.slice(0, 60).forEach(f => console.log('  ✗ ' + f));
    if (failures.length > 60) console.log(`  ...and ${failures.length - 60} more`);
    process.exit(1);
  } else {
    console.log('\n✅ All tests passed.\n');
    process.exit(0);
  }
})();
