import { cleanText, normalizeEmail, sha256 } from './http.js';

const AGREEMENT_VERSION = '2.3';
const EFFECTIVE_DATE = 'July 26, 2026';

const esc = (value) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;');
const money = (cents) => cents == null ? 'To be confirmed' : (Number(cents) / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' });
const dateTime = (epoch) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Los_Angeles', dateStyle: 'long', timeStyle: 'short' }).format(new Date(Number(epoch) * 1000));
const p = (text) => `<p>${text}</p>`;
const ul = (items) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
const section = (title, body, className = '') => `<section class="${className ? `agreement-section ${className}` : 'agreement-section'}"><h2>${title}</h2>${body}</section>`;
const addendum = (id, title, body) => `<section class="agreement-addendum" data-agreement-module="${id}"><p class="addendum-label">Booking-specific equipment terms</p><h2>${esc(title)}</h2>${body}</section>`;

function joinNatural(parts) {
  const clean = parts.filter(Boolean);
  if (clean.length <= 1) return clean[0] || '';
  if (clean.length === 2) return `${clean[0]} & ${clean[1]}`;
  return `${clean.slice(0, -1).join(', ')} & ${clean[clean.length - 1]}`;
}

function formatItemSummaryList(items = []) {
  const labels = (items || [])
    .map((item) => {
      const name = String(item?.name || '').trim();
      if (!name) return '';
      const qty = Number(item?.quantity);
      return Number.isFinite(qty) && qty > 0 ? `${qty} × ${name}` : name;
    })
    .filter(Boolean);
  if (!labels.length) return 'the rented equipment listed in the Booking Summary';
  if (labels.length === 1) return labels[0];
  if (labels.length === 2) return `${labels[0]} and ${labels[1]}`;
  return `${labels.slice(0, -1).join(', ')}, and ${labels[labels.length - 1]}`;
}

/**
 * Inspects the exact items on a booking so every equipment section, title,
 * safety rule, assumption-of-risk clause, and fee rule in the generated
 * agreement/waiver references ONLY equipment the customer is actually renting.
 */
export function analyzeRentedEquipment(items = []) {
  const profile = {
    chairs: false,
    tables: false,
    decor: false,
    canopy: false,
    miniGolf: false,
    yardGames: false,
    photoBooth: false,
    guestbook: false,
    projectorsDisplays: false,
    audioEquipment: false,
    lighting: false,
    climateElectrical: false,
    connectivity: false
  };

  for (const item of items || []) {
    const style = String(item?.style || '').trim().toLowerCase();
    const category = String(item?.category || '').trim().toLowerCase();
    const specific = [item?.name, item?.sku, item?.description].join(' ').toLowerCase();
    const isGuestbook = /\b(?:audio|video|phone|rotary)?\s*guest[ -]?books?\b/.test(specific);

    // 1. Furnishings: distinguish chairs, tables, and decor so e.g. "Tables & Chairs"
    // category on a Chair item does NOT pull in table, stanchion, or backdrop rules.
    const isChair = style === 'chair' || /\bchairs?\b|\bseating\b|\bstools?\b|\bbenches?\b|\bthrones?\b/.test(specific);
    const isTable = style === 'round-table' || style === 'rectangle-table' || /\btables?\b/.test(specific);
    const isDecor = style === 'decor' || /\bstanchions?\b|\bred carpets?\b|\bcarpets?\b|\brunners?\b|\bbackdrops?\b|\barche?s?\b|\beasels?\b|\bsigns?\b|\bpedestals?\b|\bcolumns?\b|\bdrapes?\b|\bdecor\b/.test(specific);

    if (isChair) profile.chairs = true;
    if (isTable) profile.tables = true;
    if (isDecor) profile.decor = true;
    if (!isChair && !isTable && !isDecor) {
      if (/tables?\s*&\s*chairs?/.test(category)) {
        profile.chairs = true;
        profile.tables = true;
      } else if (/\bdecor\b|\bfurnish/.test(category)) {
        profile.decor = true;
      }
    }

    // 2. Canopies & shade structures
    if (
      style === 'canopy'
      || style === 'tent'
      || /\bcanop(?:y|ies)\b|\btents?\b|\bpop[ -]?ups?\b|\bshade\b|\bgazebos?\b|\bpergolas?\b|\bumbrellas?\b/.test(specific)
      || /tents?\s*&\s*shade/.test(category)
    ) {
      profile.canopy = true;
    }

    // 3. Games: separate Portable Mini Golf from Cornhole / Yard Games
    const isMiniGolf = style === 'mini-golf' || /\bmini[ -]?golf\b|\bputters?\b|\bputting\b|\bgolf\b/.test(specific) || category === 'mini golf';
    const isYardGame = !isMiniGolf && (
      style === 'game'
      || /\bcornhole\b|\bjenga\b|\bconnect four\b|\bring toss\b|\blawn games?\b|\byard games?\b|\btug[ -]?of[ -]?war\b|\bladders?\b|\bgiant blocks?\b|\bgames?\b/.test(specific)
      || /backyard games?/.test(category)
    );
    if (isMiniGolf) profile.miniGolf = true;
    if (isYardGame) profile.yardGames = true;

    // 4. Photo booths vs Audio/Video Guestbooks
    if (isGuestbook) {
      profile.guestbook = true;
    } else if (
      /\bphoto[ -]?booths?\b|\b360 booths?\b|\bselfie stations?\b|\bcameras?\b|\bprinters?\b|\bprops?\b/.test(specific)
      || style === 'photo-booth'
      || /photo booths?/.test(category)
    ) {
      profile.photoBooth = true;
    }

    // 5. Audio, visual, lighting & climate/electrical (excluding "Audio Guestbook" false matches)
    const isProjector = style === 'visual' || /\bprojectors?\b|\bprojection\b|\bscreens?\b|\bdisplays?\b|\btelevisions?\b|\btvs?\b|\bmonitors?\b|\bled walls?\b/.test(specific);
    const isAudio = !isGuestbook && (
      style === 'audio'
      || /\bpa systems?\b|\bspeakers?\b|\bmicrophones?\b|\bmics?\b|\bkaraoke\b|\bmixers?\b|\bsubwoofers?\b|\bsound systems?\b|\baudio\b/.test(specific)
    );
    const isLighting = style === 'lighting' || /\blighting\b|\buplights?\b|\bstring lights?\b|\bbistro lights?\b|\bspotlights?\b|\blights?\b/.test(specific);
    const isClimate = /\bfans?\b|\bmisters?\b|\bmisting\b|\bpower strips?\b|\bextension cords?\b|\belectrical\b/.test(specific);

    if (isProjector) profile.projectorsDisplays = true;
    if (isAudio) profile.audioEquipment = true;
    if (isLighting) profile.lighting = true;
    if (isClimate) profile.climateElectrical = true;
    if (!isProjector && !isAudio && !isLighting && !isClimate && !isGuestbook && /audio\s*&\s*visual/.test(category)) {
      profile.projectorsDisplays = true;
      profile.audioEquipment = true;
    }

    // 6. Event internet / network connectivity
    if (/\bstarlink\b|\bwi-?fi\b|\bwifi\b|\binternet\b|\bnetwork\b|\bconnectivity\b|\brouters?\b|\bcellular\b|\bhotspots?\b/.test(specific)) {
      profile.connectivity = true;
    }
  }

  const hasDirectAv = profile.projectorsDisplays || profile.audioEquipment || profile.lighting || profile.climateElectrical;
  const powered = hasDirectAv || profile.photoBooth || profile.guestbook || profile.connectivity;

  const modules = [];
  if (profile.chairs || profile.tables || profile.decor) modules.push('furnishings');
  if (profile.canopy) modules.push('canopy');
  if (profile.miniGolf || profile.yardGames) modules.push('games');
  if (profile.photoBooth || profile.guestbook) modules.push('photo');
  if (hasDirectAv || profile.photoBooth || profile.guestbook) modules.push('av');
  if (profile.connectivity) modules.push('connectivity');

  const titles = {};
  if (modules.includes('furnishings')) {
    const parts = [];
    if (profile.tables) parts.push(profile.chairs || profile.decor ? 'Tables' : 'Folding & Banquet Tables');
    if (profile.chairs) parts.push(profile.tables || profile.decor ? 'Chairs' : 'Folding Chairs & Event Seating');
    if (profile.decor) parts.push('Event Decor & Furnishings');
    titles.furnishings = joinNatural(parts);
  }
  if (modules.includes('canopy')) {
    titles.canopy = 'Pop-Up Canopies & Shade Structures';
  }
  if (modules.includes('games')) {
    if (profile.miniGolf && profile.yardGames) titles.games = 'Portable Mini Golf & Backyard Games';
    else if (profile.miniGolf) titles.games = 'Portable Mini Golf';
    else titles.games = 'Backyard Games';
  }
  if (modules.includes('photo')) {
    if (profile.photoBooth && profile.guestbook) titles.photo = 'Photo Booths, Guestbooks & Recording Equipment';
    else if (profile.guestbook) titles.photo = 'Audio Guestbooks & Recording Equipment';
    else titles.photo = 'Photo Booths & Recording Equipment';
  }
  if (modules.includes('av')) {
    const avParts = [];
    if (profile.projectorsDisplays) avParts.push('Projectors & Displays');
    if (profile.audioEquipment) avParts.push('Audio & Sound');
    if (profile.lighting) avParts.push('Event Lighting');
    if (profile.climateElectrical) avParts.push('Fans, Misters & Electrical');
    titles.av = avParts.length ? `${joinNatural(avParts)} Equipment` : 'Electrical & Powered Equipment Safety';
  }
  if (modules.includes('connectivity')) {
    titles.connectivity = 'Event Internet & Network-Connectivity Equipment';
  }

  return {
    ...profile,
    hasDirectAv,
    powered,
    modules,
    titles,
    itemSummaryText: formatItemSummaryList(items)
  };
}

export function determineAgreementModules(items = []) {
  return analyzeRentedEquipment(items).modules;
}

export function describeAgreementScope(items = []) {
  const profile = analyzeRentedEquipment(items);
  return profile.modules.map((id) => ({
    id,
    title: profile.titles[id]
  }));
}

function summary(booking, items, paymentMethod, depositCents) {
  const security = paymentMethod === 'card_on_file'
    ? 'Card on file — designated by Regal Rentals'
    : paymentMethod === 'security_deposit'
      ? `Security deposit — designated by Regal Rentals${depositCents == null ? '' : ` (${money(depositCents)})`}`
      : 'Regal Rentals will designate card on file or security deposit before equipment release';
  const location = [booking.event_address, booking.event_city].filter(Boolean).join(', ') || 'To be confirmed';
  return `<section class="booking-summary"><h2>Booking Summary</h2><dl class="booking-facts">
    <div><dt>Booking</dt><dd>${esc(booking.booking_number)}</dd></div><div><dt>Agreement</dt><dd>Version ${AGREEMENT_VERSION}</dd></div>
    <div><dt>Customer</dt><dd>${esc(booking.customer_name)}</dd></div><div><dt>Email</dt><dd>${esc(booking.customer_email)}</dd></div>
    <div><dt>Phone</dt><dd>${esc(booking.customer_phone)}</dd></div><div><dt>Service</dt><dd>${booking.service_type === 'pickup' ? 'Customer pickup' : 'Delivery'}</dd></div>
    <div><dt>Event window</dt><dd>${esc(dateTime(booking.event_start_at))} through ${esc(dateTime(booking.event_end_at))}</dd></div>
    <div><dt>Location</dt><dd>${esc(location)}</dd></div><div><dt>Known subtotal</dt><dd>${esc(money(booking.subtotal_cents))}</dd></div>
    <div><dt>Payment security</dt><dd>${esc(security)}</dd></div><div><dt>Balance due</dt><dd>Before release unless the confirmed quote says otherwise</dd></div>
  </dl><h3>Rental items</h3><ul class="booking-items">${items.map((item) => `<li><strong>${esc(item.quantity)} × ${esc(item.name)}</strong><span>${item.unit_price_cents == null ? 'Price to be confirmed' : `${esc(money(item.unit_price_cents))} each · ${esc(money(Number(item.unit_price_cents) * Number(item.quantity)))}`}</span></li>`).join('')}</ul></section>`;
}

function buildAssumptionOfRiskText(profile) {
  const rentedUpper = esc(profile.itemSummaryText.toUpperCase());
  const riskClauses = [
    'FALLS, TRIPS, SLIPS, TIPPING, SHIFTING, COLLAPSE, OR SURFACE INSTABILITY'
  ];

  if (profile.chairs && profile.tables) {
    riskClauses.push('PINCHING, FINGER ENTRAPMENT, FOLDING-LOCK FAILURE, OR OVERLOADING OF FOLDING TABLES AND SEATING');
  } else if (profile.chairs) {
    riskClauses.push('PINCHING, FINGER ENTRAPMENT, OR OVERLOADING OF FOLDING SEATING');
  } else if (profile.tables) {
    riskClauses.push('PINCHING, FINGER ENTRAPMENT, FOLDING-LEG FAILURE, OR OVERLOADING OF FOLDING TABLES');
  }

  if (profile.decor) {
    riskClauses.push('TIPPING, FALLING, OR TRIPPING HAZARDS FROM DECOR, STANDS, BASES, OR FLOOR COVERINGS');
  }

  if (profile.canopy) {
    riskClauses.push('WIND, GUSTS, UPLIFT, CANOPY FRAME OR FABRIC MOVEMENT, OVERHEAD COMPONENTS, AND STAKE, WEIGHT, ROPE, OR ANCHORING HAZARDS');
  }

  if (profile.miniGolf) {
    riskClauses.push('IMPACT OR TRIPPING FROM PUTTERS, GOLF BALLS, OR MINI-GOLF COURSE OBSTACLES');
  }

  if (profile.yardGames) {
    riskClauses.push('IMPACT OR TRIPPING FROM THROWN, FALLING, OR MOVING GAME PIECES, BOARDS, OR BLOCKS');
  }

  if (profile.powered) {
    const powerParts = ['ELECTRIC SHOCK', 'POWER CORDS OR CABLES', 'EQUIPMENT OVERHEATING'];
    if (profile.audioEquipment) powerParts.push('SOUND EXPOSURE');
    if (profile.lighting || profile.projectorsDisplays) powerParts.push('LIGHT EXPOSURE');
    if (profile.climateElectrical) powerParts.push('MOISTURE NEAR POWERED CONNECTIONS');
    riskClauses.push(powerParts.join(', '));
  }

  riskClauses.push(
    'GROUND, LAWN, PAVEMENT, AND SITE CONDITIONS',
    'WEATHER EXPOSURE',
    'MISUSE, INADEQUATE SUPERVISION, OR THIRD-PARTY CONDUCT',
    'AND RISKS CAUSED IN WHOLE OR IN PART BY THE ORDINARY NEGLIGENCE OF A RELEASED PARTY'
  );

  return `<strong>CUSTOMER UNDERSTANDS THAT DELIVERY, PICKUP, SETUP, PLACEMENT, MOVEMENT, TRANSPORT, POSSESSION, AND USE OF THE RENTED EQUIPMENT LISTED IN THE BOOKING SUMMARY (${rentedUpper}) INVOLVE KNOWN AND UNKNOWN RISKS OF PROPERTY DAMAGE, PERSONAL INJURY, ILLNESS, DISABILITY, AND DEATH. RISKS ASSOCIATED WITH THIS RENTAL MAY INCLUDE ${riskClauses.join('; ')}. TO THE FULLEST EXTENT PERMITTED BY LAW, CUSTOMER KNOWINGLY AND VOLUNTARILY ACCEPTS AND ASSUMES ALL SUCH RISKS REASONABLY RELATED TO THE RENTED EQUIPMENT.</strong>`;
}

function buildNoGuaranteeSentence(profile) {
  const caveats = ['uninterrupted use', 'a particular event outcome', 'guest participation'];
  if (profile.photoBooth || profile.guestbook) caveats.push('recording or digital media delivery');
  if (profile.powered) caveats.push('device or venue power compatibility');
  if (profile.connectivity || profile.photoBooth || profile.guestbook) caveats.push('internet or network availability');
  if (profile.audioEquipment || profile.projectorsDisplays) caveats.push('sound or image quality');
  caveats.push('protection from weather');
  const last = caveats.pop();
  return `Regal Rentals provides serviceable equipment for ordinary intended use of the rented items listed in the Booking Summary, but does not guarantee ${caveats.join(', ')}, or ${last}.`;
}

function core(booking, profile, paymentMethod) {
  const payment = paymentMethod === 'card_on_file'
    ? 'Regal Rentals has designated CARD ON FILE for this booking.'
    : paymentMethod === 'security_deposit'
      ? 'Regal Rentals has designated SECURITY DEPOSIT for this booking.'
      : 'Regal Rentals will designate either CARD ON FILE or SECURITY DEPOSIT before equipment release. This is selected by Regal Rentals, not the customer.';

  const modulesBanner = profile.modules.length
    ? `<div class="included-modules"><strong>Booking-specific equipment terms included for your rental:</strong>${profile.modules.map((id) => `<span>${esc(profile.titles[id])}</span>`).join('')}</div>`
    : `<div class="included-modules"><strong>Covered rental equipment:</strong><span>${esc(profile.itemSummaryText)}</span></div>`;

  const weatherPowerStep = profile.powered ? 'disconnect power when safe, ' : '';

  const sitePlacementSentence = (profile.canopy || profile.decor)
    ? 'Where setup involves ground stakes, weights, or anchoring, Customer shall identify underground utilities, irrigation, septic systems, overhead lines, unstable soil, slopes, buried hazards, and venue restrictions before setup.'
    : 'Customer shall identify slopes, uneven surfaces, sprinklers, and any venue restrictions affecting equipment placement before delivery or setup.';

  return `${modulesBanner}
  ${section('1. Agreement and Acceptance', p('This Agreement is between UMBRYL LLC, a California limited liability company doing business as Regal Rentals ("Regal Rentals") and the customer identified in the Booking Summary ("Customer"). It includes the Booking Summary, item list, pricing, Schedule A, only the equipment sections generated below for the items Customer is actually renting, written instructions provided before use, approved written changes, and condition records.') + p('Customer accepts this Agreement only by affirmatively signing it. The signer represents that the signer is at least 18 years old, that the booking information is accurate, and that the signer has authority to bind Customer and any organization named in the Booking Summary. A signer does not automatically release claims belonging to unrelated guests, minors, venues, or other third parties.'))}
  ${section('2. Covered Equipment and Scope of Use', p(`This Agreement and Liability Waiver apply exclusively to the rented equipment and services listed in the Booking Summary (${esc(profile.itemSummaryText)}). Equipment sections and hazard terms for items not included in this booking are intentionally omitted.`) + p('Rented equipment may be used only for its ordinary intended event purpose in compliance with manufacturer instructions, venue rules, and applicable law. This Agreement does not cover or authorize any unrented equipment, third-party attachments or modifications, open flames or heat sources on or against rental equipment, or any unlawful or hazardous use.'))}
  ${section('3. Rental Period; Custody; Return', p('Customer responsibility begins when the rented equipment is delivered, made available for pickup, or otherwise placed under Customer control and continues until Regal Rentals physically receives, inspects, and accepts it as returned. Equipment that is inaccessible, unattended, wet, dirty, disassembled, mixed with third-party property, or otherwise not ready remains in Customer custody and may result in additional rental, labor, travel, cleaning, or retrieval charges.'))}
  ${section('4. Charges, Payment, Cancellation, and Rescheduling', p(`Customer shall pay all charges, taxes, reservation payments, balances, and other amounts disclosed before signing or in an approved written change. ${payment} A security deposit is security only, is not a damage waiver, and does not limit Customer responsibility.`) + p('If CARD ON FILE is designated, Customer authorizes scheduled charges and documented additional charges permitted by this Agreement and Schedule A. If SECURITY DEPOSIT is designated, Regal Rentals may apply it to documented amounts due and invoice any remaining balance. Before a nonscheduled card charge or deposit deduction, Regal Rentals will send an itemized notice with supporting records when reasonably available and normally allow at least 48 hours for a good-faith written dispute.') + p('Because reserved inventory is removed from availability and may cause declined bookings or committed labor and costs, actual cancellation losses may be impracticable or extremely difficult to determine when the booking is made. These amounts are intended as reasonable estimates, not penalties:') + ul(['At least 14 full calendar days before the rental: refund amounts paid, less disclosed nonrefundable third-party and payment-processing costs.', '7 through 13 full calendar days before the rental: Customer owes 50% of the booking price.', 'Fewer than 7 full calendar days before the rental, after dispatch, or after pickup: Customer owes 100% of the booking price.', 'One reschedule may be requested with at least 7 full calendar days notice, within 180 days and subject to availability.']) + p('Weather concerns do not automatically cancel a booking. If Regal Rentals receives net revenue from rebooking substantially the same inventory and time, it will apply a reasonable credit to avoid duplicate recovery. If a stated cancellation amount is unenforceable, Regal Rentals may recover only actual damages and documented nonrecoverable costs to the extent permitted by law.'))}
  ${section('5. Delivery, Pickup, Site Access, and Cooperation', p(`Customer shall provide accurate directions, safe and unobstructed access, adequate loading space, a responsible adult contact, and required gate codes, elevators, parking, permits, venue approvals, and site access. ${sitePlacementSentence} Regal Rentals may refuse unsafe, illegal, inaccessible, or damaging delivery or setup conditions.`) + (booking.service_type === 'pickup' ? p('For customer pickup, Customer is responsible for a suitable vehicle, proper loading, secure tie-downs, lawful transport, weather protection, and timely return. Regal Rentals may refuse loading when the vehicle or load plan appears unsafe or inadequate.') : ''))}
  ${section('6. Inspection, Instructions, and Unsafe Conditions', p('Customer shall promptly inspect the rented equipment and report visible shortages, defects, contamination, instability, or damage before use and no later than 30 minutes after custody begins. This does not waive a latent defect that could not reasonably have been discovered. Customer shall immediately stop use, isolate affected equipment, protect others, and contact Regal Rentals if equipment or site conditions appear unsafe. Customer shall review and communicate all labels and written instructions and follow the strictest applicable safety requirement.'))}
  ${section('7. Care, Security, Supervision, and Prohibited Conduct', p('Customer has care, custody, and control of the rented equipment during the rental and shall protect it from theft, vandalism, misuse, weather, animals, vehicles, sprinklers, fire, smoke, food, beverages, mud, sand, saltwater, and unauthorized relocation or alteration.') + ul(['Do not subrent, lend, sell, conceal, modify, drill, cut, paint, tape, glue, staple, overload, or repair the rented equipment without written permission.', 'Do not move installed equipment unless written instructions permit it.', 'Do not allow intoxicated, reckless, unsupervised, untrained, or physically incapable persons to set up, move, operate, climb on, or misuse the rented equipment.', 'Keep the rented equipment away from flames, fireworks, smoking materials, cooking devices, pools, roads, stairs, drop-offs, and other site hazards.', 'Follow all labels, manufacturer instructions, weight limits, venue rules, permits, laws, and Regal Rentals directions applicable to the rented equipment.']) + p('Customer is responsible for employees, contractors, family members, guests, invitees, attendees, vendors, and all users of the rented equipment. Children must be directly supervised around rental equipment.'))}
  ${section('8. Weather and Emergency Shutdown', p(`Customer accepts responsibility for monitoring weather and site conditions affecting the rented equipment. Wind, gusts, rain, lightning, heat, cold, smoke, flooding, unstable soil, and other conditions can make outdoor event equipment unsafe even if initial placement or setup was proper. Customer shall immediately stop use, move persons to safety, ${weatherPowerStep}and follow Regal Rentals instructions whenever conditions appear unsafe. Regal Rentals may require shutdown or retrieval when conditions threaten safety or the rented equipment.`))}
  ${section('9. Loss, Theft, Damage, Cleaning, and Replacement', p('Customer is responsible for loss, theft, disappearance, destruction, contamination, misuse, unauthorized repair, and damage beyond ordinary wear to the rented equipment during Customer custody, except to the extent finally determined to have resulted from Regal Rentals nonwaivable misconduct. Customer shall pay reasonable documented inspection, cleaning, sanitizing, drying, repair, restoration, retrieval, or replacement costs, less reasonable salvage value or later usable recovery. Ordinary wear does not include stains, burns, tears, cracks, bent frames, broken mechanisms, water damage, mold, smoke or odor contamination, missing parts, excessive dirt, tape, glue, paint, glitter, food, bodily fluids, pet damage, or improper weather exposure.'))}
  ${section('10. Assumption of Risk — Read Carefully', p(buildAssumptionOfRiskText(profile)), 'legal-callout')}
  ${section('11. Release of Liability for Ordinary Negligence — Read Carefully', p('<strong>TO THE FULLEST EXTENT PERMITTED BY CALIFORNIA LAW, CUSTOMER, FOR CUSTOMER AND CUSTOMER\'S HEIRS, ESTATE, PERSONAL REPRESENTATIVES, SUCCESSORS, AND ASSIGNS, RELEASES, WAIVES, AND FOREVER DISCHARGES UMBRYL LLC DBA REGAL RENTALS AND ITS MEMBERS, MANAGERS, OWNERS, OFFICERS, EMPLOYEES, AGENTS, CONTRACTORS, DELIVERY AND SETUP PERSONNEL, SUCCESSORS, AND ASSIGNS (THE "RELEASED PARTIES") FROM CUSTOMER\'S OWN CLAIMS FOR PERSONAL INJURY, DEATH, OR PROPERTY DAMAGE ARISING OUT OF OR REASONABLY RELATED TO THE RENTAL OF THE EQUIPMENT LISTED IN THE BOOKING SUMMARY, INCLUDING CLAIMS CAUSED IN WHOLE OR IN PART BY THE ORDINARY NEGLIGENCE OF A RELEASED PARTY. THIS RELEASE APPLIES TO ORDINARY NEGLIGENT INSPECTION, MAINTENANCE, INSTRUCTION, DELIVERY, SETUP, PLACEMENT, WARNING, OR RETRIEVAL OF THE RENTED EQUIPMENT. IT DOES NOT APPLY TO GROSS NEGLIGENCE, RECKLESS OR WILLFUL MISCONDUCT, FRAUD, INTENTIONAL INJURY, VIOLATION OF LAW, OR LIABILITY THAT CANNOT LAWFULLY BE RELEASED.</strong>'), 'legal-callout')}
  ${section('12. Covenant Not to Sue; Third-Party Claims; Indemnity', p('Customer agrees not to maintain a claim released under Section 11, while retaining the right to report an incident or assert any nonwaivable claim. To the fullest extent permitted by law, Customer shall indemnify and hold harmless the Released Parties from third-party claims, damages, judgments, fines, penalties, losses, and reasonable attorneys fees and costs to the extent arising from Customer breach; acts or omissions of Customer or Customer users; Customer site, supervision, security, permits, or instructions; damage during Customer custody; or unauthorized or unsafe use, movement, alteration, transport, or operation of the rented equipment. Customer is not required to assume control of a legal defense before responsibility is determined, and this obligation does not apply to the extent caused by nonwaivable misconduct of a Released Party.'))}
  ${section('13. Limitation of Contractual Liability; No Event Guarantee', p(`To the fullest extent permitted by law, Regal Rentals is not liable for lost profits, revenue, opportunity, goodwill, event enjoyment, substitute rentals, venue charges, or other indirect, incidental, special, exemplary, punitive, or consequential damages arising from delay, cancellation, interruption, unavailability, or performance. For contractual claims not involving personal injury, death, fraud, willful misconduct, violation of law, or other nonwaivable liability, aggregate liability will not exceed rental charges actually paid for the specific rented equipment or service giving rise to the claim. ${buildNoGuaranteeSentence(profile)}`))}
  ${section('14. Insurance; Incident Reporting; Records', p('Customer is responsible for insurance appropriate to the event, site, and rented equipment. Regal Rentals may require proof of insurance or additional-insured status where applicable. Insurance coverage is governed solely by applicable policies and is not expanded by this Agreement. Customer shall immediately report injury, property damage, theft, malfunction, emergency response, insurance claims, or threatened claims involving the rented equipment and, when safe, preserve the scene and equipment, identify witnesses, take photographs, and cooperate with reasonable investigation.') + p('The parties agree to transact electronically. Typing a name, checking consent, drawing or adopting an electronic signature, and selecting Agree and Sign constitute a binding signature. Regal Rentals may retain the exact agreement version, booking information, communications, payment records, photographs, signature, timestamp, Internet Protocol address, browser information, and related audit data to perform and document the transaction, prevent fraud, collect amounts due, investigate incidents, enforce this Agreement, and comply with law.'))}
  ${section('15. Default; Governing Law; Entire Agreement', p('If Customer fails to pay, return equipment, provide access, or comply, Regal Rentals may suspend performance, retrieve equipment where lawfully permitted, apply deposits, charge authorized amounts, use collection services, report suspected theft or conversion, and pursue lawful remedies. The prevailing party may recover reasonable attorneys fees and costs to the extent permitted by law. California law governs. Subject to nonwaivable venue rules, proceedings shall be brought in El Dorado County, California. Provisions are severable and may be narrowly reformed when permitted.') + p('This Agreement, Booking Summary, item list, Schedule A, generated equipment terms for the rented items, instructions identified before signing, and approved changes are the complete agreement. Written equipment addenda control over the Booking Summary; the Booking Summary controls over Schedule A; Schedule A controls only as to disclosed rates and calculations. Changes must be written or electronic. Payment, damage, release, indemnity, limitations, records, and remedies survive.'))}`;
}

function addenda(profile) {
  const out = [];

  if (profile.modules.includes('furnishings')) {
    const bullets = [];
    if (profile.tables) {
      bullets.push('Place tables only on stable, level ground and ensure all folding legs and locking braces are fully engaged before loading. Do not stand, sit, climb, or jump on tables, use tables as stages or platforms, drag loaded tables, or apply uneven or excessive weight.');
    }
    if (profile.chairs) {
      bullets.push('Use chairs only on stable, level surfaces for ordinary single-person seating. Do not stand, climb, lean back, rock, stack occupied chairs, or drag chairs while occupied.');
    }
    if (profile.tables || profile.chairs) {
      bullets.push('Keep fingers and children clear of folding hinges, leg locks, and pinch points, and keep aisles, walkways, and exits clear and unobstructed.');
    }
    if (profile.decor) {
      bullets.push('Keep decor, stands, bases, and floor edges stable, weighted, and clear of exits and trip paths; immediately remove outdoor decor or backdrops from use if wind or ground conditions make them unstable.');
    }
    out.push(addendum('furnishings', profile.titles.furnishings, ul(bullets)));
  }

  if (profile.modules.includes('canopy')) {
    out.push(addendum('canopy', profile.titles.canopy, p('A canopy is a temporary shade structure, not a storm or emergency shelter. Only Regal Rentals or a person authorized in writing may install, relocate, adjust, anchor, add sidewalls, or dismantle it.') + ul([
      'Every leg must remain secured using the anchoring or weighting method provided or approved by Regal Rentals. Do not remove, loosen, shift, cover, or obstruct weights, stakes, or anchors.',
      'Keep exits, walkways, anchor points, and guy lines visible and unobstructed. Prevent climbing, hanging, swinging, or pulling on the frame, fabric, weights, ropes, or stakes.',
      'No cooking, grilling, open flame, fireworks, smoking materials, heater, or heat-producing device is permitted under or dangerously close to the canopy unless approved in writing.',
      'No unapproved sidewall, banner, sign, decoration, tarp, load, or attachment may be hung from or added to the canopy frame.'
    ]) + p('Customer is responsible for site and venue approval and any permit or fire-code requirements unless the Booking Summary states otherwise. Immediately evacuate and stop use if the canopy moves, lifts, leans, pools water, tears, loosens, loses an anchor, a wind or weather warning is issued, or conditions otherwise appear unsafe.')));
  }

  if (profile.modules.includes('games')) {
    const bullets = [];
    if (profile.miniGolf) {
      bullets.push('Putters are for controlled putting strokes only. No full or overhead swings, horseplay, throwing, or swinging while another person is within reach.');
      bullets.push('Do not stand, sit, climb, jump, or ride on mini-golf greens, bumpers, obstacles, or ramps, and collect golf balls and putters when play stops.');
    }
    if (profile.yardGames) {
      bullets.push('Use game components only in the ordinary manner intended for the rented game; never throw or aim pieces toward people, animals, windows, vehicles, or fragile property.');
      bullets.push('Do not climb, sit, or stand on game boards, frames, or giant blocks, and gather loose pieces when play pauses so walkways remain clear.');
    }
    bullets.push('Supervise children actively and stop play immediately if any game surface, edging, board, or component shifts, splinters, becomes wet or slippery, or appears unsafe.');
    out.push(addendum('games', profile.titles.games, p('Provide a clear, level, adequately lighted play area separated from roads, vehicle paths, stairs, pools, drop-offs, windows, and unrelated foot traffic.') + ul(bullets)));
  }

  if (profile.modules.includes('photo')) {
    const bullets = [
      'Only guests who voluntarily activate the rented equipment may be recorded; hidden, deceptive, or nonconsensual recording is prohibited.',
      'Prevent unauthorized access to recordings, device settings, memory cards, accounts, and download links.',
      'Keep food, drinks, confetti, glitter, smoke, moisture, and spills away from the equipment.'
    ];
    if (profile.photoBooth) {
      bullets.splice(2, 0, 'Keep photo booth stands, enclosures, printers, screens, backdrops, and props stable and clear of exits; do not climb, lean on, relocate, or attach unapproved items.');
    }
    out.push(addendum('photo', profile.titles.photo, p('Recording use must be voluntary, visible, and supervised. Customer is responsible for event notices and permissions for photos, videos, audio messages, and minors, as well as guest conduct and recorded content.') + ul(bullets) + p('Digital delivery, galleries, downloads, and printing (where included) depend on power, connectivity, and accurate customer contact details. Uninterrupted delivery and permanent storage are not guaranteed; unless stated otherwise, Customer shall download desired media within 30 days after delivery.')));
  }

  if (profile.modules.includes('av')) {
    const bullets = [
      'Keep powered equipment, plugs, and cords dry, ventilated, stable, and protected from rain, sprinklers, beverages, and impact.',
      'Use only grounded, undamaged outlets and approved cords without overloading circuits, bypassing safety grounds, or routing unprotected cables across walkways, stairs, or exits.'
    ];
    if (profile.projectorsDisplays) {
      bullets.push('Do not cover, move, or unplug a projector before cooling completes, do not direct a projector beam into eyes, and keep screens or displays securely supported.');
    }
    if (profile.audioEquipment) {
      bullets.push('Keep speakers, microphones, and stands stable and away from moisture, and keep sound levels lawful and reasonable for the venue and neighborhood.');
    }
    if (profile.lighting) {
      bullets.push('Keep lighting fixtures and stands secured away from flammable materials, and avoid strobe or flashing effects around photosensitive guests or where prohibited.');
    }
    if (profile.climateElectrical) {
      bullets.push('Keep fan and mister electrical connections elevated and dry, prevent water pooling on walking surfaces, and stop use immediately if leaks or instability occur.');
    }
    out.push(addendum('av', profile.titles.av, ul(bullets)));
  }

  if (profile.modules.includes('connectivity')) {
    out.push(addendum('connectivity', profile.titles.connectivity, p('Connectivity depends on satellite or cellular coverage, clear sky view, network congestion, weather, and power. Coverage, speed, latency, and uninterrupted service are not guaranteed.') + ul([
      'Use the connection lawfully; no infringement, unauthorized access, malware, or prohibited network activity.',
      'Customer is responsible for the security and privacy of devices connected to the network.',
      'Do not relocate dishes or antennas, obstruct sky view or ventilation, reset hardware, or alter network settings unless instructed by Regal Rentals.'
    ])));
  }

  return out.join('');
}

function scheduleAndAcknowledgments(profile) {
  const rows = [
    ['Late return', 'The disclosed rate applies. If none is disclosed, the ordinary daily rental rate applies for each started 24-hour period plus reasonable documented labor or travel caused by delay.'],
    ['Waiting / inaccessible site', 'Only a disclosed rate applies; otherwise only reasonable documented third-party or out-of-pocket costs caused by Customer may be charged.'],
    ['Cleaning / contamination', 'Reasonable documented labor, materials, and third-party costs beyond ordinary turnover for the rented equipment.'],
    ['Repair / replacement / missing items', 'Reasonable documented inspection, repair, parts, freight, assembly, or substantially similar replacement costs for the rented equipment, with reasonable credits for salvage or later usable return.'],
    ['Redelivery / retrieval / site revisit', 'A disclosed amount or reasonable documented travel, labor, parking, toll, and third-party costs caused by Customer.']
  ];
  if (profile.photoBooth || profile.guestbook) {
    rows.push(['Consumables / prints / media', 'Only quantities and overage rates disclosed before signing apply.']);
  }
  rows.push(
    ['Returned payments / collection', 'Actual fees and reasonable collection costs permitted by law and caused by a failed or wrongfully disputed payment.'],
    ['Damage waiver', 'None is included unless separately described, priced, and accepted. A deposit or card authorization is payment security, not a damage waiver.']
  );

  const moduleAck = profile.modules.length
    ? ` and reviewed the equipment-specific terms generated solely for this booking:<ul>${profile.modules.map((id) => `<li>${esc(profile.titles[id])}</li>`).join('')}</ul>`
    : '.';

  return `<section class="agreement-schedule"><h2>Schedule A — Standard Additional Charge Rules</h2><div class="charge-list">${rows.map(([name, rule]) => `<div><h3>${esc(name)}</h3><p>${esc(rule)}</p></div>`).join('')}</div></section>
  <section class="agreement-acknowledgments"><h2>Customer Acknowledgments</h2><p>By signing, Customer confirms that Customer read the entire generated agreement covering ${esc(profile.itemSummaryText)}; understands and voluntarily agrees to Sections 10 and 11; understands the excluded nonwaivable conduct; accepts responsibility for site, supervision, users, safe use, security, weather monitoring, and return of the rented items; will stop use for unsafe equipment or conditions; consents to electronic records and signature; is at least 18 and authorized to sign; understands Regal Rentals selects the payment-security method;${moduleAck.startsWith(' ') ? moduleAck.slice(0, moduleAck.indexOf('<ul>')) : moduleAck}</p>${moduleAck.includes('<ul>') ? moduleAck.slice(moduleAck.indexOf('<ul>')) : ''}</section>`;
}

export function buildModularAgreementHtml(booking, input = {}) {
  const items = booking.items || [];
  const profile = analyzeRentedEquipment(items);
  const paymentMethod = ['card_on_file', 'security_deposit'].includes(input.paymentSecurityMethod) ? input.paymentSecurityMethod : 'to_be_designated';
  const depositCents = input.securityDepositCents == null ? null : Number(input.securityDepositCents);
  return `<article class="agreement" data-agreement-version="${AGREEMENT_VERSION}" data-agreement-modules="${esc(profile.modules.join(','))}"><header class="agreement-title"><p class="agreement-brand">UMBRYL LLC dba REGAL RENTALS</p><h1>Rental Agreement, Release of Liability, Assumption of Risk, and Indemnity</h1><p>Customer Use Version ${AGREEMENT_VERSION} · Effective ${EFFECTIVE_DATE}</p></header><div class="agreement-warning"><strong>This Agreement affects legal rights.</strong> Read it before signing. No equipment will be released until the Agreement is accepted and the payment-security method designated by Regal Rentals is completed.</div>${summary(booking, items, paymentMethod, depositCents)}${core(booking, profile, paymentMethod)}${addenda(profile)}${scheduleAndAcknowledgments(profile)}<footer class="agreement-footer"><strong>UMBRYL LLC dba REGAL RENTALS</strong><span>Version ${AGREEMENT_VERSION} · Generated specifically for ${esc(booking.booking_number)}</span></footer></article>`.trim();
}

async function loadBooking(db, bookingId) {
  const booking = await db.prepare(`SELECT b.*, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone FROM bookings b JOIN customers c ON c.id = b.customer_id WHERE b.id = ?1`).bind(bookingId).first();
  if (!booking) return null;
  const result = await db.prepare(`SELECT bi.product_id, bi.quantity, bi.unit_price_cents, p.name, p.sku, p.category, p.style, p.description FROM booking_items bi JOIN products p ON p.id = bi.product_id WHERE bi.booking_id = ?1 ORDER BY p.category, p.sort_order, p.name`).bind(bookingId).all();
  booking.items = result.results || [];
  return booking;
}

export async function createModularSigningRequest(env, bookingId, user, input = {}) {
  const booking = await loadBooking(env.DB, bookingId);
  if (!booking) throw new Error('BOOKING_NOT_FOUND');
  if (['cancelled', 'expired'].includes(booking.status)) throw new Error('BOOKING_NOT_SIGNABLE');
  if (!Array.isArray(booking.items) || booking.items.length === 0) throw new Error('INVALID_ITEMS');
  const latest = await env.DB.prepare('SELECT COALESCE(MAX(agreement_version), 0) AS version FROM signing_requests WHERE booking_id = ?1').bind(booking.id).first();
  const version = Number(latest?.version || 0) + 1;
  const signerName = cleanText(input.signerName || booking.customer_name, 150);
  const signerEmail = normalizeEmail(input.signerEmail || booking.customer_email);
  if (!signerName || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signerEmail)) throw new Error('INVALID_SIGNER');
  const paymentSecurityMethod = ['card_on_file', 'security_deposit'].includes(input.paymentSecurityMethod) ? input.paymentSecurityMethod : 'to_be_designated';
  const securityDepositCents = input.securityDepositCents == null ? null : Math.max(0, Math.round(Number(input.securityDepositCents)));
  const agreementHtml = buildModularAgreementHtml(booking, { paymentSecurityMethod, securityDepositCents });
  const agreementSha256 = await sha256(agreementHtml);
  const rawToken = crypto.getRandomValues(new Uint8Array(32));
  const token = Array.from(rawToken, (byte) => byte.toString(16).padStart(2, '0')).join('');
  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const expiresAt = now + Math.min(60 * 60 * 24 * 30, Math.max(60 * 60, Number(input.expiresInSeconds || 60 * 60 * 24 * 7)));
  await env.DB.batch([
    env.DB.prepare('UPDATE signing_requests SET voided_at = ?1 WHERE booking_id = ?2 AND signed_at IS NULL AND voided_at IS NULL').bind(now, booking.id),
    env.DB.prepare(`INSERT INTO signing_requests (token_hash, booking_id, signer_name, signer_email, agreement_version, agreement_html, agreement_sha256, expires_at, created_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`).bind(tokenHash, booking.id, signerName, signerEmail, version, agreementHtml, agreementSha256, expiresAt, user.id, now)
  ]);
  return { token, expiresAt, version, modules: determineAgreementModules(booking.items), paymentSecurityMethod, signingUrl: `${input.origin || ''}/sign.html?token=${encodeURIComponent(token)}` };
}
