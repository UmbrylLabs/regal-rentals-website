import {
  CONTACT_CONFIG,
  getActiveSocials,
  getCleanEmail,
  getCleanPhone
} from "./config/contact.js";

const esc = (value) =>
  String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

export function renderContactAndSocials(root = document, config = CONTACT_CONFIG) {
  if (!root) return;

  const activeSocials = getActiveSocials(config);
  const phone = getCleanPhone(config);
  const email = getCleanEmail(config);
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
        "Text or Call: " +
        '<a class="site-footer__phone-link" href="tel:' +
        esc(phone.raw) +
        '" aria-label="Text or call Regal Rentals at ' +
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

  root.querySelectorAll("[data-footer-email]").forEach((node) => {
    const wrap = node.closest("[data-footer-email-wrap]");
    if (email) {
      node.setAttribute("href", "mailto:" + email);
      node.textContent = email;
      node.hidden = false;
      if (wrap) wrap.hidden = false;
    } else {
      node.textContent = "";
      node.hidden = true;
      if (wrap) wrap.hidden = true;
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
    const directWrap = quoteConnect.querySelector("[data-quote-direct-wrap]");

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

    if (directWrap) {
      const lines = [];
      if (email) {
        lines.push(
          '<div class="quote-connect__direct-item">' +
            "<span>Quotes, availability &amp; bookings</span>" +
            '<a class="quote-connect__link" href="mailto:' +
            esc(email) +
            '">' +
            esc(email) +
            ' <span aria-hidden="true">↗</span></a></div>'
        );
      }
      if (phone) {
        lines.push(
          '<div class="quote-connect__direct-item">' +
            "<span>Prefer to text?</span>" +
            '<a class="quote-connect__link" href="sms:' +
            esc(phone.raw) +
            '" aria-label="Text Regal Rentals at ' +
            esc(phone.display) +
            '">' +
            esc(phone.display) +
            "</a></div>"
        );
      }
      if (lines.length > 0) {
        directWrap.innerHTML = lines.join("");
        directWrap.hidden = false;
      } else {
        directWrap.innerHTML = "";
        directWrap.hidden = true;
      }
    }

    quoteConnect.hidden = activeSocials.length === 0 && !phone && !email;
  }

  // Keep footer copyright year fresh on all pages sharing the site-wide footer
  const yearNode = root.querySelector("#year");
  if (yearNode) {
    yearNode.textContent = String(new Date().getFullYear());
  }
}

if (typeof document !== "undefined") {
  renderContactAndSocials(document, CONTACT_CONFIG);
}
