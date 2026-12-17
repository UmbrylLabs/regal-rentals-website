import { protectMutation, requireAdmin } from '../../../../../_lib/auth.js';
import { json, randomId, safeErrorResponse } from '../../../../../_lib/http.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function formatDateTime(epoch) {
  if (!epoch) return 'Not recorded';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles',
    dateStyle: 'long',
    timeStyle: 'short'
  }).format(new Date(Number(epoch) * 1000));
}

function paymentSecurityLabel(consentText) {
  const match = String(consentText || '').match(/\[PAYMENT_SECURITY:(credit_card|debit_card|cash|card_on_file|security_deposit):(\d+)\]/);
  if (!match) return '';
  const amount = (Number(match[2]) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
  if (match[1] === 'credit_card' || match[1] === 'card_on_file') return 'Credit Card — no refundable deposit; card securely stored on file';
  if (match[1] === 'debit_card') return `Debit Card — Refundable Security Deposit ${amount}`;
  if (match[1] === 'cash') return `Cash — Refundable Security Deposit ${amount}`;
  return `Refundable Security Deposit — ${amount}`;
}

export async function onRequestGet(context) {
  try {
    await requireAdmin(context.env, context.request);
    const version = Number(context.params.version);
    if (!Number.isInteger(version) || version < 1) {
      return new Response('Agreement not found.', { status: 404 });
    }

    const row = await context.env.DB.prepare(
      `SELECT
         sr.agreement_version, sr.agreement_html, sr.agreement_sha256,
         sr.signer_name, sr.signer_email, sr.expires_at, sr.viewed_at,
         sr.signed_at, sr.voided_at,
         b.booking_number,
         s.typed_name, s.signature_svg, s.consent_text, s.evidence_sha256,
         s.signed_at AS signature_signed_at
       FROM signing_requests sr
       JOIN bookings b ON b.id = sr.booking_id
       LEFT JOIN signatures s ON s.signing_token_hash = sr.token_hash
       WHERE sr.booking_id = ?1 AND sr.agreement_version = ?2`
    ).bind(context.params.id, version).first();

    if (!row) return new Response('Agreement not found.', { status: 404 });

    const signed = Boolean(row.signed_at && row.signature_svg);
    const statusText = row.voided_at
      ? `Voided ${formatDateTime(row.voided_at)}`
      : signed
        ? `Signed ${formatDateTime(row.signature_signed_at || row.signed_at)}`
        : `Awaiting signature · expires ${formatDateTime(row.expires_at)}`;
    const security = paymentSecurityLabel(row.consent_text);

    const signatureSection = signed ? `
      <section class="signature-proof">
        <h2>Electronic Signature</h2>
        <div class="stored-signature">${row.signature_svg}</div>
        <p><strong>Signed by:</strong> ${escapeHtml(row.typed_name)}</p>
        <p><strong>Signed:</strong> ${escapeHtml(formatDateTime(row.signature_signed_at || row.signed_at))}</p>
        ${security ? `<p><strong>Payment method and security:</strong> ${escapeHtml(security)}</p>` : ''}
        <p><strong>Evidence reference:</strong> <code>${escapeHtml(row.evidence_sha256)}</code></p>
      </section>` : `
      <section class="pending-notice">
        <strong>This agreement has not been signed yet.</strong>
        <p>The document below is the exact version sent to ${escapeHtml(row.signer_name)}.</p>
      </section>`;

    const badgeClass = row.voided_at ? 'status-pill--voided' : signed ? 'status-pill--signed' : 'status-pill--pending';
    const badgeLabel = row.voided_at ? 'Voided' : signed ? 'Signed & Verified' : 'Awaiting Signature';

    const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="color-scheme" content="light" />
  <meta name="darkreader-lock" />
  <title>${escapeHtml(row.booking_number)} Agreement v${version}</title>
  <meta name="robots" content="noindex, nofollow" />
  <script src="/admin/agreement-print.js" defer></script>
  <style>
    :root{color-scheme:only light;--purple:#26063f;--gold:#c9982e;--cream:#fffaf0;--line:#e8dac0;--ink:#24192c;--muted:#6f6377;--ok:#1f7a49;--danger:#a32727}
    *{box-sizing:border-box}[hidden]{display:none!important}
    body{margin:0;background:#f6f0e5;color:var(--ink);font-family:Inter,system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;line-height:1.6}
    .toolbar{position:sticky;top:0;z-index:5;display:flex;align-items:center;justify-content:space-between;gap:16px;padding:14px 24px;background:rgba(255,250,240,.97);border-bottom:1px solid var(--line);backdrop-filter:blur(10px)}
    .toolbar__meta{display:grid;gap:3px}
    .toolbar__top{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    .toolbar strong{color:var(--purple);font-size:15px}
    .toolbar span.toolbar__sub{display:block;color:var(--muted);font-size:13px}
    .status-pill{display:inline-flex;align-items:center;padding:3px 10px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.05em;text-transform:uppercase}
    .status-pill--signed{background:#e6f6ec;color:var(--ok);border:1px solid #b8e2c8}
    .status-pill--pending{background:#fff5df;color:#7a5612;border:1px solid #ebd094}
    .status-pill--voided{background:#fae5e5;color:var(--danger);border:1px solid #eabcbc}
    .toolbar button{border:0;border-radius:10px;padding:11px 18px;background:var(--purple);color:#fff;font:inherit;font-size:13.5px;font-weight:800;cursor:pointer;box-shadow:0 4px 12px rgba(38,6,63,.16)}
    .toolbar button:hover{background:#3a125c}
    .page{width:min(900px,calc(100% - 28px));margin:28px auto 56px;padding:44px;background:#fff;border:1px solid var(--line);border-radius:20px;box-shadow:0 18px 50px rgba(38,6,63,.1)}
    .agreement h1,.agreement h2,.signature-proof h2{color:var(--purple);font-family:Georgia,"Times New Roman",serif}
    .agreement h1{font-size:clamp(26px,3.4vw,34px);line-height:1.2;margin:8px 0}
    .agreement h2,.signature-proof h2{margin-top:28px;font-size:20px}
    .agreement h3{color:var(--purple);font-size:16px}
    .agreement p,.agreement li{max-width:78ch}
    .agreement ul{padding-left:22px}
    .agreement-title{text-align:center;border-bottom:2px solid var(--line);padding-bottom:20px}
    .agreement-brand{margin:0;font-weight:900;letter-spacing:.1em;color:var(--gold);font-size:12.5px;text-transform:uppercase}
    .agreement-title p:last-child{margin:6px 0 0;color:var(--muted);font-size:13.5px}
    .agreement-warning,.legal-callout{padding:16px 18px;border:2px solid var(--gold);background:var(--cream);border-radius:12px}
    .agreement-warning{margin:22px 0}
    .agreement-section{padding-top:2px}
    .agreement-section.legal-callout{margin:22px 0}
    .agreement-section.legal-callout h2{margin-top:0}
    .booking-summary,.agreement-addendum,.agreement-schedule,.agreement-acknowledgments{margin:24px 0;padding:22px;border:1px solid var(--line);border-radius:14px;background:#fffdf8}
    .booking-summary h2,.agreement-addendum h2,.agreement-schedule h2,.agreement-acknowledgments h2{margin-top:0}
    .booking-facts{display:grid;grid-template-columns:1fr 1fr;gap:10px 18px;margin:14px 0 20px}
    .booking-facts div{padding:10px 12px;border-bottom:1px solid var(--line);background:#fff;border-radius:8px}
    .booking-facts dt{font-size:11.5px;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);font-weight:800}
    .booking-facts dd{margin:4px 0 0;font-weight:600;color:var(--ink)}
    .booking-items{list-style:none;padding:0!important;margin:10px 0 0}
    .booking-items li{display:flex;justify-content:space-between;align-items:baseline;gap:16px;padding:10px 0;border-bottom:1px solid var(--line);max-width:none}
    .booking-items li:last-child{border-bottom:0}
    .booking-items span{color:var(--muted);font-weight:700;font-size:14px;white-space:nowrap}
    .payment-security-terms{margin:24px 0;padding:20px;border:2px solid var(--gold);border-radius:14px;background:var(--cream)}
    .payment-security-terms h2{margin-top:0!important}
    .payment-security-terms-grid{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin:14px 0}
    .payment-security-terms-grid>div{padding:14px;border:1px solid var(--line);border-radius:12px;background:#fff}
    .payment-security-terms-grid h3{margin:0 0 8px}
    .payment-security-terms-grid p{margin:0;font-size:14px}
    .included-modules{display:flex;flex-wrap:wrap;gap:8px;margin:20px 0;padding:14px 16px;background:var(--cream);border:1px solid var(--line);border-radius:12px}
    .included-modules strong{width:100%;color:var(--purple);font-size:13px}
    .included-modules span{padding:5px 11px;border-radius:999px;background:#fff;border:1px solid var(--line);font-size:12.5px;font-weight:700;color:var(--purple)}
    .addendum-label{margin:0 0 4px;text-transform:uppercase;letter-spacing:.12em;color:var(--gold);font-size:11.5px;font-weight:900}
    .agreement-addendum{border-left:5px solid var(--gold)}
    .charge-list{display:grid;grid-template-columns:1fr 1fr;gap:12px}
    .charge-list div{padding:13px 14px;border:1px solid var(--line);border-radius:10px;background:#fff}
    .charge-list h3{margin:0 0 6px;color:var(--purple);font-size:15px}
    .charge-list p{margin:0;font-size:13.5px;color:#3d3247}
    .agreement-note{margin-top:14px;padding:14px;border-left:4px solid var(--gold);background:#fff;border-radius:10px}
    .agreement-footer{display:flex;justify-content:space-between;gap:16px;margin-top:32px;padding-top:18px;border-top:2px solid var(--line);font-size:12px;color:var(--muted)}
    .signature-proof,.pending-notice{margin-top:32px;padding:24px;background:var(--cream);border:2px solid var(--line);border-radius:16px}
    .signature-proof{border-color:#b8dec7;background:#f7fcf9}
    .signature-proof h2{margin-top:0}
    .stored-signature{max-width:600px;margin:10px 0 14px;padding:12px 16px;background:#fff;border:1px solid var(--line);border-radius:12px}
    .stored-signature svg{display:block;width:100%;height:auto}
    .signature-proof code{overflow-wrap:anywhere;font-size:12.5px;padding:2px 6px;background:#fff;border:1px solid var(--line);border-radius:6px}
    .document-hash{margin-top:24px;padding-top:14px;border-top:1px dashed var(--line);color:var(--muted);font-size:12px;overflow-wrap:anywhere}
    @media(max-width:680px){.toolbar{align-items:flex-start;flex-direction:column;padding:14px 16px}.toolbar button{width:100%}.page{padding:22px 18px;margin:16px auto 40px}.booking-facts,.payment-security-terms-grid,.charge-list{grid-template-columns:1fr}.booking-items li,.agreement-footer{display:block}.booking-items span{display:block;margin-top:3px}}
    @media print{body{background:#fff;font-size:11pt}.toolbar{display:none!important}.page{width:100%;margin:0;padding:0;border:0;box-shadow:none}.booking-summary,.payment-security-terms,.agreement-addendum,.agreement-schedule,.agreement-acknowledgments,.legal-callout,.signature-proof{break-inside:avoid}}
  </style>
</head>
<body>
  <header class="toolbar">
    <div class="toolbar__meta">
      <div class="toolbar__top"><strong>${escapeHtml(row.booking_number)} · Agreement version ${version}</strong><span class="status-pill ${badgeClass}">${badgeLabel}</span></div>
      <span class="toolbar__sub">${escapeHtml(statusText)}</span>
    </div>
    <button type="button" id="print-agreement-btn">Print / Save PDF</button>
  </header>
  <main class="page">
    ${row.agreement_html}
    ${signatureSection}
    <p class="document-hash"><strong>Agreement SHA-256 verification:</strong> ${escapeHtml(row.agreement_sha256)}</p>
  </main>
</body>
</html>`;

    return new Response(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
      }
    });
  } catch (error) {
    return safeErrorResponse(error);
  }
}

export async function onRequestDelete(context) {
  try {
    protectMutation(context.request);
    const user = await requireAdmin(context.env, context.request);
    const version = Number(context.params.version);
    if (!Number.isInteger(version) || version < 1) {
      return json({ ok: false, error: { code: 'NOT_FOUND', message: 'Agreement not found.' } }, 404);
    }

    const now = Math.floor(Date.now() / 1000);
    const result = await context.env.DB.prepare(
      `UPDATE signing_requests
       SET voided_at = ?1
       WHERE booking_id = ?2
         AND agreement_version = ?3
         AND signed_at IS NULL
         AND voided_at IS NULL`
    ).bind(now, context.params.id, version).run();

    if (!Number(result?.meta?.changes || 0)) {
      return json({
        ok: false,
        error: {
          code: 'AGREEMENT_NOT_VOIDABLE',
          message: 'Only unsigned, active agreement links can be voided.'
        }
      }, 409);
    }

    await context.env.DB.prepare(
      `INSERT INTO audit_log (
         id, actor_user_id, action, entity_type, entity_id, metadata_json, created_at
       ) VALUES (?1, ?2, 'agreement.void', 'booking', ?3, ?4, ?5)`
    ).bind(
      randomId(),
      user.id,
      context.params.id,
      JSON.stringify({ agreementVersion: version }),
      now
    ).run();

    return json({ ok: true, voidedAt: now, version });
  } catch (error) {
    return safeErrorResponse(error);
  }
}
