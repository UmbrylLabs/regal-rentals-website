import assert from "node:assert/strict";
import fs from "node:fs";
import {
  PLATFORM_KEYS,
  SOCIALS_CONFIG,
  SOCIAL_ICONS,
  getActiveSocials,
  getCleanPhone
} from "../src/config/socials.js";
import { renderSocialsAndContact } from "../src/socials-ui.js";

const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");

// 1. All 6 event-rental platforms and crisp inline SVGs are pre-built
assert.deepEqual(PLATFORM_KEYS, [
  "instagram",
  "facebook",
  "tiktok",
  "google",
  "nextdoor",
  "youtube"
]);

for (const key of PLATFORM_KEYS) {
  assert.ok(SOCIALS_CONFIG[key], `Missing config entry for ${key}`);
  assert.equal(typeof SOCIALS_CONFIG[key].label, "string");
  assert.equal(typeof SOCIALS_CONFIG[key].url, "string");
  const svg = SOCIAL_ICONS[key];
  assert.ok(svg && svg.startsWith("<svg ") && svg.endsWith("</svg>"), `Invalid inline SVG for ${key}`);
  assert.doesNotMatch(svg, /<script|onload=/i);
}

// 2. Default config filters strictly to non-empty URLs (Facebook & TikTok)
const defaultActive = getActiveSocials();
assert.deepEqual(
  defaultActive.map((item) => item.key),
  ["facebook", "tiktok"]
);
assert.equal(SOCIALS_CONFIG.serviceArea, "Serving Cameron Park, El Dorado Hills & Folsom, CA");
assert.deepEqual(getCleanPhone(), { raw: "+1916XXXXXXX", display: "(916) XXX-XXXX" });
assert.equal(getCleanPhone({ ...SOCIALS_CONFIG, phoneRaw: "   " }), null);

// 3. Adding URLs to all 6 platforms activates all 6 automatically
const allSixConfig = {
  ...SOCIALS_CONFIG,
  instagram: { label: "Instagram", url: "https://www.instagram.com/rentregal" },
  facebook: { label: "Facebook", url: "https://www.facebook.com/rentregal" },
  tiktok: { label: "TikTok", url: "https://www.tiktok.com/@rentregal" },
  google: { label: "Google Reviews", url: "https://g.page/r/rentregal/review" },
  nextdoor: { label: "Nextdoor", url: "https://nextdoor.com/pages/regal-rentals" },
  youtube: { label: "YouTube", url: "https://www.youtube.com/@rentregal" }
};
assert.equal(getActiveSocials(allSixConfig).length, 6);

