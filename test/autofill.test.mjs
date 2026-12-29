import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright-core';

const TEMPLATE = readFileSync(new URL('../checkout-autofill.user.js', import.meta.url), 'utf8');
const TEST_DETAILS = {
  firstName: 'Test',
  lastName: '',
  email: 'test@example.com',
  phone: '07000000000',
  dialCode: '+99',
  address1: '1 Test Street',
  address2: '',
  city: 'Testtown',
  region: 'Testshire',
  postalCode: 'TE1 1ST',
  country: 'Testland',
  countryCode: 'TL',
};
const SCRIPT = TEMPLATE.replace(/const DETAILS = \{[\s\S]*?\n\};/, `const DETAILS = ${JSON.stringify(TEST_DETAILS, null, 2)};`);
const EXPECT = {
  fullName: 'Test',
  firstName: 'Test',
  email: 'test@example.com',
  phone: '07000000000',
  phoneNoZero: '7000000000',
  address1: '1 Test Street',
  streetOnly: 'Test Street',
  city: 'Testtown',
  region: 'Testshire',
  postalCode: 'TE1 1ST',
  country: 'Testland',
  countryCode: 'TL',
};

let browser;
before(async () => { browser = await chromium.launch({ headless: true }); });
after(async () => { await browser?.close(); });

async function openPage(html, { url = 'https://shop.test/checkout', routes = {} } = {}) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await context.addInitScript(() => {
    window.__events = { submit: 0, enter: 0, click: 0, pointerdown: 0, keydown: 0, input: 0, change: 0, submitCalls: 0, requestSubmitCalls: 0 };
    document.addEventListener('submit', e => { window.__events.submit++; e.preventDefault(); }, true);
    document.addEventListener('keydown', e => { window.__events.keydown++; if (e.key === 'Enter') window.__events.enter++; }, true);
    document.addEventListener('click', () => { window.__events.click++; }, true);
    document.addEventListener('pointerdown', () => { window.__events.pointerdown++; }, true);
    document.addEventListener('input', () => { window.__events.input++; }, true);
    document.addEventListener('change', () => { window.__events.change++; }, true);
    const origSubmit = HTMLFormElement.prototype.submit;
    HTMLFormElement.prototype.submit = function() { window.__events.submitCalls++; return origSubmit.apply(this, arguments); };
    const origRequestSubmit = HTMLFormElement.prototype.requestSubmit;
    HTMLFormElement.prototype.requestSubmit = function() { window.__events.requestSubmitCalls++; return origRequestSubmit.apply(this, arguments); };
  });
  await context.addInitScript({ content: SCRIPT });
  await page.route('**/*', route => {
    const path = new URL(route.request().url()).pathname;
    const body = Object.prototype.hasOwnProperty.call(routes, path) ? routes[path] : html;
    route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body });
  });
  await page.goto(url);
  return { context, page, errors };
}

async function waitValue(locator, expected, timeout = 4000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await locator.inputValue({ timeout: 400 });
      if (last === expected) return;
    } catch (error) {
      last = String(error);
    }
    await new Promise(resolve => setTimeout(resolve, 75));
  }
  assert.equal(last, expected);
}

async function expectValue(page, selector, expected) {
  await waitValue(page.locator(selector), expected);
}

async function expectEmpty(page, selector) {
  assert.equal(await page.locator(selector).inputValue(), '', selector);
}

async function settle(page, ms = 500) {
  await page.waitForTimeout(ms);
}

async function expectNoBrowserActions(page) {
  const events = await page.evaluate(() => window.__events);
  assert.deepEqual(
    {
      submit: events.submit,
      enter: events.enter,
      click: events.click,
      pointerdown: events.pointerdown,
      keydown: events.keydown,
      submitCalls: events.submitCalls,
      requestSubmitCalls: events.requestSubmitCalls,
    },
    { submit: 0, enter: 0, click: 0, pointerdown: 0, keydown: 0, submitCalls: 0, requestSubmitCalls: 0 },
  );
}

