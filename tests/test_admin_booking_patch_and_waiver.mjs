import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import {
  buildCustomerChoiceAgreementHtml,
  createCustomerChoiceSigningRequest
} from '../functions/_lib/agreement-v24.js';
import { analyzeRentedEquipment } from '../functions/_lib/agreement-v23.js';
import { safeErrorResponse } from '../functions/_lib/http.js';

// --- 1. Item-Only Liability Waiver Verification ---

const baseBooking = (items) => ({
  id: 'booking-waiver-test',
  booking_number: 'RR-20261215-0800-ABCD',
  customer_name: 'Jordan Taylor',
  customer_email: 'jordan@example.com',
  customer_phone: '(916) 555-0199',
  event_start_at: 1797454800,
  event_end_at: 1797476400,
  service_type: 'delivery',
  event_city: 'El Dorado Hills',
  event_address: '1234 Oak Ridge Way',
  subtotal_cents: 18000,
  items
});

// 1A. Chairs-ONLY booking must NEVER mention tables, decor, canopies, putters, games, electric shock, AV, or photo booths
const chairsOnlyHtml = buildCustomerChoiceAgreementHtml(baseBooking([
  {
    product_id: 'chair-white',
    quantity: 40,
    unit_price_cents: 250,
    name: 'White Folding Chair',
    sku: 'CHAIR-WHITE',
    category: 'Tables & Chairs',
    style: 'chair',
    description: 'Classic white event chair'
  }
]));

assert.match(chairsOnlyHtml, /Folding Chairs &amp; Event Seating/);
assert.match(chairsOnlyHtml, /40 × WHITE FOLDING CHAIR/);
for (const forbidden of [
  /\btables?\b/i,
  /stanchion/i,
  /red carpet/i,
  /backdrop/i,
  /canop(?:y|ies)/i,
  /\btents?\b/i,
  /anchoring/i,
  /putters?/i,
  /mini[ -]?golf/i,
  /golf balls?/i,
  /game pieces?/i,
  /electric shock/i,
  /disconnect power/i,
  /projectors?/i,
  /speakers?/i,
  /strobe/i,
  /misters?/i,
  /photo booths?/i,
  /guestbooks?/i,
  /Consumables \/ prints \/ media/i,
  /sound or image quality/i,
  /internet or network availability/i,
  /bounce houses?/i,
  /dunk tanks?/i
]) {
  assert.doesNotMatch(
    chairsOnlyHtml,
    forbidden,
    `Chairs-only liability waiver must not mention unrented equipment/hazard: ${forbidden}`
  );
}

// 1B. Tables + Chairs + Canopy booking includes ONLY tables, chairs, and canopy terms
const partyPackageHtml = buildCustomerChoiceAgreementHtml(baseBooking([
  {
    product_id: 'chair-white',
    quantity: 32,
    unit_price_cents: 250,
    name: 'White Folding Chair',
    sku: 'CHAIR-WHITE',
    category: 'Tables & Chairs',
    style: 'chair',
    description: ''
  },
  {
    product_id: 'round-60',
    quantity: 4,
    unit_price_cents: 1600,
    name: '60-Inch Round Table',
    sku: 'TABLE-ROUND-60',
    category: 'Tables & Chairs',
    style: 'round-table',
    description: ''
  },
  {
    product_id: 'canopy-10x20',
    quantity: 1,
    unit_price_cents: 9500,
    name: '10x20 Eurmax Canopy',
    sku: 'CANOPY-10X20',
    category: 'Tents & Shade',
    style: 'canopy',
    description: ''
  }
]));

assert.match(partyPackageHtml, /Tables &amp; Chairs/);
assert.match(partyPackageHtml, /Pop-Up Canopies &amp; Shade Structures/);
assert.match(partyPackageHtml, /ANCHORING HAZARDS/);
for (const forbidden of [
  /stanchion/i,
  /red carpet/i,
  /backdrop/i,
  /putters?/i,
  /mini[ -]?golf/i,
  /game pieces?/i,
  /electric shock/i,
  /disconnect power/i,
  /projectors?/i,
  /speakers?/i,
  /strobe/i,
  /misters?/i,
  /photo booths?/i,
  /guestbooks?/i,
  /Consumables \/ prints \/ media/i
]) {
  assert.doesNotMatch(
    partyPackageHtml,
    forbidden,
    `Tables+Chairs+Canopy waiver must not mention: ${forbidden}`
  );
}

