# Password Manager Forms

Build credential forms so browser and extension password managers save the credential under the right login, offer to generate a strong password, and autofill. The shared base across managers is the HTML `autocomplete` tokens; the rest reduces reliance on each manager's heuristics.

## Field tokens

| Field | Markup |
| --- | --- |
| Username or login email | `autocomplete="username"`; keep `type="email"` when the login is an email address [Apple][apple-html], [web.dev sign-in][webdev-signin] |
| Password on sign-in | `type="password" autocomplete="current-password"` |
| Password being created or changed, and its confirmation | `type="password" autocomplete="new-password"` on both fields [Apple][apple-html], [Chromium form styles][chromium-styles] |
| Emailed or SMS code | `autocomplete="one-time-code"` [Apple][apple-html], [1Password][1p] |
| Contact email that is not the login | `autocomplete="email"` [WHATWG][whatwg] |

- Use `new-password` on registration, set-password, change-password and reset fields. Safari generates its strong password from heuristics that detect password creation, and `new-password` is the documented way to mark a creation field the heuristics miss [Apple Platform Security][apple-security].
- Never use a token that misdescribes the field, insert decoy fields, or otherwise try to fool the browser [Chromium][chromium].
- Do not put `autocomplete="off"` on credential fields: it tells the user agent not to remember the value or offer past values [WHATWG][whatwg].

## Form structure

- Wrap each credential flow in its own real `<form>`, grouping its username and password fields. Never combine flows such as sign-in and registration in one form, and never skip the `<form>` element [Chromium][chromium], [1Password][1p].
- Set `method="post"`. 1Password submits through `element.click()`, and a form that does not handle that can fall back to GET and put credentials in the URL [1Password][1p].
- Give every field and form a unique `id` or `name` that stays stable across loads and deployments; never generate them [1Password][1p], [web.dev sign-in][webdev-signin]. Use different values in sign-up and sign-in forms [web.dev sign-up][webdev-signup].
- Give every field a `<label for>`; do not use placeholders as labels [1Password][1p], [web.dev sign-in][webdev-signin].

## Username on password-only forms

Every form that collects a password needs the account's username so the manager saves or updates the right login.

- When the user is already known (set-password from an invite link, change-password, reset, second step of an email-first sign-in), include a username field prefilled with the account's value [Chromium][chromium], [1Password][1p], [web.dev sign-in][webdev-signin].
- Chromium accepts a hidden field [Chromium][chromium], [Chromium form styles][chromium-styles]; 1Password's reset example uses `type="text" style="display: none;" autocomplete="username"` with a `value` [1Password][1p].
- Judgement call, not documented by any source: some managers ignore hidden fields, so prefer a visible `readonly` field with `autocomplete="username"`.

## Change-password forms

Ask for the current password (`current-password`), then the new password and its confirmation (both `new-password`), in that order, in one `<form>` with the username [1Password][1p], [Apple][apple-html].

## Password requirements

- On new-password fields, set `minlength`, `maxlength` and `passwordrules` to exactly what the server accepts, so generated passwords pass validation [1Password][1p], [Apple rules][apple-rules]. Derive the client attributes and the server schema from one shared constant.
- `passwordrules` syntax follows [Apple's rules language][apple-rules], e.g. `passwordrules="minlength: 12; required: lower; required: upper; required: digit; allowed: ascii-printable"`. Do not combine it with `pattern`; one of the new/confirm pair is enough. Apple Password AutoFill ignores rules that allow fewer than 12 characters or fewer than two of upper, lower and digits [Apple rules][apple-rules].

## Single-page apps

Chromium treats a submit as successful when the page navigates, or when `history.pushState`/`replaceState` runs and the password form is removed, and the XHR/`fetch` response carries a correct success status [Chromium][chromium], [web.dev sign-in][webdev-signin]. 1Password instead asks you not to add or remove fields dynamically and to reuse and hide them [1Password][1p]. These pull in opposite directions: after a successful credential submit, change the URL and remove the whole form; within a multi-step form, reuse and hide fields.

## On-screen keyboards

Since Chrome 108, Chrome on Android resizes only the visual viewport when the keyboard opens, so layout and `dvh`/`vh` sizes stay as if the keyboard were absent [Chrome viewport resize][chrome-resize]. On a viewport-tall form, the focused field can then stay under the keyboard. Add `interactive-widget=resizes-content` to the viewport meta so the layout viewport shrinks too and the page reflows above the keyboard; a form taller than the remaining space must scroll [Chrome viewport resize][chrome-resize], [MDN viewport meta][mdn-viewport]. Chrome on iOS and iPadOS, which use WebKit, do not support the key. Headless browsers show no keyboard: approximate it by shrinking the viewport height, and report real-device behavior as unverified.

## Verification

Headless browsers and test runners show no save or generate prompts. Test the markup: `autocomplete`, `type`, `id`/`name`, form `method`, length limits matching the server, and the username field present with the right value. For real confirmation, exercise the form once in a real browser with a signed-in manager, and tell the user which managers and prompts you did not see live.

## Checklist

- [ ] One `<form method="post">` per flow, stable unique `id`/`name`, a `<label>` per field
- [ ] `username` on the login field; prefilled username field on set-, change- and reset-password forms
- [ ] `current-password` on sign-in and current-password fields; `new-password` on new and confirm fields
- [ ] `one-time-code` on code fields; no `autocomplete="off"` or misleading tokens on credential fields
- [ ] `minlength`/`maxlength`/`passwordrules` match the server limits from a shared constant
- [ ] SPA success changes the URL, removes the form and returns a success status
- [ ] Viewport meta includes `interactive-widget=resizes-content`; the form scrolls when the keyboard leaves less height than it needs
- [ ] Markup tested; live manager behavior checked or reported as unverified

## Sources

- [Chromium: Create amazing password forms][chromium]
- [Chromium: Password form styles that Chromium understands][chromium-styles]
- [1Password: Design your website to work best with 1Password][1p]
- [Apple: Enabling Password AutoFill on an HTML input element][apple-html]
- [Apple: Customizing Password AutoFill rules][apple-rules]
- [Apple Platform Security: Password AutoFill and strong passwords][apple-security]
- [WHATWG HTML: Autofill][whatwg]
- [web.dev: Sign-in form best practices][webdev-signin]
- [web.dev: Sign-up form best practices][webdev-signup]
- [Chrome: Viewport resize behavior changes on Android][chrome-resize]
- [MDN: viewport meta tag][mdn-viewport]

[chromium]: https://www.chromium.org/developers/design-documents/create-amazing-password-forms/
[chromium-styles]: https://www.chromium.org/developers/design-documents/form-styles-that-chromium-understands/
[1p]: https://www.1password.dev/web/compatible-website-design/
[apple-html]: https://developer.apple.com/documentation/security/enabling-password-autofill-on-an-html-input-element
[apple-rules]: https://developer.apple.com/documentation/security/customizing-password-autofill-rules
[apple-security]: https://support.apple.com/guide/security/secc84c811c4/web
[whatwg]: https://html.spec.whatwg.org/multipage/form-control-infrastructure.html#autofill
[webdev-signin]: https://web.dev/articles/sign-in-form-best-practices
[webdev-signup]: https://web.dev/articles/sign-up-form-best-practices
[chrome-resize]: https://developer.chrome.com/blog/viewport-resize-behavior
[mdn-viewport]: https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/meta/name/viewport