// 4. Exercise DOM rendering for default, all-six, and empty/blank states
function makeMockRoot() {
  const footerArea = { hidden: true, innerHTML: "", textContent: "" };
  const footerPhone = { hidden: true, innerHTML: "", textContent: "" };
  const footerSocials = { hidden: true, innerHTML: "" };
  const quoteSocialsWrap = { hidden: true };
  const quoteSocialsList = { innerHTML: "" };
  const quotePhoneWrap = { hidden: true, innerHTML: "" };
  const year = { textContent: "" };
  const quoteConnect = {
    hidden: true,
    querySelector(sel) {
      if (sel === "[data-quote-socials-wrap]") return quoteSocialsWrap;
      if (sel === "[data-quote-socials-list]") return quoteSocialsList;
      if (sel === "[data-quote-phone-wrap]") return quotePhoneWrap;
      return null;
    }
  };
  return {
    nodes: {
      footerArea,
      footerPhone,
      footerSocials,
      quoteConnect,
      quoteSocialsWrap,
      quoteSocialsList,
      quotePhoneWrap,
      year
    },
    querySelectorAll(sel) {
      if (sel === "[data-footer-service-area]") return [footerArea];
      if (sel === "[data-footer-phone]") return [footerPhone];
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
renderSocialsAndContact(mock, SOCIALS_CONFIG);
assert.equal(mock.nodes.footerArea.hidden, false);
assert.match(mock.nodes.footerArea.innerHTML, /Serving Cameron Park, El Dorado Hills &amp; Folsom, CA/);
assert.equal(mock.nodes.footerPhone.hidden, false);
assert.match(mock.nodes.footerPhone.innerHTML, /href="sms:\+1916XXXXXXX"/);
assert.match(mock.nodes.footerPhone.innerHTML, /href="tel:\+1916XXXXXXX"/);
assert.match(mock.nodes.footerPhone.innerHTML, /\(fastest quote\):/);
assert.equal(mock.nodes.footerSocials.hidden, false);
assert.match(mock.nodes.footerSocials.innerHTML, /target="_blank" rel="noopener noreferrer"/);
assert.doesNotMatch(mock.nodes.footerSocials.innerHTML, /Instagram|Google Reviews|Nextdoor|YouTube/);
assert.equal(mock.nodes.quoteConnect.hidden, false);
assert.equal(mock.nodes.quoteSocialsWrap.hidden, false);
assert.match(mock.nodes.quoteSocialsList.innerHTML, /target="_blank" rel="noopener noreferrer"/);
assert.match(mock.nodes.quoteSocialsList.innerHTML, /<span>Facebook<\/span>/);
assert.match(mock.nodes.quoteSocialsList.innerHTML, /<span>TikTok<\/span>/);
assert.equal(mock.nodes.quotePhoneWrap.hidden, false);
assert.match(mock.nodes.quotePhoneWrap.innerHTML, /Prefer to text\?/);
assert.match(mock.nodes.quotePhoneWrap.innerHTML, /href="sms:\+1916XXXXXXX"/);

// Zero social URLs + blank phoneRaw hides containers cleanly with no empty headings
const emptyConfig = {
  ...SOCIALS_CONFIG,
  facebook: { label: "Facebook", url: "" },
  tiktok: { label: "TikTok", url: "" },
  phoneRaw: ""
};
renderSocialsAndContact(mock, emptyConfig);
assert.equal(mock.nodes.footerPhone.hidden, true);
assert.equal(mock.nodes.footerSocials.hidden, true);
assert.equal(mock.nodes.quoteSocialsWrap.hidden, true);
assert.equal(mock.nodes.quotePhoneWrap.hidden, true);
assert.equal(mock.nodes.quoteConnect.hidden, true);

// 5. Placement contract on index.html and planner.html (Footer + Quote left column ONLY)
const homeHtml = read("index.html");
const plannerHtml = read("planner.html");

for (const [name, html] of [["index.html", homeHtml], ["planner.html", plannerHtml]]) {
  assert.match(html, /href="\/regal-socials\.css\?v=/, `${name} loads regal-socials.css`);
  assert.match(html, /src="\/src\/socials-ui\.js\?v=[^"]+" type="module"/, `${name} loads src/socials-ui.js`);
  assert.match(html, /<footer class="site-footer">/, `${name} uses shared .site-footer`);
  assert.match(html, /data-footer-service-area/, `${name} footer mounts service area`);
  assert.match(html, /data-footer-phone/, `${name} footer mounts phone/SMS`);
  assert.match(html, /data-footer-socials/, `${name} footer mounts active social buttons`);
  assert.match(html, /Event Planner/, `${name} footer keeps Event Planner link`);
  assert.match(html, /Browse rental equipment/, `${name} footer keeps Browse rental equipment link`);
  assert.match(html, /Contact us/, `${name} footer keeps Contact us link`);

  const headerBlock = html.match(/<header[\s\S]*?<\/header>/)?.[0] || "";
  assert.doesNotMatch(
    headerBlock,
    /facebook|tiktok|instagram|nextdoor|youtube|data-footer-socials|data-quote-socials/i,
    `${name} top navbar must not contain social icons`
  );
}

assert.match(homeHtml, /id="quote-connect"/);
assert.match(homeHtml, /Connect &amp; see our setups/);

console.log("Central socials config, 6 inline SVGs, empty-state hiding, and placement contracts passed.");
