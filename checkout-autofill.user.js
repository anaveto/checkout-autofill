// ==UserScript==
// @name         Checkout Autofill
// @namespace    https://github.com/anaveto/checkout-autofill
// @version      1.0.0
// @description  Automatically fills shipping and billing details at checkout. Only fills fields: never submits, clicks, or presses Enter.
// @license      Unlicense
// @match        http://*/*
// @match        https://*/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(() => {
'use strict';

// ---------------------------------------------------------------------------
// Fill these in locally with your own details; never commit real values.
// ---------------------------------------------------------------------------
const DETAILS = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '', // national format; the international form is derived
  dialCode: '',
  address1: '',
  address2: '',
  city: '',
  region: '',
  postalCode: '',
  country: '',
  countryCode: '',
};

const fullName = () => [DETAILS.firstName, DETAILS.lastName].filter(Boolean).join(' ');
const phoneWithoutZero = () => DETAILS.phone.replace(/^0+/, '');
const internationalPhone = () => DETAILS.dialCode + phoneWithoutZero();
const houseNumber = () => (DETAILS.address1.match(/^\s*(\d+[A-Za-z]?(?:-\d+)?)\b/) || [])[1] || '';
const streetOnly = () => DETAILS.address1.replace(/^\s*\d+[A-Za-z]?(?:-\d+)?[,\s]+/, '').trim() || DETAILS.address1;

// ---------------------------------------------------------------------------
// Text normalization and field matching
// ---------------------------------------------------------------------------
const COMPOUNDS = [
  [/\b(address) ?(line|level) ?(\d)\b/g, '$1 $2 $3'],
  [/\b(postal|zip|post) ?(code)\b/g, '$1 $2'],
  [/\b(email) ?(address)\b/g, '$1 $2'],
  [/\b(first|last|full|given|family|sur|user|nick|company|business|domain|host|file|middle) ?name\b/g, '$1 name'],
  [/\b(phone) ?(number|country|code)\b/g, '$1 $2'],
  [/\b(country) ?(code|name)\b/g, '$1 $2'],
  [/\b(house) ?(number|no)\b/g, '$1 $2'],
  [/\b(street) ?(name|number|no)\b/g, '$1 $2'],
];

function norm(value) {
  let s = String(value ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9+]+/g, ' ')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/\s+/g, ' ').trim();
  for (const [re, to] of COMPOUNDS) s = s.replace(re, to);
  return s;
}

const CONTROL_SELECTOR = 'input, select, textarea';
const CONTROL_MATCH = 'input,select,textarea';
const FORM_CONTROLS = 'input,select,textarea,label,option,fieldset,legend';

const JUNK_CONTAINER = 'footer, nav, header, [role="contentinfo"], [role="navigation"], [role="banner"], [role="search"], form[role="search"], [class*="newsletter" i], [id*="newsletter" i], [class*="subscribe" i], [id*="subscribe" i]';
const JUNK_FORM = /\b(newsletter|subscribe|subscription|search|login|log in|sign in|signin|sign up|signup|register|forgot|password|wishlist)\b/;
const JUNK_FIELD = /\b(newsletter|subscribe|subscription|search|login|log in|sign in|signin|password|coupon|promo|voucher|gift card|order number|tracking number|captcha|honeypot|start typing|find address|username|ip address|mac address|website address|web site address|wallet address|address type|address label|address name|address book|saved address)\b/;

