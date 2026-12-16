import { createBooking } from '../../../_lib/booking.js';
import { protectMutation, requireAdmin } from '../../../_lib/auth.js';
import { json, readJson, safeErrorResponse } from '../../../_lib/http.js';

const HOLD_SECONDS = 24 * 60 * 60;

export async function onRequestGet(context) {
  try {
    await requireAdmin(context.env, context.request);

    // Availability already ignores elapsed holds. Keep the admin status in sync when the dashboard loads.
    await context.env.DB.prepare(
      `UPDATE bookings
       SET status = 'expired', updated_at = unixepoch()
       WHERE status = 'hold'
         AND hold_expires_at IS NOT NULL
         AND hold_expires_at <= unixepoch()`
    ).run();

    const url = new URL(context.request.url);
    const status = String(url.searchParams.get('status') || '').trim();
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || 100)));
    const params = [];
    let where = '';
    if (status) {
      where = 'WHERE b.status = ?1';
      params.push(status);
    }

    const result = await context.env.DB.prepare(
      `SELECT
         b.id, b.booking_number, b.status, b.event_start_at, b.event_end_at,
         b.block_start_at, b.block_end_at, b.hold_expires_at, b.service_type,
         b.event_city, b.subtotal_cents, b.created_at, b.updated_at,
         c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
         COALESCE(SUM(bi.quantity), 0) AS total_units
       FROM bookings b
       JOIN customers c ON c.id = b.customer_id
       LEFT JOIN booking_items bi ON bi.booking_id = b.id
       ${where}
       GROUP BY b.id
       ORDER BY
         CASE WHEN b.status IN ('completed', 'cancelled', 'expired') THEN 1 ELSE 0 END ASC,
         CASE WHEN b.status IN ('completed', 'cancelled', 'expired') THEN -b.event_start_at ELSE b.event_start_at END ASC
       LIMIT ${limit}`
    ).bind(...params).all();

    return json({ ok: true, bookings: result.results || [] });
  } catch (error) {
    return safeErrorResponse(error);
  }
}

export async function onRequestPost(context) {
  try {
    protectMutation(context.request);
    const user = await requireAdmin(context.env, context.request);
    const body = await readJson(context.request);
    if (String(body.status || '').toLowerCase() === 'hold') {
      body.holdExpiresAt = Math.floor(Date.now() / 1000) + HOLD_SECONDS;
    }
    const result = await createBooking(context.env, context.request, body, user.id);
    return json({ ok: true, duplicate: result.duplicate, booking: result.booking }, 201);
  } catch (error) {
    const code = String(error?.message || '');
    if (code === 'INQUIRY_ALREADY_BOOKED') {
      return json({ok:false,error:{code,message:'This website inquiry already has a booking. Open that booking instead of creating another.'}},409);
    }
    if (code === 'WEBSITE_INQUIRY_NOT_FOUND' || code === 'INVALID_WEBSITE_INQUIRY') {
      return json({ok:false,error:{code,message:'That website inquiry could not be found. Refresh inquiries and try again.'}},404);
    }
    if (code === 'INQUIRY_CONVERSION_REQUIRES_ADMIN') {
      return json({ok:false,error:{code,message:'Only an authenticated admin can convert website inquiries.'}},403);
    }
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