test('fills shipping and billing fields on a checkout without submitting, clicking or pressing keys', async () => {
  const html = `<!doctype html>
<html><head><title>Checkout</title></head><body>
<h1>Checkout</h1>
<form id="checkout" action="/pay" method="post">
  <label for="email">Email</label>
  <input id="email" name="email" type="email" autocomplete="email">
  <label for="phone">Phone</label>
  <input id="phone" name="phone" type="tel" autocomplete="tel">
  <h2>Shipping address</h2>
  <label for="first">First name</label><input id="first" name="firstName" autocomplete="given-name">
  <label for="last">Last name</label><input id="last" name="lastName" autocomplete="family-name">
  <label for="addr1">Address line 1</label><input id="addr1" name="address1" autocomplete="address-line1">
  <label for="addr2">Address line 2</label><input id="addr2" name="address2" autocomplete="address-line2">
  <label for="city">City</label><input id="city" name="city" autocomplete="address-level2">
  <label for="state">County</label><input id="state" name="state" autocomplete="address-level1">
  <label for="zip">Postcode</label><input id="zip" name="postcode" autocomplete="postal-code">
  <label for="country">Country</label>
  <select id="country" name="country" autocomplete="country">
    <option value="">Select country</option>
    <option value="US">United States</option>
    <option value="TL">Testland</option>
    <option value="DE">Germany</option>
  </select>
  <h2>Billing address</h2>
  <label for="b_first">First name</label><input id="b_first" name="billing_first_name">
  <label for="b_addr1">Address line 1</label><input id="b_addr1" name="billing_address_1">
  <label for="b_city">City</label><input id="b_city" name="billing_city">
  <label for="b_state">County</label><input id="b_state" name="billing_state">
  <label for="b_zip">Postcode</label><input id="b_zip" name="billing_postcode">
  <label for="b_country">Country</label>
  <select id="b_country" name="billing_country">
    <option value="US">United States</option>
    <option value="TL">Testland</option>
  </select>
  <label for="b_email">Email</label><input id="b_email" name="billing_email" type="email">
  <label for="b_phone">Phone</label><input id="b_phone" name="billing_phone" type="tel">
  <input id="honeypot" name="address1_extra" style="display:none" autocomplete="address-line1">
  <div style="position:absolute;left:-9999px"><input id="honeypot2" name="email" autocomplete="email"></div>
  <div style="opacity:0"><input id="honeypot3" name="city" autocomplete="address-level2"></div>
  <label for="coupon">Promo code</label><input id="coupon" name="coupon">
  <label for="notes">Order notes</label><input id="notes" name="notes">
  <button type="submit">Place order</button>
</form>
<footer>
  <form class="newsletter"><label for="nl">Email</label><input id="nl" type="email" name="newsletter_email"><button>Subscribe</button></form>
</footer>
<input type="search" id="search" placeholder="Search">
</body></html>`;

  const { context, page, errors } = await openPage(html);
  try {
    for (const [selector, value] of [
      ['#email', EXPECT.email], ['#phone', EXPECT.phone], ['#first', EXPECT.firstName], ['#last', ''],
      ['#addr1', EXPECT.address1], ['#addr2', ''], ['#city', EXPECT.city], ['#state', EXPECT.region],
      ['#zip', EXPECT.postalCode], ['#country', EXPECT.countryCode],
      ['#b_first', EXPECT.firstName], ['#b_addr1', EXPECT.address1], ['#b_city', EXPECT.city],
      ['#b_state', EXPECT.region], ['#b_zip', EXPECT.postalCode], ['#b_country', EXPECT.countryCode],
      ['#b_email', EXPECT.email], ['#b_phone', EXPECT.phone],
    ]) {
      if (value === '') await expectEmpty(page, selector);
      else await expectValue(page, selector, value);
    }
    await settle(page);
    for (const selector of ['#last', '#addr2', '#honeypot', '#honeypot2', '#honeypot3', '#coupon', '#notes', '#nl', '#search']) await expectEmpty(page, selector);
    assert.equal(page.url(), 'https://shop.test/checkout');
    await expectNoBrowserActions(page);
    assert.deepEqual(errors, []);
    await page.locator('#city').fill('Othertown');
    await settle(page, 350);
    assert.equal(await page.locator('#city').inputValue(), 'Othertown', 'a manual edit is not overwritten');
  } finally {
    await context.close();
  }
});