// 1C. Cornhole (yard game) booking must NOT mention mini-golf or putters
const cornholeHtml = buildCustomerChoiceAgreementHtml(baseBooking([
  {
    product_id: 'cornhole',
    quantity: 1,
    unit_price_cents: 3500,
    name: 'Wooden Cornhole Set',
    sku: 'GAME-CORNHOLE',
    category: 'Backyard Games',
    style: 'game',
    description: 'Regulation boards and bags'
  }
]));
assert.match(cornholeHtml, /Backyard Games/);
assert.doesNotMatch(cornholeHtml, /putters?|mini[ -]?golf|golf balls?|electric shock|canop/i);

// 1D. Audio Guestbook booking must NOT mention projectors, strobe lights, misters, or photo booth printers/backdrops
const guestbookHtml = buildCustomerChoiceAgreementHtml(baseBooking([
  {
    product_id: 'guestbook',
    quantity: 1,
    unit_price_cents: 12500,
    name: 'Rotary Audio Guestbook',
    sku: 'GUESTBOOK-01',
    category: 'Photo Booths & Guestbooks',
    style: 'photo-booth',
    description: 'Vintage phone audio message recorder'
  }
]));
assert.match(guestbookHtml, /Audio Guestbooks &amp; Recording Equipment/);
assert.match(guestbookHtml, /Electrical &amp; Powered Equipment Safety/);
assert.doesNotMatch(guestbookHtml, /projectors?|beam into eyes|strobe|misters?|putters?|canop|stanchion|printers, screens, backdrops/i);

// 1E. Verify zero leftover v2.3 placeholders after buildCustomerChoiceAgreementHtml v2.5 upgrade
assert.doesNotMatch(partyPackageHtml, /Version 2\.3|designated by Regal Rentals|selects the payment-security method/);

// --- 2. D1-Compatible SQLite Integration Test for Past-Booking PATCH, Signing Voiding & Test Delete ---

function createD1Adapter(sqlite) {
  return {
    prepare(sql) {
      return {
        args: [],
        bind(...values) {
          this.args = values;
          return this;
        },
        async first() {
          const stmt = sqlite.prepare(sql);
          return stmt.get(...this.args) ?? null;
        },
        async all() {
          const stmt = sqlite.prepare(sql);
          return { results: stmt.all(...this.args) };
        },
        async run() {
          const stmt = sqlite.prepare(sql);
          const info = stmt.run(...this.args);
          return { meta: { changes: Number(info.changes || 0) } };
        }
      };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const out = [];
        for (const s of statements) {
          out.push(await s.run());
        }
        sqlite.exec('COMMIT');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK');
        throw err;
      }
    }
  };
}

const sqlite = new DatabaseSync(':memory:');
sqlite.exec('PRAGMA foreign_keys = ON;');
sqlite.exec(fs.readFileSync(new URL('../migrations/0001_booking_backend.sql', import.meta.url), 'utf8'));
sqlite.exec(fs.readFileSync(new URL('../migrations/0003_inventory_catalog_manager.sql', import.meta.url), 'utf8'));
sqlite.exec(fs.readFileSync(new URL('../migrations/0004_square_payments.sql', import.meta.url), 'utf8'));

const now = Math.floor(Date.now() / 1000);
const pastStart = now - 60 * 60 * 24 * 130; // ~4.3 months in the past (August 2026 scenario!)
const pastEnd = pastStart + 6 * 3600;

sqlite.prepare(
  `INSERT INTO users (id, email, display_name, password_hash, password_salt, password_iterations, role, is_active)
   VALUES ('owner-1', 'owner@regal.rentals', 'Owner', 'x', 'x', 1, 'owner', 1)`
).run();

sqlite.prepare(
  `INSERT INTO customers (id, name, email, phone, city)
   VALUES ('cust-past', 'August Test Customer', 'aug@example.com', '9165550199', 'Cameron Park')`
).run();

