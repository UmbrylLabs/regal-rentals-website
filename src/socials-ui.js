import { SOCIALS_CONFIG, getActiveSocials, getCleanPhone } from "./config/socials.js";

const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function renderSocialsAndContact(root = document, config = SOCIALS_CONFIG) {
  if (!root) return;

  const activeSocials = getActiveSocials(config);
  const phone = getCleanPhone(config);
  const serviceArea = String(config?.serviceArea ?? "").trim();

  // 1. Site-wide Footer (/ and /planner)
  root.querySelectorAll("[data-footer-service-area]").forEach((node) => {
    if (serviceArea) {
      node.innerHTML =
        '<span class="site-footer__pin" aria-hidden="true">✦</span> ' +
        esc(serviceArea);
      node.hidden = false;
    } else {
      node.textContent = "";
      node.hidden = true;
    }
  });

  root.querySelectorAll("[data-footer-phone]").forEach((node) => {
    if (phone) {
      node.innerHTML =
        '<a class="site-footer__phone-action" href="sms:' +
        esc(phone.raw) +
        '" aria-label="Text Regal Rentals at ' +
        esc(phone.display) +
        '">Text</a> or ' +
        '<a class="site-footer__phone-action" href="tel:' +
        esc(phone.raw) +
        '" aria-label="Call Regal Rentals at ' +
        esc(phone.display) +
        '">Call</a> ' +
        '<span class="site-footer__phone-note">(fastest quote):</span> ' +
        '<a class="site-footer__phone-number" href="tel:' +
        esc(phone.raw) +
        '" aria-label="Call or text Regal Rentals at ' +
        esc(phone.display) +
        '">' +
        esc(phone.display) +
        "</a>";
      node.hidden = false;
    } else {
      node.textContent = "";
      node.hidden = true;
    }
  });

  root.querySelectorAll("[data-footer-socials]").forEach((node) => {
    if (activeSocials.length > 0) {
      node.innerHTML = activeSocials
        .map(
          (item) =>
            '<a class="footer-social-btn" href="' +
            esc(item.url) +
            '" target="_blank" rel="noopener noreferrer" aria-label="' +
            esc(item.label) +
            ' — Regal Rentals (opens in new tab)">' +
            item.svg +
            "</a>"
        )
        .join("");
      node.hidden = false;
    } else {
      node.innerHTML = "";
      node.hidden = true;
    }
  });

  // 2. Homepage Quote Section left column ("Tell us about your event")
  const quoteConnect = root.querySelector("#quote-connect");
  if (quoteConnect) {
    const socialsWrap = quoteConnect.querySelector("[data-quote-socials-wrap]");
    const socialsList = quoteConnect.querySelector("[data-quote-socials-list]");
    const phoneWrap = quoteConnect.querySelector("[data-quote-phone-wrap]");

    if (socialsWrap && socialsList) {
      if (activeSocials.length > 0) {
        socialsList.innerHTML = activeSocials
          .map(
            (item) =>
              '<a class="quote-social-pill" href="' +
              esc(item.url) +
              '" target="_blank" rel="noopener noreferrer" aria-label="' +
              esc(item.label) +
              ' (opens in new tab)">' +
              item.svg +
              "<span>" +
              esc(item.label) +
              "</span></a>"
          )
          .join("");
        socialsWrap.hidden = false;
      } else {
        socialsList.innerHTML = "";
        socialsWrap.hidden = true;
      }
    }

    if (phoneWrap) {
      if (phone) {
        phoneWrap.innerHTML =
          "<span>Prefer to text?</span>" +
          '<a class="quote-connect__phone" href="sms:' +
          esc(phone.raw) +
          '" aria-label="Text Regal Rentals at ' +
          esc(phone.display) +
          '">' +
          esc(phone.display) +
          "</a>";
        phoneWrap.hidden = false;
      } else {
        phoneWrap.innerHTML = "";
        phoneWrap.hidden = true;
      }
    }

    quoteConnect.hidden = activeSocials.length === 0 && !phone;
  }

  // Keep footer copyright year fresh on all pages sharing the site-wide footer
  const yearNode = root.querySelector("#year");
  if (yearNode) {
    yearNode.textContent = String(new Date().getFullYear());
  }
}

if (typeof document !== "undefined") {
  renderSocialsAndContact(document, SOCIALS_CONFIG);
}
