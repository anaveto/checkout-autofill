# Checkout Autofill

A userscript that fills shipping and billing details on checkout pages. It only fills form fields: it never submits a form, presses Enter, clicks a button or checkbox, focuses, or blurs anything.

## Install

Add `checkout-autofill.user.js` to Violentmonkey (Firefox) as a new userscript. It runs on every http/https page, but only fills a page when it looks like a checkout or has a shipping/billing address form. Hidden sections are skipped until they are visible; fields that appear later in a single-page checkout are filled as they appear.

The details live in the `DETAILS` block at the top of the script. The committed script has blank fields; fill them in locally in an ignored `*.local.user.js` copy and never commit real details.

## Behaviour

- Recognises fields by `autocomplete`, labels, names, ids, placeholders, and nearby visual labels.
- Fills both shipping and billing sections when both are visible.
- Picks the configured country in country selects, the configured region in county/state fields, and the configured dial code in phone country-code fields.
- Uses the national phone format for a normal phone field; drops the leading zero when a separate dial-code field is present.
- Uses native value setters plus `input` and `change` events so framework-controlled inputs accept the values.
- Leaves fields that already have a value alone (except default country/region/dial-code choices) and never overwrites something the user has edited.
- Skips search, newsletter/login, promo, hidden/honeypot, password, and card-number fields.
- Works in same-origin and cross-origin iframes and open shadow roots.

## Tests

```sh
npm install
npm test
```

The tests run a headless Chromium with hand-written checkout pages; nothing leaves the computer. They check that fields are filled and that no submit, Enter, click, pointer, or keyboard event occurs while filling.

## Licence

Public domain, under the Unlicense (see `LICENSE`).