test('selects country, county and dial code, picks the right phone format, and leaves login, newsletter and prefilled fields alone', async () => {
  const html = `<!doctype html>
<html><head><title>Checkout</title></head><body>
<h1>Checkout</h1>
<form id="one">
  <label for="country">Country</label>
  <select id="country" autocomplete="country">
    <option value="US">United States</option><option value="TL">Testland</option><option value="DE">Germany</option>
  </select>
  <label for="state">County</label>
  <select id="state">
    <option value="">Select county</option>
    <option value="CA">California</option>
    <option value="TS">Testshire</option>
    <option value="WM">West Midlands</option>
  </select>
  <label for="dial">Phone country code</label>
  <select id="dial">
    <option value="+1">United States (+1)</option>
    <option value="+99">Testland (+99)</option>
  </select>
  <label for="phone">Phone number</label><input id="phone" type="tel">
  <label for="email">Email</label><input id="email" type="email">
  <label for="last">Last name</label><input id="last" autocomplete="family-name">
  <label for="middle">Middle name</label><input id="middle" name="middle_name">
  <label for="prefilled">City</label><input id="prefilled" value="Othertown">
</form>
<form id="two">
  <label for="phone2">Phone</label><input id="phone2" type="tel" maxlength="10">
  <label for="country2">Country</label><input id="country2" autocomplete="country-name">
  <label for="email2">Email</label><input id="email2" type="email">
  <label>Country (wrapped)<select id="wrapped_country"><option value="US">United States</option><option value="TL">Testland</option></select></label>
</form>
<form id="login" class="login-form">
  <label for="login_email">Email</label><input id="login_email" type="email">
  <label for="login_password">Password</label><input id="login_password" type="password">
</form>
<footer><form class="newsletter"><label for="nl">Email</label><input id="nl" type="email"></form></footer>
</body></html>`;

  const { context, page, errors } = await openPage(html);
  try {
    await expectValue(page, '#country', EXPECT.countryCode);
    await expectValue(page, '#state', 'TS');
    await expectValue(page, '#dial', '+99');
    await expectValue(page, '#phone', EXPECT.phoneNoZero);
    await expectValue(page, '#email', EXPECT.email);
    await expectValue(page, '#phone2', EXPECT.phoneNoZero);
    await expectValue(page, '#country2', EXPECT.country);
    await expectValue(page, '#email2', EXPECT.email);
    await expectValue(page, '#wrapped_country', EXPECT.countryCode);
    await settle(page);
    for (const selector of ['#last', '#middle', '#prefilled', '#login_email', '#login_password', '#nl']) {
      if (selector === '#prefilled') assert.equal(await page.locator(selector).inputValue(), 'Othertown');
      else await expectEmpty(page, selector);
    }
    await expectNoBrowserActions(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('fills a hidden billing section only after the user reveals it, without clicking anything itself', async () => {
  const html = `<!doctype html>
<html><head><title>Checkout</title></head><body>
<h1>Checkout</h1>
<form>
  <label for="email">Email</label><input id="email" type="email" autocomplete="email">
  <h2>Shipping address</h2>
  <label for="s_addr">Address line 1</label><input id="s_addr" autocomplete="address-line1">
  <label for="s_city">City</label><input id="s_city" autocomplete="address-level2">
  <label for="s_zip">Postcode</label><input id="s_zip" autocomplete="postal-code">
  <label><input type="checkbox" id="diff"> Use a different billing address</label>
  <div id="billing" style="display:none">
    <h2>Billing address</h2>
    <label for="b_addr">Address line 1</label><input id="b_addr" autocomplete="billing address-line1">
    <label for="b_city">City</label><input id="b_city" autocomplete="billing address-level2">
    <label for="b_zip">Postcode</label><input id="b_zip" autocomplete="billing postal-code">
  </div>
</form>
<script>
  document.getElementById('diff').addEventListener('change', e => {
    document.getElementById('billing').style.display = e.target.checked ? 'block' : 'none';
  });
</script>
</body></html>`;

  const { context, page, errors } = await openPage(html);
  try {
    await expectValue(page, '#email', EXPECT.email);
    await expectValue(page, '#s_addr', EXPECT.address1);
    await expectValue(page, '#s_city', EXPECT.city);
    await expectValue(page, '#s_zip', EXPECT.postalCode);
    await settle(page, 450);
    await expectEmpty(page, '#b_addr');
    await expectEmpty(page, '#b_city');
    await expectEmpty(page, '#b_zip');
    await expectNoBrowserActions(page);

    await page.locator('#diff').check();
    await expectValue(page, '#b_addr', EXPECT.address1);
    await expectValue(page, '#b_city', EXPECT.city);
    await expectValue(page, '#b_zip', EXPECT.postalCode);
    assert.equal(await page.locator('#diff').isChecked(), true);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('fills fields added later in a single-page checkout', async () => {
  const html = `<!doctype html>
<html><head><title>Checkout</title></head><body>
<h1>Checkout</h1>
<form id="step"><label for="email">Email</label><input id="email" type="email"></form>
<script>
  setTimeout(() => {
    const section = document.createElement('section');
    section.innerHTML = '<h2>Shipping address</h2>'
      + '<label for="addr">Address line 1</label><input id="addr" autocomplete="address-line1">'
      + '<label for="city">City</label><input id="city" autocomplete="address-level2">'
      + '<label for="zip">Postcode</label><input id="zip" autocomplete="postal-code">'
      + '<label for="country">Country</label><select id="country"><option value="US">United States</option><option value="TL">Testland</option></select>';
    document.getElementById('step').appendChild(section);
  }, 350);
</script>
</body></html>`;

  const { context, page, errors } = await openPage(html);
  try {
    await expectValue(page, '#email', EXPECT.email);
    await expectValue(page, '#addr', EXPECT.address1);
    await expectValue(page, '#city', EXPECT.city);
    await expectValue(page, '#zip', EXPECT.postalCode);
    await expectValue(page, '#country', EXPECT.countryCode);
    await expectNoBrowserActions(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('does not fill contact, product shipping-estimate, or login forms', async () => {
  const contact = `<!doctype html><html><head><title>Contact us</title></head><body>
<h1>Contact us</h1><p>We answer within a day.</p>
<form><label>Name<input id="name" name="name"></label><label>Email<input id="email" type="email"></label>
<label>Phone<input id="phone" type="tel"></label><textarea id="message" name="message"></textarea><button>Send</button></form>
</body></html>`;
  {
    const { context, page, errors } = await openPage(contact, { url: 'https://shop.test/contact' });
    try {
      await settle(page, 500);
      for (const selector of ['#name', '#email', '#phone', '#message']) await expectEmpty(page, selector);
      await expectNoBrowserActions(page);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }

  const product = `<!doctype html><html><head><title>Desk lamp</title></head><body>
<h1>Desk lamp</h1><p>Free delivery over £50.</p>
<form><label>Country<select id="est_country"><option value="US">United States</option><option value="TL">Testland</option></select></label>
<label>Postcode<input id="est_zip" autocomplete="postal-code"></label><button>Estimate shipping</button></form>
</body></html>`;
  {
    const { context, page, errors } = await openPage(product, { url: 'https://shop.test/shop/product' });
    try {
      await settle(page, 500);
      await expectEmpty(page, '#est_zip');
      assert.equal(await page.locator('#est_country').inputValue(), 'US');
      await expectNoBrowserActions(page);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }

  const login = `<!doctype html><html><head><title>Log in</title></head><body>
<h1>Log in</h1><form><label>Email<input id="email" type="email"></label><label>Password<input id="password" type="password"></label><button>Log in</button></form>
</body></html>`;
  {
    const { context, page, errors } = await openPage(login, { url: 'https://shop.test/login' });
    try {
      await settle(page, 500);
      await expectEmpty(page, '#email');
      await expectEmpty(page, '#password');
      await expectNoBrowserActions(page);
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});

test('fills checkout fields inside an iframe and an open shadow root', async () => {
  const frameHtml = `<!doctype html><html><head><title>Shipping address</title></head><body>
<h1>Shipping address</h1>
<form>
  <label for="f_addr">Address line 1</label><input id="f_addr" autocomplete="address-line1">
  <label for="f_city">City</label><input id="f_city" autocomplete="address-level2">
  <label for="f_zip">Postcode</label><input id="f_zip" autocomplete="postal-code">
  <label for="f_country">Country</label><select id="f_country"><option value="US">United States</option><option value="TL">Testland</option></select>
</form></body></html>`;
  const html = `<!doctype html><html><head><title>Checkout</title></head><body>
<h1>Checkout</h1>
<iframe src="/frame" title="Checkout frame"></iframe>
<div id="host"></div>
<script>
  const root = document.getElementById('host').attachShadow({ mode: 'open' });
  root.innerHTML = '<label for="shadow_zip">Postcode</label><input id="shadow_zip" autocomplete="postal-code">';
</script></body></html>`;

  const { context, page, errors } = await openPage(html, { routes: { '/frame': frameHtml } });
  try {
    await expectValue(page, '#shadow_zip', EXPECT.postalCode);
    const frame = page.frameLocator('iframe');
    await waitValue(frame.locator('#f_addr'), EXPECT.address1);
    await waitValue(frame.locator('#f_city'), EXPECT.city);
    await waitValue(frame.locator('#f_zip'), EXPECT.postalCode);
    await waitValue(frame.locator('#f_country'), EXPECT.countryCode);
    await settle(page, 350);
    await expectNoBrowserActions(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});

test('handles combined name fields, house number plus street, nearby labels, county, postcode and country code', async () => {
  const html = `<!doctype html><html><head><title>Checkout</title></head><body>
<h1>Checkout</h1>
<form>
  <label for="full">Full name</label><input id="full" name="full_name">
  <label for="first_and_last">First and last name</label><input id="first_and_last" name="first_and_last_name">
  <label for="first">First name</label><input id="first" name="first_name">
  <label for="last">Last name</label><input id="last" name="last_name">
  <label for="email">Email address</label><input id="email" name="email_address">
  <label for="confirm">Confirm email</label><input id="confirm" name="email_confirm">
  <label for="phone">Phone number</label><input id="phone" name="phone_number" maxlength="10">
  <label for="house">House number</label><input id="house" name="house_number">
  <label for="street">Street</label><input id="street" name="street_name">
  <label for="town">Town/City</label><input id="town" name="town_city">
  <label for="county">County</label><input id="county" name="county">
  <label for="pc">Postcode</label><input id="pc" name="postcode">
  <label for="country">Country</label><input id="country" name="country" maxlength="2">
  <div class="field"><div class="label">Address line 1</div><div class="control"><input id="plain" name="field_1"></div></div>
  <fieldset><legend>Billing address</legend>
    <div><span>Address line 1</span><input id="fs_addr" name="random_1"></div>
  </fieldset>
  <label for="middle">Middle name</label><input id="middle" name="middle_name">
  <label for="company">Company name</label><input id="company" name="company_name">
</form>
</body></html>`;

  const { context, page, errors } = await openPage(html);
  try {
    await expectValue(page, '#full', EXPECT.fullName);
    await expectValue(page, '#first_and_last', EXPECT.fullName);
    await expectValue(page, '#first', EXPECT.firstName);
    await expectValue(page, '#email', EXPECT.email);
    await expectValue(page, '#confirm', EXPECT.email);
    await expectValue(page, '#phone', EXPECT.phoneNoZero);
    await expectValue(page, '#house', '1');
    await expectValue(page, '#street', EXPECT.streetOnly);
    await expectValue(page, '#town', EXPECT.city);
    await expectValue(page, '#county', EXPECT.region);
    await expectValue(page, '#pc', EXPECT.postalCode);
    await expectValue(page, '#country', EXPECT.countryCode);
    await expectValue(page, '#plain', EXPECT.streetOnly);
    await expectValue(page, '#fs_addr', EXPECT.streetOnly);
    await settle(page);
    for (const selector of ['#last', '#middle', '#company']) await expectEmpty(page, selector);
    await expectNoBrowserActions(page);
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
});
