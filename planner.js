(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const canvas = $('scene'), wrap = $('canvas-wrap'), ctx = canvas.getContext('2d');
  const LS_KEY = 'regal-planner-design-v1';
  const QUOTE_KEY = 'regal-planner-quote-v1';
  const M_TO_FT = 1 / 0.3048; // Exact SI conversion: 1.524 m = 5.000 ft (60 in)
  const LIFETIME_ROUND_60_ITEM = Object.freeze({
    id: 'lifetime-round-60',
    sku: 'TABLE-ROUND-60-LIFETIME',
    name: '60" Round Table (Lifetime Commercial)',
    category: 'Tables & Chairs',
    style: 'round-table',
    variant: 'lifetime-60',
    description: '5 ft (1.524 m) commercial white granite blow-molded HDPE round table with dark charcoal folding steel legs (#3b3f45). Seats up to 8.',
    priceCents: null,
    priceUnit: 'per table',
    quantityOwned: null,
    diameterMeters: 1.524,
    heightMeters: 0.74,
    topThicknessMeters: 0.055,
    quoteMeta: Object.freeze({
      size: '60" / 5ft round',
      seatsUpTo: 8,
      finish: 'White granite',
      frame: 'Dark steel (#3b3f45)',
      diameterMeters: 1.524,
      heightMeters: 0.74,
      topThicknessMeters: 0.055
    })
  });
  const clamp = (v,a,b) => Math.min(b,Math.max(a,v));
  const snap = n => Math.round(n * 2) / 2;
  const round = n => Math.round(n * 10) / 10;
  const money = cents => (cents / 100).toLocaleString('en-US',{style:'currency',currency:'USD'});
  const esc = s => String(s ?? '').replace(/[&<>"']/g,c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let width = 60, length = 50, products = [], catalogReady = false;
  let items = [], selected = null, selectedKeys = new Set(), multiMode = false;
  let pattern = 'line', activeFilter = 'all', serial = 0, dragging = null;
  let xrayRoofs = false, showClearanceGuides = false, dragSnapshot = null;
  const undoStack = [];
  let view = {yaw:0.64,elev:0.82,dist:94,cx:0,cz:0};
  // Ease camera motion, not object dragging. Dragged equipment remains precise.
  const targetView = {...view};
  let activeView = '3d';
  const minCameraDistance = () => Math.max(22,Math.min(width,length)*.35);
  const maxCameraDistance = () => Math.max(260,Math.max(width,length)*2.6);
  const cameraFit = () => clamp(Math.max(width*1.72,length*1.8,55),48,maxCameraDistance());
  window.addEventListener('regal3dchange',()=>{dirty=true;});
  let cw = 900, ch = 550, ratio = 1, dirty = true, toastTimer;
  const uid = () => 'p' + (++serial) + '-' + Date.now().toString(36);

  function snapshotState() {
    return {w:width,l:length,items:items.map(o=>({...o}))};
  }
  function syncUndoButtons() {
    const empty = undoStack.length === 0;
    if ($('undo-action')) $('undo-action').disabled = empty;
    if ($('mobile-tools-undo')) $('mobile-tools-undo').disabled = empty;
  }
  function pushUndo(snapObj = snapshotState()) {
    undoStack.push(snapObj);
    if (undoStack.length > 30) undoStack.shift();
    syncUndoButtons();
  }
  function undo() {
    const prev = undoStack.pop();
    if (!prev) { notify('Nothing to undo.'); return; }
    width = prev.w; length = prev.l;
    items = prev.items.map(o => ({...o}));
    selected = null; selectedKeys.clear();
    $('lawn-width').value = width; $('lawn-length').value = length;
    syncUndoButtons();
    renderAll(); saveLocal();
    notify('Undid last change.');
  }
  function findProduct(kind, preferLarge = false) {
    if (kind === 'canopy') {
      return products.find(p => p.kind === 'canopy' && (preferLarge ? Math.max(p.w,p.d) >= 18 : Math.max(p.w,p.d) < 18))
        || products.find(p => p.kind === 'canopy') || null;
    }
    return products.find(p => p.kind === kind) || null;
  }

  function classify(p) {
    const name = String(p.name || ''), style = String(p.style || ''), category = String(p.category || '');
    const text = name + ' ' + style + ' ' + category;
    if (/canop|tent|gazebo/i.test(text)) {
      const match = name.match(/(\d{1,3})\s*[x×]\s*(\d{1,3})/i);
      const w = match ? clamp(+match[1],5,60) : 10;
      const d = match ? clamp(+match[2],5,80) : 10;
      return {kind:'canopy',w,d,h:8.4,label:Math.round(w) + ' × ' + Math.round(d) + ' ft'};
    }
    if (/round[- ]?table|round\b/i.test(text) && /table/i.test(text)) {
      const w = 1.524 * M_TO_FT, d = 1.524 * M_TO_FT, h = 0.74 * M_TO_FT, topThickness = 0.055 * M_TO_FT;
      const isLifetime = p.id === 'lifetime-round-60' || /lifetime|white granite|60/i.test(text + ' ' + String(p.description || ''));
      return {
        kind: 'round',
        w,
        d,
        h,
        topThickness,
        diameterMeters: 1.524,
        heightMeters: 0.74,
        topThicknessMeters: 0.055,
        label: isLifetime ? '60″ / 5 ft round · Seats up to 8 · White granite' : '5 ft diameter',
        quoteMeta: p.quoteMeta || {
          size: '60" / 5ft round',
          seatsUpTo: 8,
          finish: 'White granite',
          frame: 'Dark steel (#3b3f45)',
          diameterMeters: 1.524,
          heightMeters: 0.74,
          topThicknessMeters: 0.055
        }
      };
    }
    if (/rectang|6[- ]?foot|6['′]|folding table|banquet table/i.test(text) && /table/i.test(text)) return {kind:'rectangle',w:6,d:2.5,h:2.5,label:'6 × 2.5 ft'};
    if (/chair|seating/i.test(text)) {
      const w = 0.45 * M_TO_FT, d = 0.47 * M_TO_FT, h = 0.80 * M_TO_FT, seatHeight = 0.445 * M_TO_FT;
      return {
        kind: 'chair',
        w,
        d,
        h,
        seatHeight,
        widthMeters: 0.45,
        depthMeters: 0.47,
        heightMeters: 0.80,
        seatHeightMeters: 0.445,
        label: '17.7″ × 18.5″ · 17.5″ seat'
      };
    }
    return null;
  }
  function decorate(raw) {
    const dims = classify(raw);
    if (!dims) return null;
    return Object.assign({}, raw, dims);
  }
  function ensureBuiltinPlannerCatalog(list) {
    const hasLifetimeRound = list.some(p => p.kind === 'round' && (/lifetime/i.test(p.name) || p.id === 'lifetime-round-60'));
    if (!hasLifetimeRound) {
      const decorated = decorate(LIFETIME_ROUND_60_ITEM);
      if (decorated) list.push(decorated);
    }
    return list;
  }
  function productOf(item) { return products.find(p => p.id === item.pid); }
  function placedInfo(item) { return productOf(item) || {name:'Unavailable equipment',kind:'rectangle',w:4,d:3,h:2.5,priceCents:null}; }
  function countById() {
    const counts = new Map();
    items.forEach(o => counts.set(o.pid,(counts.get(o.pid) || 0) + 1));
    return counts;
  }
  function notify(message) {
    const el = $('toast');
    el.textContent = message; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {el.hidden = true;},4200);
  }
  function saveLocal() {
    try {localStorage.setItem(LS_KEY,JSON.stringify(serialize()));} catch {}
  }
  function serialize() {
    return {v:1,w:width,l:length,o:items.map(o => [o.pid,round(o.x),round(o.z),o.r])};
  }
  function adopt(raw) {
    if (!raw || raw.v !== 1 || !Array.isArray(raw.o) || raw.o.length > 250 ||
      !Number.isFinite(+raw.w) || !Number.isFinite(+raw.l)) throw Error('Invalid design file.');
    const w = clamp(Math.round(+raw.w),20,200), l = clamp(Math.round(+raw.l),20,200);
    const restored = [];
    for (const a of raw.o) {
      if (!Array.isArray(a) || a.length !== 4 || !products.some(p => p.id === a[0])) continue;
      if (![a[1],a[2],a[3]].every(Number.isFinite)) continue;
      restored.push({key:uid(),pid:a[0],x:clamp(a[1],-200,200),z:clamp(a[2],-200,200),r:((a[3] % 360)+360)%360});
    }
    width = w;length = l; items = restored; selected = null; selectedKeys.clear();
    $('lawn-width').value = width; $('lawn-length').value = length;
    renderAll();saveLocal();
  }

  function catalogIcon(kind) {
    if (kind === 'canopy') return '<svg viewBox="0 0 40 36" aria-hidden="true"><path d="M4 16 20 4 36 16 M7 16h26M9 16v17m22-17v17M20 4v29M3 33h34"/></svg>';
    if (kind === 'chair') return '<svg viewBox="0 0 40 36" aria-hidden="true"><path d="M11 3v20h18V3M11 15h18M11 23l-2 10m20-10 2 10M11 22l-2-5m20 5 2-5"/></svg>';
    if (kind === 'round') return '<svg viewBox="0 0 40 36" aria-hidden="true"><ellipse cx="20" cy="12" rx="16" ry="7"/><path d="M20 19v13m-10 0h20M8 16l2 16m22-16-2 16"/></svg>';
    return '<svg viewBox="0 0 40 36" aria-hidden="true"><path d="m4 12 26-7 6 10-26 7Z M10 22v11m26-18v18M4 12v17m26-24v16"/></svg>';
  }
  function renderCatalog() {
    const shown = products.filter(p => activeFilter === 'all' || p.kind === activeFilter ||
      (activeFilter === 'table' && (p.kind === 'rectangle' || p.kind === 'round')));
    $('catalog').innerHTML = shown.map(p => '<div class="catalog-item"><div class="catalog-item-icon">' + catalogIcon(p.kind) +
      '</div><div class="catalog-item-body"><h3>' + esc(p.name) + '</h3><small>' + esc(p.label) +
      '</small><span class="catalog-price">' + (Number.isInteger(p.priceCents) ? money(p.priceCents) : 'Price by quote') +
      '</span></div><div class="catalog-item-actions"><input class="catalog-quantity" type="number" value="1" min="1" max="40" step="1" inputmode="numeric" aria-label="Quantity to add for ' + esc(p.name) + '"><button type="button" class="catalog-add" data-add="' + esc(p.id) + '" aria-label="Add ' +
      esc(p.name) + ' to event">+</button></div></div>').join('') ||
      '<p class="empty-list">No published equipment in this category.</p>';
  }
  function updateCounts() {
    const counts = countById();
    let cents = 0, custom = 0, seats = 0;
    counts.forEach((n,id) => {
      const p = products.find(x => x.id === id);
      if (!p) return;
      if (p.kind === 'chair') seats += n;
      if (Number.isInteger(p.priceCents) && p.priceCents >= 0) cents += p.priceCents * n;
      else custom += n;
    });
    const subText = money(cents) + (custom ? ' + custom' : '');
    $('object-count').textContent = items.length + (items.length === 1 ? ' piece' : ' pieces');
    $('total-pieces').textContent = String(items.length);
    $('total-seats').textContent = String(seats);
    $('subtotal').textContent = subText;
    $('custom-pricing').hidden = !custom;
    const quoteDisabled = !catalogReady || items.length === 0;
    $('request-quote').disabled = $('request-quote-top').disabled = quoteDisabled;
    if ($('mobile-dock-quote')) $('mobile-dock-quote').disabled = quoteDisabled;
    if ($('mobile-dock-summary')) {
      $('mobile-dock-summary').textContent = '· ' + seats + (seats === 1 ? ' seat' : ' seats') + (cents > 0 ? ' · ' + money(cents) : '');
    }
    return counts;
  }
  function corners(o,p) {
    const a = o.r * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
    const hx = p.w/2, hz = p.d/2;
    return [[-hx,-hz],[hx,-hz],[hx,hz],[-hx,hz]].map(v => [o.x+v[0]*co-v[1]*si,o.z+v[0]*si+v[1]*co]);
  }
  function chairBackrestCorners(o,p) {
    const a = o.r * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
    const hx = p.w/2, z0 = -p.d/2, z1 = Math.min(p.d/2, -p.d/2 + 0.46);
    return [[-hx,z0],[hx,z0],[hx,z1],[-hx,z1]].map(v => [o.x+v[0]*co-v[1]*si,o.z+v[0]*si+v[1]*co]);
  }
  function collide(a,b) {
    const pa=placedInfo(a),pb=placedInfo(b);
    if ((pa.kind === 'canopy') !== (pb.kind === 'canopy')) return false; // Equipment may sit beneath shade.
    if (pa.kind === 'round' && pb.kind === 'round') {
      return Math.hypot(a.x - b.x, a.z - b.z) < (pa.w / 2 + pb.w / 2 - 0.12);
    }
    if (pa.kind === 'round' || pb.kind === 'round') {
      const circ = pa.kind === 'round' ? a : b;
      const pc = pa.kind === 'round' ? pa : pb;
      const rect = pa.kind === 'round' ? b : a;
      const pr = pa.kind === 'round' ? pb : pa;
      const rad = (rect.r * Math.PI) / 180, co = Math.cos(rad), si = Math.sin(rad);
      const dx = circ.x - rect.x, dz = circ.z - rect.z;
      const lx = dx * co + dz * si, lz = -dx * si + dz * co;
      const hx = pr.w / 2, hz = pr.d / 2;
      // A 0.445 m chair seat slides cleanly beneath a 0.74 m round table until the 0.80 m backrest meets the rim.
      const zMax = pr.kind === 'chair' ? Math.min(hz, -hz + 0.46) : hz;
      const nearX = clamp(lx, -hx, hx), nearZ = clamp(lz, -hz, zMax);
      return Math.hypot(lx - nearX, lz - nearZ) < (pc.w / 2 - 0.12);
    }
    const chairVsRectTable = (pa.kind === 'chair' && pb.kind === 'rectangle') ||
      (pa.kind === 'rectangle' && pb.kind === 'chair');
    const ca = (chairVsRectTable && pa.kind === 'chair') ? chairBackrestCorners(a,pa) : corners(a,pa);
    const cb = (chairVsRectTable && pb.kind === 'chair') ? chairBackrestCorners(b,pb) : corners(b,pb);
    const axes=[];
    for (const poly of [ca,cb]) for (let i=0;i<2;i++) {
      const e=[poly[i+1][0]-poly[i][0],poly[i+1][1]-poly[i][1]];
      const norm=Math.hypot(e[0],e[1])||1;
      axes.push([-e[1]/norm,e[0]/norm]);
    }
    for (const [nx,nz] of axes) {
      const va=ca.map(v=>v[0]*nx+v[1]*nz),vb=cb.map(v=>v[0]*nx+v[1]*nz);
      if(Math.max(...va)<=Math.min(...vb)+.12 || Math.max(...vb)<=Math.min(...va)+.12) return false;
    }
    return true;
  }
  function isOutside(o) {
    const p = placedInfo(o);
    if (p.kind === 'round') {
      const r = p.w / 2;
      return Math.abs(o.x) + r > width / 2 + .01 || Math.abs(o.z) + r > length / 2 + .01;
    }
    return corners(o,p).some(pt=>Math.abs(pt[0])>width/2+.01 || Math.abs(pt[1])>length/2+.01);
  }
  function overlaps(o) {return items.some(x=>x!==o && collide(o,x));}
  function refreshWarnings(counts) {
    let collisions=0, outside=0;
    for(let i=0;i<items.length;i++){
      if(isOutside(items[i]))outside++;
      for(let j=i+1;j<items.length;j++)if(collide(items[i],items[j]))collisions++;
    }
    let stock=0;
    counts.forEach((n,id)=>{const p=products.find(x=>x.id===id);if(p&&Number.isInteger(p.quantityOwned)&&n>p.quantityOwned)stock++;});
    const notes=[];
    if(collisions)notes.push(collisions + ' possible equipment overlap' + (collisions===1?'':'s') + '.');
    if(outside)notes.push(outside + ' item' + (outside===1?' is':'s are') + ' beyond the lawn boundary.');
    if(stock)notes.push(stock + ' equipment type' + (stock===1?'':'s') + ' exceeds listed stock; Regal Rentals must confirm.');
    $('warning-box').hidden=!notes.length;
    $('warning-box').textContent=notes.join(' ');
    return {collisions,outside};
  }
  const selection = () => items.filter(o => selectedKeys.has(o.key));
  function renderSelection() {
    const el=$('selection-panel'), chosen=selection(), o=items.find(x=>x.key===selected);
    if(!o){el.innerHTML='<div class="selection-empty"><span class="selection-icon">✦</span><strong>Nothing selected</strong><p>Pick a 1-click starter layout on the left, or tap any table or tent for smart auto-seating.</p></div>';return;}
    if(chosen.length>1){
      const chairs=chosen.filter(x=>placedInfo(x).kind==='chair').length;
      el.innerHTML='<div class="selected-name">'+chosen.length+' pieces selected</div><div class="selected-info">'+chairs+
        ' chairs · Drag any selected piece to move the group (turn Multi-select off first).</div>'+
        '<div class="selected-controls"><button type="button" data-rotate="-15">↶ Rotate group</button><button type="button" data-rotate="15">Rotate group ↷</button></div>'+
        '<div class="selection-actions"><button type="button" id="duplicate-item">Duplicate group</button><button class="delete" type="button" id="delete-item">Remove group</button></div>';
      return;
    }
    const p=placedInfo(o);
    const metaHtml = p.quoteMeta
      ? '<div class="selected-specs">' +
          '<span class="selected-spec-pill">' + esc(p.quoteMeta.size) + '</span>' +
          '<span class="selected-spec-pill">Seats up to ' + esc(p.quoteMeta.seatsUpTo) + '</span>' +
          '<span class="selected-spec-pill">' + esc(p.quoteMeta.finish) + '</span>' +
        '</div>'
      : '';
    const clearanceHtml = p.kind === 'round'
      ? '<button type="button" class="clearance-toggle-btn' + (showClearanceGuides ? ' active' : '') + '" data-toggle-clearance aria-pressed="' + showClearanceGuides + '">◯ ' +
        (showClearanceGuides ? 'Hide 8-seat clearance ring (10 ft Ø)' : 'Show 8-seat clearance ring (10 ft Ø)') + '</button>'
      : '';
    let smartHtml = '';
    if (p.kind === 'round' && findProduct('chair')) {
      smartHtml = '<div class="smart-actions"><button type="button" class="smart-action-btn" data-smart="seat-round-8">✦ Seat 8 chairs around table</button><button type="button" class="smart-action-btn smart-action-btn--alt" data-smart="seat-round-10">+10</button></div>';
    } else if (p.kind === 'rectangle' && findProduct('chair')) {
      smartHtml = '<div class="smart-actions"><button type="button" class="smart-action-btn" data-smart="seat-rect-6">✦ Seat 6 chairs at table</button><button type="button" class="smart-action-btn smart-action-btn--alt" data-smart="seat-rect-3">3 (1 side)</button></div>';
    } else if (p.kind === 'canopy' && (findProduct('round') || findProduct('chair'))) {
      smartHtml = '<div class="smart-actions"><button type="button" class="smart-action-btn" data-smart="fill-canopy">✦ Place tables &amp; chairs under tent</button></div>';
    }
    el.innerHTML='<div class="selected-name">' + esc(p.name) + '</div><div class="selected-info">' +
      esc(p.label) + ' · Rotation ' + o.r + '°</div>' +
      metaHtml +
      clearanceHtml +
      smartHtml +
      '<div class="selected-controls"><button type="button" data-rotate="-15" aria-label="Rotate left 15 degrees">↶ −15°</button><button type="button" data-rotate="15" aria-label="Rotate right 15 degrees">↷ +15°</button></div>' +
      '<div class="position-fields"><label>Left / right (ft)<input type="number" id="selected-x" min="-200" max="200" step="0.5" value="' + o.x + '"></label>' +
      '<label>Front / back (ft)<input type="number" id="selected-z" min="-200" max="200" step="0.5" value="' + o.z + '"></label></div>' +
      '<div class="selection-actions"><button type="button" id="duplicate-item">Duplicate</button><button class="delete" type="button" id="delete-item">Remove</button></div>';
  }
  function renderList() {
    const list=$('object-list');
    if(!items.length){list.innerHTML='<p class="empty-list">Start by adding something from the catalog.</p>';return;}
    list.innerHTML=items.map((o,i)=>'<button type="button" data-select="' + esc(o.key) + '" aria-pressed="'+selectedKeys.has(o.key)+'" class="object-row' +
      (selectedKeys.has(o.key)?' selected':'') + '"><span><span aria-hidden="true">'+
      (selectedKeys.has(o.key)?'☑ ':'□ ')+'</span>'+(i+1)+'. '+esc(placedInfo(o).name)+
      '</span><small>'+round(o.x)+', '+round(o.z)+' ft</small></button>').join('');
  }
  function renderArrangement() {
    const n=selectedKeys.size;
    $('selection-badge').textContent=n+' selected';
    $('arrange-description').textContent=n>=2 ? n+' pieces selected · choose a formation.' :
      'Select two or more pieces to create a custom formation.';
    $('arrange-apply').disabled=n<2;
    $('multi-select-toggle').setAttribute('aria-pressed',String(multiMode));
    $('multi-select-toggle').classList.toggle('active',multiMode);
    const mobile=typeof window.matchMedia==='function'&&window.matchMedia('(max-width:700px)').matches;
    $('scene-instructions').textContent=mobile
      ? (multiMode?'Tap items to select · pinch to zoom · 2-finger pan':'Tap to edit · pinch to zoom · 2-finger pan')
      : (multiMode
        ? 'Selection mode ON · Tap multiple items · In top view drag ground to box-select'
        : 'Drag items · Drag empty space to orbit · Right-drag to pan · Scroll to zoom');
    $('mobile-dock-count').textContent=n+' selected';
    $('mobile-dock-multi').setAttribute('aria-pressed',String(multiMode));
    $('mobile-dock-multi').classList.toggle('active',multiMode);
    $('mobile-dock-arrange').setAttribute('aria-label','Arrange '+n+' selected pieces');
    $('mobile-dock-edit').setAttribute('aria-label','Edit '+n+' selected pieces');
    $('arrange-angle-wrap').hidden=false;
    $('arrange-spread-wrap').hidden=pattern!=='arc';
    $('arrange-columns-wrap').hidden=pattern!=='rows';
    $('arrange-facing-wrap').hidden=!['arc','circle'].includes(pattern);
  }
  function renderAll(){
    // An imported or removed item must never leave a stale selection entry.
    const keys=new Set(items.map(o=>o.key));
    for(const k of selectedKeys)if(!keys.has(k))selectedKeys.delete(k);
    if(!selectedKeys.has(selected))selected=selection()[0]?.key||null;
    const counts=updateCounts();refreshWarnings(counts);
    syncUndoButtons();
    renderSelection();renderList();renderArrangement();dirty=true;
  }
  function choose(key,additive=false){
    if(!key){selectedKeys.clear();selected=null;}
    else if(additive){
      if(selectedKeys.has(key)){selectedKeys.delete(key);selected=selection().at(-1)?.key||null;}
      else{selectedKeys.add(key);selected=key;}
    }else{selectedKeys=new Set([key]);selected=key;}
    renderAll();
  }
  function chooseKind(kind){
    selectedKeys=new Set(items.filter(o=>kind==='all'||placedInfo(o).kind===kind).map(o=>o.key));
    selected=selection()[0]?.key||null;
    renderAll();
    if(!selected)notify(kind==='chair'?'Add chairs first, then select them here.':'Add equipment first.');
  }
  // Every arrangement preserves the selected group's center of mass. Spacing
  // refers to center-to-center distance, never edge-to-edge distance.
  function arrangeSelected() {
    const chosen=selection();if(chosen.length<2)return;
    pushUndo();
    const n=chosen.length;
    const desired=clamp(Number($('arrange-spacing').value)||3,2,50);
    const largest=Math.max(...chosen.map(o=>Math.max(placedInfo(o).w,placedInfo(o).d)));
    const spacing=Math.max(desired,largest+.35);
    const deg=clamp(Number($('arrange-angle').value)||0,-180,180);
    const rad=deg*Math.PI/180;
    const ct=Math.cos(rad),st=Math.sin(rad), centerX=chosen.reduce((a,o)=>a+o.x,0)/n;
    const centerZ=chosen.reduce((a,o)=>a+o.z,0)/n;
    const facingOut=$('arrange-facing').value==='out';
    let poses=[];
    if(pattern==='line'){
      poses=chosen.map((o,i)=>({x:(i-(n-1)/2)*spacing,z:0,r:0}));
    }else if(pattern==='arc'){
      const spread=clamp(Number($('arrange-spread').value)||120,30,300)*Math.PI/180;
      const delta=spread/(n-1);
      const radius=spacing/(2*Math.sin(delta/2));
      poses=chosen.map((o,i)=>{
        const theta=-spread/2+i*delta;
        return {x:radius*Math.sin(theta),z:radius*(1-Math.cos(theta)),
          r:theta*180/Math.PI+(facingOut?180:0)};
      });
    }else if(pattern==='circle'){
      const radius=spacing/(2*Math.sin(Math.PI/n));
      poses=chosen.map((o,i)=>{
        const theta=i*Math.PI*2/n;
        return {x:radius*Math.sin(theta),z:-radius*Math.cos(theta),
          r:theta*180/Math.PI+(facingOut?180:0)};
      });
    }else{
      const cols=Math.min(n,clamp(Math.round(Number($('arrange-columns').value)||4),2,20));
      const rows=Math.ceil(n/cols);
      poses=chosen.map((o,i)=>{
        const row=Math.floor(i/cols), col=i%cols;
        const rowSize=Math.min(cols,n-row*cols);
        return {x:(col-(rowSize-1)/2)*spacing,z:(row-(rows-1)/2)*spacing,r:0};
      });
    }
    // Exact arithmetic mean correction prevents the group drifting after
    // repeatedly applying Arc, Line or Circle to already arranged items.
    const meanX=poses.reduce((a,p)=>a+p.x,0)/n,meanZ=poses.reduce((a,p)=>a+p.z,0)/n;
    chosen.forEach((o,i)=>{
      const p=poses[i],x=p.x-meanX,z=p.z-meanZ;
      o.x=round(centerX+x*ct-z*st);o.z=round(centerZ+x*st+z*ct);
      o.r=((Math.round(p.r+deg)%360)+360)%360;
    });
    renderAll();saveLocal();
    const warn=$('warning-box').hidden?'':' Review the placement warnings.';
    notify('Arranged '+n+' pieces in '+({line:'a line',arc:'an arc',circle:'a circle',rows:'rows'}[pattern])+'.'+warn);
    closeMobileTools();
  }
  function findSpot(p) {
    const step = Math.max(2,Math.min(p.w,p.d)+.7);
    const spots = [[0,0]];
    for(let ring=1;ring<=18;ring++) {
      for(let x=-ring;x<=ring;x++) for(let z=-ring;z<=ring;z++) {
        if(Math.max(Math.abs(x),Math.abs(z))!==ring)continue;
        spots.push([x*step,z*step]);
      }
    }
    for(const [x,z] of spots){
      const candidate={pid:p.id,x:snap(x),z:snap(z),r:0};
      if(!isOutside(candidate) && !overlaps(candidate))return [candidate.x,candidate.z];
    }
    return [0,0];
  }
  function add(id,qty=1) {
    const p=products.find(x=>x.id===id);if(!p)return;
    qty=clamp(Math.round(qty),1,40);
    if(items.length+qty>200){notify('A design can contain at most 200 pieces.');return;}
    pushUndo();
    const added=[];
    for(let i=0;i<qty;i++){
      const [x,z]=findSpot(p),o={key:uid(),pid:id,x,z,r:0};
      items.push(o);added.push(o);
    }
    selectedKeys=new Set(added.map(o=>o.key));selected=added[added.length-1].key;
    renderAll();saveLocal();
    if(qty>1)notify(qty+' pieces added and selected. Choose a formation in Arrange beautifully.');
  }
  function removeSelected(){
    if(!selectedKeys.size)return;
    pushUndo();
    items=items.filter(x=>!selectedKeys.has(x.key));selected=null;selectedKeys.clear();renderAll();saveLocal();
  }
  function duplicate(){
    const chosen=selection();if(!chosen.length)return;
    if(items.length+chosen.length>200){notify('Not enough room under the 200-piece limit.');return;}
    pushUndo();
    const copies=chosen.map(o=>({...o,key:uid(),x:round(o.x+3),z:round(o.z+3)}));
    items.push(...copies);
    selectedKeys=new Set(copies.map(o=>o.key));selected=copies.at(-1).key;
    renderAll();saveLocal();
  }
  function rotate(n){
    const chosen=selection();if(!chosen.length)return;
    pushUndo();
    const cx=chosen.reduce((sum,o)=>sum+o.x,0)/chosen.length,cz=chosen.reduce((sum,o)=>sum+o.z,0)/chosen.length;
    const r=n*Math.PI/180,co=Math.cos(r),si=Math.sin(r);
    for(const o of chosen){
      const dx=o.x-cx,dz=o.z-cz;
      o.x=round(cx+dx*co-dz*si);o.z=round(cz+dx*si+dz*co);
      o.r=(o.r+n+360)%360;
    }
    renderAll();saveLocal();
  }

  function addRingOfChairs(chairProd, cx, cz, count = 8, radius = 3.85) {
    const created = [];
    for (let i = 0; i < count; i++) {
      if (items.length >= 200) break;
      const theta = (i * Math.PI * 2) / count;
      const candidate = {
        key: uid(),
        pid: chairProd.id,
        x: round(cx + radius * Math.sin(theta)),
        z: round(cz - radius * Math.cos(theta)),
        r: ((Math.round((theta * 180) / Math.PI) % 360) + 360) % 360
      };
      if (!overlaps(candidate)) {
        items.push(candidate);
        created.push(candidate);
      }
    }
    return created;
  }

  function handleSmartAction(action) {
    const o = items.find(x => x.key === selected);
    if (!o) return;
    const p = placedInfo(o);
    const chairProd = findProduct('chair');
    if ((action === 'seat-round-8' || action === 'seat-round-10') && p.kind === 'round' && chairProd) {
      const count = action === 'seat-round-10' ? 10 : 8;
      const radius = action === 'seat-round-10' ? (p.w / 2 + 1.65) : (p.w / 2 + 1.35);
      if (items.length + count > 200) { notify('Not enough room under the 200-piece limit.'); return; }
      pushUndo();
      const added = addRingOfChairs(chairProd, o.x, o.z, count, radius);
      if (!added.length) { undoStack.pop(); syncUndoButtons(); notify('Chairs are already seated around this table.'); return; }
      selectedKeys = new Set([o.key, ...added.map(c => c.key)]);
      selected = o.key;
      renderAll(); saveLocal();
      notify('Seated ' + added.length + ' chairs around table — drag together as a group!');
      closeMobileTools();
      return;
    }
    if ((action === 'seat-rect-6' || action === 'seat-rect-3') && p.kind === 'rectangle' && chairProd) {
      const bothSides = action === 'seat-rect-6';
      const needed = bothSides ? 6 : 3;
      if (items.length + needed > 200) { notify('Not enough room under the 200-piece limit.'); return; }
      pushUndo();
      const rad = (o.r * Math.PI) / 180, co = Math.cos(rad), si = Math.sin(rad);
      const offsetsX = [-1.9, 0, 1.9];
      const sides = bothSides ? [-1, 1] : [-1];
      const zDist = p.d / 2 + 1.15;
      const added = [];
      for (const side of sides) {
        for (const lx of offsetsX) {
          const lz = side * zDist;
          const candidate = {
            key: uid(),
            pid: chairProd.id,
            x: round(o.x + lx * co - lz * si),
            z: round(o.z + lx * si + lz * co),
            r: ((Math.round(o.r + (side < 0 ? 0 : 180)) % 360) + 360) % 360
          };
          if (!overlaps(candidate)) { items.push(candidate); added.push(candidate); }
        }
      }
      if (!added.length) { undoStack.pop(); syncUndoButtons(); notify('Chairs are already placed at this table.'); return; }
      selectedKeys = new Set([o.key, ...added.map(c => c.key)]);
      selected = o.key;
      renderAll(); saveLocal();
      notify('Placed ' + added.length + ' chairs at ' + p.name + '.');
      closeMobileTools();
      return;
    }
    if (action === 'fill-canopy' && p.kind === 'canopy') {
      const roundProd = findProduct('round');
      if (!roundProd && !chairProd) return;
      pushUndo();
      const rad = (o.r * Math.PI) / 180, co = Math.cos(rad), si = Math.sin(rad);
      const longSpan = Math.max(p.w, p.d);
      const alongX = p.w >= p.d;
      const spots = longSpan >= 18 ? [-5.2, 5.2] : [0];
      const added = [];
      for (const offset of spots) {
        const lx = alongX ? offset : 0, lz = alongX ? 0 : offset;
        const tx = round(o.x + lx * co - lz * si), tz = round(o.z + lx * si + lz * co);
        if (roundProd && items.length < 200) {
          const tbl = {key: uid(), pid: roundProd.id, x: tx, z: tz, r: 0};
          if (!overlaps(tbl)) {
            items.push(tbl); added.push(tbl);
            if (chairProd) added.push(...addRingOfChairs(chairProd, tx, tz, 8, 3.85));
          }
        }
      }
      if (!added.length) { undoStack.pop(); syncUndoButtons(); notify('Space beneath this canopy is already occupied.'); return; }
      selectedKeys = new Set(added.map(x => x.key));
      selected = added[0].key;
      renderAll(); saveLocal();
      notify('Placed dining setup beneath ' + p.name + ' (roof auto-translucent while selected).');
      closeMobileTools();
    }
  }

  let pendingTemplate = null;
  function applyTemplate(name, shouldNotify = true) {
    const chairProd = findProduct('chair');
    const roundProd = findProduct('round');
    const rectProd = findProduct('rectangle');
    const canopy20 = findProduct('canopy', true);
    if (!chairProd && !roundProd && !rectProd) {
      pendingTemplate = name;
      if (shouldNotify) notify('Loading rental catalog for starter layout…');
      return false;
    }
    pendingTemplate = null;
    if (items.length) pushUndo();
    items = []; selected = null; selectedKeys.clear();

    if (name === 'backyard-16') {
      width = Math.max(width, 45); length = Math.max(length, 35);
      for (const tx of [-6.5, 6.5]) {
        if (roundProd) items.push({key: uid(), pid: roundProd.id, x: tx, z: 0, r: 0});
        if (chairProd) addRingOfChairs(chairProd, tx, 0, 8, 3.85);
      }
      if (rectProd) items.push({key: uid(), pid: rectProd.id, x: 0, z: -9.5, r: 0});
    } else if (name === 'party-32') {
      width = Math.max(width, 60); length = Math.max(length, 50);
      if (canopy20) {
        const rot = canopy20.d > canopy20.w ? 90 : 0;
        items.push({key: uid(), pid: canopy20.id, x: 0, z: -5.5, r: rot});
      }
      const tableCoords = [[-5.4, -5.5], [5.4, -5.5], [-6.2, 7.2], [6.2, 7.2]];
      for (const [tx, tz] of tableCoords) {
        if (roundProd) items.push({key: uid(), pid: roundProd.id, x: tx, z: tz, r: 0});
        if (chairProd) addRingOfChairs(chairProd, tx, tz, 8, 3.85);
      }
      if (rectProd) items.push({key: uid(), pid: rectProd.id, x: 0, z: -14.5, r: 0});
    } else if (name === 'ceremony-24') {
      width = Math.max(width, 50); length = Math.max(length, 45);
      if (rectProd) items.push({key: uid(), pid: rectProd.id, x: 0, z: -10.5, r: 0});
      if (chairProd) {
        for (const z of [-2.5, 0.7, 3.9, 7.1]) {
          for (const x of [-8.2, -5.7, -3.2, 3.2, 5.7, 8.2]) {
            items.push({key: uid(), pid: chairProd.id, x: round(x), z: round(z), r: 180});
          }
        }
      }
    } else {
      return false;
    }

    $('lawn-width').value = width;
    $('lawn-length').value = length;
    targetView.cx = 0; targetView.cz = 0;
    targetView.dist = cameraFit();
    renderAll(); saveLocal();
    if (shouldNotify) {
      const titles = {
        'backyard-16': '16-Guest Dinner layout ready (Undo anytime)',
        'party-32': '32-Guest Tent Party layout ready — tap ⛺ X-Ray to see through tent!',
        'ceremony-24': '24-Seat Ceremony layout ready (Undo anytime)'
      };
      notify(titles[name] || 'Starter layout loaded.');
    }
    return true;
  }

  // Project real 3D coordinates (x, height, depth in feet) through a perspective camera.
  function cameraBasis() {
    const {yaw,elev,dist,cx,cz}=view, sy=Math.sin(yaw),cy=Math.cos(yaw),se=Math.sin(elev),ce=Math.cos(elev);
    return {out:[sy*ce,se,cy*ce],right:[cy,0,-sy],up:[-sy*se,ce,-cy*se],pos:[cx+sy*ce*dist,se*dist,cz+cy*ce*dist],scale:ch*1.43};
  }
  let camera = cameraBasis();
  function dot(a,b){return a[0]*b[0]+a[1]*b[1]+a[2]*b[2];}
  function project(x,y,z) {
    const d=[x-view.cx,y,z-view.cz],dep=view.dist-dot(d,camera.out);
    if(dep<=.05)return null;
    return {x:cw/2+dot(d,camera.right)*camera.scale/dep,y:ch/2-dot(d,camera.up)*camera.scale/dep,dep};
  }
  function onGround(px,py) {
    const u=(px-cw/2)/camera.scale, v=(ch/2-py)/camera.scale;
    const ray=[-camera.out[0]+camera.right[0]*u+camera.up[0]*v,
      -camera.out[1]+camera.right[1]*u+camera.up[1]*v,
      -camera.out[2]+camera.right[2]*u+camera.up[2]*v];
    if(ray[1]>=-.002)return null;
    const t=-camera.pos[1]/ray[1];
    return {x:camera.pos[0]+ray[0]*t,z:camera.pos[2]+ray[2]*t};
  }
  function path(points,fill,stroke,linewidth=1,alpha=1){
    const ps=points.map(p=>project(p[0],p[1],p[2]));
    if(ps.some(p=>!p))return;
    ctx.save();ctx.globalAlpha=alpha;ctx.beginPath();ctx.moveTo(ps[0].x,ps[0].y);
    for(let i=1;i<ps.length;i++)ctx.lineTo(ps[i].x,ps[i].y);
    ctx.closePath();
    if(fill){ctx.fillStyle=fill;ctx.fill();}
    if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=linewidth;ctx.stroke();}
    ctx.restore();
  }
  function line(a,b,color,width=1,alpha=1) {
    const p=project(...a),q=project(...b);if(!p||!q)return;
    ctx.save();ctx.globalAlpha=alpha;ctx.strokeStyle=color;ctx.lineWidth=width;
    ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();ctx.restore();
  }
  function worldPoint(o,dx,y,dz){
    const r=o.r*Math.PI/180,c=Math.cos(r),s=Math.sin(r);
    return [o.x+dx*c-dz*s,y,o.z+dx*s+dz*c];
  }
  // Painter-sorted faces keep tables, chairs and pop-up tents dimensionally consistent.
  const faces=[];
  function face(o,coords,color,stroke,alpha=1) {
    const points=coords.map(v=>worldPoint(o,...v));
    const depth=points.reduce((n,p)=>n+dot([p[0],p[1],p[2]],camera.out),0)/points.length;
    faces.push({points,color,stroke,alpha,depth});
  }
  function box(o,x,y,z,w,h,d,colors) {
    const a=x-w/2,b=x+w/2,t=y+h/2,bm=y-h/2,c=z-d/2,e=z+d/2;
    face(o,[[a,t,c],[b,t,c],[b,t,e],[a,t,e]],colors[0],'#00000012');
    face(o,[[a,bm,c],[a,t,c],[a,t,e],[a,bm,e]],colors[1]||colors[0],'#0000000b');
    face(o,[[b,bm,c],[b,t,c],[b,t,e],[b,bm,e]],colors[2]||colors[1]||colors[0],'#0000000b');
    face(o,[[a,bm,e],[b,bm,e],[b,t,e],[a,t,e]],colors[3]||colors[2]||colors[0],'#0000000b');
    face(o,[[a,bm,c],[b,bm,c],[b,t,c],[a,t,c]],colors[2]||colors[0],'#0000000b');
  }
  function generateModel(o) {
    const p=placedInfo(o), w=p.w,d=p.d;
    if(p.kind==='canopy'){
      const roof=7.2,peak=10.2,ra=(xrayRoofs||activeView==='top')?.30:.93;
      for(const x of [-w/2+.18,w/2-.18])for(const z of [-d/2+.18,d/2-.18]){
        box(o,x,roof/2,z,.20,roof,.20,['#f6f4ed','#a5aaa8','#777f7e']);
        box(o,x,roof-.15,z,.38,.14,.38,['#ddd6ca','#bcb7ad','#d0c8bb']);
      }
      face(o,[[-w/2,roof,-d/2],[w/2,roof,-d/2],[0,peak,0]],'#f6f3e9','#dedbd3',ra);
      face(o,[[w/2,roof,-d/2],[w/2,roof,d/2],[0,peak,0]],'#dedfdc','#c8cac6',ra);
      face(o,[[w/2,roof,d/2],[-w/2,roof,d/2],[0,peak,0]],'#ffffff','#d4d8d3',ra);
      face(o,[[-w/2,roof,d/2],[-w/2,roof,-d/2],[0,peak,0]],'#e8e7e0','#c8c9c3',ra);
      for(const x of [-w/2,w/2]){
        face(o,[[x,roof,-d/2],[x,roof,d/2],[x,roof-.6,d/2],[x,roof-.6,-d/2]],'#fffef8','#d5d1c8',ra);
      }
      for(const z of [-d/2,d/2]){
        face(o,[[-w/2,roof,z],[w/2,roof,z],[w/2,roof-.6,z],[-w/2,roof-.6,z]],'#f9f8f3','#d5d1c8',ra);
      }
    }else if(p.kind==='round'){
      const topY = p.h || (0.74 * M_TO_FT), botY = topY - (p.topThickness || (0.055 * M_TO_FT));
      for(const sx of [-1,1])for(const sz of [-1,1]){
        box(o,sx*1.12,botY*0.5,sz*1.58,.11,botY,.11,['#484d54','#3b3f45','#33373d']);
        box(o,sx*1.23,.05,sz*1.73,.14,.10,.14,['#1b1e22','#14171a','#1b1e22']);
      }
      for(let i=0;i<16;i++){
        const a=i*Math.PI/8,b=(i+1)*Math.PI/8;
        face(o,[[0,topY,0],[w/2*Math.cos(a),topY,d/2*Math.sin(a)],[w/2*Math.cos(b),topY,d/2*Math.sin(b)]],
          i%2===0?'#f1eee7':'#eae6dd','#dfdad0');
        face(o,[[w/2*Math.cos(a),botY,d/2*Math.sin(a)],[w/2*Math.cos(a),topY,d/2*Math.sin(a)],
          [w/2*Math.cos(b),topY,d/2*Math.sin(b)],[w/2*Math.cos(b),botY,d/2*Math.sin(b)]],
          '#e3dfd6','#cfcac0');
      }
    }else if(p.kind==='rectangle'){
      for(const x of [-w/2+.45,w/2-.45])for(const z of [-d/2+.27,d/2-.27])
        box(o,x,1.18,z,.16,2.36,.16,['#b2ada8','#91908d','#aba6a0']);
      box(o,0,2.43,0,w,.2,d,['#faf8f4','#ddd8d1','#e9e4dd']);
    }else if(p.kind==='chair'){
      const shade=['#f4f5f7','#e2e5ea','#eceef2'];
      const frameShade=['#dcdfe4','#c5c9d0','#d2d6dc'];
      const seatY=p.seatHeight||(0.445*M_TO_FT),topY=p.h||(0.80*M_TO_FT);
      for(const x of [-w*.44,w*.44])for(const z of [-d*.44,d*.34])
        box(o,x,seatY*.5,z,.075,seatY,.075,frameShade);
      box(o,0,0.18*M_TO_FT,d*.20,w*.88,.055,.055,frameShade);
      box(o,0,seatY-.04,0.08,w*.86,.10,d*.84,shade);
      box(o,0,topY-.33,-d*.40,w*.96,.66,.09,shade);
    }
  }
  function drawTrees() {
    const positions=[[-width/2-11,-length/2-10],[width/2+13,-length/2-15],[-width/2-15,length/2+10],[width/2+12,length/2+14]];
    for(const [x,z] of positions){
      const tree={x,z,r:0};
      box(tree,0,3.2,0,1.4,6.4,1.4,['#917558','#745a43','#806247']);
      for(let layer=0;layer<3;layer++){
        const y=5.7+layer*2.1,r=4.8-layer*.65;
        for(let j=0;j<8;j++){
          const a=j*Math.PI/4,b=(j+1)*Math.PI/4;
          face(tree,[[r*Math.cos(a),y,r*Math.sin(a)],[r*Math.cos(b),y,r*Math.sin(b)],[0,y+3.8,0]],
            ['#5c8b61','#648f65','#709d72','#4f825b'][j%4],null,1);
        }
      }
    }
  }
  function paint() {
    dirty=false;
    camera=cameraBasis();
    // Three.js gets the SAME product dimensions, transforms and selection state.
    // Canvas 2D stays a fully functional fallback when WebGL is unavailable.
    if(window.Regal3D?.ready){
      const bad=new Set(), summaries=items.map(o=>({o,p:placedInfo(o)}));
      for(let i=0;i<summaries.length;i++){
        const a=summaries[i];
        if(isOutside(a.o))bad.add(a.o.key);
        for(let j=i+1;j<summaries.length;j++){
          const b=summaries[j];
          if((a.p.kind==='canopy')!==(b.p.kind==='canopy'))continue;
          if(Math.abs(a.o.x-b.o.x)>(a.p.w+a.p.d+b.p.w+b.p.d)/2||
             Math.abs(a.o.z-b.o.z)>(a.p.w+a.p.d+b.p.w+b.p.d)/2)continue;
          if(collide(a.o,b.o)){bad.add(a.o.key);bad.add(b.o.key);}
        }
      }
      try{
        window.Regal3D.render({
          width,length,view:{...view},viewMode:activeView,xrayRoofs,showClearanceGuides,
          items:summaries.map(({o,p})=>({...o,w:p.w,d:p.d,kind:p.kind,
            selected:selectedKeys.has(o.key),bad:bad.has(o.key)}))
        });
        ctx.clearRect(0,0,cw,ch);
        return;
      }catch(err){
        // Keep the layout editable if GPU rendering fails mid-session.
        window.Regal3D=null;
        if($('scene-3d'))$('scene-3d').hidden=true;
      }
    }
    ctx.clearRect(0,0,cw,ch);
    const gradient=ctx.createLinearGradient(0,0,0,ch);
    gradient.addColorStop(0,'#f6e8d5');gradient.addColorStop(.55,'#dfebdf');gradient.addColorStop(1,'#c0d6c1');
    ctx.fillStyle=gradient;ctx.fillRect(0,0,cw,ch);
    // Large background lawn and a distinct buildable plot.
    path([[-width/2-22,-.14,-length/2-22],[width/2+22,-.14,-length/2-22],[width/2+22,-.14,length/2+22],[-width/2-22,-.14,length/2+22]],'#9aab84',null);
    path([[-width/2,0,-length/2],[width/2,0,-length/2],[width/2,0,length/2],[-width/2,0,length/2]],'#b0ca95','#fff5d5',2);
    for(let x=-width/2;x<=width/2+.01;x+=5)line([x,.02,-length/2],[x,.02,length/2],x%10===0?'#e2eccb':'#c4dbb4',x%10===0?1.2:.7,.8);
    for(let z=-length/2;z<=length/2+.01;z+=5)line([-width/2,.02,z],[width/2,.02,z],z%10===0?'#e2eccb':'#c4dbb4',z%10===0?1.2:.7,.8);
    if(showClearanceGuides){
      for(const o of items){
        const p=placedInfo(o);
        if(p.kind!=='round')continue;
        const outerR=p.w/2+2.5,segs=32,ringPts=[];
        for(let i=0;i<segs;i++){
          const ang=(i/segs)*Math.PI*2;
          ringPts.push([o.x+Math.cos(ang)*outerR,.035,o.z+Math.sin(ang)*outerR]);
        }
        path(ringPts,'#d9b06626','#9b6e29',1.4,.9);
      }
    }
    // Draw subtle contact shadows to make placement legible.
    for(const o of items){
      const p=placedInfo(o), corners2=corners(o,p);
      path(corners2.map(v=>[v[0]+.5,.04,v[1]+.6]),'#456644',null,1,.17);
    }
    faces.length=0;
    drawTrees();
    for(const o of items)generateModel(o);
    faces.sort((a,b)=>a.depth-b.depth); // Far polygons first, near surfaces last.
    for(const f of faces)path(f.points,f.color,f.stroke, .9,f.alpha);
    for(const o of items){
      const p=placedInfo(o), bounds=corners(o,p),bad=isOutside(o)||overlaps(o),active=selectedKeys.has(o.key);
      if(active||bad) {
        const poly=bounds.map(a=>[a[0],.10,a[1]]);
        path(poly,active?'#edc46a44':null,bad?'#c93f48':'#ab722d',active?3:2,1);
      }
    }
    // Small scale marker in the upper left that tracks actual perspective.
    const a=project(-width/2,.05,length/2),b=project(-width/2+10,.05,length/2);
    if(a&&b&&Math.abs(a.x-b.x)<220){ctx.fillStyle='#59735c';ctx.font='bold 10px DM Sans,Arial';ctx.fillText('10 ft',Math.min(a.x,b.x),Math.max(35,Math.min(ch-12,a.y-8)));}
  }
  function resize() {
    const r=wrap.getBoundingClientRect();
    cw=Math.max(220,r.width);ch=Math.max(280,r.height);
    ratio=Math.min(window.devicePixelRatio||1,2);
    canvas.width=Math.round(cw*ratio);canvas.height=Math.round(ch*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);dirty=true;paint();
  }
  function pointFromEvent(e){const r=canvas.getBoundingClientRect();return {x:e.clientX-r.left,y:e.clientY-r.top};}
  function inPoly(x,y,poly) {
    let inside=false;
    for(let i=0,j=poly.length-1;i<poly.length;j=i++){
      const a=poly[i],b=poly[j];
      if((a.y>y)!==(b.y>y) && x<(b.x-a.x)*(y-a.y)/(b.y-a.y)+a.x)inside=!inside;
    }return inside;
  }
  function footprintPoints(o,p) {
    if(p.kind==='round'){
      const r=p.w/2,pts=[];
      for(let i=0;i<12;i++){
        const ang=(i/12)*Math.PI*2;
        pts.push([o.x+Math.cos(ang)*r,o.z+Math.sin(ang)*r]);
      }
      return pts;
    }
    return corners(o,p);
  }
  function pick(x,y) {
    // Prioritize furniture beneath a canopy instead of treating its large roof
    // as an invisible obstruction to picking the tables and chairs below.
    const hits=[];
    for(const o of items){
      const p=placedInfo(o),h=p.kind==='canopy'?7.4:p.kind==='chair'?(p.seatHeight||1.46):(p.h||2.5);
      const pts=footprintPoints(o,p);
      const top=pts.map(v=>project(v[0],h,v[1]));
      const bottom=pts.map(v=>project(v[0],0,v[1]));
      const inside=top.every(Boolean)&&inPoly(x,y,top) ||
        bottom.every(Boolean)&&inPoly(x,y,bottom);
      const center=project(o.x,h,o.z);
      if(!center)continue;
      const distance=Math.hypot(center.x-x,center.y-y);
      const radius=p.kind==='canopy'?14:Math.max(16,Math.min(33,30*94/view.dist));
      if(inside||distance<radius){
        hits.push({o,score:(p.kind==='canopy'?10000:0)+
          (inside?0:250)+distance*.5+center.dep*.02});
      }
    }
    hits.sort((a,b)=>a.score-b.score);
    return hits[0]?.o||null;
  }
  // Pointer controls: drag furniture, orbit empty 3D space, or pan the top
  // view. Two fingers always control the camera, even when starting on a chair.
  const pointers = new Map();
  let gesture = null;
  const midpoint = (a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
  const gap = (a,b)=>Math.max(3,Math.hypot(a.x-b.x,a.y-b.y));
  const panBetween = (before,after)=>{
    const a=onGround(before.x,before.y),b=onGround(after.x,after.y);
    if(a&&b){
      targetView.cx=clamp(targetView.cx+a.x-b.x,-width*1.4,width*1.4);
      targetView.cz=clamp(targetView.cz+a.z-b.z,-length*1.4,length*1.4);
      dirty=true;
    }
  };
  function finishDrag(){
    if(!dragging)return;
    const action=dragging;dragging=null;canvas.classList.remove('dragging');
    if(action.mode==='marquee'){
      $('marquee-box').hidden=true;
      if(Math.hypot(action.currentX-action.startX,action.currentY-action.startY)>8){
        const x1=Math.min(action.startX,action.currentX),x2=Math.max(action.startX,action.currentX);
        const y1=Math.min(action.startY,action.currentY),y2=Math.max(action.startY,action.currentY);
        if(!action.keep)selectedKeys.clear();
        for(const o of items){
          const p=placedInfo(o),point=project(o.x,p.kind==='canopy'?7.2:p.h,o.z);
          if(point&&point.x>=x1&&point.x<=x2&&point.y>=y1&&point.y<=y2)selectedKeys.add(o.key);
        }
        selected=selection().at(-1)?.key||null;renderAll();
      }
    }else if(action.mode==='item'||action.mode==='group'){
      if(dragSnapshot){
        const moved=dragSnapshot.items.some((prev,idx)=>{
          const cur=items[idx];
          return !cur||cur.x!==prev.x||cur.z!==prev.z;
        });
        if(moved)pushUndo(dragSnapshot);
        dragSnapshot=null;
      }
      renderAll();saveLocal();
    }
  }
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.button!==2)return;
    const pt=pointFromEvent(e);
    pointers.set(e.pointerId,pt);
    canvas.setPointerCapture(e.pointerId);
    canvas.classList.add('dragging');
    if(pointers.size>=2){
      const [a,b]=[...pointers.values()];
      if(dragging?.mode==='item'||dragging?.mode==='group')saveLocal();
      dragSnapshot=null;
      dragging={mode:'gesture'};
      $('marquee-box').hidden=true;
      gesture={mid:midpoint(a,b),distance:gap(a,b)};
      return;
    }
    // Right mouse button or Alt-drag pans in all camera modes.
    if(e.button===2||e.altKey){
      dragging={mode:'pan',previous:pt};return;
    }
    const o=pick(pt.x,pt.y),g=onGround(pt.x,pt.y);
    const additive=multiMode||e.shiftKey||e.ctrlKey||e.metaKey;
    if(!o&&activeView==='top'&&!additive){
      dragging={mode:'pan',previous:pt};choose(null);return;
    }
    if(o){
      if(additive){
        choose(o.key,true);
        dragging={mode:'select'};
      }else if(selectedKeys.size>1&&selectedKeys.has(o.key)&&g){
        dragSnapshot=snapshotState();
        dragging={mode:'group',startX:g.x,startZ:g.z,
          origins:selection().map(x=>({key:x.key,x:x.x,z:x.z}))};
      }else{
        choose(o.key);
        dragSnapshot=snapshotState();
        dragging={mode:'item',key:o.key,dx:o.x-(g?.x??o.x),dz:o.z-(g?.z??o.z)};
      }
    }else if(additive&&activeView==='top'){
      dragging={mode:'marquee',startX:pt.x,startY:pt.y,currentX:pt.x,currentY:pt.y,
        keep:!!(e.shiftKey||e.ctrlKey||e.metaKey)};
      $('marquee-box').hidden=false;
    }else{
      dragging={mode:'orbit',startX:pt.x,startY:pt.y,
        yaw:targetView.yaw,elev:targetView.elev};
      if(!additive)choose(null);
    }
  });
  canvas.addEventListener('pointermove',e=>{
    if(!pointers.has(e.pointerId))return;
    const pt=pointFromEvent(e);
    pointers.set(e.pointerId,pt);
    if(!dragging)return;
    if(dragging.mode==='gesture'){
      if(pointers.size<2)return;
      const [a,b]=[...pointers.values()];
      const nextMid=midpoint(a,b),nextGap=gap(a,b);
      if(gesture){
        panBetween(gesture.mid,nextMid);
        targetView.dist=clamp(targetView.dist*gesture.distance/nextGap,
          minCameraDistance(),maxCameraDistance());
      }
      gesture={mid:nextMid,distance:nextGap};dirty=true;
    }else if(dragging.mode==='item'){
      const o=items.find(x=>x.key===dragging.key),g=onGround(pt.x,pt.y);
      if(o&&g){o.x=snap(g.x+dragging.dx);o.z=snap(g.z+dragging.dz);dirty=true;}
    }else if(dragging.mode==='group'){
      const g=onGround(pt.x,pt.y);
      if(g){
        const dx=snap(g.x-dragging.startX),dz=snap(g.z-dragging.startZ);
        for(const orig of dragging.origins){
          const o=items.find(x=>x.key===orig.key);
          if(o){o.x=round(orig.x+dx);o.z=round(orig.z+dz);}
        }
        dirty=true;
      }
    }else if(dragging.mode==='marquee'){
      dragging.currentX=pt.x;dragging.currentY=pt.y;
      const box=$('marquee-box');
      box.style.left=Math.min(dragging.startX,pt.x)+'px';
      box.style.top=Math.min(dragging.startY,pt.y)+'px';
      box.style.width=Math.abs(pt.x-dragging.startX)+'px';
      box.style.height=Math.abs(pt.y-dragging.startY)+'px';
    }else if(dragging.mode==='pan'){
      panBetween(dragging.previous,pt);dragging.previous=pt;
    }else if(dragging.mode==='orbit'){
      // Dragging right rotates the view right, matching direct-manipulation gestures.
      // Two-finger panning uses independent world-space math; do not invert it.
      targetView.yaw=dragging.yaw-(pt.x-dragging.startX)*.008;
      targetView.elev=clamp(dragging.elev+(pt.y-dragging.startY)*.0055,.12,1.54);
      dirty=true;
    }
  });
  function releasePointer(e){
    if(!pointers.has(e.pointerId))return;
    pointers.delete(e.pointerId);
    if(dragging?.mode==='gesture'){
      if(pointers.size<2){
        gesture=null;
        if(pointers.size===1){
          const pt=[...pointers.values()][0];
          dragging={mode:activeView==='top'?'pan':'orbit',
            startX:pt.x,startY:pt.y,previous:pt,
            yaw:targetView.yaw,elev:targetView.elev};
        }else finishDrag();
      }
      return;
    }
    finishDrag();
  }
  canvas.addEventListener('pointerup',releasePointer);
  canvas.addEventListener('pointercancel',releasePointer);
  canvas.addEventListener('lostpointercapture',releasePointer);
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();
    targetView.dist=clamp(targetView.dist*Math.exp(e.deltaY*.0011),
      minCameraDistance(),maxCameraDistance());
    dirty=true;
  },{passive:false});
  canvas.addEventListener('keydown',e=>{
    if(e.key==='Escape'){choose(null);return;}
    const chosen=selection();if(!chosen.length)return;
    const moves={ArrowLeft:[-.5,0],ArrowRight:[.5,0],ArrowUp:[0,-.5],ArrowDown:[0,.5]};
    if(moves[e.key]){e.preventDefault();pushUndo();for(const o of chosen){o.x+=moves[e.key][0];o.z+=moves[e.key][1];}renderAll();saveLocal();}
    if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();removeSelected();}
  });
  document.addEventListener('keydown',e=>{
    if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'){
      const tag=document.activeElement?.tagName;
      if(tag==='INPUT'||tag==='TEXTAREA'||tag==='SELECT')return;
      e.preventDefault();
      undo();
    }
  });
  function setView(mode){
    activeView=mode;
    targetView.yaw=mode==='top'?0:mode==='eye'?.6:.64;
    targetView.elev=mode==='top'?1.54:mode==='eye'?.16:.82;
    targetView.dist=mode==='eye'?clamp(Math.max(width,length)*.68,35,125):cameraFit();
    for(const key of ['3d','top','eye']){
      $('view-'+key).classList.toggle('active',key===mode);
      $('view-'+key).setAttribute('aria-pressed',String(key===mode));
    }
    $('scene-mode').textContent=(mode==='top'?'Top view · See-through roofs':mode==='eye'?'Eye-level view':'Perspective 3D')+' · 5 ft grid';
    dirty=true;
  }
  $('undo-action')?.addEventListener('click',undo);
  $('mobile-tools-undo')?.addEventListener('click',undo);
  $('toggle-xray')?.addEventListener('click',()=>{
    xrayRoofs=!xrayRoofs;
    const btn=$('toggle-xray');
    btn.classList.toggle('active',xrayRoofs);
    btn.setAttribute('aria-pressed',String(xrayRoofs));
    dirty=true;
    notify(xrayRoofs?'See-through tent roofs ON — tables beneath canopies stay visible.':'Solid tent roofs restored.');
  });
  function syncClearanceUi(){
    const btn=$('toggle-clearance');
    if(btn){
      btn.classList.toggle('active',showClearanceGuides);
      btn.setAttribute('aria-pressed',String(showClearanceGuides));
    }
    document.querySelectorAll('[data-toggle-clearance]').forEach(el=>{
      el.classList.toggle('active',showClearanceGuides);
      el.setAttribute('aria-pressed',String(showClearanceGuides));
    });
  }
  function toggleClearanceGuides(){
    showClearanceGuides=!showClearanceGuides;
    syncClearanceUi();
    renderSelection();
    dirty=true;
    notify(showClearanceGuides
      ?'8-seat clearance rings ON (10 ft Ø dining & pull-out spacing guide).'
      :'8-seat clearance rings hidden.');
  }
  $('toggle-clearance')?.addEventListener('click',toggleClearanceGuides);
  $('view-3d').addEventListener('click',()=>setView('3d'));
  $('view-top').addEventListener('click',()=>setView('top'));
  $('view-eye').addEventListener('click',()=>setView('eye'));
  $('reset-camera').addEventListener('click',()=>{
    targetView.cx=0;targetView.cz=0;setView('3d');
  });
  $('fit-view').addEventListener('click',()=>{
    targetView.cx=0;targetView.cz=0;targetView.dist=cameraFit();dirty=true;
  });
  $('zoom-in').addEventListener('click',()=>{
    targetView.dist=clamp(targetView.dist*.8,minCameraDistance(),maxCameraDistance());dirty=true;
  });
  $('zoom-out').addEventListener('click',()=>{
    targetView.dist=clamp(targetView.dist*1.25,minCameraDistance(),maxCameraDistance());dirty=true;
  });
  $('template-strip')?.addEventListener('click',e=>{
    const btn=e.target.closest('[data-template]');
    if(btn)applyTemplate(btn.dataset.template,true);
  });
  $('catalog').addEventListener('click',e=>{
    const button=e.target.closest('[data-add]');if(!button)return;
    const input=button.closest('.catalog-item')?.querySelector('.catalog-quantity');
    const qty=Number(input?.value);
    if(!Number.isInteger(qty)||qty<1||qty>40){notify('Choose 1 to 40 pieces to add at a time.');input?.focus();return;}
    add(button.dataset.add,qty);
  });
  $('equipment-categories').addEventListener('click',e=>{
    const btn=e.target.closest('[data-filter]');if(!btn)return;
    activeFilter=btn.dataset.filter;
    $('equipment-categories').querySelectorAll('[data-filter]').forEach(b=>{
      b.classList.toggle('active',b===btn);b.setAttribute('aria-pressed',String(b===btn));
    });renderCatalog();
  });
  $('selection-panel').addEventListener('click',e=>{
    const btn=e.target.closest('button');if(!btn)return;
    if(btn.hasAttribute('data-toggle-clearance')){toggleClearanceGuides();return;}
    if(btn.dataset.smart){handleSmartAction(btn.dataset.smart);return;}
    if(btn.dataset.rotate)rotate(Number(btn.dataset.rotate));
    if(btn.id==='delete-item')removeSelected();
    if(btn.id==='duplicate-item')duplicate();
  });
  $('selection-panel').addEventListener('change',e=>{
    const o=items.find(x=>x.key===selected);if(!o)return;
    if(e.target.id==='selected-x'||e.target.id==='selected-z'){
      const prop=e.target.id==='selected-x'?'x':'z';
      if(Number.isFinite(e.target.valueAsNumber)){
        pushUndo();
        o[prop]=snap(clamp(e.target.valueAsNumber,-200,200));
      }
      renderAll();saveLocal();
    }
  });
  $('object-list').addEventListener('click',e=>{
    const key=e.target.closest('[data-select]')?.dataset.select;
    if(key)choose(key,multiMode||e.shiftKey||e.ctrlKey||e.metaKey);
  });
  $('multi-select-toggle').addEventListener('click',()=>{
    multiMode=!multiMode;
    if(multiMode)notify('Multi-select is on. Tap each item to add or remove it.');
    renderArrangement();
  });
  $('select-chairs').addEventListener('click',()=>chooseKind('chair'));
  $('select-all').addEventListener('click',()=>chooseKind('all'));
  $('clear-selection').addEventListener('click',()=>choose(null));
  $('arrange-patterns').addEventListener('click',e=>{
    const button=e.target.closest('[data-pattern]');if(!button)return;
    pattern=button.dataset.pattern;
    $('arrange-patterns').querySelectorAll('[data-pattern]').forEach(b=>{
      b.classList.toggle('active',b===button);
      b.setAttribute('aria-pressed',String(b===button));
    });
    renderArrangement();
  });
  $('arrange-apply').addEventListener('click',arrangeSelected);
  // Mobile editing uses the SAME live selection and arrangement panels as
  // desktop. The panels move between their original homes and a bottom sheet
  // at the breakpoint, avoiding divergent controls or stale pricing.
  const mobileMedia=typeof window.matchMedia==='function'
    ? window.matchMedia('(max-width:700px)') : null;
  const mobileSheet=$('mobile-tools-sheet');
  const mobileScrim=$('mobile-tools-scrim');
  const selectedPanel=$('selection-panel'), arrangementPanel=$('arrange-panel');
  const mobileContent=$('mobile-tools-content');
  let mobileTrigger=null, mobileTab='edit';
  function closeMobileTools(){
    if(mobileSheet.hidden)return;
    mobileSheet.hidden=true;mobileScrim.hidden=true;
    document.body.classList.remove('mobile-tools-open');
    selectedPanel.hidden=false;arrangementPanel.hidden=false;
    const focus=mobileTrigger;mobileTrigger=null;
    if(focus?.isConnected)focus.focus();
  }
  function showMobileTab(tab){
    mobileTab=tab==='arrange'?'arrange':'edit';
    selectedPanel.hidden=mobileTab!=='edit';
    arrangementPanel.hidden=mobileTab!=='arrange';
    $('mobile-tools-title').textContent=mobileTab==='edit'?'Edit selection':'Arrange beautifully';
    $('mobile-tools-edit-tab').setAttribute('aria-pressed',String(mobileTab==='edit'));
    $('mobile-tools-arrange-tab').setAttribute('aria-pressed',String(mobileTab==='arrange'));
    mobileContent.scrollTop=0;
  }
  function openMobileTools(tab,trigger){
    if(!mobileMedia?.matches)return;
    if(mobileSheet.hidden)mobileTrigger=trigger||document.activeElement;
    showMobileTab(tab);
    mobileSheet.hidden=false;mobileScrim.hidden=false;
    document.body.classList.add('mobile-tools-open');
    $('mobile-tools-close').focus();
  }
  function syncMobilePanels(){
    if(mobileMedia?.matches){
      // Native append moves the existing nodes; listeners and input state survive.
      mobileContent.append(selectedPanel,arrangementPanel);
    }else{
      closeMobileTools();
      $('selection-panel-home').after(selectedPanel);
      $('arrange-panel-home').after(arrangementPanel);
    }
  }
  if(mobileMedia){
    syncMobilePanels();
    if(typeof mobileMedia.addEventListener==='function')
      mobileMedia.addEventListener('change',syncMobilePanels);
    else if(typeof mobileMedia.addListener==='function')
      mobileMedia.addListener(syncMobilePanels);
  }
  $('mobile-dock-multi').addEventListener('click',()=>{
    multiMode=!multiMode;renderArrangement();
  });
  $('mobile-dock-chairs').addEventListener('click',()=>chooseKind('chair'));
  $('mobile-dock-edit').addEventListener('click',e=>openMobileTools('edit',e.currentTarget));
  $('mobile-dock-arrange').addEventListener('click',e=>openMobileTools('arrange',e.currentTarget));
  $('mobile-dock-quote')?.addEventListener('click',transferQuote);
  $('mobile-tools-edit-tab').addEventListener('click',()=>showMobileTab('edit'));
  $('mobile-tools-arrange-tab').addEventListener('click',()=>showMobileTab('arrange'));
  $('mobile-tools-close').addEventListener('click',closeMobileTools);
  mobileScrim.addEventListener('click',closeMobileTools);
  $('mobile-tools-chairs').addEventListener('click',()=>chooseKind('chair'));
  $('mobile-tools-all').addEventListener('click',()=>chooseKind('all'));
  $('mobile-tools-clear').addEventListener('click',()=>choose(null));
  document.addEventListener('keydown',e=>{
    if(mobileSheet.hidden)return;
    if(e.key==='Escape'){e.preventDefault();closeMobileTools();return;}
    if(e.key!=='Tab')return;
    const controls=[...mobileSheet.querySelectorAll(
      'button:not([disabled]),a[href],input:not([disabled]),select:not([disabled])'
    )].filter(el=>el.getClientRects().length&&!el.closest('[hidden]'));
    if(!controls.length)return;
    const first=controls[0],last=controls[controls.length-1];
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  });

  for(const id of ['lawn-width','lawn-length'])$(id).addEventListener('change',()=>{
    const el=$(id),n=el.valueAsNumber;
    if(!Number.isFinite(n)){el.value=id==='lawn-width'?width:length;return;}
    pushUndo();
    if(id==='lawn-width')width=clamp(Math.round(n),20,200);else length=clamp(Math.round(n),20,200);
    el.value=id==='lawn-width'?width:length;
    targetView.dist=cameraFit();
    renderAll();saveLocal();
  });
  document.querySelector('.yard-presets')?.addEventListener('click',e=>{
    const btn=e.target.closest('[data-yard]');if(!btn)return;
    const [w,l]=String(btn.dataset.yard||'').split('x').map(Number);
    if(!Number.isFinite(w)||!Number.isFinite(l))return;
    pushUndo();
    width=clamp(w,20,200);length=clamp(l,20,200);
    $('lawn-width').value=width;$('lawn-length').value=length;
    targetView.cx=0;targetView.cz=0;targetView.dist=cameraFit();
    renderAll();saveLocal();
    notify('Lawn size set to '+width+' × '+length+' ft.');
  });
  $('clear-design').addEventListener('click',()=>{
    if(!items.length)return;
    pushUndo();
    items=[];selected=null;selectedKeys.clear();renderAll();saveLocal();
    notify('Canvas cleared — tap ↶ Undo anytime to restore.');
  });

  async function shareUrl() {
    const bytes=new TextEncoder().encode(JSON.stringify(serialize()));
    let data=bytes, prefix='b';
    if(typeof CompressionStream!=='undefined'){
      const stream=new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
      data=new Uint8Array(await new Response(stream).arrayBuffer());prefix='g';
    }
    let binary='';
    for(let i=0;i<data.length;i++)binary+=String.fromCharCode(data[i]);
    const encoded=btoa(binary).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
    return location.origin+'/planner#design='+prefix+encoded;
  }
  async function readShared(encoded) {
    const mode=encoded[0];let str=encoded.slice(1).replace(/-/g,'+').replace(/_/g,'/');
    str+='='.repeat((4-str.length%4)%4);
    if(str.length>40000)throw Error('Shared layout is too large.');
    const raw=atob(str),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    if(mode==='g'){
      if(typeof DecompressionStream==='undefined')throw Error('Your browser cannot open this compressed layout.');
      const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      return JSON.parse(await new Response(stream).text());
    }
    if(mode==='b')return JSON.parse(new TextDecoder().decode(bytes));
    throw Error('Unknown layout format.');
  }
  $('share-design').addEventListener('click',async()=>{
    try {
      const url=await shareUrl();
      if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);notify('Shareable layout link copied. Anyone with this link can view the design.');}
      else {window.prompt('Copy this shareable layout link:',url);}
    }catch(err){notify('Could not create the share link. Try exporting the plan.');}
  });
  function download(name,blob){
    const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  $('save-design').addEventListener('click',()=>{saveLocal();notify('Design saved on this device. Export a plan to keep a separate copy.');});
  $('export-json').addEventListener('click',()=>download('regal-event-layout.json',new Blob([JSON.stringify(serialize(),null,2)],{type:'application/json'})));
  $('export-image').addEventListener('click',()=>{
    paint();
    const done=blob=>{if(blob)download('regal-event-layout.png',blob);else notify('Could not save image.');};
    if(window.Regal3D?.ready)window.Regal3D.toBlob(done);
    else canvas.toBlob(done,'image/png');
  });
  $('import-json').addEventListener('change',async e=>{
    const file=e.target.files?.[0];if(!file)return;
    try{if(file.size>200000)throw Error('File too large');adopt(JSON.parse(await file.text()));notify('Event layout imported.');}
    catch(err){notify('This file is not a supported Regal event layout.');}
    e.target.value='';
  });

  async function transferQuote(){
    if(!catalogReady||!items.length){notify('Add published equipment to your design first.');return;}
    try{
      const counts=[...countById()].map(([productId,quantity])=>{
        const p=products.find(x=>x.id===productId);
        return {
          productId,
          quantity,
          name:p?.name||'',
          style:p?.style||'',
          category:p?.category||'',
          quoteMeta:p?.quoteMeta||null
        };
      });
      const url=await shareUrl();
      const payload={v:1,items:counts,layoutUrl:url,width,length,seats:items.filter(o=>placedInfo(o).kind==='chair').length};
      sessionStorage.setItem(QUOTE_KEY,JSON.stringify(payload));
      window.location.assign('/?planner=1#quote');
    }catch(err){notify('Could not transfer the layout. Check your browser storage settings.');}
  }
  $('request-quote').addEventListener('click',transferQuote);
  $('request-quote-top').addEventListener('click',transferQuote);

  async function initialize(){
    try{
      const response=await fetch('/api/public/storefront',{headers:{Accept:'application/json'},cache:'no-store'});
      const json=await response.json();
      if(!response.ok||!json.ok)throw Error('Live catalog unavailable');
      products=ensureBuiltinPlannerCatalog((Array.isArray(json.products)?json.products:[]).map(decorate).filter(Boolean));
      catalogReady=true;
      $('catalog-status').textContent=products.length?'Showing published rental inventory':'No published compatible equipment yet.';
    }catch(err){
      // Example models are for visualization only; quotes cannot be submitted without verified inventory IDs.
      products=[
        {id:'sample-chair',name:'White Folding Chair',style:'chair',priceCents:null,quantityOwned:0},
        Object.assign({},LIFETIME_ROUND_60_ITEM,{id:'sample-round',quantityOwned:0}),
        {id:'sample-rect',name:'6-foot Rectangle Table',style:'rectangle-table',priceCents:null,quantityOwned:0},
        {id:'sample-10',name:'10×10 Pop-Up Canopy',style:'canopy',priceCents:null,quantityOwned:0},
        {id:'sample-20',name:'10×20 Pop-Up Canopy',style:'canopy',priceCents:null,quantityOwned:0}
      ].map(decorate).filter(Boolean);
      $('catalog-status').textContent='Preview mode · live catalog temporarily unavailable; quoting disabled.';
    }
    renderCatalog();
    let restored=false;
    const presetParam=pendingTemplate||new URLSearchParams(location.search).get('preset');
    if(location.hash.startsWith('#design=')){
      try{const data=await readShared(location.hash.slice(8));adopt(data);restored=true;notify('Shared event layout opened.');}
      catch(err){notify('Could not open the shared layout.');}
    }
    if(!restored&&presetParam&&['backyard-16','party-32','ceremony-24'].includes(presetParam)){
      restored=applyTemplate(presetParam,true);
    }
    if(!restored){
      try{const raw=localStorage.getItem(LS_KEY);if(raw){adopt(JSON.parse(raw));restored=true;}}catch{}
    }
    renderAll();setView('3d');resize();
    // Camera uses frame-rate-independent easing and stops drawing when settled.
    let lastFrame=performance.now();
    const reducedMotion=window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    function frame(time){
      const delta=Math.min(50,Math.max(0,time-lastFrame));lastFrame=time;
      const easing=reducedMotion?1:1-Math.exp(-delta/105);
      for(const key of ['yaw','elev','dist','cx','cz']){
        const difference=targetView[key]-view[key];
        if(Math.abs(difference)>.0004){
          view[key]+=difference*easing;dirty=true;
        }else if(difference){view[key]=targetView[key];dirty=true;}
      }
      if(dirty)paint();
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  if(typeof ResizeObserver!=='undefined')new ResizeObserver(resize).observe(wrap);
  else window.addEventListener('resize',resize);
  initialize();
})();