sqlite.prepare(
  `INSERT INTO bookings (
     id, booking_number, customer_id, status,
     event_start_at, event_end_at, block_start_at, block_end_at,
     service_type, event_city, subtotal_cents, created_by, updated_by
   ) VALUES (
     'book-aug', 'RR-20260726-1622-TEST', 'cust-past', 'confirmed',
     ?1, ?2, ?1, ?2,
     'delivery', 'Cameron Park', 3200, 'owner-1', 'owner-1'
   )`
).run(pastStart, pastEnd);

sqlite.prepare(
  `INSERT INTO booking_items (booking_id, product_id, quantity, unit_price_cents)
   VALUES ('book-aug', 'round-table-60', 2, 1600)`
).run();

sqlite.prepare(
  `INSERT INTO booking_status_history (id, booking_id, old_status, new_status, changed_by, note, created_at)
   VALUES ('hist-1', 'book-aug', NULL, 'confirmed', 'owner-1', 'Booking created', ?1)`
).run(pastStart - 86400);

sqlite.prepare(
  `INSERT INTO signing_requests (
     token_hash, booking_id, signer_name, signer_email, agreement_version,
     agreement_html, agreement_sha256, expires_at, created_by, created_at
   ) VALUES (
     'tok-v2', 'book-aug', 'August Test Customer', 'aug@example.com', 2,
     '<article>Test v2</article>', 'sha-v2', ?1, 'owner-1', ?2
   )`
).run(pastStart + 86400 * 7, pastStart);

// Even if product price changed later in catalog, status PATCH must NOT overwrite historical subtotal or fail on past dates!
sqlite.prepare(`UPDATE products SET price_cents = 2500 WHERE id = 'round-table-60'`).run();

const db = createD1Adapter(sqlite);
const ownerUser = { id: 'owner-1', email: 'owner@regal.rentals', role: 'owner', is_active: 1 };

// Verify safeErrorResponse maps EVENT_IN_PAST and BOOKING_NOT_SIGNABLE to 400/409 instead of 500
assert.equal(safeErrorResponse(new Error('EVENT_IN_PAST')).status, 400);
assert.equal(safeErrorResponse(new Error('BOOKING_NOT_SIGNABLE')).status, 409);

// Exercise createCustomerChoiceSigningRequest auto-voiding prior unsigned drafts on an active booking
const link1 = await createCustomerChoiceSigningRequest({ DB: db }, 'book-aug', ownerUser, {
  origin: 'https://regal.rentals'
});
assert.equal(link1.version, 3);
const oldDraft = sqlite.prepare(`SELECT voided_at FROM signing_requests WHERE token_hash = 'tok-v2'`).get();
assert.ok(oldDraft.voided_at, 'Creating v3 signing link automatically voids unsigned v2 draft');

// Simulate cancelling the past August booking (mirrors PATCH /api/admin/bookings/:id logic)
const { validateExistingBookingWindow, bookingDetail } = await import('../functions/_lib/booking.js');
const existing = await bookingDetail(db, 'book-aug');
assert.equal(existing.status, 'confirmed');
assert.deepEqual(existing.waiverSections.map((s) => s.title), ['Folding & Banquet Tables']);

// Unedited past timestamps validate cleanly (previously threw EVENT_IN_PAST -> 500!)
const validated = validateExistingBookingWindow(existing.event_start_at, existing.event_end_at, {
  windowEdited: false,
  activating: false
});
assert.equal(validated.start, pastStart);

// Cancelling booking rejects any new signing link creation with BOOKING_NOT_SIGNABLE
sqlite.prepare(`UPDATE bookings SET status = 'cancelled' WHERE id = 'book-aug'`).run();
await assert.rejects(
  createCustomerChoiceSigningRequest({ DB: db }, 'book-aug', ownerUser, { origin: 'https://regal.rentals' }),
  /BOOKING_NOT_SIGNABLE/
);

// Verify agreement viewer uses CSP-safe external print script without inline onclick
const viewerSrc = fs.readFileSync(
  new URL('../functions/api/admin/bookings/[id]/agreements/[version].js', import.meta.url),
  'utf8'
);
assert.doesNotMatch(viewerSrc, /onclick=/i, 'Agreement viewer must not use inline onclick blocked by CSP');
assert.match(viewerSrc, /\/admin\/agreement-print\.js/);
assert.match(viewerSrc, /export async function onRequestDelete/);

console.log('Item-only liability waivers, past-booking status updates, and signing link lifecycle tests passed.');
