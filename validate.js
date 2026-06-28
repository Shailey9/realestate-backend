/* ============================================================
   Gurugram Realty — property submission validation
   Pure, side-effect-free. Returns { valid, errors, value }.
   ============================================================ */
'use strict';

const LISTING_TYPES = ['Sell', 'Rent', 'Lease', 'Exchange'];
const CATEGORIES = [
  'Apartment / Flat', 'Builder Floor', 'Independent House / Villa', 'Plot / Land',
  'Office Space', 'Shop / Showroom', 'Commercial Building', 'Farmhouse',
];
const BHK = ['1 RK', '1 BHK', '2 BHK', '3 BHK', '4 BHK', '5+ BHK'];
const FURNISHING = ['Unfurnished', 'Semi-furnished', 'Fully furnished'];
const FACING = ['East', 'West', 'North', 'South', 'North-East', 'North-West', 'South-East', 'South-West'];
const OWNER_TYPES = ['Owner', 'Agent / Broker', 'Builder / Developer'];
const POSSESSION = ['Ready to move', 'Under construction'];
const OWNERSHIP = ['Freehold', 'Leasehold', 'Power of Attorney', 'Co-operative society'];
const AGE = ['Under construction', 'New (0-1 yr)', '1-5 yrs', '5-10 yrs', '10+ yrs'];
const EXCHANGE_FOR = ['Open to any', ...CATEGORIES];
const EXCHANGE_CONFIG = ['Any', '1 BHK', '2 BHK', '3 BHK', '4 BHK', '5+ BHK'];
const EXCHANGE_DIRECTION = [
  'Upgrade (bigger / costlier)', 'Downgrade (smaller / free up cash)',
  'Similar value (lateral swap)', 'Open to any',
];
const EXCHANGE_TOPUP = [
  'I can pay the difference', 'I expect to receive the difference', 'Prefer an even swap',
];

const NUMERIC_FIELDS = {
  bathrooms: { max: 100 }, balconies: { max: 100 }, builtUp: { max: 10_000_000 },
  carpet: { max: 10_000_000 }, plotArea: { max: 10_000_000 }, floorNo: { max: 400, min: -10 },
  totalFloors: { max: 400 }, maintenance: { max: 10_000_000 },
};

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

const isStr = (v) => typeof v === 'string';
const truthy = (v) => v === true || v === 1 || v === '1' || v === 'on' || v === 'true' || v === 'yes';

function str(v) {
  if (v == null) return '';
  if (Array.isArray(v)) v = v[0];
  return String(v).trim();
}