const RX = {
  dial: /\b(dial|dialing|dialling|country calling|calling code|phone country|phone code|tel country|tel code)\b/,
  email: /\be ?mail\b/,
  phone: /\b(phone|telephone|mobile|cell|tel)\b|\bcontact (number|phone)\b/,
  postal: /\b(zip|zip code|postal code|post code|eircode|pin code)\b/,
  country: /\b(country|nation)\b/,
  region: /\b(state|province|region|county|territory|prefecture|emirate|canton)\b/,
  city: /\b(city|town|locality|municipality|address level 2)\b/,
  houseAndStreet: /\bhouse\b.*\b(number|no|nr)\b.*\b(street|road|address)\b/,
  houseNumber: /\b(house|building)\b.*\b(number|no|nr)\b|\bstreet (number|no)\b/,
  address2: /\b(address line [23]|address [23]|addr [23]|apartment|apt|suite|unit|floor|building|second line)\b/,
  address1: /\b(address|addr|street)\b/,
  notAddress: /\b(ip address|mac address|website address|web site address|wallet address|address type|address label|address name|address book|saved address)\b/,
  firstName: /\b(first name|fname|given name|forename|first given name)\b/,
  lastName: /\b(last name|lname|sur name|family name)\b/,
  fullNameSpecific: /\b(full name|your name|recipient|recipient name|delivery name|contact name|name on card|cardholder name|card holder name|holder name|card name|billing name|shipping name|account holder|account holder name|customer name|name on account|first and last name|first last name)\b/,
};
const NAME_EXCLUDE = /\b(company|business|organi[sz]ation|account|user|username|nick|nickname|display|file|domain|host|product|item|coupon|promo|voucher|gift|bank|store|shop|merchant|sender|middle|additional|maiden|first|last|family|given|sur|full|street|city|country)\b/;

const AC_SKIP = /\b(cc|one time code|current password|new password|username|organization|organisation|additional name|honorific prefix|honorific suffix|bday|sex|url|photo|impp|tel extension)\b/;

function fromAutocomplete(raw) {
  const a = norm(raw);
  if (!a || a === 'on' || a === 'off') return null;
  if (AC_SKIP.test(a)) return 'skip';
  if (/\be ?mail\b/.test(a)) return 'email';
  if (/\btel country code\b/.test(a)) return 'dialCode';
  if (/\btel national\b/.test(a) || /\btel\b/.test(a)) return 'phone';
  if (/\bpostal code\b/.test(a)) return 'postalCode';
  if (/\bstreet address\b/.test(a) || /\baddress line 1\b/.test(a)) return 'address1';
  if (/\baddress line [23]\b/.test(a)) return 'address2';
  if (/\baddress level 2\b/.test(a)) return 'city';
  if (/\baddress level 1\b/.test(a)) return 'region';
  if (/\bcountry name\b/.test(a) || /\bcountry\b/.test(a)) return 'country';
  if (/\bgiven name\b/.test(a)) return 'firstName';
  if (/\bfamily name\b/.test(a)) return 'lastName';
  if (/\bname\b/.test(a)) return 'fullName';
  return null;
}

function labelOwnText(label) {
  if (!label) return '';
  const parts = [];
  const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    let parent = node.parentElement, skip = false;
    while (parent && parent !== label) {
      if (parent.matches('input,select,textarea,button,option,script,style')) { skip = true; break; }
      parent = parent.parentElement;
    }
    if (!skip) parts.push(node.nodeValue || '');
  }
  return parts.join(' ');
}

function labelText(el) {
  const parts = [];
  try { for (const label of el.labels || []) parts.push(labelOwnText(label)); } catch {}
  const by = el.getAttribute && el.getAttribute('aria-labelledby');
  if (by) {
    const root = el.getRootNode();
    for (const id of by.split(/\s+/)) {
      const ref = root.getElementById ? root.getElementById(id) : null;
      if (ref) parts.push(ref.textContent || '');
    }
  }
  const wrap = el.closest && el.closest('label');
  if (wrap) parts.push(labelOwnText(wrap));
  return parts.join(' ');
}

const ATTR_HINTS = ['name', 'id', 'placeholder', 'aria-label', 'title', 'data-testid', 'data-qa', 'data-cy', 'data-automation-id', 'data-field', 'data-name', 'data-label', 'autocomplete'];
function primaryHint(el) {
  const attrs = ATTR_HINTS.map(a => el.getAttribute(a)).filter(Boolean).join(' ');
  return norm([labelText(el), attrs].join(' '));
}

