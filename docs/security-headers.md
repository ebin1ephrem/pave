# Security headers

`public/.htaccess` adds six response headers to every page and file of the site, inside `<IfModule mod_headers.c>` with `Header always set`. The legacy redirects and the single-page fallback in the same file are unchanged. `src/site/htaccess.test.ts` fails if a header goes missing, if the policy becomes enforcing, if a header names a Supabase project or a key, or if any existing rewrite line is removed or changed.

| Header | Value | Why |
|---|---|---|
| `X-Content-Type-Options` | `nosniff` | Files are only used as the type they are served as. |
| `Referrer-Policy` | `strict-origin-when-cross-origin` | Other sites see only `https://getpave.si`, never a full PAVE address. |
| `X-Frame-Options` | `DENY` | No site may show PAVE inside a frame. Nothing in the code frames PAVE; PAVE itself frames only Turnstile and evidence PDFs, which this header does not affect. |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | PAVE uses none of these. |
| `Strict-Transport-Security` | `max-age=604800` | Browsers use HTTPS only, for one week. No `includeSubDomains`, no `preload`. Raise it only once HTTPS has been stable for a while. |
| `Content-Security-Policy-Report-Only` | see `.htaccess` | Reports what a content security policy would block. It blocks nothing yet. |

The policy allows: our own origin; Cloudflare Turnstile (`https://challenges.cloudflare.com`, script and frame); and Supabase through the wildcard `https://*.supabase.co`:
- data and functions (`connect-src`);
- evidence images and the tenant logo (`img-src`, which also allows `data:`);
- evidence PDFs shown in the preview frame (`frame-src`).

No project address or key appears in the file.

## Check the headers after a deploy

1. Open `https://getpave.si/` in Chrome or Edge, then DevTools (F12).
2. On the **Network** tab, reload the page and click the first request (the document).
3. Under **Headers**, then **Response headers**, check that all six headers are there with the values above. Check `/sign-in` and one file under `/assets/` the same way.
4. Open one legacy URL to confirm the redirects still work (`docs/production-deploy.md` step 5).
5. If none of the headers appear, the host is not running `mod_headers` for `.htaccess`. Nothing breaks, but ask the host to enable it.
6. If `Strict-Transport-Security` appears twice, the host already sets it. Keep the stricter value in one place.

## Read report-only violations

There is no reporting endpoint, so violations show only in the browser.

1. Open DevTools, then the **Console** tab, and use the site: sign in, open an assessment, upload and preview evidence, generate a PDF, and send a form with Turnstile.
2. A violation reads like `[Report Only] Refused to load ... because it violates the following Content Security Policy directive: "..."`. It names the blocked address and the directive.
3. For each one, write down the page, the address and the directive. Then decide:
   - if the address is one PAVE really needs, add it to that directive;
   - otherwise, find and remove whatever loads it.

### What the built site already contains

Checked in `dist` after `npm run build` on 21 Dec 2026:
- **No inline scripts and no external fonts.** `index.html` loads one module script and one stylesheet from `/assets/`; both fonts are self-hosted `.woff2` files.
- **Inline `style` attributes:** covered by `'unsafe-inline'` in `style-src`.
- **The structured-data block** (`application/ld+json`): a data block, not run as script, so it is not affected.
- **`data:` images:** the CSS select arrow and the PDF logo are covered by `img-src data:`.
- **Downloads** (`blob:` links for CSV, JSON and PDF files): saved as downloads, not loaded into the page.
- **Code in the libraries that this app never reaches:**
  - Supabase realtime's optional background worker (PAVE opens no realtime channel);
  - a `Function("return this")` fallback for old browsers;
  - jsPDF's `pdfobjectnewwindow` mode, which would load a script from `cdnjs.cloudflare.com`.

  If any of them ever appears in the Console, treat it like any other violation.
- **Addresses that appear only as text:** documentation links, XML namespaces, `localhost` and `getpave.si` are not requested.

## Switch to enforcing

Only after **one full week of normal use with no violations** in the Console, on every role's screens:
1. In `.htaccess`, change `Content-Security-Policy-Report-Only` to `Content-Security-Policy`, with the same value.
2. Update the report-only test in `src/site/htaccess.test.ts` on purpose.
3. Deploy, then repeat the checks above.

Any violation during that week restarts the week once it is fixed.