function validateProperty(body) {
  const b = body && typeof body === 'object' ? body : {};
  const errors = {};
  const value = {};

  /* ---- required text ---- */
  const ownerName = str(b.ownerName);
  if (!ownerName) errors.ownerName = 'Name is required';
  else if (ownerName.length > 120) errors.ownerName = 'Name is too long';
  value.ownerName = ownerName;

  const phone = str(b.ownerPhone).replace(/\s+/g, '');
  if (!phone) errors.ownerPhone = 'Phone is required';
  else if (!/^\d{10}$/.test(phone)) errors.ownerPhone = 'Enter a valid 10-digit number';
  value.ownerPhone = phone;

  const addrLine = str(b.addrLine);
  if (!addrLine) errors.addrLine = 'Building / street is required';
  else if (addrLine.length > 300) errors.addrLine = 'Address is too long';
  value.addrLine = addrLine;

  const locality = str(b.locality);
  if (!locality) errors.locality = 'Locality is required';
  else if (locality.length > 120) errors.locality = 'Locality is too long';
  value.locality = locality;

  const listingType = str(b.listingType);
  if (!listingType) errors.listingType = 'Select a listing type';
  else if (!LISTING_TYPES.includes(listingType)) errors.listingType = 'Invalid listing type';
  value.listingType = listingType;

  const category = str(b.category);
  if (!category) errors.category = 'Select a property type';
  else if (!CATEGORIES.includes(category)) errors.category = 'Invalid property type';
  value.category = category;

  const price = str(b.price);
  if (!price) errors.price = 'Price is required';
  else if (price.length > 40) errors.price = 'Price text is too long';
  value.price = price;

  /* ---- consent (required true) ---- */
  if (!truthy(b.consent)) errors.consent = 'Consent is required';
  value.consent = true;

  /* ---- optional formatted ---- */
  const email = str(b.ownerEmail);
  if (email && !EMAIL_RE.test(email)) errors.ownerEmail = 'Invalid email';
  if (email && email.length > 160) errors.ownerEmail = 'Email is too long';
  value.ownerEmail = email;

  const pincode = str(b.pincode);
  if (pincode && !/^\d{6}$/.test(pincode)) errors.pincode = 'Pincode must be 6 digits';
  value.pincode = pincode;

  /* ---- numeric fields ---- */
  for (const [field, rule] of Object.entries(NUMERIC_FIELDS)) {
    const raw = str(b[field]);
    if (raw === '') { value[field] = ''; continue; }
    const n = Number(raw);
    if (!Number.isFinite(n)) { errors[field] = 'Must be a number'; continue; }
    const min = rule.min ?? 0;
    if (n < min) { errors[field] = `Must be ${min} or more`; continue; }
    if (rule.max != null && n > rule.max) { errors[field] = 'Value is unrealistically large'; continue; }
    value[field] = raw;
  }

  /* ---- optional enums ---- */
  const enumChecks = [
    ['ownerType', OWNER_TYPES], ['bhk', BHK], ['furnishing', FURNISHING], ['facing', FACING],
    ['possession', POSSESSION], ['ownership', OWNERSHIP], ['ageProperty', AGE],
    ['exchangeFor', EXCHANGE_FOR], ['exchangeConfig', EXCHANGE_CONFIG],
    ['exchangeDirection', EXCHANGE_DIRECTION], ['exchangeTopup', EXCHANGE_TOPUP],
  ];
  for (const [field, allowed] of enumChecks) {
    const v = str(b[field]);
    if (v && !allowed.includes(v)) errors[field] = `Invalid ${field}`;
    value[field] = v;
  }

  /* ---- amenities (array of short strings) ---- */
  let amenities = b.amenities;
  if (amenities == null || amenities === '') amenities = [];
  if (!Array.isArray(amenities)) amenities = [amenities];
  if (amenities.length > 40) errors.amenities = 'Too many amenities';
  else if (!amenities.every((a) => isStr(a) && a.length <= 60)) errors.amenities = 'Invalid amenities';
  value.amenities = amenities.map((a) => str(a)).filter(Boolean);

  /* ---- free text caps ---- */
  const description = str(b.description);
  if (description.length > 2000) errors.description = 'Description is too long';
  value.description = description;

  const landmark = str(b.landmark);
  if (landmark.length > 200) errors.landmark = 'Landmark is too long';
  value.landmark = landmark;

  const exchangeNotes = str(b.exchangeNotes);
  if (exchangeNotes.length > 1000) errors.exchangeNotes = 'Notes too long';
  value.exchangeNotes = exchangeNotes;

  /* ---- booleans ---- */
  value.negotiable = truthy(b.negotiable);
  value.openToExchange = truthy(b.openToExchange);

  /* ---- passthrough optional text ---- */
  for (const f of ['city', 'state', 'possessionDate', 'parking', 'exchangeLocality', 'exchangeBudget']) {
    const v = str(b[f]);
    if (v.length > 200) errors[f] = `${f} is too long`;
    value[f] = v;
  }

  return { valid: Object.keys(errors).length === 0, errors, value };
}

module.exports = {
  validateProperty,
  LISTING_TYPES, CATEGORIES, BHK, FURNISHING, FACING, OWNER_TYPES,
  POSSESSION, OWNERSHIP, AGE, EXCHANGE_FOR, EXCHANGE_CONFIG, EXCHANGE_DIRECTION, EXCHANGE_TOPUP,
  NUMERIC_FIELDS,
};
