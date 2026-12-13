import assert from "node:assert/strict";
import fs from "node:fs";
import {
  CONTACT_CONFIG,
  PLATFORM_KEYS,
  SOCIAL_ICONS,
  getActiveSocials,
  getCleanEmail,
  getCleanPhone
} from "../src/config/contact.js";
import { renderContactAndSocials } from "../src/contact-ui.js";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

// 1. Central config schema and all 6 pre-built inline SVGs
assert.deepEqual(PLATFORM_KEYS, [
  "instagram",
  "facebook",
  "tiktok",
  "google",
  "nextdoor",
  "youtube"
]);

assert.equal(CONTACT_CONFIG.serviceArea, "Serving Cameron Park, El Dorado Hills & Folsom, CA");
assert.equal(CONTACT_CONFIG.email, "bookings@regal.rentals");
assert.equal(CONTACT_CONFIG.phoneDisplay, "(916) 287-0848");
assert.equal(CONTACT_CONFIG.phoneRaw, "+19162870848");

for (const key of PLATFORM_KEYS) {
  assert.ok(CONTACT_CONFIG.socials[key], `Missing socials.${key} in CONTACT_CONFIG`);
  assert.equal(typeof CONTACT_CONFIG.socials[key].label, "string");
  assert.equal(typeof CONTACT_CONFIG.socials[key].url, "string");
  const svg = SOCIAL_ICONS[key];
  assert.ok(svg && svg.startsWith("<svg ") && svg.endsWith("</svg>"), `Invalid inline SVG for ${key}`);
  assert.doesNotMatch(svg, /<script|onload=/i);
}

// 2. Default config filters strictly to non-empty URLs (Instagram, Facebook, TikTok)
const defaultActive = getActiveSocials();
assert.deepEqual(
  defaultActive.map((item) => item.key),
  ["instagram", "facebook", "tiktok"]
);
assert.deepEqual(getCleanPhone(), { raw: "+19162870848", display: "(916) 287-0848" });
assert.equal(getCleanEmail(), "bookings@regal.rentals");
assert.equal(getCleanPhone({ ...CONTACT_CONFIG, phoneRaw: "   " }), null);

// 3. Adding URLs to Google Reviews, Nextdoor, and YouTube activates all 6 automatically
const allSixConfig = {
  ...CONTACT_CONFIG,
  socials: {
    ...CONTACT_CONFIG.socials,
    google: { label: "Google Reviews", url: "https://g.page/r/rentregal/review" },
    nextdoor: { label: "Nextdoor", url: "https://nextdoor.com/pages/regal-rentals" },
    youtube: { label: "YouTube", url: "https://www.youtube.com/@rentregal" }
  }
};
assert.equal(getActiveSocials(allSixConfig).length, 6);

// 4. Exercise DOM rendering for default, all-six, and empty states
function makeMockRoot() {
  const footerArea = { hidden: true, innerHTML: "", textContent: "" };
  const footerPhone = { hidden: true, innerHTML: "", textContent: "" };
  const footerEmailWrap = { hidden: false };
  const footerEmail = {
    hidden: false,
    href: "",
    textContent: "",
    setAttribute(k, v) {
      if (k === "href") this.href = v;
    },
    closest(sel) {
      return sel === "[data-footer-email-wrap]" ? footerEmailWrap : null;
    }
  };
  const footerSocials = { hidden: true, innerHTML: "" };
  const quoteSocialsWrap = { hidden: true };
  const quoteSocialsList = { innerHTML: "" };
  const quoteDirectWrap = { hidden: true, innerHTML: "" };
  const year = { textContent: "" };
  const quoteConnect = {
    hidden: true,
    querySelector(sel) {
      if (sel === "[data-quote-socials-wrap]") return quoteSocialsWrap;
      if (sel === "[data-quote-socials-list]") return quoteSocialsList;
      if (sel === "[data-quote-direct-wrap]") return quoteDirectWrap;
      return null;
    }
  };
  return {
    nodes: {
      footerArea,
      footerPhone,
      footerEmailWrap,
      footerEmail,
      footerSocials,
      quoteConnect,
      quoteSocialsWrap,
      quoteSocialsList,
      quoteDirectWrap,
      year
    },
    querySelectorAll(sel) {
      if (sel === "[data-footer-service-area]") return [footerArea];
      if (sel === "[data-footer-phone]") return [footerPhone];
      if (sel === "[data-footer-email]") return [footerEmail];
      if (sel === "[data-footer-socials]") return [footerSocials];
      return [];
    },
    querySelector(sel) {
      if (sel === "#quote-connect") return quoteConnect;
      if (sel === "#year") return year;
      return null;
    }
  };
}