function cleanText(node) {
  if (!node || node.nodeType !== Node.ELEMENT_NODE) return '';
  if (node.querySelector && node.querySelector('input,select,textarea,button,option,script,style')) return '';
  const text = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
  return text.length >= 2 && text.length <= 100 ? text : '';
}

function nearbyLabel(el) {
  const parts = [];
  let node = el;
  for (let depth = 0; depth < 3 && node; depth++) {
    let sib = node.previousElementSibling;
    for (let tries = 0; sib && tries < 3; tries++, sib = sib.previousElementSibling) {
      if (sib.matches && sib.matches('input,select,textarea,button,option')) break;
      const text = cleanText(sib);
      if (text) { parts.push(text); break; }
    }
    node = node.parentElement;
    if (!node || node.matches('form,body,main')) break;
  }
  if (!parts.length) {
    const fieldset = el.closest && el.closest('fieldset');
    const legend = fieldset && fieldset.querySelector(':scope > legend');
    const text = cleanText(legend);
    if (text) parts.push(text);
  }
  return norm(parts.join(' '));
}

// ---------------------------------------------------------------------------
// Visibility, junk containers and eligibility
// ---------------------------------------------------------------------------
const BAD_INPUT_TYPES = new Set(['hidden', 'password', 'submit', 'button', 'reset', 'image', 'file', 'checkbox', 'radio', 'range', 'color', 'date', 'datetime-local', 'month', 'week', 'time', 'search']);
const CUSTOM_SELECT_SELECTOR = '[class*="select2"],[class*="selectize"],[class*="chosen"],[class*="nice-select"],[class*="tom-select"],[class*="choices"]';

function isCustomHiddenSelect(el) {
  return el.tagName === 'SELECT' && (el.matches(CUSTOM_SELECT_SELECTOR) || !!el.closest(CUSTOM_SELECT_SELECTOR));
}

function isVisible(el) {
  const customSelect = isCustomHiddenSelect(el);
  let node = el;
  for (let depth = 0; node && node.nodeType === 1 && depth < 8 && node !== document.body; depth++, node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse' || style.opacity === '0') {
      if (!(customSelect && node === el)) return false;
    }
  }
  if (!customSelect) {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    if (rect.right + window.scrollX <= 0 || rect.bottom + window.scrollY <= 0) return false;
  }
  return true;
}

function isEligible(el) {
  if (!el || !el.matches || !el.matches(CONTROL_MATCH)) return false;
  if (el.disabled || el.readOnly) return false;
  const customSelect = isCustomHiddenSelect(el);
  if (customSelect) {
    if (el.parentElement && el.parentElement.closest('[hidden],[aria-hidden="true"],[inert]')) return false;
  } else if (el.hidden || el.getAttribute('aria-hidden') === 'true' || el.closest('[hidden],[aria-hidden="true"],[inert]')) {
    return false;
  }
  const type = el.tagName === 'INPUT' ? (el.getAttribute('type') || 'text').toLowerCase() : '';
  if (BAD_INPUT_TYPES.has(type)) return false;
  return isVisible(el);
}

