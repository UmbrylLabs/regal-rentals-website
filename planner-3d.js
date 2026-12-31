/* Regal Rentals Design Studio — progressive WebGL renderer.
   The original 2D canvas remains the fallback for unsupported/offline browsers. */
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.186.1/build/three.module.js';

const M_TO_FT = 1 / 0.3048; // Exact SI conversion: 1.524 m = 5.000 ft (60 in)

export const LIFETIME_ROUND_60_METRICS = Object.freeze({
  diameterMeters: 1.524,
  heightMeters: 0.74,
  topThicknessMeters: 0.055,
  diameterFeet: 1.524 * M_TO_FT,
  heightFeet: 0.74 * M_TO_FT,
  topThicknessFeet: 0.055 * M_TO_FT,
  clearanceRadiusFeet: 5.0 // 10 ft (3.048 m) total 8-seat dining + pull-out zone
});

const canvas = document.getElementById('scene-3d');
if (canvas) {
  try {
    const renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, preserveDrawingBuffer: true,
      powerPreference: 'default'
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.28;
    renderer.setClearColor(0xe6efe6, 1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const makeSkyTexture = () => {
      const c = document.createElement('canvas');
      c.width = 4; c.height = 256;
      const g = c.getContext('2d');
      const grad = g.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, '#c4ddf5');
      grad.addColorStop(0.46, '#e3eef8');
      grad.addColorStop(0.78, '#f7f0e2');
      grad.addColorStop(1, '#dde6d3');
      g.fillStyle = grad;
      g.fillRect(0, 0, 4, 256);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const makeTurfTexture = () => {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      g.fillStyle = '#7ea666';
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = '#88b070';
      g.fillRect(0, 0, 128, 256);
      for (let i = 0; i < 2200; i++) {
        const rx = Math.sin(i * 127.1 + 311.7) * 43758.5453;
        const ry = Math.sin(i * 269.5 + 183.3) * 43758.5453;
        const x = Math.floor((rx - Math.floor(rx)) * 256);
        const y = Math.floor((ry - Math.floor(ry)) * 256);
        g.fillStyle = i % 2 === 0 ? 'rgba(255,252,235,0.038)' : 'rgba(42,68,32,0.042)';
        g.fillRect(x, y, 2, 2);
      }
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.anisotropy = 4;
      return tex;
    };

    // Procedural "White Granite" blow-molded HDPE texture + micro-pebble bump map.
    // Off-white / warm stone-gray base with multi-scale mineral flecks and matte HDPE roughness.
    const makeWhiteGraniteTextures = () => {
      const size = 256;
      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = size; colorCanvas.height = size;
      const cg = colorCanvas.getContext('2d');
      cg.fillStyle = '#ece9e1';
      cg.fillRect(0, 0, size, size);

      const bumpCanvas = document.createElement('canvas');
      bumpCanvas.width = size; bumpCanvas.height = size;
      const bg = bumpCanvas.getContext('2d');
      bg.fillStyle = '#808080';
      bg.fillRect(0, 0, size, size);

      const fract = (n) => n - Math.floor(n);
      const hash = (i, seed) => fract(Math.sin(i * 127.1 + seed * 311.7) * 43758.5453123);

      // Soft stone mottling so large surfaces never look like flat uniform plastic
      for (let i = 0; i < 240; i++) {
        const x = hash(i, 1.1) * size;
        const y = hash(i, 2.3) * size;
        const r = 6 + hash(i, 3.7) * 18;
        cg.fillStyle = i % 2 === 0 ? 'rgba(246, 244, 238, 0.17)' : 'rgba(220, 216, 207, 0.16)';
        for (const ox of [-size, 0, size]) {
          for (const oy of [-size, 0, size]) {
            if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
            cg.beginPath();
            cg.arc(x + ox, y + oy, r, 0, Math.PI * 2);
            cg.fill();
          }
        }
      }

      // Medium warm-gray mineral flecks + HDPE pebble grain
      for (let i = 0; i < 3600; i++) {
        const x = Math.floor(hash(i, 5.1) * size);
        const y = Math.floor(hash(i, 7.9) * size);
        const w = hash(i, 9.3) > 0.72 ? 2 : 1;
        const h = hash(i, 11.7) > 0.76 ? 2 : 1;
        const tone = i % 3;
        cg.fillStyle = tone === 0
          ? 'rgba(156, 152, 145, 0.32)'
          : tone === 1
            ? 'rgba(182, 178, 170, 0.28)'
            : 'rgba(252, 250, 245, 0.36)';
        cg.fillRect(x, y, w, h);
        bg.fillStyle = i % 2 === 0 ? 'rgba(205,205,205,0.22)' : 'rgba(92,92,92,0.22)';
        bg.fillRect(x, y, w, h);
      }

      // Sparse dark charcoal granite pinpoint speckles characteristic of Lifetime White Granite
      for (let i = 0; i < 1150; i++) {
        const x = Math.floor(hash(i, 13.7) * size);
        const y = Math.floor(hash(i, 17.3) * size);
        const alpha = (0.28 + hash(i, 19.9) * 0.24).toFixed(2);
        cg.fillStyle = i % 4 === 0
          ? `rgba(68, 72, 78, ${alpha})`
          : `rgba(104, 106, 110, ${alpha})`;
        cg.fillRect(x, y, 1, 1);
      }

      const map = new THREE.CanvasTexture(colorCanvas);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.anisotropy = 4;

      const bumpMap = new THREE.CanvasTexture(bumpCanvas);
      bumpMap.wrapS = THREE.RepeatWrapping;
      bumpMap.wrapT = THREE.RepeatWrapping;
      bumpMap.anisotropy = 2;

      return { map, bumpMap };
    };

    const makeContactShadowTexture = () => {
      const c = document.createElement('canvas');
      c.width = 128; c.height = 128;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(64, 64, 8, 64, 64, 62);
      grad.addColorStop(0, 'rgba(26, 44, 22, 0.30)');
      grad.addColorStop(0.58, 'rgba(26, 44, 22, 0.13)');
      grad.addColorStop(1, 'rgba(26, 44, 22, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    };

    const scene = new THREE.Scene();
    scene.background = makeSkyTexture();
    scene.fog = new THREE.Fog(0xebf0e5, 175, 365);
    const camera = new THREE.PerspectiveCamera(38.58, 1, 0.1, 750);
    scene.add(new THREE.HemisphereLight(0xfffdf8, 0x617f52, 2.05));
    const sunlight = new THREE.DirectionalLight(0xfff4dc, 2.5);
    sunlight.position.set(-44, 82, 56);
    sunlight.castShadow = true;
    sunlight.shadow.mapSize.set(1024, 1024);
    sunlight.shadow.camera.left = -110;
    sunlight.shadow.camera.right = 110;
    sunlight.shadow.camera.top = 110;
    sunlight.shadow.camera.bottom = -110;
    sunlight.shadow.camera.far = 280;
    sunlight.shadow.bias = -0.0004;
    sunlight.shadow.normalBias = 0.025;
    scene.add(sunlight);
    const fillLight = new THREE.DirectionalLight(0xe8f1ff, 0.52);
    fillLight.position.set(42, 38, -48);
    scene.add(fillLight);

    const material = (color, roughness = 0.84, metalness = 0) =>
      new THREE.MeshStandardMaterial({color, roughness, metalness});
    const white = material(0xfffdf8, 0.58, 0.02);
    const plastic = material(0xf7f5ef, 0.64, 0.02);
    const sideWhite = material(0xe9e6dd, 0.72, 0.02);
    const metal = material(0xbac0bd, 0.36, 0.55);
    const darkMetal = material(0x7c8382, 0.44, 0.52);
    const goldTrim = material(0xcba35c, 0.42, 0.38);
    const stoneCurb = material(0xeee5d3, 0.86, 0.02);

    // Lifetime Commercial materials (shared across all instances to keep draw calls & VRAM minimal)
    const graniteTextures = makeWhiteGraniteTextures();
    const whiteGraniteHdpe = new THREE.MeshStandardMaterial({
      map: graniteTextures.map,
      bumpMap: graniteTextures.bumpMap,
      bumpScale: 0.0038,
      color: 0xf6f4ef,
      roughness: 0.81,
      metalness: 0.02
    });
    const gunmetalSteel = material(0x3b3f45, 0.48, 0.20);
    const blackPolymerCap = material(0x16181c, 0.92, 0.04);
    const badgePlateTrim = material(0xa8aeb6, 0.36, 0.28);

    const turfTexture = makeTurfTexture();
    const turf = new THREE.MeshStandardMaterial({map: turfTexture, roughness: 0.93, metalness: 0});
    const outerTurf = material(0x6f915b, 0.95);
    const bark = material(0x7a5e46, 0.92);
    const leaf = [material(0x5b8954, 0.86), material(0x6d9b62, 0.85), material(0x7aa66d, 0.84), material(0x4e7a49, 0.88)];
    const aoShadowMat = new THREE.MeshBasicMaterial({
      map: makeContactShadowTexture(),
      transparent: true,
      depthWrite: false
    });
    const canopyShadeMat = new THREE.MeshBasicMaterial({
      color: 0x22381e,
      transparent: true,
      opacity: 0.085,
      depthWrite: false
    });
    const rimGold = new THREE.LineBasicMaterial({color: 0xcfa75e, transparent: true, opacity: 0.92});
    const boxes = new Map();
    const cylinders = new Map();
    const unitPlane = new THREE.PlaneGeometry(1, 1);
    const getBox = (w,h,d) => {
      const key = [w,h,d].join(':');
      if (!boxes.has(key)) boxes.set(key, new THREE.BoxGeometry(w,h,d));
      return boxes.get(key);
    };
    const getCylinder = (radiusTop,radiusBottom,height,segments=18) => {
      const key = [radiusTop,radiusBottom,height,segments].join(':');
      if (!cylinders.has(key)) cylinders.set(key, new THREE.CylinderGeometry(radiusTop,radiusBottom,height,segments));
      return cylinders.get(key);
    };
    function addContactShadow(parent, w, d, opacityScale = 1) {
      const disc = new THREE.Mesh(unitPlane, opacityScale === 1 ? aoShadowMat : aoShadowMat.clone());
      if (opacityScale !== 1) disc.material.opacity = opacityScale;
      disc.rotation.x = -Math.PI / 2;
      disc.position.y = 0.022;
      disc.scale.set(w, d, 1);
      disc.renderOrder = 1;
      parent.add(disc);
      return disc;
    }
    function box(parent,w,h,d,mat,x=0,y=0,z=0,shadow=false) {
      const mesh = new THREE.Mesh(getBox(w,h,d),mat);
      mesh.position.set(x,y,z);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    function cylinder(parent,top,bottom,height,mat,x=0,y=0,z=0,segments=18,shadow=false) {
      const mesh = new THREE.Mesh(getCylinder(top,bottom,height,segments),mat);
      mesh.position.set(x,y,z);
      mesh.castShadow = shadow;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    function roofTriangle(parent, coords, mat) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(coords.flat(),3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry,mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    // Photo-matched DuraMax-style white folding chair. Rounded plastic
    // backrest and seat, painted metal tubes, crossed legs and end caps.
    // Retain the 2D planner's dimensions for saved layouts/collision checks.
    const chairMolds = new Map();
    const chairPaint = material(0xe9ebea, 0.61, 0.18);
    const chairFeet = material(0xc6c8c5, 0.94);
    const chairUnitUp = new THREE.Vector3(0,1,0);
    function chairTube(group,a,b,radius=.042,mat=chairPaint) {
      const delta=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
      const length=delta.length();
      if(length<.001)return;
      // Shared cylinder geometry reduces memory for 100+ chair layouts.
      const tube=new THREE.Mesh(getCylinder(radius,radius,1,10),mat);
      tube.position.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
      tube.quaternion.setFromUnitVectors(chairUnitUp,delta.multiplyScalar(1/length));
      tube.scale.y=length;
      group.add(tube);
      return tube;
    }

    // Lightweight static BufferGeometry merger so complex steel undercarriages
    // collapse into 1 shared draw call per material across all table instances.
    function mergeStaticParts(parts) {
      const nonIndexed = parts.map(({ geo, matrix }) => {
        const g = geo.index ? geo.toNonIndexed() : geo.clone();
        g.applyMatrix4(matrix);
        g.deleteAttribute('uv');
        return g;
      });
      let totalVerts = 0;
      for (const g of nonIndexed) totalVerts += g.getAttribute('position').count;
      const positions = new Float32Array(totalVerts * 3);
      const normals = new Float32Array(totalVerts * 3);
      let offset = 0;
      for (const g of nonIndexed) {
        const pos = g.getAttribute('position').array;
        const nrm = g.getAttribute('normal').array;
        positions.set(pos, offset);
        normals.set(nrm, offset);
        offset += pos.length;
        g.dispose();
      }
      const merged = new THREE.BufferGeometry();
      merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
      return merged;
    }

    function tubeMatrix(a, b, sx = 1, sz = 1) {
      const va = new THREE.Vector3(a[0], a[1], a[2]);
      const vb = new THREE.Vector3(b[0], b[1], b[2]);
      const delta = vb.clone().sub(va);
      const len = Math.max(0.0001, delta.length());
      const mid = va.add(vb).multiplyScalar(0.5);
      const quat = new THREE.Quaternion().setFromUnitVectors(chairUnitUp, delta.multiplyScalar(1 / len));
      return new THREE.Matrix4().compose(mid, quat, new THREE.Vector3(sx, len, sz));
    }

    function posMatrix(x, y, z, rx = 0, ry = 0, rz = 0) {
      const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
      return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), quat, new THREE.Vector3(1, 1, 1));
    }

    // Build revolved blow-molded HDPE tabletop with beveled/chamfered upper rim,
    // subtle underside ergonomic scallop cutouts, recessed cavity, outward winding, and planar UVs.
    function buildLifetimeTopGeometry(scale = 1) {
      const s = M_TO_FT * scale;
      const R = 0.762 * s;          // Exact 1.524 m (60 in) diameter -> 0.762 m radius
      const topY = 0.740 * s;       // Exact 0.74 m (~29.1 in) height
      const thick = 0.055 * s;      // Exact 0.055 m (55 mm) rim thickness
      const botY = topY - thick;    // 0.685 m underside lip baseline
      const cavY = topY - 0.026 * s;// 0.714 m recessed blow-molded underside cavity ceiling

      const segs = 64;
      // Profile entries: [radius, y, uvMode, nr, ny]
      // uvMode 0 = planar top projection (prevents radial speckle pinching), 1 = side cylindrical wrap
      // Explicit analytical normals (nr along radial outward, ny along Y) guarantee flat top normals (0,1,0)
      // with zero radial triangle-strip shading artifacts and crisp specular bevel catchlights.
      const positions = [];
      const normals = [];
      const uvs = [];
      let ringCount = 0;

      for (let i = 0; i <= segs; i++) {
        const uFrac = i / segs;
        const theta = uFrac * Math.PI * 2;
        const sinT = Math.sin(theta);
        const cosT = Math.cos(theta);

        // Subtle underside ergonomic hand-grip scallop cutouts around the lower apron lip,
        // masked flat near +Z (theta = 0) so the front rectangular Lifetime badge sits flush.
        const frontMask = Math.min(1, Math.pow(Math.sin(theta * 0.5), 2) * 3.2);
        const wave = Math.pow(Math.max(0, Math.cos(theta * 6 - Math.PI)), 2.4);
        const scallopLift = 0.0085 * s * wave * frontMask;

        const profile = [
          // Flat tabletop disk (exact +Y normal across entire surface)
          [0.000, topY, 0, 0.00, 1.00],
          [R * 0.56, topY, 0, 0.00, 1.00],
          [R - 0.015 * s, topY, 0, 0.00, 1.00],
          // Smooth two-stage chamfered upper rim bevel
          [R - 0.015 * s, topY, 0, 0.34, 0.94],
          [R - 0.0048 * s, topY - 0.0042 * s, 0, 0.68, 0.73],
          [R, topY - 0.0125 * s, 1, 0.94, 0.34],
          // Outer vertical HDPE rim wall
          [R, topY - 0.0125 * s, 1, 1.00, 0.00],
          [R, botY + 0.0075 * s + scallopLift * 0.55, 1, 1.00, 0.00],
          // Lower rim chamfer into underside lip
          [R - 0.006 * s, botY + scallopLift, 1, 0.62, -0.78],
          // Underside blow-molded perimeter lip
          [R - 0.006 * s, botY + scallopLift, 0, 0.00, -1.00],
          [R - 0.042 * s, botY + scallopLift, 0, 0.00, -1.00],
          // Inner lip return wall up to recessed cavity ceiling
          [R - 0.042 * s, botY + scallopLift, 0, -0.92, -0.39],
          [R - 0.054 * s, cavY, 0, -0.92, -0.39],
          // Recessed underside cavity ceiling (-Y normal)
          [R - 0.054 * s, cavY, 0, 0.00, -1.00],
          [0.000, cavY, 0, 0.00, -1.00]
        ];
        ringCount = profile.length;

        for (let j = 0; j < ringCount; j++) {
          const [rad, py, mode, nr, ny] = profile[j];
          const px = rad * sinT;
          const pz = rad * cosT;
          positions.push(px, py, pz);
          const nLen = Math.hypot(nr, ny) || 1;
          normals.push((nr / nLen) * sinT, ny / nLen, (nr / nLen) * cosT);
          if (mode === 0) {
            uvs.push(0.5 + (px / (R * 2)) * 1.45, 0.5 + (pz / (R * 2)) * 1.45);
          } else {
            uvs.push(uFrac * 4.5, (py - botY) / (R * 2) * 1.45);
          }
        }
      }

      const indices = [];
      for (let i = 0; i < segs; i++) {
        const aBase = i * ringCount;
        const bBase = (i + 1) * ringCount;
        for (let j = 0; j < ringCount - 1; j++) {
          const a0 = aBase + j;
          const a1 = aBase + j + 1;
          const b0 = bBase + j;
          const b1 = bBase + j + 1;
          // Outward CCW winding (+Y on top disk, +R on outer wall, -Y on underside)
          indices.push(a0, a1, b0);
          indices.push(b0, a1, b1);
        }
      }

      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      return geo;
    }

    const lifetimeMolds = new Map();
    function getLifetimeRound60Geometries(w) {
      const key = w.toFixed(3);
      if (lifetimeMolds.has(key)) return lifetimeMolds.get(key);

      const scale = w / (1.524 * M_TO_FT);
      const s = M_TO_FT * scale;
      const topGeo = buildLifetimeTopGeometry(scale);

      const steelParts = [];
      const polymerParts = [];

      const unitCyl14 = new THREE.CylinderGeometry(1, 1, 1, 14);
      const unitCyl12 = new THREE.CylinderGeometry(1, 1, 1, 12);

      // 1. Recessed under-table steel mounting rails & central hub collar (#3b3f45), seated flush into cavY (0.714 m)
      const railGeo = new THREE.BoxGeometry(0.026 * s, 0.024 * s, 1.00 * s);
      for (const sx of [-1, 1]) {
        steelParts.push({ geo: railGeo, matrix: posMatrix(sx * 0.295 * s, 0.706 * s, 0) });
      }
      const crossRailGeo = new THREE.BoxGeometry(0.63 * s, 0.022 * s, 0.026 * s);
      for (const sz of [-1, 1]) {
        steelParts.push({ geo: crossRailGeo, matrix: posMatrix(0, 0.706 * s, sz * 0.435 * s) });
      }

      // Center hub disk + pivot axle where the 4 angled support braces meet
      const hubDiskGeo = new THREE.CylinderGeometry(0.064 * s, 0.068 * s, 0.026 * s, 20);
      steelParts.push({ geo: hubDiskGeo, matrix: posMatrix(0, 0.702 * s, 0) });
      steelParts.push({
        geo: unitCyl12,
        matrix: tubeMatrix([-0.115 * s, 0.692 * s, 0], [0.115 * s, 0.692 * s, 0], 0.0115 * s, 0.0115 * s)
      });

      // Under-rim folding hinge brackets + outer rim retention clips
      const hingeBracketGeo = new THREE.BoxGeometry(0.046 * s, 0.036 * s, 0.056 * s);
      const rimClipGeo = new THREE.BoxGeometry(0.038 * s, 0.022 * s, 0.052 * s);
      const footPadGeo = new THREE.CylinderGeometry(0.0205 * s, 0.0225 * s, 0.016 * s, 14);

      for (const sz of [-1, 1]) {
        // Horizontal lower stabilizer crossbar & upper brace yoke bar per folding leg pair
        steelParts.push({
          geo: unitCyl12,
          matrix: tubeMatrix([-0.358 * s, 0.145 * s, sz * 0.506 * s], [0.358 * s, 0.145 * s, sz * 0.506 * s], 0.0125 * s, 0.0125 * s)
        });
        steelParts.push({
          geo: unitCyl12,
          matrix: tubeMatrix([-0.194 * s, 0.508 * s, sz * 0.268 * s], [0.194 * s, 0.508 * s, sz * 0.268 * s], 0.0095 * s, 0.0095 * s)
        });

        for (const sx of [-1, 1]) {
          const topPt = [sx * 0.295 * s, 0.694 * s, sz * 0.435 * s];
          const anklePt = [sx * 0.375 * s, 0.034 * s, sz * 0.525 * s];

          // Under-rim folding hinge bracket + pivot pin + perimeter clip
          steelParts.push({ geo: hingeBracketGeo, matrix: posMatrix(topPt[0], 0.699 * s, topPt[2]) });
          steelParts.push({
            geo: unitCyl12,
            matrix: tubeMatrix([topPt[0] - 0.030 * s, 0.692 * s, topPt[2]], [topPt[0] + 0.030 * s, 0.692 * s, topPt[2]], 0.0095 * s, 0.0095 * s)
          });
          steelParts.push({
            geo: rimClipGeo,
            matrix: posMatrix(sx * 0.43 * s, 0.706 * s, sz * 0.52 * s, 0, sx * sz * 0.62, 0)
          });

          // Splayed gunmetal steel leg tube
          steelParts.push({
            geo: unitCyl14,
            matrix: tubeMatrix(anklePt, topPt, 0.0158 * s, 0.0158 * s)
          });

          // Angled diagonal support brace from mid-leg slide collar up to center hub
          const tMid = 0.47;
          const midPt = [
            anklePt[0] + (topPt[0] - anklePt[0]) * tMid,
            anklePt[1] + (topPt[1] - anklePt[1]) * tMid,
            anklePt[2] + (topPt[2] - anklePt[2]) * tMid
          ];
          const hubLugPt = [sx * 0.048 * s, 0.690 * s, sz * 0.042 * s];
          steelParts.push({
            geo: unitCyl12,
            matrix: tubeMatrix(midPt, hubLugPt, 0.0105 * s, 0.0105 * s)
          });

          // Black polymer slide-lock collar ring at mid-leg brace junction
          const collarLow = [
            anklePt[0] + (topPt[0] - anklePt[0]) * (tMid - 0.028),
            anklePt[1] + (topPt[1] - anklePt[1]) * (tMid - 0.028),
            anklePt[2] + (topPt[2] - anklePt[2]) * (tMid - 0.028)
          ];
          const collarHigh = [
            anklePt[0] + (topPt[0] - anklePt[0]) * (tMid + 0.028),
            anklePt[1] + (topPt[1] - anklePt[1]) * (tMid + 0.028),
            anklePt[2] + (topPt[2] - anklePt[2]) * (tMid + 0.028)
          ];
          polymerParts.push({
            geo: unitCyl12,
            matrix: tubeMatrix(collarLow, collarHigh, 0.0192 * s, 0.0192 * s)
          });

          // Black rubber non-marring foot cap sleeve + flat ground contact pad
          const capBot = [sx * 0.379 * s, 0.004 * s, sz * 0.530 * s];
          const capTop = [
            anklePt[0] + (topPt[0] - anklePt[0]) * 0.042,
            anklePt[1] + (topPt[1] - anklePt[1]) * 0.042,
            anklePt[2] + (topPt[2] - anklePt[2]) * 0.042
          ];
          polymerParts.push({
            geo: unitCyl14,
            matrix: tubeMatrix(capBot, capTop, 0.0196 * s, 0.0196 * s)
          });
          polymerParts.push({
            geo: footPadGeo,
            matrix: posMatrix(capBot[0], 0.008 * s, capBot[2])
          });
        }
      }

      // Small dark rectangular front badge recessed/mounted on the +Z rim face
      const badgeBezelGeo = new THREE.BoxGeometry(0.076 * s, 0.021 * s, 0.006 * s);
      const badgeY = (0.740 - 0.0275) * s;
      const badgeZ = (0.762 + 0.0012) * s;
      polymerParts.push({
        geo: badgeBezelGeo,
        matrix: posMatrix(0, badgeY, badgeZ)
      });

      const steelGeo = mergeStaticParts(steelParts);
      const polymerGeo = mergeStaticParts(polymerParts);
      const badgeTrimGeo = new THREE.BoxGeometry(0.050 * s, 0.0072 * s, 0.0068 * s);

      for (const g of [unitCyl14, unitCyl12, railGeo, crossRailGeo, hubDiskGeo, hingeBracketGeo, rimClipGeo, footPadGeo, badgeBezelGeo]) {
        g.dispose();
      }

      const cached = { topGeo, steelGeo, polymerGeo, badgeTrimGeo, badgeY, badgeZ };
      lifetimeMolds.set(key, cached);
      return cached;
    }

    // Shared 8-seat clearance ring guide geometries & materials (0 draw calls when hidden!)
    const clearanceMolds = new Map();
    const clearanceZoneMat = new THREE.MeshBasicMaterial({
      color: 0xd9b066,
      transparent: true,
      opacity: 0.10,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const clearanceDashMat = new THREE.LineBasicMaterial({
      color: 0x9b6e29,
      transparent: true,
      opacity: 0.86
    });
    const clearanceSeatMat = new THREE.LineBasicMaterial({
      color: 0x3b2350,
      transparent: true,
      opacity: 0.58
    });

    function getRoundClearanceGeometries(w) {
      const key = w.toFixed(3);
      if (clearanceMolds.has(key)) return clearanceMolds.get(key);

      const innerR = w / 2 + 0.06;
      const outerR = w / 2 + 2.5; // +30 in (0.762 m) all around -> 10 ft total 8-seat diameter
      const ringGeo = new THREE.RingGeometry(innerR, outerR, 64);
      ringGeo.rotateX(-Math.PI / 2);

      // Dashed outer 10 ft clearance circle
      const dashVerts = [];
      const dashes = 48;
      for (let i = 0; i < dashes; i++) {
        const a0 = (i / dashes) * Math.PI * 2;
        const a1 = ((i + 0.58) / dashes) * Math.PI * 2;
        dashVerts.push(
          Math.sin(a0) * outerR, 0, Math.cos(a0) * outerR,
          Math.sin(a1) * outerR, 0, Math.cos(a1) * outerR
        );
      }
      const dashGeo = new THREE.BufferGeometry();
      dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashVerts, 3));

      // 8 chair slot outlines around r = w/2 + 1.35 ft (3.85 ft for 60" table)
      const seatR = w / 2 + 1.35;
      const seatVerts = [];
      const hw = 0.72, hd = 0.72;
      const rectCorners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]];
      for (let sIdx = 0; sIdx < 8; sIdx++) {
        const ang = (sIdx / 8) * Math.PI * 2;
        const co = Math.cos(ang), si = Math.sin(ang);
        const cx = Math.sin(ang) * seatR;
        const cz = -Math.cos(ang) * seatR;
        const pts = rectCorners.map(([lx, lz]) => [
          cx + lx * co - lz * si,
          0,
          cz + lx * si + lz * co
        ]);
        for (let k = 0; k < 4; k++) {
          const p0 = pts[k], p1 = pts[(k + 1) % 4];
          seatVerts.push(p0[0], 0, p0[2], p1[0], 0, p1[2]);
        }
      }
      const seatGeo = new THREE.BufferGeometry();
      seatGeo.setAttribute('position', new THREE.Float32BufferAttribute(seatVerts, 3));

      const cached = { ringGeo, dashGeo, seatGeo };
      clearanceMolds.set(key, cached);
      return cached;
    }

    const roundSelectionMolds = new Map();
    function getRoundSelectionGeometries(w) {
      const key = w.toFixed(3);
      if (roundSelectionMolds.has(key)) return roundSelectionMolds.get(key);
      const overlayGeo = new THREE.CircleGeometry(w / 2 + 0.16, 48);
      overlayGeo.rotateX(-Math.PI / 2);
      const segs = 56;
      const r = w / 2 + 0.05;
      const linePts = [];
      for (let i = 0; i < segs; i++) {
        const a0 = (i / segs) * Math.PI * 2;
        const a1 = ((i + 1) / segs) * Math.PI * 2;
        linePts.push(Math.sin(a0) * r, 0, Math.cos(a0) * r, Math.sin(a1) * r, 0, Math.cos(a1) * r);
      }
      const rimGeo = new THREE.BufferGeometry();
      rimGeo.setAttribute('position', new THREE.Float32BufferAttribute(linePts, 3));
      const cached = { overlayGeo, rimGeo };
      roundSelectionMolds.set(key, cached);
      return cached;
    }

    function makeCanopy(group,w,d) {
      const edge=7.25, height=9.85;
      const roofMatA = new THREE.MeshStandardMaterial({color: 0xfffef9, side: THREE.DoubleSide, roughness: 0.88, transparent: true, opacity: 0.93});
      const roofMatB = new THREE.MeshStandardMaterial({color: 0xf3f0e7, side: THREE.DoubleSide, roughness: 0.90, transparent: true, opacity: 0.93});
      const valanceMat = new THREE.MeshStandardMaterial({color: 0xfffcf5, side: THREE.DoubleSide, roughness: 0.85, transparent: true, opacity: 0.96});
      const shade = new THREE.Mesh(unitPlane, canopyShadeMat);
      shade.rotation.x = -Math.PI / 2;
      shade.position.y = 0.018;
      shade.scale.set(w * 0.98, d * 0.98, 1);
      group.add(shade);

      const xPosts = w >= 18 ? [-w/2+.16, 0, w/2-.16] : [-w/2+.16, w/2-.16];
      const zPosts = d >= 18 ? [-d/2+.16, 0, d/2-.16] : [-d/2+.16, d/2-.16];
      for (const x of xPosts) for (const z of zPosts) {
        if (Math.abs(x) < w/2 - 1 && Math.abs(z) < d/2 - 1) continue;
        box(group,.16,edge,.16,metal,x,edge/2,z,true);
        box(group,.34,.16,.34,darkMetal,x,edge-.08,z);
        box(group,.40,.045,.40,darkMetal,x,.025,z);
      }
      // Perimeter scissor-truss header bars
      const trussTop = edge - 0.14, trussBot = edge - 0.56;
      for (const z of [-d/2+.14, d/2-.14]) {
        box(group, w-.28, .055, .055, metal, 0, trussTop, z);
        box(group, w-.28, .055, .055, metal, 0, trussBot, z);
        const bays = Math.max(4, Math.round(w / 2.5));
        const step = (w - .32) / bays;
        for (let i = 0; i < bays; i++) {
          const x0 = -w/2 + .16 + i * step, x1 = x0 + step;
          chairTube(group, [x0, trussBot, z], [x1, trussTop, z], .02, metal);
          chairTube(group, [x0, trussTop, z], [x1, trussBot, z], .02, metal);
        }
      }
      for (const x of [-w/2+.14, w/2-.14]) {
        box(group, .055, .055, d-.28, metal, x, trussTop, 0);
        box(group, .055, .055, d-.28, metal, x, trussBot, 0);
        const bays = Math.max(4, Math.round(d / 2.5));
        const step = (d - .32) / bays;
        for (let i = 0; i < bays; i++) {
          const z0 = -d/2 + .16 + i * step, z1 = z0 + step;
          chairTube(group, [x, trussBot, z0], [x, trussTop, z1], .02, metal);
          chairTube(group, [x, trussTop, z0], [x, trussBot, z1], .02, metal);
        }
      }
      // Crisp valance skirt + subtle champagne hem
      for (const z of [-d/2,d/2]) {
        box(group,w,.48,.06,valanceMat,0,edge-.22,z,true);
        box(group,w+.02,.04,.07,goldTrim,0,edge-.45,z);
      }
      for (const x of [-w/2,w/2]) {
        box(group,.06,.48,d,valanceMat,x,edge-.22,0,true);
        box(group,.07,.04,d+.02,goldTrim,x,edge-.45,0);
      }
      const roofMeshes = [];
      if(Math.max(w,d)/Math.min(w,d) > 1.35) {
        if(d>w){
          const ridgeHalf = (d - w) * 0.36;
          const pN = [0, height, -ridgeHalf], pS = [0, height, ridgeHalf];
          const cNW = [-w/2, edge, -d/2], cNE = [w/2, edge, -d/2];
          const cSE = [w/2, edge, d/2], cSW = [-w/2, edge, d/2];
          roofMeshes.push(roofTriangle(group, [cNW, cSW, pS, cNW, pS, pN], roofMatA));
          roofMeshes.push(roofTriangle(group, [cSE, cNE, pN, cSE, pN, pS], roofMatB));
          roofMeshes.push(roofTriangle(group, [cNE, cNW, pN], roofMatB));
          roofMeshes.push(roofTriangle(group, [cSW, cSE, pS], roofMatA));
        }else{
          const ridgeHalf = (w - d) * 0.36;
          const pW = [-ridgeHalf, height, 0], pE = [ridgeHalf, height, 0];
          const cNW = [-w/2, edge, -d/2], cNE = [w/2, edge, -d/2];
          const cSE = [w/2, edge, d/2], cSW = [-w/2, edge, d/2];
          roofMeshes.push(roofTriangle(group, [cNW, cNE, pE, cNW, pE, pW], roofMatA));
          roofMeshes.push(roofTriangle(group, [cSE, cSW, pW, cSE, pW, pE], roofMatB));
          roofMeshes.push(roofTriangle(group, [cSW, cNW, pW], roofMatB));
          roofMeshes.push(roofTriangle(group, [cNE, cSE, pE], roofMatA));
        }
      }else {
        const pts=[[-w/2,edge,-d/2],[w/2,edge,-d/2],[w/2,edge,d/2],[-w/2,edge,d/2]];
        for(let i=0;i<4;i++)roofMeshes.push(roofTriangle(group,[pts[i],pts[(i+1)%4],[0,height,0]],i%2?roofMatA:roofMatB));
      }
      roofMeshes.forEach(m => { m.renderOrder = 4; });
      return {roofMatA, roofMatB, valanceMat};
    }
    function chairMoldGeometry(w,d) {
      const id=w.toFixed(3)+':'+d.toFixed(3);
      if(chairMolds.has(id))return chairMolds.get(id);
      // Seat plan: slightly tapered at the back with a rounded front edge.
      const halfW=w*.45,front=d*.38,rear=d*.34;
      const rounding=Math.min(.19,halfW*.25);
      // Shape Y maps to minus world Z after rotation.
      const seatShape=new THREE.Shape();
      seatShape.moveTo(-halfW+.07,rear);
      seatShape.lineTo(halfW-.07,rear);
      seatShape.quadraticCurveTo(halfW,rear,halfW,rear-.09);
      seatShape.lineTo(halfW,-front+rounding);
      seatShape.quadraticCurveTo(halfW,-front,halfW-rounding,-front);
      seatShape.lineTo(-halfW+rounding,-front);
      seatShape.quadraticCurveTo(-halfW,-front,-halfW,-front+rounding);
      seatShape.lineTo(-halfW,rear-.09);
      seatShape.quadraticCurveTo(-halfW,rear,-halfW+.07,rear);
      const seatGeometry=new THREE.ExtrudeGeometry(seatShape,{
        depth:.115,steps:1,curveSegments:5,
        bevelEnabled:true,bevelThickness:.013,bevelSize:.018,bevelSegments:2
      });
      seatGeometry.rotateX(-Math.PI/2);
      // Backrest curves at the top, corners and the bottom scallop.
      const backWidth=w*.90,halfBack=backWidth/2;
      const backShape=new THREE.Shape();
      backShape.moveTo(-halfBack+.12,-.30);
      backShape.quadraticCurveTo(-halfBack,-.28,-halfBack,-.16);
      backShape.lineTo(-halfBack+.02,.20);
      backShape.quadraticCurveTo(-halfBack+.02,.31,-halfBack+.18,.34);
      backShape.quadraticCurveTo(0,.405,halfBack-.18,.34);
      backShape.quadraticCurveTo(halfBack-.02,.31,halfBack-.02,.20);
      backShape.lineTo(halfBack,-.16);
      backShape.quadraticCurveTo(halfBack,-.28,halfBack-.12,-.30);
      backShape.quadraticCurveTo(0,-.355,-halfBack+.12,-.30);
      const backGeometry=new THREE.ExtrudeGeometry(backShape,{
        depth:.067,steps:1,curveSegments:6,
        bevelEnabled:true,bevelThickness:.012,bevelSize:.017,bevelSegments:2
      });
      chairMolds.set(id,{seatGeometry,backGeometry});
      return {seatGeometry,backGeometry};
    }
    function makeChair(group,w,d) {
      addContactShadow(group, w * 1.15, d * 1.15);
      const {seatGeometry,backGeometry}=chairMoldGeometry(w,d);
      const halfFrame=w*.355,halfRear=w*.345;
      const zFront=d*.405,zBack=-d*.405;
      const seat=new THREE.Mesh(seatGeometry,white);
      seat.position.y=1.49;
      seat.castShadow=true;seat.receiveShadow=true;
      group.add(seat);
      const back=new THREE.Mesh(backGeometry,plastic);
      back.position.set(0,2.47,-d*.37);
      back.rotation.x=-.15;
      back.castShadow=true;back.receiveShadow=true;
      group.add(back);
      for(const sign of [-1,1]){
        const x=sign*halfFrame,rx=sign*halfRear;
        // Main tubular uprights extend through the seat to front feet.
        const frontFoot=[x,.065,zFront];
        const seatHinge=[x,1.50,-d*.065];
        const backTop=[x,2.81,-d*.45];
        chairTube(group,frontFoot,seatHinge,.043);
        chairTube(group,seatHinge,backTop,.043);
        // Hinged legs angle back to create the characteristic side X.
        const rearFoot=[rx,.065,zBack];
        const rearHinge=[rx,1.51,d*.23];
        chairTube(group,rearFoot,rearHinge,.041);
        chairTube(group,[x,1.46,-d*.30],[x,1.46,d*.33],.033);
        // Rubber/polymer end caps on each foot.
        chairTube(group,[x,.025,zFront],[x,.14,zFront-.016],.056,chairFeet);
        chairTube(group,[rx,.025,zBack],[rx,.14,zBack+.016],.056,chairFeet);
        chairTube(group,[x,1.41,d*.11],[rx,.69,-d*.20],.030,darkMetal);
        const hinge=cylinder(group,.072,.072,.045,darkMetal,x,1.44,d*.18,12);
        hinge.rotation.z=Math.PI/2;
      }
      // Cross rails give a legible, accurate silhouette even in grouped rows.
      chairTube(group,[-halfFrame,.45,d*.265],[halfFrame,.45,d*.265],.032);
      chairTube(group,[-halfRear,.35,-d*.29],[halfRear,.35,-d*.29],.032);
      chairTube(group,[-halfFrame,1.42,-d*.23],[halfFrame,1.42,-d*.23],.025);
    }

    // 60" Round Table (Lifetime Commercial): 1.524 m Ø, 0.74 m H, 0.055 m top thickness,
    // white granite speckle HDPE top, 4 splayed #3b3f45 folding steel legs, center-hub braces,
    // black rubber foot caps, under-rim hinge brackets, front badge, and optional 8-seat ring.
    function makeRound(group,w) {
      addContactShadow(group, w * 1.07, w * 1.07);
      const { topGeo, steelGeo, polymerGeo, badgeTrimGeo, badgeY, badgeZ } = getLifetimeRound60Geometries(w);

      const topMesh = new THREE.Mesh(topGeo, whiteGraniteHdpe);
      topMesh.castShadow = true;
      topMesh.receiveShadow = true;
      group.add(topMesh);

      const steelMesh = new THREE.Mesh(steelGeo, gunmetalSteel);
      steelMesh.castShadow = true;
      steelMesh.receiveShadow = true;
      group.add(steelMesh);

      const polymerMesh = new THREE.Mesh(polymerGeo, blackPolymerCap);
      polymerMesh.castShadow = false;
      polymerMesh.receiveShadow = true;
      group.add(polymerMesh);

      const badgeTrim = new THREE.Mesh(badgeTrimGeo, badgePlateTrim);
      badgeTrim.position.set(0, badgeY, badgeZ + 0.001);
      group.add(badgeTrim);

      // Optional (off-by-default) 8-seat clearance ring guide
      const clearance = new THREE.Group();
      const { ringGeo, dashGeo, seatGeo } = getRoundClearanceGeometries(w);
      const zoneMesh = new THREE.Mesh(ringGeo, clearanceZoneMat);
      zoneMesh.position.y = 0.044;
      zoneMesh.renderOrder = 2;
      clearance.add(zoneMesh);

      const dashRing = new THREE.LineSegments(dashGeo, clearanceDashMat);
      dashRing.position.y = 0.056;
      dashRing.renderOrder = 3;
      clearance.add(dashRing);

      const seatSlots = new THREE.LineSegments(seatGeo, clearanceSeatMat);
      seatSlots.position.y = 0.054;
      seatSlots.renderOrder = 3;
      clearance.add(seatSlots);

      clearance.visible = false;
      group.add(clearance);
      return clearance;
    }

    function makeRectangle(group,w,d) {
      addContactShadow(group, w * 1.06, d * 1.12);
      const lx = Math.max(.6, w/2 - .58), lz = Math.max(.3, d/2 - .30);
      for (const sx of [-1, 1]) {
        const x = sx * lx;
        for (const sz of [-1, 1]) {
          const z = sz * lz;
          chairTube(group, [x, .04, z], [x, 2.36, z], .05, gunmetalSteel);
          cylinder(group, .065, .07, .06, blackPolymerCap, x, .03, z, 10);
        }
        chairTube(group, [x, .38, -lz], [x, .38, lz], .036, gunmetalSteel);
        chairTube(group, [x, 1.25, 0], [x - sx * 0.85, 2.35, 0], .032, gunmetalSteel);
      }
      for (const z of [-lz, lz]) box(group, w - .34, .07, .06, gunmetalSteel, 0, 2.36, z);
      box(group, w, .14, d, whiteGraniteHdpe, 0, 2.47, 0, true);
      box(group, w + .016, .065, d + .016, sideWhite, 0, 2.40, 0);
    }

    const groundGroup=new THREE.Group();
    scene.add(groundGroup);
    const outer = new THREE.Mesh(new THREE.PlaneGeometry(520,520), outerTurf);
    outer.rotation.x=-Math.PI/2;
    outer.position.y=-.16;
    outer.receiveShadow=true;
    scene.add(outer);
    const plot=new THREE.Mesh(new THREE.PlaneGeometry(60,50),turf);
    plot.rotation.x=-Math.PI/2;plot.receiveShadow=true;groundGroup.add(plot);
    let plotGrid=null, border=null, curbGroup=null;
    let currentSize='';
    const grove=new THREE.Group();scene.add(grove);
    const trunkGeometry=getCylinder(.38,.62,6.4,10);
    const branchGeometry=getCylinder(.16,.26,3.2,8);
    const canopyClusters=[
      {geo: new THREE.IcosahedronGeometry(3.4, 2), pos: [0, 8.2, 0]},
      {geo: new THREE.IcosahedronGeometry(2.6, 2), pos: [-2.1, 7.1, 1.3]},
      {geo: new THREE.IcosahedronGeometry(2.7, 2), pos: [2.2, 7.3, -1.1]},
      {geo: new THREE.IcosahedronGeometry(2.4, 2), pos: [0.8, 6.8, 2.1]},
      {geo: new THREE.IcosahedronGeometry(2.3, 2), pos: [-1.4, 7.6, -1.9]}
    ];
    for (let i=0;i<4;i++){
      const tree=new THREE.Group();
      const stem=new THREE.Mesh(trunkGeometry,bark);stem.position.y=3.2;stem.castShadow=true;tree.add(stem);
      const b1=new THREE.Mesh(branchGeometry,bark);b1.position.set(-.9,5.3,.5);b1.rotation.z=.48;b1.rotation.x=-.22;tree.add(b1);
      const b2=new THREE.Mesh(branchGeometry,bark);b2.position.set(1.0,5.5,-.4);b2.rotation.z=-.44;b2.rotation.x=.2;tree.add(b2);
      canopyClusters.forEach((c,j)=>{
        const crown=new THREE.Mesh(c.geo,leaf[(i+j)%leaf.length]);
        crown.position.set(c.pos[0],c.pos[1],c.pos[2]);
        crown.scale.y=0.82;
        crown.castShadow=true;
        crown.receiveShadow=true;
        tree.add(crown);
      });
      tree.rotation.y = i * 1.35;
      grove.add(tree);
    }
    function rebuildLawn(width,length){
      const key=width+'x'+length;
      if(key===currentSize)return;
      currentSize=key;
      plot.geometry.dispose();
      plot.geometry=new THREE.PlaneGeometry(width,length);
      turfTexture.repeat.set(Math.max(1, width / 10), Math.max(1, length / 10));
      if(plotGrid){groundGroup.remove(plotGrid);plotGrid.geometry.dispose();}
      if(border){groundGroup.remove(border);border.geometry.dispose();}
      if(curbGroup){groundGroup.remove(curbGroup);}
      const lines=[];
      for(let x=-width/2;x<=width/2+.001;x+=5) lines.push(x,.032,-length/2,x,.032,length/2);
      for(let z=-length/2;z<=length/2+.001;z+=5) lines.push(-width/2,.032,z,width/2,.032,z);
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(lines,3));
      plotGrid=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0xf4f8e8,transparent:true,opacity:.34}));
      groundGroup.add(plotGrid);

      curbGroup = new THREE.Group();
      const curbW = 0.24, curbH = 0.08;
      box(curbGroup, width + curbW*2, curbH, curbW, stoneCurb, 0, curbH/2, -length/2 - curbW/2);
      box(curbGroup, width + curbW*2, curbH, curbW, stoneCurb, 0, curbH/2, length/2 + curbW/2);
      box(curbGroup, curbW, curbH, length, stoneCurb, -width/2 - curbW/2, curbH/2, 0);
      box(curbGroup, curbW, curbH, length, stoneCurb, width/2 + curbW/2, curbH/2, 0);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        box(curbGroup, .36, .16, .36, goldTrim, sx*(width/2 + curbW/2), .08, sz*(length/2 + curbW/2));
      }
      groundGroup.add(curbGroup);

      const corners=[
        -width/2,.09,-length/2, width/2,.09,-length/2, width/2,.09,length/2,
        -width/2,.09,length/2,-width/2,.09,-length/2
      ];
      const edgeGeometry=new THREE.BufferGeometry();
      edgeGeometry.setAttribute('position',new THREE.Float32BufferAttribute(corners,3));
      border=new THREE.Line(edgeGeometry,rimGold);groundGroup.add(border);
      [[-width/2-14,-length/2-13],[width/2+13,-length/2-15],[-width/2-14,length/2+12],[width/2+14,length/2+14]]
        .forEach((pos,i)=>grove.children[i].position.set(pos[0],0,pos[1]));
      sunlight.shadow.camera.left=-Math.max(width,length)*1.5;
      sunlight.shadow.camera.right=Math.max(width,length)*1.5;
      sunlight.shadow.camera.top=Math.max(width,length)*1.5;
      sunlight.shadow.camera.bottom=-Math.max(width,length)*1.5;
      sunlight.shadow.camera.updateProjectionMatrix();
    }

    const sharedOverlayMat = new THREE.MeshBasicMaterial({
      color: 0xd7a458,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    const models=new Map();
    function makeModel(o){
      const group=new THREE.Group();
      const w=Math.max(.5,Number(o.w)||2),d=Math.max(.5,Number(o.d)||2);
      let canopyMats = null;
      let clearance = null;
      if(o.kind==='canopy')canopyMats=makeCanopy(group,w,d);
      else if(o.kind==='chair')makeChair(group,w,d);
      else if(o.kind==='round')clearance=makeRound(group,w);
      else makeRectangle(group,w,d);

      const isRound = o.kind === 'round';
      const roundSel = isRound ? getRoundSelectionGeometries(w) : null;
      const overlayGeo = isRound ? roundSel.overlayGeo : new THREE.PlaneGeometry(w+.28,d+.28);
      const overlay = new THREE.Mesh(overlayGeo, sharedOverlayMat);
      if (!isRound) overlay.rotation.x = -Math.PI / 2;
      overlay.position.y=.075;
      overlay.visible=false;
      overlay.renderOrder=2;
      group.add(overlay);

      const rimGeo = isRound ? roundSel.rimGeo : new THREE.EdgesGeometry(getBox(w,.012,d));
      const rim=new THREE.LineSegments(
        rimGeo,
        new THREE.LineBasicMaterial({color:0xc49342,transparent:true,opacity:.96,depthTest:false})
      );
      rim.position.y=.088;rim.visible=false;rim.renderOrder=3;group.add(rim);
      scene.add(group);
      return {group,overlay,rim,canopyMats,clearance,sharedSelectionGeo:isRound,kind:o.kind,w,d};
    }

    function disposeEntry(entry) {
      scene.remove(entry.group);
      if (!entry.sharedSelectionGeo) {
        entry.overlay.geometry.dispose();
        entry.rim.geometry.dispose();
      }
      entry.rim.material.dispose();
      if (entry.canopyMats) {
        entry.canopyMats.roofMatA.dispose();
        entry.canopyMats.roofMatB.dispose();
        entry.canopyMats.valanceMat.dispose();
      }
    }

    let lastW=0,lastH=0;
    function paint(data){
      if(!canvas.isConnected)return;
      const rect=canvas.getBoundingClientRect();
      const w=Math.max(220,Math.round(rect.width)),h=Math.max(220,Math.round(rect.height));
      if(w!==lastW||h!==lastH){
        lastW=w;lastH=h;
        renderer.setPixelRatio(Math.min(devicePixelRatio||1,w<720?1.5:2));
        renderer.setSize(w,h,false);
        camera.aspect=w/h;camera.updateProjectionMatrix();
      }
      rebuildLawn(data.width,data.length);
      const showClearance = Boolean(data.showClearanceGuides);
      const selectedNonCanopies = data.items.filter(it => it.selected && it.kind !== 'canopy');
      const seen=new Set();
      for(const o of data.items){
        seen.add(o.key);
        let entry=models.get(o.key);
        if(!entry||entry.kind!==o.kind||entry.w!==o.w||entry.d!==o.d){
          if(entry) disposeEntry(entry);
          entry=makeModel(o);models.set(o.key,entry);
        }
        entry.group.position.set(o.x,0,o.z);
        entry.group.rotation.y=-o.r*Math.PI/180;
        entry.overlay.visible=!!o.selected;
        entry.rim.visible=!!(o.selected||o.bad);
        entry.rim.material.color.setHex(o.bad?0xc54e46:0xc49342);
        if (entry.clearance) {
          entry.clearance.visible = showClearance;
        }
        if (entry.canopyMats) {
          const hasSelectedUnderneath = selectedNonCanopies.some(sub =>
            Math.abs(sub.x - o.x) <= o.w / 2 + 2 && Math.abs(sub.z - o.z) <= o.d / 2 + 2
          );
          const xray = Boolean(data.xrayRoofs || data.viewMode === 'top' || hasSelectedUnderneath);
          const roofAlpha = xray ? 0.24 : 0.93;
          const valAlpha = xray ? 0.34 : 0.96;
          if (entry.canopyMats.roofMatA.opacity !== roofAlpha) {
            entry.canopyMats.roofMatA.opacity = roofAlpha;
            entry.canopyMats.roofMatB.opacity = roofAlpha;
            entry.canopyMats.roofMatA.depthWrite = !xray;
            entry.canopyMats.roofMatB.depthWrite = !xray;
            entry.canopyMats.valanceMat.opacity = valAlpha;
            entry.canopyMats.valanceMat.depthWrite = !xray;
          }
        }
      }
      for(const [key,entry] of models){
        if(!seen.has(key)){
          disposeEntry(entry);
          models.delete(key);
        }
      }
      const v=data.view,cos=Math.cos(v.elev);
      camera.position.set(
        v.cx+Math.sin(v.yaw)*cos*v.dist,
        Math.max(.7,Math.sin(v.elev)*v.dist),
        v.cz+Math.cos(v.yaw)*cos*v.dist
      );
      camera.lookAt(v.cx,0,v.cz);
      renderer.render(scene,camera);
    }
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault();
      window.Regal3D=null;
      canvas.hidden=true;
      window.dispatchEvent(new Event('regal3dchange'));
    },{once:true});
    window.Regal3D={
      ready:true,
      metrics:LIFETIME_ROUND_60_METRICS,
      getStats(){
        return {
          drawCalls: renderer.info.render.calls,
          triangles: renderer.info.render.triangles,
          geometries: renderer.info.memory.geometries,
          textures: renderer.info.memory.textures
        };
      },
      render:paint,
      toBlob(callback){renderer.domElement.toBlob(callback,'image/png');}
    };
    window.dispatchEvent(new Event('regal3dchange'));
  }catch(error){
    canvas.hidden=true;
    // Software rendering remains available if WebGL cannot initialize.
  }
}