const mock = makeMockRoot();
renderContactAndSocials(mock, CONTACT_CONFIG);
assert.equal(mock.nodes.footerArea.hidden, false);
assert.match(mock.nodes.footerArea.innerHTML, /Serving Cameron Park, El Dorado Hills &amp; Folsom, CA/);
assert.equal(mock.nodes.footerPhone.hidden, false);
assert.match(mock.nodes.footerPhone.innerHTML, /Text or Call:/);
assert.match(mock.nodes.footerPhone.innerHTML, /href="tel:\+19162870848"/);
assert.match(mock.nodes.footerPhone.innerHTML, /\(916\) 287-0848/);
assert.equal(mock.nodes.footerEmailWrap.hidden, false);
assert.equal(mock.nodes.footerEmail.href, "mailto:bookings@regal.rentals");
assert.equal(mock.nodes.footerEmail.textContent, "bookings@regal.rentals");
assert.equal(mock.nodes.footerSocials.hidden, false);
assert.match(mock.nodes.footerSocials.innerHTML, /target="_blank" rel="noopener noreferrer"/);
assert.doesNotMatch(mock.nodes.footerSocials.innerHTML, /Google Reviews|Nextdoor|YouTube/);

assert.equal(mock.nodes.quoteConnect.hidden, false);
assert.equal(mock.nodes.quoteSocialsWrap.hidden, false);
assert.match(mock.nodes.quoteSocialsList.innerHTML, /<span>Instagram<\/span>/);
assert.match(mock.nodes.quoteSocialsList.innerHTML, /<span>Facebook<\/span>/);
assert.match(mock.nodes.quoteSocialsList.innerHTML, /<span>TikTok<\/span>/);
assert.match(mock.nodes.quoteSocialsList.innerHTML, /target="_blank" rel="noopener noreferrer"/);
assert.equal(mock.nodes.quoteDirectWrap.hidden, false);
assert.match(mock.nodes.quoteDirectWrap.innerHTML, /Quotes, availability &amp; bookings/);
assert.match(mock.nodes.quoteDirectWrap.innerHTML, /href="mailto:bookings@regal\.rentals"/);
assert.match(mock.nodes.quoteDirectWrap.innerHTML, /Prefer to text\?/);
assert.match(mock.nodes.quoteDirectWrap.innerHTML, /href="sms:\+19162870848"/);

// Zero social URLs hides social pills & heading cleanly
const emptySocialsConfig = {
  ...CONTACT_CONFIG,
  socials: {
    instagram: { label: "Instagram", url: "" },
    facebook: { label: "Facebook", url: "" },
    tiktok: { label: "TikTok", url: "" },
    google: { label: "Google Reviews", url: "" },
    nextdoor: { label: "Nextdoor", url: "" },
    youtube: { label: "YouTube", url: "" }
  },
  phoneRaw: "",
  email: ""
};
renderContactAndSocials(mock, emptySocialsConfig);
assert.equal(mock.nodes.footerPhone.hidden, true);
assert.equal(mock.nodes.footerEmail.hidden, true);
assert.equal(mock.nodes.footerEmailWrap.hidden, true);
assert.equal(mock.nodes.footerSocials.hidden, true);
assert.equal(mock.nodes.quoteSocialsWrap.hidden, true);
assert.equal(mock.nodes.quoteDirectWrap.hidden, true);
assert.equal(mock.nodes.quoteConnect.hidden, true);

// 5. Placement & Email Separation Contract on index.html and planner.html
const homeHtml = read("index.html");
const plannerHtml = read("planner.html");
const catalogJs = read("regal-catalog-v3.js");

