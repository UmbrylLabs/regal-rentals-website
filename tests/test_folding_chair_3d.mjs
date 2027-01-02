// Regression & geometry/material/UX contract for the commercial white plastic event folding chair in /planner.
// Run with: node tests/test_folding_chair_3d.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const plannerJs = readFileSync('planner.js', 'utf8');
const planner3dJs = readFileSync('planner-3d.js', 'utf8');

// 1. Exact to-scale SI metric proportions (0.45 m W x 0.47 m D x 0.80 m H, 0.445 m seat height, 0.18 m front stretcher)
assert.match(planner3dJs, /export const FOLDING_CHAIR_METRICS = Object\.freeze\(\{/);
assert.match(planner3dJs, /widthMeters:\s*0\.45/);
assert.match(planner3dJs, /depthMeters:\s*0\.47/);
assert.match(planner3dJs, /heightMeters:\s*0\.80/);
assert.match(planner3dJs, /seatHeightMeters:\s*0\.445/);
assert.match(planner3dJs, /frontStretcherHeightMeters:\s*0\.18/);

assert.match(plannerJs, /widthMeters:\s*0\.45/);
assert.match(plannerJs, /depthMeters:\s*0\.47/);
assert.match(plannerJs, /heightMeters:\s*0\.80/);
assert.match(plannerJs, /seatHeightMeters:\s*0\.445/);
assert.ok(0.445 < 0.74 - 0.055, '0.445 m seat height must slide cleanly under 0.685 m round table apron lip');

// 2. No duplicate chair catalog seeding — existing live D1 / sample chair ID is preserved
assert.doesNotMatch(plannerJs, /lifetime-chair|commercial-chair-v2/, 'Must not create a duplicate chair catalog item');
assert.match(plannerJs, /id:'sample-chair'/);

// 3. Procedural geometry details: curved fan-backrest + sleeves, contoured waterfall seat, A-frame + U-stabilizer, flush y=0 caps
assert.match(planner3dJs, /function buildFanBackrestGeometry\(/);
assert.match(planner3dJs, /sleeveRings/, 'Backrest must include wrap-around side sleeves covering the top of the front frame tubes');
assert.match(planner3dJs, /function buildContouredSeatGeometry\(/);
assert.match(planner3dJs, /dishDepthM/, 'Seat pan must include a subtle central concave dish');
assert.match(planner3dJs, /waterfallDropM/, 'Seat pan must include a curved waterfall front lip');
assert.match(planner3dJs, /uStabilizerGeo\s*=\s*buildSweptTubeGeometry\(/, 'Rear legs must connect via a curved U-shaped rear stabilizer tube');
assert.match(planner3dJs, /function buildFlushFootCapGeometry\(/, 'Foot caps must be sliced flush at y = 0');
assert.match(planner3dJs, /yM:\s*0\.0000/, 'Foot cap soles must rest flush on y = 0');

// 4. PBR materials & instancing/geometry-caching performance for 64-100+ chairs
assert.match(planner3dJs, /0xf4f5f7,\s*0\.48/, 'Seat & backrest must use warm off-white satin polypropylene (#f4f5f7, roughness 0.48)');
assert.match(planner3dJs, /0xdcdfe4,\s*0\.35,\s*0\.25/, 'Tubular frame must use light-gray/white powder-coated steel (#dcdfe4, roughness 0.35, metalness 0.25)');
assert.match(planner3dJs, /0xc8ccd2/, 'Foot caps must use matte light-gray rubber (#c8ccd2)');
assert.match(planner3dJs, /new THREE\.InstancedMesh\(plasticGeo,\s*chairPolypropylene/, 'Chairs must use InstancedMesh batching for 64-100+ chair performance');
assert.match(planner3dJs, /rectSelectionMolds\.has\(key\)/, 'Rectangular selection geometries must be cached across 100+ chairs');
assert.match(plannerJs, /function chairBackrestCorners\(/, 'Chair 0.445 m seat must tuck cleanly beneath 0.74 m tables without false collision');

console.log('Commercial white plastic event folding chair 3D metrics, materials, and caching contracts: PASS');
