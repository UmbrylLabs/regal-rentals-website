import {
  bookingDetail,
  isBlockingStatus,
  loadProducts,
  normalizeCustomer,
  normalizeItems,
  normalizeStatus,
  validateExistingBookingWindow
} from '../../../_lib/booking.js';
import { protectMutation, requireAdmin } from '../../../_lib/auth.js';
import { cleanText, json, randomId, readJson, safeErrorResponse } from '../../../_lib/http.js';

const HOLD_SECONDS = 24 * 60 * 60;

export async function onRequestGet(context) {
  try {
    await requireAdmin(context.env, context.request);
    const booking = await bookingDetail(context.env.DB, context.params.id);
    if (!booking) {
      return json({ ok: false, error: { code: 'NOT_FOUND', message: 'Booking not found.' } }, 404);
    }
    return json({ ok: true, booking });
  } catch (error) {
    return safeErrorResponse(error);
  }
}

export async function onRequestPatch(context) {
  try {
    protectMutation(context.request);
    const user = await requireAdmin(context.env, context.request);
    const existing = await bookingDetail(context.env.DB, context.params.id);
    if (!existing) {
      return json({ ok: false, error: { code: 'NOT_FOUND', message: 'Booking not found.' } }, 404);
    }

    const body = await readJson(context.request);
    const now = Math.floor(Date.now() / 1000);
    const status = normalizeStatus(body.status ?? existing.status);
    const requestedHoldExpiry = Number(body.holdExpiresAt || existing.hold_expires_at || 0);
    const holdExpiresAt = status === 'hold'
      ? Math.max(requestedHoldExpiry, now + HOLD_SECONDS)
      : null;

    const existingBlocksInventory = isBlockingStatus(
      existing.status,
      existing.hold_expires_at,
      now
    );
    const nextBlocksInventory = isBlockingStatus(
      status,
      holdExpiresAt,
      now
    );

    const datesEdited = body.eventStartAt !== undefined || body.eventEndAt !== undefined;
    const buffersEdited = body.bufferBeforeMinutes !== undefined || body.bufferAfterMinutes !== undefined;
    const { start: eventStart, end: eventEnd } = validateExistingBookingWindow(
      body.eventStartAt ?? existing.event_start_at,
      body.eventEndAt ?? existing.event_end_at,
      {
        windowEdited: datesEdited,
        activating: nextBlocksInventory && !existingBlocksInventory
      }
    );

    let blockStart = Number(existing.block_start_at);
    let blockEnd = Number(existing.block_end_at);
    if (datesEdited || buffersEdited) {
      const beforeMinutes = Math.min(1440, Math.max(
        0,
        Number(body.bufferBeforeMinutes ?? Math.round((existing.event_start_at - existing.block_start_at) / 60))
      ));
      const afterMinutes = Math.min(1440, Math.max(
        0,
        Number(body.bufferAfterMinutes ?? Math.round((existing.block_end_at - existing.event_end_at) / 60))
      ));
      if (!Number.isFinite(beforeMinutes) || !Number.isFinite(afterMinutes)) {
        return json({ ok: false, error: { code: 'INVALID_BUFFER', message: 'Enter a valid inventory buffer.' } }, 400);
      }
      blockStart = eventStart - Math.round(beforeMinutes * 60);
      blockEnd = eventEnd + Math.round(afterMinutes * 60);
    }

    const hasItemsPayload = body.items !== undefined;
    const items = hasItemsPayload ? normalizeItems(body.items) : existing.items.map((item) => ({
      productId: item.product_id,
      quantity: Number(item.quantity)
    }));
    const normalizedExistingItems = existing.items
      .map((item) => ({ productId: item.product_id, quantity: Number(item.quantity) }))
      .sort((left, right) => left.productId.localeCompare(right.productId));
    const normalizedRequestedItems = [...items]
      .sort((left, right) => left.productId.localeCompare(right.productId));
    const itemsChanged = hasItemsPayload
      && JSON.stringify(normalizedExistingItems) !== JSON.stringify(normalizedRequestedItems);
    const windowChanged = eventStart !== Number(existing.event_start_at)
      || eventEnd !== Number(existing.event_end_at)
      || blockStart !== Number(existing.block_start_at)
      || blockEnd !== Number(existing.block_end_at);

    if (existingBlocksInventory && (itemsChanged || windowChanged)) {
      return json({
        ok: false,
        error: {
          code: 'RELEASE_BEFORE_EDIT',
          message: 'Set status to Quote or Cancelled first before changing rental dates or item quantities on an active reservation, then save and reactivate.'
        }
      }, 409);
    }

    let productMap = null;
    let subtotal = Number(existing.subtotal_cents || 0);
    if (itemsChanged) {
      productMap = await loadProducts(context.env.DB, items);
      subtotal = 0;
      for (const item of items) {
        const price = productMap.get(item.productId).price_cents;
        if (price != null) subtotal += Number(price) * item.quantity;
      }
    }

    const serviceType = body.serviceType ?? existing.service_type;
    if (!['delivery', 'pickup'].includes(serviceType)) {
      return json({ ok: false, error: { code: 'INVALID_SERVICE_TYPE', message: 'Choose delivery or pickup.' } }, 400);
    }
    const eventCity = cleanText(body.eventCity ?? existing.event_city, 150);
    if (!eventCity) {
      return json({ ok: false, error: { code: 'INVALID_EVENT_CITY', message: 'Enter the event city.' } }, 400);
    }

    const customerUpdate = body.customer
      ? normalizeCustomer({
          name: body.customer.name ?? existing.customer_name,
          email: body.customer.email ?? existing.customer_email,
          phone: body.customer.phone ?? existing.customer_phone
        })
      : null;

    const updateStatement = context.env.DB.prepare(
      `UPDATE bookings SET
         status = ?1,
         event_start_at = ?2,
         event_end_at = ?3,
         block_start_at = ?4,
         block_end_at = ?5,
         hold_expires_at = ?6,
         service_type = ?7,
         event_city = ?8,
         event_address = ?9,
         notes = ?10,
         subtotal_cents = ?11,
         updated_by = ?12,
         updated_at = ?13
       WHERE id = ?14`
    ).bind(
      status,
      eventStart,
      eventEnd,
      blockStart,
      blockEnd,
      holdExpiresAt,
      serviceType,
      eventCity,
      cleanText(body.eventAddress ?? existing.event_address, 500) || null,
      cleanText(body.notes ?? existing.notes, 4000) || null,
      subtotal,
      user.id,
      now,
      existing.id
    );

    const statements = [];

    if (customerUpdate) {
      statements.push(
        context.env.DB.prepare(
          `UPDATE customers
           SET name = ?1, email = ?2, phone = ?3, city = ?4, updated_at = ?5
           WHERE id = ?6`
        ).bind(
          customerUpdate.name,
          customerUpdate.email,
          customerUpdate.phone,
          eventCity,
          now,
          existing.customer_id
        )
      );
    }

    if (itemsChanged && productMap) {
      statements.push(
        context.env.DB.prepare('DELETE FROM booking_items WHERE booking_id = ?1').bind(existing.id)
      );
      for (const item of items) {
        const product = productMap.get(item.productId);
        statements.push(
          context.env.DB.prepare(
            `INSERT INTO booking_items (
              booking_id, product_id, quantity, unit_price_cents
            ) VALUES (?1, ?2, ?3, ?4)`
          ).bind(existing.id, item.productId, item.quantity, product.price_cents)
        );
      }
    }

    statements.push(updateStatement);

    if (status !== existing.status) {
      statements.push(
        context.env.DB.prepare(
          `INSERT INTO booking_status_history (
            id, booking_id, old_status, new_status, changed_by, note, created_at
          ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`
        ).bind(
          randomId(),
          existing.id,
          existing.status,
          status,
          user.id,
          cleanText(body.statusNote, 300) || `Status updated from ${existing.status} to ${status}`,
          now
        )
      );

      if (['cancelled', 'expired'].includes(status)) {
        statements.push(
          context.env.DB.prepare(
            `UPDATE signing_requests
             SET voided_at = ?1
             WHERE booking_id = ?2
               AND signed_at IS NULL
               AND voided_at IS NULL`
          ).bind(now, existing.id)
        );
      }
    }

    statements.push(
      context.env.DB.prepare(
        `INSERT INTO audit_log (
          id, actor_user_id, action, entity_type, entity_id, metadata_json, created_at
        ) VALUES (?1, ?2, 'booking.update', 'booking', ?3, ?4, ?5)`
      ).bind(
        randomId(),
        user.id,
        existing.id,
        JSON.stringify({
          oldStatus: existing.status,
          status,
          eventStart,
          eventEnd,
          blockStart,
          blockEnd,
          holdExpiresAt,
          itemsChanged,
          customerUpdated: Boolean(customerUpdate),
          items
        }),
        now
      )
    );

    await context.env.DB.batch(statements);

    // Best-effort close any open online payment links when cancelling or expiring a booking.
    if (status !== existing.status && ['cancelled', 'expired'].includes(status)) {
      try {
        await context.env.DB.prepare(
          `UPDATE payment_requests
           SET status = 'cancelled', updated_at = ?1
           WHERE booking_id = ?2 AND status IN ('open', 'failed')`
        ).bind(now, existing.id).run();
      } catch {
        // Ignore if payment_requests migration is not yet present.
      }
    }

    const booking = await bookingDetail(context.env.DB, existing.id);
    return json({ ok: true, booking });
  } catch (error) {
    const code = String(error?.message || '');
    if (code.includes('INVENTORY_CONFLICT')) {
      return json({
        ok: false,
        error: {
          code: 'INVENTORY_CONFLICT',
          message: 'That inventory is no longer available for the selected date and time.'
        }
      }, 409);
    }
    return safeErrorResponse(error);
  }
}