function isIgnoredContainer(el) {
  if (el.closest(JUNK_CONTAINER)) return true;
  const form = el.closest('form');
  if (form) {
    const f = norm([form.id, form.getAttribute('name'), form.getAttribute('class'), form.getAttribute('action'), form.getAttribute('role'), form.getAttribute('aria-label')].join(' '));
    if (JUNK_FORM.test(f)) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Option matching for country / region / dial code selects
// ---------------------------------------------------------------------------
function scoreCountry(o) {
  const t = norm(o.textContent), v = norm(o.value);
  const name = norm(DETAILS.country), code = norm(DETAILS.countryCode);
  if ((!name && !code) || (!t && !v)) return 0;
  if ((name && (t === name || v === name)) || (code && (t === code || v === code))) return 3;
  if (name && (t.includes(name) || v.includes(name))) return 2;
  return 0;
}

function scoreRegion(o) {
  const t = norm(o.textContent), v = norm(o.value);
  const region = norm(DETAILS.region), country = norm(DETAILS.country);
  if (!t && !v) return 0;
  if (region) {
    if (t === region || v === region) return 4;
    if (t.includes(region) || v.includes(region)) return 3;
  }
  if (country && (t === country || v === country)) return 1;
  return 0;
}

function scoreDial(o) {
  const raw = (o.textContent || '') + ' ' + (o.value || '');
  const t = norm(o.textContent), v = norm(o.value);
  const dial = String(DETAILS.dialCode || '').trim(), digits = dial.replace(/\D/g, '');
  const country = norm(DETAILS.country), code = norm(DETAILS.countryCode);
  if (!dial || !digits) return 0;
  if (new RegExp(`\\+${digits}(?:\\D|$)`).test(raw)) return 4;
  if (t === `+${digits}` || v === `+${digits}` || t === digits || v === digits) return 3;
  if ((country && (t === country || v === country)) || (code && (t === code || v === code))) return 2;
  return 0;
}

function pickOption(el, kind) {
  const scorer = kind === 'country' ? scoreCountry : kind === 'region' ? scoreRegion : kind === 'dialCode' ? scoreDial : null;
  if (!scorer) return null;
  let best = null, bestScore = 0;
  for (const o of el.options) {
    if (o.disabled || o.hidden) continue;
    const score = scorer(o);
    if (score > bestScore) { best = o; bestScore = score; }
  }
  return best;
}

function selectHasCountryOptions(el) {
  if (!el.options || el.options.length <= 30) return false;
  return [...el.options].some(o => scoreCountry(o) > 0);
}

// ---------------------------------------------------------------------------
// Classifying a field
// ---------------------------------------------------------------------------
function classifyHint(el, s, type) {
  const isSelect = el.tagName === 'SELECT';
  if (isSelect) {
    const hasPlus = [...el.options].some(o => /\+\d/.test((o.value || '') + ' ' + (o.textContent || '')));
    if (hasPlus) return 'dialCode';
  }
  if (type === 'email') return 'email';
  if (RX.email.test(s)) return 'email';

  const phoneish = RX.phone.test(s);
  if (RX.dial.test(s)) return 'dialCode';
  if (/\bcountry code\b/.test(s)) {
    if (phoneish) return 'dialCode';
    if (isSelect) return 'country';
    return el.maxLength === 2 ? 'country' : 'dialCode';
  }
  if (isSelect && /\bcountry\b/.test(s)) return phoneish ? 'dialCode' : 'country';
  if (phoneish) {
    if (/\b(extension|ext|type)\b/.test(s)) return null;
    return 'phone';
  }
  if (type === 'tel') return 'phone';
  if (RX.postal.test(s)) return 'postalCode';
  if (RX.country.test(s)) return 'country';
  if (RX.region.test(s)) return 'region';
  if (RX.city.test(s)) return 'city';
  if (/\baddress line 3\b/.test(s)) return 'skip';
  if (RX.houseAndStreet.test(s)) return 'address1';
  if (RX.houseNumber.test(s)) return 'houseNumber';
  if (RX.address2.test(s)) return 'address2';
  if (RX.address1.test(s) && !RX.notAddress.test(s)) return 'address1';
  if (RX.fullNameSpecific.test(s)) return 'fullName';
  if (RX.firstName.test(s)) return 'firstName';
  if (RX.lastName.test(s)) return 'lastName';
  if (/\bname\b/.test(s) && !NAME_EXCLUDE.test(s)) return 'fullName';
  if (isSelect && selectHasCountryOptions(el)) return 'country';
  return null;
}

function classify(el) {
  if (!isEligible(el)) return null;
  if (isIgnoredContainer(el)) return null;
  const autoKey = fromAutocomplete(el.getAttribute('autocomplete') || '');
  if (autoKey === 'skip') return null;
  if (autoKey) return autoKey;
  const type = el.tagName === 'INPUT' ? (el.getAttribute('type') || 'text').toLowerCase() : '';
  const primary = primaryHint(el);
  if (!primary || JUNK_FIELD.test(primary)) return null;
  let key = classifyHint(el, primary, type);
  if (key) return key === 'skip' ? null : key;
  const nearby = nearbyLabel(el);
  if (nearby && !JUNK_FIELD.test(nearby)) {
    key = classifyHint(el, norm(primary + ' ' + nearby), type);
    if (key) return key === 'skip' ? null : key;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Filling values (no focus, no blur, no clicks, no key events, no submit)
// ---------------------------------------------------------------------------
function phoneValue(el, hasDial) {
  const national = DETAILS.phone;
  const noZero = phoneWithoutZero();
  const intl = internationalPhone();
  const intlNoPlus = intl.replace(/^\+/, '');
  const max = el.maxLength > 0 ? el.maxLength : Infinity;
  const hint = norm([el.getAttribute('placeholder'), el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('name')].join(' '));
  const intlHint = hint.includes('+') || /\b(international|country code)\b/.test(hint);
  const order = hasDial
    ? [noZero, national, intl, intlNoPlus]
    : (intlHint ? [intl, intlNoPlus, national, noZero] : [national, noZero, intl, intlNoPlus]);
  if (max !== Infinity) {
    const fits = order.find(v => v.length <= max);
    if (fits) return fits;
  }
  return order[0];
}

function desiredValue(el, key, ctx) {
  switch (key) {
    case 'fullName': return fullName();
    case 'firstName': return DETAILS.firstName;
    case 'lastName': return DETAILS.lastName;
    case 'email': return DETAILS.email;
    case 'phone': return phoneValue(el, ctx.hasDial);
    case 'dialCode': return el.maxLength === 2 ? DETAILS.dialCode.replace(/^\+/, '') : DETAILS.dialCode;
    case 'address1': return ctx.houseField ? streetOnly() : DETAILS.address1;
    case 'address2': return DETAILS.address2;
    case 'city': return DETAILS.city;
    case 'region': return DETAILS.region;
    case 'postalCode': return DETAILS.postalCode;
    case 'country': return el.maxLength === 2 ? DETAILS.countryCode : DETAILS.country;
    case 'houseNumber': return houseNumber();
    default: return '';
  }
}

function setNativeValue(el, value) {
  const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  if (setter) setter.call(el, value); else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
  el.dispatchEvent(new Event('change', { bubbles: true, composed: true }));
}

function fillControl(el, key, ctx) {
  if (el.tagName === 'SELECT') {
    if (!['country', 'dialCode', 'region'].includes(key)) return { ok: false, forceSkip: true };
    const best = pickOption(el, key);
    if (!best) return { ok: false };
    const current = el.options[el.selectedIndex];
    if (current && current.value === best.value) return { ok: false };
    setNativeValue(el, best.value);
    return { ok: true, value: best.value };
  }
  if (el.tagName === 'INPUT' && (el.getAttribute('type') || '').toLowerCase() === 'number' && key !== 'houseNumber') {
    return { ok: false, forceSkip: true };
  }
  const value = desiredValue(el, key, ctx);
  if (!value) return { ok: false, forceSkip: true };
  const current = el.value;
  if (current && current.trim() !== '') {
    if (current === value) return { ok: false, forceSkip: true };
    const overridable = key === 'country' || key === 'dialCode' || key === 'region';
    if (!overridable) return { ok: false, forceSkip: true };
  }
  setNativeValue(el, value);
  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// Checkout page detection
// ---------------------------------------------------------------------------
const CHECKOUT_TEXT = /\b(checkout|check out|shipping address|billing address|delivery address|shipping details|billing details|shipping information|billing information|payment details|payment method|place order|order summary|shipping method|delivery options|delivery details|review order|secure checkout|payment information)\b/;
let contextCache = { at: 0, href: '', value: false };

function pageLooksLikeCheckout() {
  const now = Date.now(), href = location.href;
  if (contextCache.href === href && now - contextCache.at < 1200) return contextCache.value;
  const url = norm(location.hostname + ' ' + location.pathname + ' ' + location.search + ' ' + location.hash);
  let value = /(^| )(checkouts?|check out|payments?|billing|shipping|delivery|address|orders?|purchase|cart|basket)( |$)/.test(url);
  if (!value) {
    const headings = document.title + ' ' + [...document.querySelectorAll('h1,h2,h3,legend')].slice(0, 40).map(e => e.textContent || '').join(' ');
    if (CHECKOUT_TEXT.test(norm(headings))) value = true;
  }
  if (!value && document.body) {
    const text = document.body.innerText ? document.body.innerText.slice(0, 5000) : '';
    if (CHECKOUT_TEXT.test(norm(text))) value = true;
  }
  contextCache = { at: now, href, value };
  return value;
}

// ---------------------------------------------------------------------------
// Collecting controls (open shadow roots included) and observing changes
// ---------------------------------------------------------------------------
const shadowRoots = [];
const shadowRootSet = new Set();
const observedRoots = new WeakSet();

function collectControls() {
  const out = [];
  const roots = [document, ...shadowRoots];
  for (const root of roots) {
    if (root !== document && root.isConnected === false) continue;
    try { out.push(...root.querySelectorAll(CONTROL_SELECTOR)); } catch {}
  }
  return out;
}

function observeRoot(root) {
  if (!root || observedRoots.has(root)) return;
  observedRoots.add(root);
  try {
    observer.observe(root, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'inert', 'aria-hidden', 'aria-expanded', 'placeholder', 'aria-label', 'autocomplete', 'name', 'id', 'disabled', 'readonly', 'open', 'type'],
    });
  } catch {}
}

function collectShadowRootsFrom(node) {
  if (!node || node.nodeType !== 1) return false;
  let found = false;
  const check = el => {
    if (el.shadowRoot && !shadowRootSet.has(el.shadowRoot)) {
      shadowRootSet.add(el.shadowRoot);
      shadowRoots.push(el.shadowRoot);
      observeRoot(el.shadowRoot);
      found = true;
      collectShadowRootsFrom(el.shadowRoot);
    }
  };
  check(node);
  if (node.querySelectorAll) {
    for (const el of node.querySelectorAll('*')) check(el);
  }
  return found;
}

function discoverShadowRoots(root = document) {
  let found = false;
  const walk = node => {
    let all;
    try { all = node.querySelectorAll('*'); } catch { return; }
    for (const el of all) {
      if (!el.shadowRoot) continue;
      if (!shadowRootSet.has(el.shadowRoot)) {
        shadowRootSet.add(el.shadowRoot);
        shadowRoots.push(el.shadowRoot);
        observeRoot(el.shadowRoot);
        found = true;
      }
      walk(el.shadowRoot);
    }
  };
  walk(root);
  return found;
}

function nodeRelevant(node) {
  if (!node || node.nodeType !== 1) return false;
  if (node.matches && (node.matches(CONTROL_SELECTOR) || node.matches('label,option,fieldset,legend'))) return true;
  if (node.querySelector && node.querySelector(FORM_CONTROLS)) return true;
  if (node.shadowRoot) return true;
  return false;
}

function onMutations(mutations) {
  let relevant = false;
  for (const m of mutations) {
    if (m.type === 'childList') {
      for (const node of m.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (collectShadowRootsFrom(node)) relevant = true;
        if (nodeRelevant(node)) { relevant = true; break; }
      }
      if (relevant) break;
    } else if (m.type === 'attributes') {
      const t = m.target;
      if (t && t.nodeType === 1 && (t.matches(CONTROL_SELECTOR) || (t.querySelector && t.querySelector(CONTROL_SELECTOR)) || t.shadowRoot)) {
        relevant = true;
        break;
      }
    }
  }
  if (relevant) scheduleScan();
}

// ---------------------------------------------------------------------------
// Scan and fill
// ---------------------------------------------------------------------------
const PRIORITY = { country: 0, dialCode: 1, region: 2, city: 3, houseNumber: 4, address1: 4, address2: 4, postalCode: 5, firstName: 6, lastName: 6, fullName: 6, email: 7, phone: 8 };
const userTouched = new WeakSet();
const skipped = new WeakSet();

const fillTimes = new Map();
const pauseUntil = new Map();
const MAX_FILLS_PER_KEY = 8, FILL_WINDOW = 3000, PAUSE_MS = 30000;

function mayFill(key) {
  const now = Date.now();
  if ((pauseUntil.get(key) || 0) > now) return false;
  const times = (fillTimes.get(key) || []).filter(t => now - t < FILL_WINDOW);
  fillTimes.set(key, times);
  if (times.length >= MAX_FILLS_PER_KEY) {
    pauseUntil.set(key, now + PAUSE_MS);
    fillTimes.set(key, []);
    return false;
  }
  return true;
}

function noteFill(key) {
  const times = fillTimes.get(key) || [];
  times.push(Date.now());
  fillTimes.set(key, times);
}

function scan() {
  const controls = collectControls();
  const entries = [];
  for (const el of controls) {
    if (!el.isConnected) continue;
    const key = classify(el);
    if (key) entries.push({ el, key });
  }
  if (!entries.length) return;
  const strongAddress = entries.some(e => e.key === 'address1')
    || (entries.some(e => e.key === 'postalCode') && entries.some(e => e.key === 'city'));
  if (!strongAddress && !pageLooksLikeCheckout()) return;

  const houseField = entries.some(e => e.key === 'houseNumber');
  const dialForms = new Set();
  for (const { el, key } of entries) if (key === 'dialCode') dialForms.add(el.form || null);
  const ctx = { houseField, dialForms, hasDial: false };

  entries.sort((a, b) => (PRIORITY[a.key] ?? 9) - (PRIORITY[b.key] ?? 9));
  for (const { el, key } of entries) {
    if (!el.isConnected || userTouched.has(el) || skipped.has(el)) continue;
    const form = el.form || null;
    ctx.hasDial = form ? dialForms.has(form) : dialForms.size > 0;
    if (!mayFill(key)) continue;
    let result;
    try { result = fillControl(el, key, ctx); } catch { continue; }
    if (!result.ok) {
      if (result.forceSkip) skipped.add(el);
      continue;
    }
    noteFill(key);
    if (key === 'country' || key === 'dialCode') scheduleScan(150);
  }
}

// ---------------------------------------------------------------------------
// Scheduling, user-edit protection and startup
// ---------------------------------------------------------------------------
let scanTimer = null;
function scheduleScan(delay = 200) {
  if (scanTimer !== null) return;
  scanTimer = setTimeout(() => { scanTimer = null; scan(); }, delay);
}

function markTouched(target) {
  if (target && target.nodeType === 1 && target.matches && target.matches(CONTROL_MATCH)) userTouched.add(target);
}

function watchUser() {
  document.addEventListener('keydown', e => { if (e.isTrusted) markTouched(e.target); }, true);
  document.addEventListener('input', e => { if (e.isTrusted) { markTouched(e.target); scheduleScan(250); } }, true);
  document.addEventListener('change', e => { if (e.isTrusted) { markTouched(e.target); scheduleScan(120); } }, true);
  document.addEventListener('click', e => { if (e.isTrusted) scheduleScan(120); }, true);
  window.addEventListener('popstate', () => scheduleScan(120));
  window.addEventListener('hashchange', () => scheduleScan(120));
}

const observer = new MutationObserver(onMutations);
let started = false;

function start() {
  if (started) return;
  started = true;
  observeRoot(document.documentElement);
  discoverShadowRoots();
  watchUser();
  scan();
  setTimeout(() => { discoverShadowRoots(); scheduleScan(0); }, 1200);
  setTimeout(() => { discoverShadowRoots(); scheduleScan(0); }, 3500);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
else start();

})();