for (const [name, html] of [["index.html", homeHtml], ["planner.html", plannerHtml]]) {
  assert.match(html, /href="\/regal-contact\.css\?v=/, `${name} loads regal-contact.css`);
  assert.match(html, /src="\/src\/contact-ui\.js\?v=[^"]+" type="module"/, `${name} loads src/contact-ui.js`);
  assert.match(html, /<footer class="site-footer">/, `${name} uses shared .site-footer`);
  assert.match(html, /data-footer-service-area/, `${name} footer mounts service area`);
  assert.match(html, /data-footer-phone/, `${name} footer mounts phone link`);
  assert.match(html, /data-footer-email/, `${name} footer mounts email link`);
  assert.match(html, /data-footer-socials/, `${name} footer mounts active social buttons`);
  assert.match(html, /3D Event Planner/, `${name} footer keeps 3D Event Planner link`);
  assert.match(html, /Browse rental equipment/, `${name} footer keeps Browse rental equipment link`);
  assert.match(html, /Contact us/, `${name} footer keeps Contact us link`);

  // Footer must cleanly keep ONLY bookings@regal.rentals with clear purpose label
  const footerBlock = html.match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0] || "";
  assert.match(footerBlock, /Quotes, availability &amp; bookings:/, `${name} footer clearly states bookings@ purpose`);
  assert.match(footerBlock, /mailto:bookings@regal\.rentals/, `${name} footer links to bookings@regal.rentals`);
  assert.doesNotMatch(footerBlock, /info@regal\.rentals/i, `${name} footer must not contain info@regal.rentals`);

  // Top header must not contain social icons or top announcement banners
  const beforeHeader = html.split(/<header[\s>]/)[0] || "";
  assert.doesNotMatch(beforeHeader, /New &amp; Growing|More Gear Coming Soon|announcement/i, `${name} must not have a top announcement banner`);

  const headerBlock = html.match(/<header[\s\S]*?<\/header>/)?.[0] || "";
  assert.doesNotMatch(
    headerBlock,
    /facebook|tiktok|instagram|nextdoor|youtube|data-footer-socials|data-quote-socials|info@regal\.rentals/i,
    `${name} top navigation bar must not contain social icons or info@regal.rentals`
  );
}

assert.doesNotMatch(plannerHtml, /info@regal\.rentals/i, "planner.html uses bookings@regal.rentals exclusively");
assert.doesNotMatch(catalogJs, /info@regal\.rentals/i, "regal-catalog-v3.js uses bookings@regal.rentals fallback");
assert.match(catalogJs, /bookings@regal\.rentals for quotes, availability, and bookings/);

// 6. Combined "New & Growing + Item Ideas" callout contract directly below #equipment
const equipmentEndIdx = homeHtml.indexOf("</section>", homeHtml.indexOf('id="equipment"'));
const growingIdx = homeHtml.indexOf('class="growing-callout"');
const studioIdx = homeHtml.indexOf('id="studio-showcase"');
assert.ok(equipmentEndIdx > 0 && growingIdx > equipmentEndIdx && studioIdx > growingIdx, "growing-callout must appear directly below #equipment and before #studio-showcase");

const growingSection = homeHtml.match(/<section class="growing-callout"[\s\S]*?<\/section>/)?.[0] || "";
assert.match(growingSection, /New &amp; Growing — More Gear Coming Soon/);
assert.match(
  growingSection,
  /Regal Rentals and our website are new and still in development as we expand our lineup—and we're officially open for bookings! Looking for something you don't see listed yet\? Send your ideas or suggested rental items to <a href="mailto:info@regal\.rentals\?subject=Rental%20Item%20Idea">info@regal\.rentals<\/a>\./
);

// Outside of .growing-callout, index.html must never mention info@regal.rentals
const homeWithoutGrowing = homeHtml.replace(growingSection, "");
assert.doesNotMatch(homeWithoutGrowing, /info@regal\.rentals/i, "index.html must use bookings@regal.rentals everywhere outside the item-ideas callout");

assert.match(homeHtml, /id="quote-connect"/);
assert.match(homeHtml, /Connect &amp; see our setups/);

console.log("Bookings primary email, New & Growing item-ideas callout, 6 inline SVGs, and placement contracts passed.");