export async function onRequestDelete(context) {
  try {
    protectMutation(context.request);
    const user = await requireAdmin(context.env, context.request);
    if (user.role !== 'owner') {
      return json({
        ok: false,
        error: { code: 'FORBIDDEN', message: 'Only an owner can permanently delete a test booking.' }
      }, 403);
    }

    const booking = await bookingDetail(context.env.DB, context.params.id);
    if (!booking) {
      return json({ ok: false, error: { code: 'NOT_FOUND', message: 'Booking not found.' } }, 404);
    }
    if (!['cancelled', 'expired'].includes(booking.status)) {
      return json({
        ok: false,
        error: {
          code: 'CANCEL_BEFORE_DELETE',
          message: 'Only cancelled or expired test bookings can be deleted.'
        }
      }, 409);
    }

    const protection = await context.env.DB.prepare(
      `SELECT
         (SELECT COUNT(*)
          FROM signatures s
          JOIN signing_requests sr ON sr.token_hash = s.signing_token_hash
          WHERE sr.booking_id = ?1) AS signed_count,
         (SELECT COUNT(*)
          FROM booking_status_history
          WHERE booking_id = ?1
            AND new_status IN ('paid', 'ready', 'out', 'returned', 'completed')) AS protected_status_count,
         (SELECT COUNT(*)
          FROM bookings
          WHERE customer_id = ?2 AND id <> ?1) AS other_booking_count`
    ).bind(booking.id, booking.customer_id).first();

    let paidCount = 0;
    try {
      const paymentsRow = await context.env.DB.prepare(
        `SELECT COUNT(*) AS count
         FROM booking_payments
         WHERE booking_id = ?1 AND status IN ('completed', 'partially_refunded', 'refunded')`
      ).bind(booking.id).first();
      paidCount = Number(paymentsRow?.count || 0);
    } catch {
      // Ignore if booking_payments table is not present.
    }

    if (
      Number(protection?.signed_count || 0) > 0
      || Number(protection?.protected_status_count || 0) > 0
      || paidCount > 0
    ) {
      return json({
        ok: false,
        error: {
          code: 'BOOKING_RECORD_PROTECTED',
          message: 'This booking has a signed agreement, recorded payment, or fulfilled rental history and must be retained as a business record.'
        }
      }, 409);
    }

    const deleteCustomer = Number(protection?.other_booking_count || 0) === 0;
    const now = Math.floor(Date.now() / 1000);
    const statements = [
      context.env.DB.prepare(
        `DELETE FROM signatures
         WHERE signing_token_hash IN (
           SELECT token_hash FROM signing_requests WHERE booking_id = ?1
         )`
      ).bind(booking.id),
      context.env.DB.prepare('DELETE FROM signing_requests WHERE booking_id = ?1').bind(booking.id),
      context.env.DB.prepare('DELETE FROM bookings WHERE id = ?1').bind(booking.id)
    ];

    if (deleteCustomer) {
      statements.push(
        context.env.DB.prepare('DELETE FROM customers WHERE id = ?1').bind(booking.customer_id)
      );
    }

    statements.push(
      context.env.DB.prepare(
        `INSERT INTO audit_log (
          id, actor_user_id, action, entity_type, entity_id, metadata_json, created_at
        ) VALUES (?1, ?2, 'booking.delete_test', 'booking', ?3, ?4, ?5)`
      ).bind(
        randomId(),
        user.id,
        booking.id,
        JSON.stringify({
          bookingNumber: booking.booking_number,
          status: booking.status,
          customerDeleted: deleteCustomer
        }),
        now
      )
    );

    await context.env.DB.batch(statements);
    return json({
      ok: true,
      deleted: { id: booking.id, bookingNumber: booking.booking_number },
      customerDeleted: deleteCustomer
    });
  } catch (error) {
    return safeErrorResponse(error);
  }
}
