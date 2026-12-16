(() => {
  const state = {
    user: null,
    bookings: [],
    products: [],
    availability: new Map(),
    currentBooking: null,
    editingBooking: false,
    lastCreatedSigningBoxHtml: '',
    lastCreatedSigningUrl: '',
    users: [],
    unreadInquiries: 0
  };
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const loginView = $('#login-view');
  const dashboardView = $('#dashboard-view');
  const loginMessage = $('#login-message');
  const bookingForm = $('#booking-form');
  const bookingMessage = $('#booking-message');
  const productForm = $('#product-form');
  const productMessage = $('#product-message');

  const styleIcons = {
    'round-table': '◯', 'rectangle-table': '▭', chair: '♜', canopy: '⌂', tent: '△',
    game: '★', 'mini-golf': '⚑', 'photo-booth': '◉', audio: '♫', visual: '▣',
    lighting: '✦', decor: '❖', other: '◆'
  };

  const escapeHtml = (value) => String(value ?? '')
    .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;').replaceAll("'", '&#039;');

  const extractPlannerUrl = (notes) => {
    const match = String(notes || '').match(/https:\/\/[^\s"'<>]+\/planner#design=[A-Za-z0-9_-]+/);
    if (!match) return '';
    try {
      const parsed = new URL(match[0]);
      return parsed.protocol === 'https:' && parsed.pathname === '/planner' && parsed.hash.startsWith('#design=')
        ? parsed.href : '';
    } catch { return ''; }
  };

  const api = async (path, options = {}) => {
    const response = await fetch(path, {
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options
    });
    let data;
    try { data = await response.json(); }
    catch { data = { ok: false, error: { message: 'The server returned an invalid response.' } }; }
    if (!response.ok) {
      const error = new Error(data?.error?.message || 'Request failed.');
      error.code = data?.error?.code;
      error.status = response.status;
      throw error;
    }
    return data;
  };

  const showMessage = (element, message, type = '') => {
    if (!element) return;
    element.textContent = message || '';
    element.className = `message ${type}`.trim();
  };

  const epochToPacificInputs = (epochSec) => {
    if (!Number.isFinite(Number(epochSec))) return { date: '', time: '' };
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Los_Angeles',
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(new Date(Number(epochSec) * 1000)).map((part) => [part.type, part.value])
    );
    return {
      date: `${parts.year}-${parts.month}-${parts.day}`,
      time: `${parts.hour === '24' ? '00' : parts.hour}:${parts.minute}`
    };
  };

  const localEpoch = (date, time) => {
    if (!date || !time) return null;
    const [y, m, d] = String(date).split('-').map(Number);
    const [hh, mm] = String(time).split(':').map(Number);
    if (!y || !m || !d || !Number.isFinite(hh) || !Number.isFinite(mm)) return null;
    let guessSec = Math.floor(Date.UTC(y, m - 1, d, hh, mm, 0) / 1000);
    for (let i = 0; i < 2; i += 1) {
      const actual = epochToPacificInputs(guessSec);
      const [ay, am, ad] = actual.date.split('-').map(Number);
      const [ahh, amm] = actual.time.split(':').map(Number);
      const diffSec = Math.floor((Date.UTC(y, m - 1, d, hh, mm, 0) - Date.UTC(ay, am - 1, ad, ahh, amm, 0)) / 1000);
      guessSec += diffSec;
    }
    return Number.isFinite(guessSec) ? guessSec : null;
  };

  const formatDate = (epoch) => new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', dateStyle: 'medium', timeStyle: 'short'
  }).format(new Date(Number(epoch) * 1000));

  const money = (cents) => cents == null
    ? 'Pricing pending'
    : (Number(cents) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });

  const isBookingBlockingInventory = (booking) => {
    if (!booking) return false;
    const now = Math.floor(Date.now() / 1000);
    if (['confirmed', 'paid', 'ready', 'out', 'returned'].includes(booking.status)) return true;
    return booking.status === 'hold' && (!booking.hold_expires_at || Number(booking.hold_expires_at) > now);
  };

  const openPanel = (name) => {
    $$('[data-panel-view]').forEach((panel) => { panel.hidden = panel.dataset.panelView !== name; });
    $$('.nav-button').forEach((button) => {
      const active = button.dataset.panel === name || (name === 'booking-detail' && button.dataset.panel === 'bookings');
      button.classList.toggle('is-active', active);
      if (active) button.scrollIntoView?.({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  const bookingWindow = () => {
    const data = new FormData(bookingForm);
    const eventStartAt = localEpoch(data.get('eventDate'), data.get('eventStart'));
    const eventEndAt = localEpoch(data.get('eventEndDate') || data.get('eventDate'), data.get('eventEnd'));
    if (!eventStartAt || !eventEndAt || eventEndAt <= eventStartAt) {
      throw new Error('Choose a valid date, start time, and end time.');
    }
    const before = Number(data.get('bufferBefore') || 0);
    const after = Number(data.get('bufferAfter') || 0);
    return { eventStartAt, eventEndAt, blockStartAt: eventStartAt - before * 60, blockEndAt: eventEndAt + after * 60 };
  };

  const selectedItems = () => $$('.product-option', $('#booking-product-picker'))
    .map((card) => ({ productId: card.dataset.productId, quantity: Number($('input[type="number"]', card).value || 0) }))
    .filter((item) => Number.isInteger(item.quantity) && item.quantity > 0);

  const renderProductPicker = (resetSelections = false) => {
    const picker = $('#booking-product-picker');
    // An availability check must not erase quantities prefilled from an inquiry
    // or quantities the owner has already entered.
    const selected = resetSelections ? new Map() : new Map(Array.from(picker.querySelectorAll('.product-option')).map(card => [
      card.dataset.productId, Number($('input[type="number"]', card)?.value || 0)
    ]));
    const activeProducts = state.products.filter((product) => Number(product.active) === 1);
    if (!activeProducts.length) {
      picker.innerHTML = '<p>No active rental items are available. Add an item in Inventory first.</p>';
      return;
    }
    picker.innerHTML = activeProducts.map((product) => {
      const available = state.availability.has(product.id)
        ? state.availability.get(product.id)
        : Number(product.quantity_owned);
      const wanted = Math.max(0,selected.get(product.id) || 0);
      const excess = wanted > available;
      return `<div class="product-option${available < 1 ? ' is-unavailable' : ''}" data-product-id="${escapeHtml(product.id)}">
        <h4>${escapeHtml(product.name)}</h4>
        <p>${escapeHtml(product.category)} · ${escapeHtml(money(product.price_cents))} · ${available} available</p>
        <label>Quantity<input type="number" min="0" max="${available}" value="${wanted}" inputmode="numeric" ${available < 1 && !wanted ? 'disabled' : ''} /></label>
        ${excess ? '<p class="booking-quantity-warning" role="alert">Requested '+wanted+' but only '+available+' available. Adjust quantity or rental dates.</p>' : ''}
      </div>`;
    }).join('');
  };

  const loadProducts = async () => {
    const data = await api('/api/admin/products');
    state.products = data.products || [];
    renderProductPicker();
    renderInventory();
  };

  const loadBookings = async () => {
    const data = await api('/api/admin/bookings?limit=200');
    state.bookings = data.bookings || [];
    renderBookings();
    renderOverview();
  };

  const renderOverview = () => {
    const now = Math.floor(Date.now() / 1000);
    const active = state.bookings.filter((booking) => ['hold', 'confirmed', 'paid', 'ready', 'out', 'returned'].includes(booking.status));
    const upcoming = state.bookings.filter((booking) => Number(booking.event_end_at) >= now && !['completed', 'cancelled', 'expired'].includes(booking.status)).slice(0, 8);
    const inquiries = state.bookings.filter((booking) => booking.status === 'inquiry').length + Number(state.unreadInquiries || 0);
    const onRent = state.bookings.filter((booking) => booking.status === 'out').length;
    $('#stat-grid').innerHTML = [
      ['Upcoming', upcoming.length, 'bookings'],
      ['Active reservations', active.length, 'bookings'],
      ['New inquiries', inquiries, 'website-inquiries'],
      ['Out on rental', onRent, 'bookings']
    ].map(([label, value, target]) => `<div class="stat stat--interactive" data-stat-panel="${escapeHtml(target)}" role="button" tabindex="0"><strong>${value}</strong><span>${escapeHtml(label)}</span></div>`).join('');
    $$('[data-stat-panel]', $('#stat-grid')).forEach((card) => {
      const go = () => {
        const target = card.dataset.statPanel;
        if (target === 'website-inquiries') document.querySelector('[data-panel="website-inquiries"]')?.click();
        else openPanel(target);
      };
      card.addEventListener('click', go);
      card.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
    const list = $('#upcoming-list');
    if (!upcoming.length) { list.innerHTML = '<p>No upcoming bookings yet.</p>'; return; }
    list.innerHTML = upcoming.map((booking) => `<div class="upcoming-row"><div><strong>${escapeHtml(booking.booking_number)} · ${escapeHtml(booking.customer_name)}</strong><p>${escapeHtml(formatDate(booking.event_start_at))} · ${escapeHtml(booking.event_city)}</p></div><button class="button button--quiet" type="button" data-view-booking="${escapeHtml(booking.id)}">Open</button></div>`).join('');
    $$('[data-view-booking]', list).forEach((button) => button.addEventListener('click', () => openBooking(button.dataset.viewBooking)));
  };

  const renderBookings = () => {
    const tbody = $('#bookings-table-body');
    if (!state.bookings.length) { tbody.innerHTML = '<tr><td colspan="6">No bookings found.</td></tr>'; return; }
    tbody.innerHTML = state.bookings.map((booking) => `<tr><td><strong>${escapeHtml(booking.booking_number)}</strong></td><td>${escapeHtml(booking.customer_name)}</td><td>${escapeHtml(formatDate(booking.event_start_at))}<br><small>${escapeHtml(booking.event_city)}</small></td><td><span class="status status--${escapeHtml(booking.status)}">${escapeHtml(booking.status)}</span></td><td>${Number(booking.total_units)}</td><td><button class="button button--quiet" type="button" data-view-booking="${escapeHtml(booking.id)}">Open</button></td></tr>`).join('');
    $$('[data-view-booking]', tbody).forEach((button) => button.addEventListener('click', () => openBooking(button.dataset.viewBooking)));
  };

  const renderInventory = () => {
    const list = $('#inventory-list');
    const active = state.products.filter((product) => Number(product.active) === 1);
    const archived = state.products.length - active.length;
    const units = active.reduce((total, product) => total + Number(product.quantity_owned || 0), 0);
    $('#catalog-summary').innerHTML = [
      ['Public items', active.length], ['Owned units', units], ['Archived items', archived]
    ].map(([label, value]) => `<div class="catalog-stat"><strong>${value}</strong><span>${escapeHtml(label)}</span></div>`).join('');

    if (!state.products.length) {
      list.innerHTML = '<div class="catalog-empty"><h3>No rental items yet</h3><p>Add your first item and it will become available to the booking system and public catalog.</p></div>';
      return;
    }

    list.innerHTML = state.products.map((product) => {
      const isActive = Number(product.active) === 1;
      return `<article class="inventory-card-admin${isActive ? '' : ' is-archived'}" data-product-card="${escapeHtml(product.id)}">
        <div class="inventory-card-admin__top">
          <div class="inventory-card-admin__identity">
            ${product.image_url
              ? `<img class="inventory-style-photo" src="${escapeHtml(product.image_url)}" alt="" loading="lazy">`
              : `<span class="inventory-style-icon" aria-hidden="true">${escapeHtml(styleIcons[product.style] || styleIcons.other)}</span>`}
            <div><h3>${escapeHtml(product.name)}</h3><p>${escapeHtml(product.sku)} · ${escapeHtml(product.category)}</p></div>
          </div>
          <div class="inventory-card-admin__badges">
            <span class="catalog-badge">${escapeHtml(String(product.style || 'other').replaceAll('-', ' '))}</span>
            <span class="catalog-badge ${isActive ? 'catalog-badge--active' : 'catalog-badge--archived'}">${isActive ? 'On website' : 'Archived'}</span>
          </div>
        </div>
        <div class="inventory-card-admin__meta">
          <div class="inventory-meta"><span>Owned</span><strong>${Number(product.quantity_owned)}</strong></div>
          <div class="inventory-meta"><span>Rental price</span><strong>${escapeHtml(money(product.price_cents))}</strong></div>
          <div class="inventory-meta"><span>Price label</span><strong>${escapeHtml(product.price_unit || 'each')}</strong></div>
          <div class="inventory-meta"><span>Display order</span><strong>${Number(product.sort_order || 100)}</strong></div>
        </div>
        <p class="inventory-card-admin__description">${escapeHtml(product.description || 'No public description yet.')}</p>
        <div class="inventory-card-admin__actions">
          <button class="button button--secondary" type="button" data-edit-product="${escapeHtml(product.id)}">Edit</button>
          ${isActive
            ? `<button class="button button--danger" type="button" data-archive-product="${escapeHtml(product.id)}">Remove from Site</button>`
            : `<button class="button button--success" type="button" data-restore-product="${escapeHtml(product.id)}">Restore to Site</button>
              ${state.user?.role === 'owner' ? `<button class="button button--permanent-delete" type="button" data-permanent-delete-product="${escapeHtml(product.id)}">Delete Permanently</button>` : ''}`}
        </div>
      </article>`;
    }).join('');

    $$('[data-edit-product]', list).forEach((button) => button.addEventListener('click', () => editProduct(button.dataset.editProduct)));
    $$('[data-archive-product]', list).forEach((button) => button.addEventListener('click', () => archiveProduct(button.dataset.archiveProduct)));
    $$('[data-restore-product]', list).forEach((button) => button.addEventListener('click', () => restoreProduct(button.dataset.restoreProduct)));
    $$('[data-permanent-delete-product]', list).forEach((button) => button.addEventListener('click', () => permanentlyDeleteProduct(button.dataset.permanentDeleteProduct)));
  };

  const resetProductForm = () => {
    productForm.reset();
    productForm.elements.id.value = '';
    productForm.elements.quantityOwned.value = '1';
    productForm.elements.sortOrder.value = '100';
    productForm.elements.active.checked = true;
    $('#product-form-eyebrow').textContent = 'New catalog item';
    $('#product-form-title').textContent = 'Add Rental Item';
    showMessage(productMessage, '');
    window.RegalProductPhotos?.clear();
  };

  const showProductForm = (editing = false) => {
    productForm.hidden = false;
    if (!editing) resetProductForm();
    productForm.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const editProduct = (id) => {
    const product = state.products.find((item) => item.id === id);
    if (!product) return;
    resetProductForm();
    productForm.elements.id.value = product.id;
    productForm.elements.name.value = product.name || '';
    productForm.elements.sku.value = product.sku || '';
    productForm.elements.category.value = product.category || 'Other';
    productForm.elements.style.value = product.style || 'other';
    productForm.elements.quantityOwned.value = String(Number(product.quantity_owned || 0));
    productForm.elements.price.value = product.price_cents == null ? '' : (Number(product.price_cents) / 100).toFixed(2);
    productForm.elements.priceUnit.value = product.price_unit || 'each';
    productForm.elements.sortOrder.value = String(Number(product.sort_order || 100));
    productForm.elements.description.value = product.description || '';
    productForm.elements.imageUrl.value = product.image_url || '';
    window.RegalProductPhotos?.clear(product.image_url || '');
    productForm.elements.active.checked = Number(product.active) === 1;
    $('#product-form-eyebrow').textContent = 'Editing catalog item';
    $('#product-form-title').textContent = product.name;
    showProductForm(true);
  };

  const productPayload = () => {
    const data = new FormData(productForm);
    const price = String(data.get('price') || '').trim();
    return {
      id: data.get('id') || undefined,
      name: data.get('name'), sku: data.get('sku'), category: data.get('category'), style: data.get('style'),
      quantityOwned: Number(data.get('quantityOwned')), priceCents: price === '' ? null : Math.round(Number(price) * 100),
      priceUnit: data.get('priceUnit'), sortOrder: Number(data.get('sortOrder') || 100),
      description: data.get('description'), imageUrl: data.get('imageUrl'), active: data.get('active') === 'on'
    };
  };

  const saveCatalogProduct = async (event) => {
    event.preventDefault();
    showMessage(productMessage, 'Saving rental item…');
    const saveButton = productForm.querySelector('[type="submit"]');
    if (window.RegalProductPhotos?.isProcessing()) {
      showMessage(productMessage, 'Your photo is still processing or could not be formatted. Check the photo preview before saving.', 'error');
      return;
    }
    saveButton.disabled = true;
    let savedProduct = false;
    try {
      const payload = productPayload();
      const editing = Boolean(payload.id);
      const result = await api('/api/admin/products', {
        method: editing ? 'PATCH' : 'POST', body: JSON.stringify(payload)
      });
      const id = editing ? payload.id : result.product?.id;
      if (!id) throw Error('The item was saved, but its identifier was not returned. Reload Inventory before uploading a photo.');
      savedProduct = true;
      productForm.elements.id.value = id;
      if (window.RegalProductPhotos?.pending()) {
        showMessage(productMessage, 'Rental item saved. Uploading standardized photo…');
        await window.RegalProductPhotos.upload(id);
      }
      await loadProducts();
      showMessage(productMessage, 'Item and photo saved. Product images now use the same size and format.', 'success');
      setTimeout(() => { productForm.hidden = true; resetProductForm(); }, 850);
    } catch (error) {
      showMessage(productMessage, (savedProduct ? 'Inventory item saved, but photo upload was not completed. ' : '') +
        error.message + (savedProduct ? ' Keep this form open and select Save again to retry.' : ''), 'error');
    } finally { saveButton.disabled = false; }
  };

  const archiveProduct = async (id) => {
    const product = state.products.find((item) => item.id === id);
    if (!product || !confirm(`Remove “${product.name}” from the public site? Booking history will be preserved.`)) return;
    try {
      await api('/api/admin/products', { method: 'DELETE', body: JSON.stringify({ id }) });
      await loadProducts();
    } catch (error) { alert(error.message); }
  };

  const permanentlyDeleteProduct = async (id) => {
    if (state.user?.role !== 'owner') return;
    const product = state.products.find(item => item.id === id);
    if (!product || Number(product.active) !== 0) return;

    const confirmation = window.prompt(
      `PERMANENT DELETE: “${product.name}” (SKU: ${product.sku}).\n\n` +
      'This cannot be undone. Items with booking history or package references cannot be permanently deleted.\n\n' +
      `To continue, type the exact SKU: ${product.sku}`
    );
    if (confirmation === null) return;
    if (confirmation !== product.sku) {
      window.alert('SKU did not match. The item was not deleted.');
      return;
    }

    try {
      await api('/api/admin/products', {
        method: 'DELETE',
        body: JSON.stringify({ id, permanent: true, confirmSku: confirmation })
      });
      await loadProducts();
      window.alert('Inventory item permanently deleted.');
    } catch (error) {
      window.alert(error.message);
    }
  };

  const restoreProduct = async (id) => {
    const product = state.products.find((item) => item.id === id);
    if (!product) return;
    try {
      await api('/api/admin/products', { method: 'PATCH', body: JSON.stringify({ id, active: true }) });
      await loadProducts();
    } catch (error) { alert(error.message); }
  };

  const checkAvailability = async () => {
    const message = $('#booking-availability-message');
    try {
      const windowData = bookingWindow();
      message.textContent = 'Checking exact availability…';
      const data = await api(`/api/public/availability?startAt=${windowData.blockStartAt}&endAt=${windowData.blockEndAt}`, { headers: {} });
      state.availability = new Map(data.products.map((product) => [product.id, Number(product.quantityAvailable)]));
      renderProductPicker();
      message.textContent = 'Availability checked. Quantities are limited to what is free for this full event and buffer window.';
    } catch (error) { message.textContent = error.message; }
  };

  const createBooking = async (event) => {
    event.preventDefault();
    showMessage(bookingMessage, 'Creating booking…');
    try {
      const data = new FormData(bookingForm);
      const windowData = bookingWindow();
      const items = selectedItems();
      if (!items.length) throw new Error('Add at least one rental item.');
      const status = data.get('status');
      const result = await api('/api/admin/bookings', {
        method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({
          customer: { name: data.get('customerName'), email: data.get('customerEmail'), phone: data.get('customerPhone') },
          websiteInquiryId: data.get('websiteInquiryId') || '',
          items, status, eventStartAt: windowData.eventStartAt, eventEndAt: windowData.eventEndAt,
          bufferBeforeMinutes: Number(data.get('bufferBefore')), bufferAfterMinutes: Number(data.get('bufferAfter')),
          holdExpiresAt: status === 'hold' ? Math.floor(Date.now() / 1000) + 86400 : null,
          serviceType: data.get('serviceType'), eventCity: data.get('eventCity'), eventAddress: data.get('eventAddress'), notes: data.get('notes')
        })
      });
      showMessage(bookingMessage, `Created ${result.booking.bookingNumber}.`, 'success');
      bookingForm.reset();
      $('#booking-source').hidden = true;
      $('#booking-inquiry-equipment').hidden = true;
      $('#booking-inquiry-equipment-list').textContent = '';
      bookingForm.elements.eventEndDate.value = '';
      bookingForm.elements.eventStart.value = '14:00';
      bookingForm.elements.eventEnd.value = '20:00';
      bookingForm.elements.bufferBefore.value = '120';
      bookingForm.elements.bufferAfter.value = '120';
      state.availability.clear();
      renderProductPicker(true);
      await loadBookings();
      setTimeout(() => openBooking(result.booking.id), 400);
    } catch (error) { showMessage(bookingMessage, error.message, 'error'); }
  };

  const openBooking = async (id, flash = null) => {
    try {
      const isDifferent = state.currentBooking?.id !== id;
      const data = await api(`/api/admin/bookings/${encodeURIComponent(id)}`);
      state.currentBooking = data.booking;
      if (isDifferent) {
        state.editingBooking = false;
        state.lastCreatedSigningBoxHtml = '';
        state.lastCreatedSigningUrl = '';
      }
      renderBookingDetail(flash);
      openPanel('booking-detail');
    } catch (error) { alert(error.message); }
  };

  const buildEditBookingCardMarkup = (booking) => {
    const blocksStock = isBookingBlockingInventory(booking);
    const startParts = epochToPacificInputs(booking.event_start_at);
    const endParts = epochToPacificInputs(booking.event_end_at);
    const bufferBefore = Math.max(0, Math.round((Number(booking.event_start_at) - Number(booking.block_start_at)) / 60));
    const bufferAfter = Math.max(0, Math.round((Number(booking.block_end_at) - Number(booking.event_end_at)) / 60));

    const currentItemQty = new Map((booking.items || []).map((item) => [item.product_id, Number(item.quantity)]));
    const editableProducts = [];
    const seen = new Set();
    for (const product of state.products) {
      if (Number(product.active) === 1 || currentItemQty.has(product.id)) {
        editableProducts.push(product);
        seen.add(product.id);
      }
    }
    for (const item of booking.items || []) {
      if (!seen.has(item.product_id)) {
        editableProducts.push({
          id: item.product_id,
          name: item.name,
          category: item.category || 'Catalog item',
          price_cents: item.unit_price_cents,
          quantity_owned: item.quantity_owned ?? item.quantity,
          active: 1
        });
      }
    }

    return `<form class="card booking-edit-card form-stack" id="booking-edit-form" ${state.editingBooking ? '' : 'hidden'}>
      <div class="booking-edit-card__header">
        <div>
          <p class="eyebrow">Modify booking</p>
          <h3>Edit Booking Details &amp; Items</h3>
        </div>
        <button class="button button--quiet" type="button" id="cancel-edit-booking">Close Editor</button>
      </div>
      ${blocksStock
        ? `<div class="booking-edit-lock-note" role="note">
             <strong>Inventory is currently locked by status “${escapeHtml(booking.status)}”.</strong>
             <span>You can update customer info, service type, delivery address, and notes right away. To change rental dates or item quantities, set Status below to <strong>quote</strong> first, save your edits, then switch back to <strong>${escapeHtml(booking.status)}</strong>.</span>
           </div>`
        : ''}
      <div class="form-grid">
        <label>Customer name<input name="customerName" value="${escapeHtml(booking.customer_name || '')}" required /></label>
        <label>Email<input name="customerEmail" type="email" value="${escapeHtml(booking.customer_email || '')}" required /></label>
        <label>Phone<input name="customerPhone" type="tel" value="${escapeHtml(booking.customer_phone || '')}" required /></label>
        <label>Service type<select name="serviceType">
          <option value="delivery" ${booking.service_type === 'delivery' ? 'selected' : ''}>Delivery</option>
          <option value="pickup" ${booking.service_type === 'pickup' ? 'selected' : ''}>Customer pickup</option>
        </select></label>
        <label>Event city<input name="eventCity" value="${escapeHtml(booking.event_city || '')}" required /></label>
        <label>Event street address / venue<input name="eventAddress" value="${escapeHtml(booking.event_address || '')}" placeholder="Street address or venue name" /></label>
        <label>Rental start date<input name="eventDate" type="date" value="${escapeHtml(startParts.date)}" ${blocksStock ? 'disabled' : 'required'} /></label>
        <label>Rental end date<input name="eventEndDate" type="date" value="${escapeHtml(endParts.date)}" ${blocksStock ? 'disabled' : 'required'} /></label>
        <label>Start time (Pacific)<input name="eventStart" type="time" value="${escapeHtml(startParts.time)}" ${blocksStock ? 'disabled' : 'required'} /></label>
        <label>End / return time (Pacific)<input name="eventEnd" type="time" value="${escapeHtml(endParts.time)}" ${blocksStock ? 'disabled' : 'required'} /></label>
        <label>Prep buffer (minutes)<input name="bufferBefore" type="number" min="0" max="1440" step="15" value="${bufferBefore}" ${blocksStock ? 'disabled' : ''} /></label>
        <label>Return buffer (minutes)<input name="bufferAfter" type="number" min="0" max="1440" step="15" value="${bufferAfter}" ${blocksStock ? 'disabled' : ''} /></label>
        <label class="full">Notes<textarea name="notes" rows="4">${escapeHtml(booking.notes || '')}</textarea></label>
      </div>
      <div>
        <h4 class="booking-edit-items-heading">Rental items on this booking</h4>
        <div class="product-picker" id="edit-booking-product-picker">
          ${editableProducts.map((product) => {
            const qty = currentItemQty.get(product.id) || 0;
            const maxOwned = Math.max(qty, Number(product.quantity_owned || 0));
            return `<div class="product-option" data-edit-product-id="${escapeHtml(product.id)}">
              <h4>${escapeHtml(product.name)}</h4>
              <p>${escapeHtml(product.category || '')} · ${escapeHtml(money(product.price_cents))} · ${maxOwned} owned</p>
              <label>Quantity<input type="number" min="0" max="${maxOwned}" value="${qty}" inputmode="numeric" ${blocksStock ? 'disabled' : ''} /></label>
            </div>`;
          }).join('')}
        </div>
      </div>
      <div class="detail-actions">
        <button class="button" type="submit" id="save-booking-edits">Save Booking Changes</button>
        <p class="message" id="edit-booking-message" aria-live="polite"></p>
      </div>
    </form>`;
  };

  const latestSigningSummaryText = (signing) => {
    if (!signing) return '';
    const version = Number(signing.agreement_version);
    const now = Math.floor(Date.now() / 1000);
    if (signing.signed_at && !signing.voided_at) {
      return `Latest agreement: version ${version} · signed ${escapeHtml(formatDate(signing.signed_at))}`;
    }
    if (signing.voided_at) {
      return `Latest agreement: version ${version} · voided ${escapeHtml(formatDate(signing.voided_at))}`;
    }
    if (Number(signing.expires_at) <= now) {
      return `Latest agreement: version ${version} · expired ${escapeHtml(formatDate(signing.expires_at))}`;
    }
    return `Latest agreement: version ${version} · awaiting signature (expires ${escapeHtml(formatDate(signing.expires_at))})`;
  };

  const renderBookingDetail = (flash = null) => {
    const booking = state.currentBooking;
    if (!booking) return;
    const now = Math.floor(Date.now() / 1000);
    const latestSigning = (booking.signingRequests || [])[0];
    const signedAgreement = (booking.signingRequests || []).find((r) => r.signed_at && !r.voided_at);
    const activePendingSigning = (booking.signingRequests || []).find((r) => !r.signed_at && !r.voided_at && Number(r.expires_at) > now);
    const isReserved = ['confirmed', 'paid', 'ready', 'out', 'returned', 'completed'].includes(booking.status);
    const isHold = booking.status === 'hold';
    const isClosedForSigning = ['cancelled', 'expired'].includes(booking.status);
    const serviceLabel = booking.service_type === 'pickup' ? 'Customer pickup' : 'Delivery';
    const venueDisplay = booking.event_address
      ? `${booking.event_address}, ${booking.event_city}`
      : `${booking.event_city} (street address not yet recorded)`;
    const plannerUrl = extractPlannerUrl(booking.notes);
    const waiverSections = Array.isArray(booking.waiverSections) ? booking.waiverSections : [];

    const agreementStepClass = signedAgreement ? 'checklist-step--done' : (activePendingSigning ? 'checklist-step--warn' : '');
    const agreementStepText = signedAgreement
      ? `Signed ${formatDate(signedAgreement.signed_at)}`
      : activePendingSigning
        ? `v${Number(activePendingSigning.agreement_version)} sent · awaiting signature`
        : latestSigning
          ? `v${Number(latestSigning.agreement_version)} ${latestSigning.voided_at ? 'voided' : 'expired'}`
          : 'Not sent yet';

    const stockStepClass = isReserved ? 'checklist-step--done' : (isHold ? 'checklist-step--warn' : '');
    const stockStepText = isReserved
      ? `Inventory reserved (${booking.status})`
      : (isHold ? `24h hold${booking.hold_expires_at ? ` until ${formatDate(booking.hold_expires_at)}` : ''}` : `Not blocking stock (${booking.status})`);

    const fulfillmentDone = Boolean(booking.service_type === 'pickup' || booking.event_address);
    const fulfillmentText = booking.service_type === 'pickup'
      ? `Customer pickup · ${booking.event_city}`
      : (booking.event_address ? `Delivery · ${booking.event_address}` : `Delivery · address needed (${booking.event_city})`);

    const notesSection = booking.notes
      ? `<div class="card booking-notes-card"><h3>Booking Notes &amp; Event Details</h3>${plannerUrl ? `<div class="planner-layout-callout"><div><strong>Interactive 3D Event Layout Attached</strong><span>Open the customer’s exact table, chair, and canopy plan in the 3D Studio.</span></div><a class="button button--secondary" href="${escapeHtml(plannerUrl)}" target="_blank" rel="noopener">Open 3D Layout ↗</a></div>` : ''}<pre class="booking-notes-body">${escapeHtml(booking.notes)}</pre></div>`
      : '';

    const waiverScopeMarkup = `<div class="waiver-scope-preview">
      <div class="waiver-scope-preview__header">
        <strong>Liability waiver tailored strictly to rented items</strong>
        <span>Unrented equipment categories and unrelated hazards are omitted automatically.</span>
      </div>
      <div class="waiver-scope-preview__pills">
        ${waiverSections.length
          ? waiverSections.map((sec) => `<span class="waiver-scope-pill">${escapeHtml(sec.title)}</span>`).join('')
          : '<span class="waiver-scope-pill">Core rental terms for listed items only</span>'}
      </div>
    </div>`;

    const signingBoxHtml = state.lastCreatedSigningBoxHtml || latestSigningSummaryText(latestSigning);
    const showSigningBox = Boolean(signingBoxHtml);

    $('#booking-detail').innerHTML = `<div class="panel-heading"><div><p class="eyebrow">${escapeHtml(booking.booking_number)}</p><h2>${escapeHtml(booking.customer_name)}</h2></div><div class="booking-detail-header-actions"><span class="status status--${escapeHtml(booking.status)}">${escapeHtml(booking.status)}</span><button class="button button--secondary" type="button" id="toggle-edit-booking">${state.editingBooking ? 'Close Editor' : 'Edit Booking'}</button></div></div><div class="booking-checklist" aria-label="Booking readiness"><div class="checklist-step ${agreementStepClass}"><span>1 · Rental Agreement</span><strong>${escapeHtml(agreementStepText)}</strong></div><div class="checklist-step ${stockStepClass}"><span>2 · Inventory Status</span><strong>${escapeHtml(stockStepText)}</strong></div><div class="checklist-step ${fulfillmentDone ? 'checklist-step--done' : 'checklist-step--warn'}"><span>3 · Fulfillment</span><strong>${escapeHtml(fulfillmentText)}</strong></div></div>${buildEditBookingCardMarkup(booking)}<div class="booking-reference-tools"><p>Use <strong>${escapeHtml(booking.booking_number)}</strong> as the custom Invoice ID when creating a Square invoice manually. Square payment receipts keep their own payment IDs.</p><button class="button button--secondary" type="button" id="copy-booking-invoice-number">Copy Square Invoice ID</button></div><div class="booking-summary"><div class="card"><h3>Event &amp; Venue</h3><p><strong>Starts:</strong> ${escapeHtml(formatDate(booking.event_start_at))}</p><p><strong>Ends:</strong> ${escapeHtml(formatDate(booking.event_end_at))}</p><p><strong>Inventory blocked:</strong> ${escapeHtml(formatDate(booking.block_start_at))} through ${escapeHtml(formatDate(booking.block_end_at))}</p>${isHold && booking.hold_expires_at ? `<p><strong>Hold expires:</strong> ${escapeHtml(formatDate(booking.hold_expires_at))}</p>` : ''}<p><strong>Service:</strong> ${escapeHtml(serviceLabel)}</p><p><strong>Venue / Address:</strong> ${escapeHtml(venueDisplay)}</p></div><div class="card"><h3>Customer</h3><p><strong>${escapeHtml(booking.customer_name)}</strong></p><p><a class="booking-contact-link" href="mailto:${encodeURIComponent(booking.customer_email || '')}">${escapeHtml(booking.customer_email)}</a></p><p><a class="booking-contact-link" href="tel:${encodeURIComponent(booking.customer_phone || '')}">${escapeHtml(booking.customer_phone)}</a></p><p><strong>Known subtotal:</strong> ${escapeHtml(money(booking.subtotal_cents))}</p></div></div>${notesSection}<div class="card" style="margin-top:20px"><h3>Rental items</h3><ul class="item-list">${booking.items.map((item) => `<li><strong>${Number(item.quantity)} × ${escapeHtml(item.name)}</strong> — <span>${item.unit_price_cents == null ? 'Pricing pending' : `${escapeHtml(money(item.unit_price_cents))} each · ${escapeHtml(money(Number(item.unit_price_cents) * Number(item.quantity)))}`}</span></li>`).join('')}</ul>${waiverScopeMarkup}<div class="detail-actions"><label>Status<select id="detail-status">${['inquiry','quote','hold','confirmed','paid','ready','out','returned','completed','cancelled','expired'].map((status) => `<option value="${status}" ${booking.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></label><button class="button" id="save-booking-status" type="button">Save Status</button><button class="button button--secondary" id="create-signing-link" type="button" ${isClosedForSigning ? 'disabled title="Reactivate this booking before creating a signing link"' : ''}>Create Signing Link</button></div>${isClosedForSigning ? '<p class="detail-status-hint">This booking is cancelled/expired. Change Status above and select Save Status if you need to issue a new signing link.</p>' : ''}<p class="message" id="detail-message" aria-live="polite"></p><div class="signing-link-box" id="signing-link-box" ${showSigningBox ? '' : 'hidden'}>${signingBoxHtml}</div></div>`;

    if (flash?.text) {
      showMessage($('#detail-message'), flash.text, flash.type || '');
    }

    if (state.lastCreatedSigningUrl) {
      $('#copy-signing-link')?.addEventListener('click', async () => {
        await navigator.clipboard.writeText(state.lastCreatedSigningUrl);
        showMessage($('#detail-message'), 'Signing link copied.', 'success');
      });
    }

    $('#toggle-edit-booking')?.addEventListener('click', () => {
      state.editingBooking = !state.editingBooking;
      renderBookingDetail();
    });
    $('#cancel-edit-booking')?.addEventListener('click', () => {
      state.editingBooking = false;
      renderBookingDetail();
    });
    $('#booking-edit-form')?.addEventListener('submit', saveBookingEdits);

    $('#copy-booking-invoice-number')?.addEventListener('click', async () => {
      const number = String(booking.booking_number || '');
      try {
        await navigator.clipboard.writeText(number);
        showMessage($('#detail-message'), 'Copied '+number+' for the Square custom invoice ID.', 'success');
      } catch {
        window.prompt('Copy this RR number into Square Invoice ID:',number);
      }
    });
    $('#save-booking-status').addEventListener('click', saveBookingStatus);
    $('#create-signing-link').addEventListener('click', createSigningLink);
  };

  const saveBookingEdits = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = $('#edit-booking-message');
    const saveBtn = $('#save-booking-edits');
    const booking = state.currentBooking;
    if (!booking) return;

    showMessage(message, 'Saving booking changes…');
    if (saveBtn) saveBtn.disabled = true;
    try {
      const values = new FormData(form);
      const blocksStock = isBookingBlockingInventory(booking);
      const payload = {
        customer: {
          name: values.get('customerName'),
          email: values.get('customerEmail'),
          phone: values.get('customerPhone')
        },
        serviceType: values.get('serviceType'),
        eventCity: values.get('eventCity'),
        eventAddress: values.get('eventAddress'),
        notes: values.get('notes')
      };

      if (!blocksStock) {
        const eventStartAt = localEpoch(values.get('eventDate'), values.get('eventStart'));
        const eventEndAt = localEpoch(values.get('eventEndDate') || values.get('eventDate'), values.get('eventEnd'));
        if (!eventStartAt || !eventEndAt || eventEndAt <= eventStartAt) {
          throw new Error('Choose a valid start and end date/time.');
        }
        const items = $$('[data-edit-product-id]', $('#edit-booking-product-picker'))
          .map((card) => ({
            productId: card.dataset.editProductId,
            quantity: Number($('input[type="number"]', card)?.value || 0)
          }))
          .filter((item) => Number.isInteger(item.quantity) && item.quantity > 0);
        if (!items.length) {
          throw new Error('Keep at least one rental item with a quantity of 1 or more.');
        }
        payload.eventStartAt = eventStartAt;
        payload.eventEndAt = eventEndAt;
        payload.bufferBeforeMinutes = Number(values.get('bufferBefore') || 0);
        payload.bufferAfterMinutes = Number(values.get('bufferAfter') || 0);
        payload.items = items;
      }

      const data = await api(`/api/admin/bookings/${encodeURIComponent(booking.id)}`, {
        method: 'PATCH',
        body: JSON.stringify(payload)
      });
      state.currentBooking = data.booking;
      state.editingBooking = false;
      state.lastCreatedSigningBoxHtml = '';
      state.lastCreatedSigningUrl = '';
      await loadBookings();
      renderBookingDetail({ text: 'Booking details updated.', type: 'success' });
    } catch (error) {
      showMessage(message, error.message, 'error');
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  };

  const saveBookingStatus = async () => {
    const message = $('#detail-message');
    const saveBtn = $('#save-booking-status');
    showMessage(message, 'Saving status…');
    if (saveBtn) saveBtn.disabled = true;
    try {
      const booking = state.currentBooking;
      const nextStatus = $('#detail-status').value;
      const payload = { status: nextStatus };
      if (nextStatus === 'hold' && booking.status !== 'hold') {
        payload.holdExpiresAt = Math.floor(Date.now() / 1000) + 86400;
      }
      const data = await api(`/api/admin/bookings/${encodeURIComponent(booking.id)}`, { method: 'PATCH', body: JSON.stringify(payload) });
      state.currentBooking = data.booking;
      if (['cancelled', 'expired'].includes(nextStatus)) {
        state.lastCreatedSigningBoxHtml = '';
        state.lastCreatedSigningUrl = '';
      }
      await loadBookings();
      renderBookingDetail({ text: `Status saved: ${nextStatus}.`, type: 'success' });
    } catch (error) {
      showMessage(message, error.message, 'error');
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  };

  const createSigningLink = async () => {
    const message = $('#detail-message');
    const createBtn = $('#create-signing-link');
    showMessage(message, 'Creating secure signing link…');
    if (createBtn) createBtn.disabled = true;
    try {
      const booking = state.currentBooking;
      const data = await api(`/api/admin/bookings/${encodeURIComponent(booking.id)}/signing-link`, { method: 'POST', body: '{}' });
      const url = data.signingRequest.signingUrl;
      const mailSubject = encodeURIComponent(`Regal Rentals — Rental Agreement for ${booking.booking_number}`);
      const mailBody = encodeURIComponent(`Hi ${booking.customer_name || 'there'},\n\nPlease review, select your payment method, and sign your Regal Rentals agreement (${booking.booking_number}) using this secure link:\n\n${url}\n\nThank you,\nRegal Rentals`);
      const mailHref = `mailto:${encodeURIComponent(booking.customer_email || '')}?subject=${mailSubject}&body=${mailBody}`;

      state.lastCreatedSigningUrl = url;
      state.lastCreatedSigningBoxHtml = `<strong>Signing link created (v${Number(data.signingRequest.version || 1)})</strong><p><a href="${escapeHtml(url)}" target="_blank" rel="noopener">${escapeHtml(url)}</a></p><div class="link-actions"><button class="button button--secondary" id="copy-signing-link" type="button">Copy Link</button><a class="button" href="${escapeHtml(mailHref)}">Email Signing Link</a><a class="button button--quiet" href="${escapeHtml(url)}" target="_blank" rel="noopener">Preview ↗</a></div>`;

      const refreshed = await api(`/api/admin/bookings/${encodeURIComponent(booking.id)}`);
      state.currentBooking = refreshed.booking;
      renderBookingDetail({ text: 'Signing link ready. Prior unsigned drafts were automatically voided.', type: 'success' });
    } catch (error) {
      showMessage(message, error.message, 'error');
      if (createBtn && !['cancelled', 'expired'].includes(state.currentBooking?.status)) {
        createBtn.disabled = false;
      }
    }
  };

  const loadUsers = async () => {
    if (state.user?.role !== 'owner') return;
    const data = await api('/api/admin/users');
    state.users = data.users || [];
    $('#users-list').innerHTML = state.users.map((user) => `<div class="upcoming-row"><div><strong>${escapeHtml(user.display_name)}</strong><p>${escapeHtml(user.email)} · ${escapeHtml(user.role)} · ${user.is_active ? 'active' : 'disabled'}</p></div></div>`).join('') || '<p>No Access users have opened the dashboard yet.</p>';
  };

  window.addEventListener('regal:open-booking', (event) => {
    if (event.detail?.id) openBooking(event.detail.id);
  });

  window.addEventListener('regal:inquiries-updated', (event) => {
    state.unreadInquiries = Number(event.detail?.newCount || 0);
    if (state.user) renderOverview();
  });

  // Converting from Website Inquiries preserves the customer's RR reference.
  // Prefill only recognized items; the owner checks quantities, dates,
  // inventory, pricing and missing phone details before saving.
  const parsePreferredTime = (details, term) => {
    const text = String(details || '');
    const lines = text.split('\n');
    const match = lines.find(line => line.startsWith('Preferred '+term+' time: '));
    if (!match) return '';
    const parsed = match.match(/:\s*(\d{1,2}):(\d{2})\s+(AM|PM)$/i);
    if (!parsed) return '';
    const hour = Number(parsed[1]) % 12 + (/PM/i.test(parsed[3]) ? 12 : 0);
    return String(hour).padStart(2,'0')+':'+parsed[2];
  };
  window.addEventListener('regal:convert-inquiry', (event) => {
    const lead = event.detail;
    if (!lead || typeof lead.id !== 'string' || lead.booking_id) return;
    bookingForm.reset();
    state.availability.clear();
    renderProductPicker(true);
    const fields = bookingForm.elements;
    fields.websiteInquiryId.value = lead.id;
    fields.customerName.value = lead.name || '';
    fields.customerEmail.value = lead.email || '';
    fields.customerPhone.value = lead.phone || '';
    fields.eventCity.value = lead.event_city || '';
    fields.eventDate.value = lead.event_date || '';
    const notes = String(lead.details || '');
    const endDate = notes.match(/Rental end \([^)]*\): (\d{4}-\d{2}-\d{2})/);
    fields.eventEndDate.value = endDate?.[1] || lead.event_date || '';
    fields.serviceType.value = notes.includes('Rental start (customer pickup)')
      ? 'pickup' : 'delivery';
    fields.eventStart.value = parsePreferredTime(notes, fields.serviceType.value === 'delivery' ? 'delivery':'customer pickup') || '14:00';
    fields.eventEnd.value = parsePreferredTime(notes, fields.serviceType.value === 'delivery' ? 'collection':'return') || '20:00';
    const address = notes.match(/Delivery address \/ venue: (.*)/);
    fields.eventAddress.value = address?.[1] || '';
    const wanted = Array.isArray(lead.items) ? lead.items.filter(item => typeof item === 'string' && item.trim()) : [];
    const unmatched = [];
    const itemsDisplay = [];
    const normalized = str => String(str).trim().toLowerCase().replace(/[^a-z0-9]+/g,' ');
    for (const item of wanted) {
      const match = String(item).match(/^(\d+)\s*[×x]\s*(.+)$/i);
      const name = (match ? match[2] : String(item)).trim();
      const quantity = match ? Number(match[1]) : 1;
      // Only exact normalized inventory names are auto-filled. Don't silently
      // substitute a different item just because it is in the same category.
      const product = state.products.find(p => Number(p.active) === 1 && normalized(p.name) === normalized(name));
      const input = product && Array.from(document.querySelectorAll('#booking-product-picker .product-option')).find(el => el.dataset.productId === product.id)?.querySelector('input[type="number"]');
      const ready = Boolean(input && Number.isInteger(quantity) && quantity >= 1 && quantity <= Number(input.max));
      if (ready) input.value = String(quantity);
      else unmatched.push(String(item));
      itemsDisplay.push('<li><strong>'+escapeHtml(item)+'</strong><small>'
        +(ready ? 'Quantity filled below — verify availability' : 'Needs manual selection or quantity adjustment')
        +'</small></li>');
    }
    const equipment = $('#booking-inquiry-equipment');
    const equipmentList = $('#booking-inquiry-equipment-list');
    equipment.hidden = false;
    if (wanted.length) {
      equipmentList.innerHTML = '<ul>'+itemsDisplay.join('')+'</ul>';
    } else {
      equipmentList.innerHTML = '<p class="booking-inquiry-equipment__empty">No equipment was selected on this website quote request. Select the items and quantities in Rental Items below before creating the booking.</p>'
        +(lead.package_name ? '<p>Package mentioned: <strong>'+escapeHtml(lead.package_name)+'</strong>. Confirm the included items.</p>' : '');
    }
    fields.notes.value = ('Original website inquiry: '+lead.reference+'\n'
      +'CUSTOMER REQUESTED EQUIPMENT\n'
      +(wanted.length ? wanted.join('\n') : 'No equipment selected in website inquiry')
      +'\n\n'+notes).slice(0,4000);
    const message = $('#booking-source');
    message.hidden = false;
    message.textContent = 'Creating booking from '+lead.reference+'. This exact reference will be retained on agreements and payment records. '
      + 'Review the rental dates, equipment, quantities and prices before creating the booking.'
      + (!wanted.length ? ' This customer did not select any equipment in their request.' : '')
      + (unmatched.length ? ' Manually select or adjust: '+unmatched.join(', ')+'.' : '')
      + (!fields.customerPhone.value ? ' A customer phone number is required before saving.' : '');
    showMessage(bookingMessage, '');
    openPanel('new-booking');
  });

  const showDashboard = async (user) => {
    state.user = user;
    loginView.hidden = true;
    dashboardView.hidden = false;
    $('#current-user').textContent = user.displayName || user.email;
    if (user.role === 'owner') $('#users-nav').hidden = false;
    await Promise.all([loadProducts(), loadBookings(), loadUsers()]);
  };

  const checkSession = async () => {
    try {
      const data = await api('/api/auth/me', { headers: {} });
      await showDashboard(data.user);
    } catch (error) {
      loginView.hidden = false;
      dashboardView.hidden = true;
      showMessage(loginMessage, error.message, 'error');
    }
  };

  $('#logout-button').addEventListener('click', () => { location.href = '/cdn-cgi/access/logout'; });
  const startFreshBooking = () => {
    bookingForm.reset();
    state.availability.clear();
    renderProductPicker(true);
    $('#booking-source').hidden = true;
    $('#booking-inquiry-equipment').hidden = true;
    $('#booking-inquiry-equipment-list').textContent = '';
    $('#booking-availability-message').textContent = 'Choose the rental dates and times to check availability.';
    showMessage(bookingMessage, '');
  };
  $$('.nav-button').forEach((button) => button.addEventListener('click', () => {
    if (button.dataset.panel === 'new-booking') startFreshBooking();
    openPanel(button.dataset.panel);
  }));
  $$('[data-open-panel]').forEach((button) => button.addEventListener('click', () => {
    if (button.dataset.openPanel === 'new-booking') startFreshBooking();
    openPanel(button.dataset.openPanel);
  }));
  $('#refresh-bookings').addEventListener('click', loadBookings);
  $('#check-booking-availability').addEventListener('click', checkAvailability);
  $('#new-product-button').addEventListener('click', () => showProductForm(false));
  $('#cancel-product-button').addEventListener('click', () => { productForm.hidden = true; resetProductForm(); });
  productForm.addEventListener('submit', saveCatalogProduct);
  bookingForm.addEventListener('submit', createBooking);
  bookingForm.elements.eventDate.addEventListener('change', () => {
    if (!bookingForm.elements.eventEndDate.value) {
      bookingForm.elements.eventEndDate.value = bookingForm.elements.eventDate.value;
    }
  });
  const todayPacific = epochToPacificInputs(Math.floor(Date.now() / 1000)).date;
  bookingForm.elements.eventDate.min = todayPacific || new Date().toISOString().slice(0, 10);
  checkSession();
})();
