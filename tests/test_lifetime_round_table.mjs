// Regression & geometry/UX contract for "60\" Round Table (Lifetime Commercial)" in /planner.
// Run with: node tests/test_lifetime_round_table.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { onRequestPost as postInquiry } from '../functions/api/public/inquiry.js';

const plannerHtml = readFileSync('planner.html', 'utf8');
const plannerJs = readFileSync('planner.js', 'utf8');
const planner3dJs = readFileSync('planner-3d.js', 'utf8');
const catalogJs = readFileSync('regal-catalog-v3.js', 'utf8');

// 1. Exact to-scale SI metric dimensions (1.524 m diameter = 60 in / 5 ft, 0.74 m height, 0.055 m tabletop thickness)
assert.match(planner3dJs, /diameterMeters:\s*1\.524/);
assert.match(planner3dJs, /heightMeters:\s*0\.74/);
assert.match(planner3dJs, /topThicknessMeters:\s*0\.055/);
assert.match(plannerJs, /diameterMeters:\s*1\.524/);
assert.match(plannerJs, /heightMeters:\s*0\.74/);
assert.match(plannerJs, /topThicknessMeters:\s*0\.055/);
assert.equal(1.524 / 0.3048, 5, '1.524 m must convert to exact 5.000 ft in planner scene units');

// 2. Procedural white-granite speckle HDPE material + beveled/scalloped top + #3b3f45 dark steel folding legs & badge
assert.match(planner3dJs, /makeWhiteGraniteTextures/);
assert.match(planner3dJs, /0x3b3f45/, 'Folding steel legs must use dark charcoal/gunmetal #3b3f45');
assert.match(planner3dJs, /buildLifetimeTopGeometry/);
assert.match(planner3dJs, /scallopLift/, 'Underside lip must include subtle ergonomic scallop cutouts');
assert.match(planner3dJs, /badgeBezelGeo/, 'Tabletop rim must include the dark rectangular front badge detail');
assert.match(planner3dJs, /mergeStaticParts/, 'Static steel & polymer hardware must be merged to keep draw calls low');
assert.match(planner3dJs, /lifetimeMolds\.has\(key\)/, 'Geometries must be cached and reused across table instances');

// 3. Optional (off-by-default) 8-seat clearance ring guide in scene toolbar & selection panel
assert.match(plannerHtml, /id="toggle-clearance"[^>]*aria-pressed="false"/);
assert.match(plannerJs, /showClearanceGuides\s*=\s*false/);
assert.match(planner3dJs, /clearance\.visible\s*=\s*false/);
assert.match(planner3dJs, /getRoundClearanceGeometries/);
assert.match(plannerJs, /data-toggle-clearance/);

// 4. Catalog entry & quote-request metadata ("60\" Round Table (Lifetime Commercial)", 60" / 5ft round, seats up to 8, white granite)
assert.match(plannerJs, /60" Round Table \(Lifetime Commercial\)/);
assert.match(plannerJs, /size:\s*'60" \/ 5ft round'/);
assert.match(plannerJs, /seatsUpTo:\s*8/);
assert.match(plannerJs, /finish:\s*'White granite'/);
assert.match(catalogJs, /60" Round Table \(Lifetime Commercial\)/);
assert.match(catalogJs, /60" \/ 5ft round · Seats up to 8 · White granite/);

// 5. End-to-end /api/public/inquiry acceptance of planner-transferred lifetime-round-60 + metadata recording
function mockDb() {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        args: [],
        bind(...args) { this.args = args; return this; },
        async run() { calls.push({ sql, args: this.args }); return { meta: { changes: 1 } }; },
        async all() {
          calls.push({ sql, args: this.args });
          if (sql.includes('FROM storefront_packages')) return { results: [] };
          if (sql.includes('FROM products p LEFT JOIN storefront_product_media')) {
            // Simulate live D1 when only chairs are published so lifetime-round-60 relies on allowlisted planner item
            return {
              results: [{
                id: 'chair-1', name: 'White plastic folding chair', description: 'Folding',
                category: 'Tables & Chairs', style: 'chair', price_cents: 225, quantity_owned: 100,
                price_unit: 'per chair', sort_order: 10, image_url: '/assets/regal-chair.svg'
              }]
            };
          }
          return { results: [] };
        }
      };
    }
  };
  return { db, calls };
}

const { db, calls } = mockDb();
const req = new Request('https://regal.rentals/api/public/inquiry', {
  method: 'POST',
  headers: {
    origin: 'https://regal.rentals',
    'content-type': 'application/json',
    'cf-connecting-ip': '198.51.100.42'
  },
  body: JSON.stringify({
    name: 'Planner Host',
    email: 'host@example.com',
    phone: '(916) 555-0199',
    date: '2027-05-15',
    endDate: '2027-05-16',
    startTime: '10:00',
    endTime: '18:00',
    city: 'El Dorado Hills',
    delivery: true,
    customerPickup: false,
    setup: false,
    teardown: false,
    deliveryAddress: '123 Serrano Pkwy',
    package: '',
    packageId: '',
    items: [],
    selectedItems: [
      { productId: 'lifetime-round-60', quantity: 4 },
      { productId: 'chair-1', quantity: 32 }
    ],
    details: '3D event layout: https://regal.rentals/planner#design=test\nPlanned lawn: 60 × 50 ft. Chairs: 32.',
    website: ''
  })
});

const res = await postInquiry({ request: req, env: { DB: db, IP_HASH_PEPPER: 'test' }, waitUntil() {} });
assert.equal(res.status, 201, 'Planner quote with lifetime-round-60 should succeed with HTTP 201');
const insertCall = calls.find(c => c.sql.includes('INSERT INTO website_inquiries ('));
assert.ok(insertCall, 'Inquiry row must be inserted');
const savedItems = JSON.parse(insertCall.args[8]);
assert.deepEqual(savedItems, [
  '4 × 60" Round Table (Lifetime Commercial)',
  '32 × White plastic folding chair'
]);
assert.match(insertCall.args[9], /60" \/ 5ft round, seats up to 8, white granite/);

console.log('60" Round Table (Lifetime Commercial) 3D metrics, clearance ring, and quote integration: PASS');
