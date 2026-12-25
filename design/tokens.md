# PAVE design tokens

Source: the FundRadar codebase (`src/app/globals.css`, `src/components/admin/*`, `src/components/public/opportunity-card.tsx`, `src/app/admin/login/page.tsx`), read at commit `16b2b4a`. Values are copied from source, not measured from the rendered site. They live in `src/index.css` as a Tailwind v4 `@theme` block, which generates both the CSS variables and the utility classes; there is no separate `tailwind.config`.

Open items: none.

## Colour

Proportion rule: about 78% white or off-white, about 18% charcoal, under 5% lime. Hierarchy comes from type, space, contrast and 1px lines, not from adding colours.

| Token | Hex | Use |
|---|---|---|
| `canvas` | `#ffffff` | Page and card background |
| `subtle` | `#f6f7f4` | App background behind cards, hover fill, disabled field |
| `ink` | `#151515` | Primary text, primary button, dark panel |
| `ink-2` | `#202020` | Dark surface variant |
| `ink-3` | `#2a2a2a` | Primary button hover |
| `body` | `#151515` | Body text |
| `muted` | `#707070` | Secondary text, eyebrow |
| `faint` | `#707070` | Placeholder, inactive icons, fact labels (was `#9a9a9a`, 2.8:1; raised for AA) |
| `on-dark` | `#ffffff` | Text on ink |
| `on-dark-muted` | `#a6a6a6` | Secondary text on ink |
| `on-dark-faint` | `#8f8f8f` | Tertiary text on ink (was `#707070`, 3.7:1; raised for AA) |
| `accent` | `#b9ff5a` | Accent button, active nav icon, emphasis bar, selection |
| `accent-hover` | `#aaf04d` | Accent button hover |
| `line` | `#e7e7e7` | Default 1px border |
| `line-strong` | `#d8d8d8` | Hover border, dashed empty-state border |
| `line-control` | `#8a8a8a` | Borders of fields and switches: 3.45:1 on white, 3.21:1 on `subtle` (WCAG 1.4.11) |
| `ok` | `#1f7a4d` | Positive status |
| `warn` | `#b76e00` | Caution status |
| `danger` | `#c0392b` | Error and destructive status |

Other colour values used in source: secondary button hover border `#b9b9b9`; focus ring `rgba(185, 255, 90, 0.4)` (accent at 40%); line on dark `rgba(255, 255, 255, 0.08)`; status badge fills are the status colour at 5% with a 30% border (40% for warn).

## Type

| Role | Family | Size | Line height | Weight | Tracking |
|---|---|---|---|---|---|
| `display-xl` | Inter Tight | `clamp(40px, 6vw, 82px)` | 1.0 | 500 | -0.04em |
| `display-lg` | Inter Tight | `clamp(32px, 4vw, 60px)` | 1.04 | 500 | -0.035em |
| `display-md` | Inter Tight | `clamp(26px, 2.6vw, 40px)` | 1.08 | 500 | -0.03em |
| Sign-in title | Inter Tight | 30px | 1.1 | 500 | -0.035em |
| Page title | Inter Tight | 26px | 1.12 | 500 | -0.032em |
| Stat value | Inter Tight | 30px | 1.0 | 500 | -0.035em, tabular numerals |
| Card title | Inter Tight | 17px | 1.25 | 500 | -0.02em |
| Step title | Inter | 15.5px | default | 500 | -0.02em |
| `lede` | Inter | `clamp(16px, 1.4vw, 19px)` | 1.6 | 400 | -0.01em |
| Body | Inter | 16px | 1.55 | 400 | 0 |
| Supporting | Inter | 14px | relaxed | 400 | 0 |
| Nav item | Inter | 13.5px | default | 400 (500 active) | 0 |
| Label | Inter | 13px | default | 500 | 0 |
| `hint` | Inter | 12.5px | 1.45 | 400 | 0 |
| Pill | Inter | 11.5px | default | 500 | -0.005em |
| Stat label | Inter | 11.5px | default | 600 | 0.07em, uppercase |
| `eyebrow` | Inter | 11px | default | 600 | 0.09em, uppercase |
| Fact label | Inter | 11px | default | 400 | 0.06em, uppercase |

Fonts: Inter and Inter Tight, variable weight 100 to 900, Latin subset, self-hosted from `src/assets/fonts` (the same files FundRadar ships). Headings default to weight 500, tracking -0.035em, line height 1.05, balanced wrapping. Body uses font features `cv05` and `ss01`.

## Radius

| Token | Value | Use |
|---|---|---|
| `control` | 6px | Small button, small field, nav item, brand mark |
| `button` | 8px | Button, field |
| `card` | 12px | Card, stat tile, step, empty state |
| `panel` | 16px | Large panel |
| `showcase` | 22px | Dark feature panel |
| pill | 999px | Badges and chips |

## Shadow

| Token | Value |
|---|---|
| `float` | `0 8px 24px rgba(0, 0, 0, 0.08)` |
| `lifted` | `0 24px 70px rgba(0, 0, 0, 0.14)` |
| `showcase` | `0 30px 80px rgba(0, 0, 0, 0.16)` |
| Card hover | `0 12px 30px rgba(0, 0, 0, 0.055)` |

Cards sit flat by default; borders, not shadows, separate surfaces.

## Spacing and layout

Tailwind's 4px scale is used unchanged. Recurring values:

| Where | Value |
|---|---|
| Page container | max 1200px (`page`), 1320px (`wide`); side padding 20px, 24px from 768px, 36px from 1024px |
| App sidebar | 248px wide; hidden behind a menu button below 1024px |
| App page padding | 20px / 24px; 36px / 32px from 1024px |
| Card padding | 20px (16px on small screens) |
| Grid gap between cards | 12px for tiles and steps, 16px for cards |
| Badge gap | 6px |
| Eyebrow to headline | 10px |
| Public section rhythm | 64px, 96px from 768px, 128px from 1280px |

## Components

| Component | Spec |
|---|---|
| Button | Height 46px, padding 20px, radius 8px, 14.5px / 500. Small: 36px, 13px padding, radius 6px, 13px. Large: 52px, 26px padding, 15.5px. Hover lifts 1px; press scales to 0.988; disabled 50% opacity. |
| Button variants | Primary: ink on white text. Accent: lime with ink text. Secondary: white, 1px line, ink text. Ghost: transparent, muted text. Danger (PAVE addition): danger at 5% fill, 30% border. |
| Field | Height 48px, padding 14px, radius 8px, 1px line, 15px text. Focus: ink border and 3px accent ring. Invalid: danger border. Small: 36px. |
| Pill / badge | Height 24px, padding 9px, full radius, 11.5px / 500, 1px line, muted text on white. Tones: dark, accent, ok, warn, danger, faint. |
| Filter chip | Pill at 32px height; selected is ink with white text; hover darkens border and text. |
| Card | White, 1px line, radius 12px. Linked cards lift 4px and gain the card-hover shadow. |
| Status card | Badges row, 17px title, 13px subtitle, two-line description, two-column facts above a top border, tag row, text call to action with arrow. |
| Stat tile | Card with uppercase label, 30px value, 12.5px hint, optional 3px by 36px accent bar. |
| Step | Card with a two-digit number (13px Inter Tight, muted), 15.5px title, 13.5px body. Hover lifts 2px. |
| Dark panel | Ink background, radius 22px, optional dot grid at 40% opacity. |
| Dot grid | 1px dots at 10% black (or white on dark), 20px spacing. |
| Focus | 2px ink outline, 2px offset; accent outline on dark surfaces. |

## Motion

| Token | Value |
|---|---|
| Fast | 180ms |
| Base | 320ms |
| Button and card transitions | 220ms to 250ms |
| `ease-standard` | `cubic-bezier(0.22, 0.61, 0.36, 1)` |
| `ease-out` | `cubic-bezier(0.16, 1, 0.3, 1)` |
| `ease-out-soft` | `cubic-bezier(0.22, 1, 0.36, 1)` |

All motion is removed when the user prefers reduced motion.

## PAVE additions (not in FundRadar)

These are built only from the tokens above.

| Addition | Rule |
|---|---|
| Band colours | Explore: `subtle` fill, `line` border, ink text. Validate: ink fill, white text. Scale: accent fill, ink text. |
| Confidence dot | 6px dot inside the stage badge: `ok` for high, `warn` for medium, `danger` for low. Always paired with a text label for screen readers. |
| Step states | Done: "Done" in `ok`. Current: ink border and accent bar. Upcoming: `subtle` fill. |
| Danger button | See button variants. |

## Public site

Applies only inside the public site's layout (`.site` on `SiteLayout`, routes `/`, `/product`, `/framework`, `/who-its-for`, `/pricing`, `/about`, `/demo`, `/contact`, `/faq`, `/privacy`, `/terms`). Every value is in `src/index.css`: the `@theme` block for tokens, the "Public site" part of `@layer components` for the scoped rules. The signed-in app, sign-in and the styleguide are not inside `.site` and do not change.

### Theme

Light by default: white and off-white surfaces, ink for text, dark panels and primary buttons. The accent `#b9ff5a` is for highlights, active states and small details only (the active nav underline, the hero underline, 3px emphasis bars, icon tiles, the Scale band chip, the accent button): never a section, panel or page background. Accent on white is 1.2:1, so it is never the only sign of a state and never carries text on white.

| Token | Value | Use |
|---|---|---|
| `muted-strong` | `#555555` | Inactive nav and header links (readable over the translucent pill on dark sections) |
| `ink-soft` | `#444444` | The roadmap's names on the model: about 80% ink, plain text with nothing behind it |

### Type scale

Inside `.site`, the display classes and `.lede` use the larger scale below. Defined as Tailwind `--text-*` tokens, so `text-hero`, `text-display-1`, `text-display-2` and `text-lead` also exist as utilities.

| Token | Size | Line height | Tracking | Replaces on the site |
|---|---|---|---|---|
| `hero` | `clamp(44px, 7vw, 88px)` | 1.0 | -0.03em | `display-xl` |
| `display-1` | `clamp(38px, 5.4vw, 72px)` | 1.03 | -0.028em | `display-lg` |
| `display-2` | `clamp(30px, 4vw, 54px)` | 1.06 | -0.024em | `display-md` |
| `lead` | `clamp(17px, 1.55vw, 21px)` | 1.6 | -0.01em | `lede` |

The three display sizes also get `word-spacing: 0.06em` (`--site-heading-word-spacing`) so words stay clearly apart at large sizes.

### Numbered section labels

Each section eyebrow under an `h2` (`SectionTitle`) is numbered per page, `01`, `02`, ..., by a CSS counter on `main`: ink, tabular numerals, then a 1px `line-strong` rule and the eyebrow text. Screen readers skip the number where the browser supports alternative text for generated content. Page heroes and `h1` titles are not numbered.

### Header

| State | Look |
|---|---|
| Top of page (scroll up to 40px) | Full-width bar in header glass, 1px bottom line, 64px tall |
| Scrolled past 40px | The bar fades out; a pill fades in, inset in the page container, radius full, header glass, 1px line, `float` shadow, moved 10px down from the top (`--site-float-offset`) |
| Header glass (`.site-glass`) | White at 96% (`--site-glass`), 24px blur and 1.4 saturation (`--site-glass-blur`). Ink text behind it shows at 1.08:1 against the glass, so it cannot be read through. |
| Below 1024px | The pill (52px tall) holds the logo and a 44px menu button, concentric with the pill's rounded end: 4px clear on every side. The menu opens a drawer card (radius 22px, `lifted` shadow) below the pill; Escape closes it and returns focus to the button. While closed it is `inert`. |

Nav links: 13.5px, `muted-strong`; the active link is ink, weight 500, with a 2px accent underline.

### Scroll progress and back to top

| Part | Spec |
|---|---|
| Progress bar | 2px ink bar with a 1px accent edge below it, fixed at the very top, scaled with `scaleX` once per frame. Ink shows on light sections (18.26:1 on white), accent on dark ones (15.23:1 on ink). Decorative (`aria-hidden`); never transitioned. |
| Back to top | 44px circle, bottom right (16px, 24px from 640px), white fill, 1px ink border, ink arrow, `float` shadow. Shown after one screen of scroll. Scrolls smoothly to the top (instantly with reduced motion) and moves focus to the header logo link. Hidden state is `inert`. |

### Motion

| Rule | Value |
|---|---|
| Durations | 180ms (`--motion-fast`: drawer) to 320ms (`--motion-base`: header, back to top) |
| Curve | One: `--ease-site` = `cubic-bezier(0.22, 1, 0.36, 1)` |
| Properties | `transform` and `opacity` only |
| Reduced motion | Transitions are removed and nothing scales or slides; states still change, instantly. Smooth scroll becomes an instant jump. |

### Scroll reveals

Headings, text blocks and cards fade up once as they come into view; the page hero plays a short entrance on load instead. Script: `src/site/reveal.ts` (one `IntersectionObserver`, no scroll listener); styles: "Reveal" in `src/index.css`.

| Token | Value | Use |
|---|---|---|
| `--reveal-duration` | 600ms | Scroll reveal |
| `--reveal-distance` | 24px | Scroll reveal: starts this far below, `translateY` |
| `--reveal-enter-duration` | 500ms | Hero entrance on load |
| `--reveal-enter-distance` | 12px | Hero entrance |
| Stagger | 70ms per item, at most 5 steps (350ms) | Items in the same row or grid, left to right; hero parts in order. `STAGGER_MS` in `reveal.ts`. |
| Curve | `--ease-out` | Both |

| Rule | Behaviour |
|---|---|
| Properties | `opacity` and `transform` only, so nothing shifts |
| Once | An item reveals once and is then handed back to its own styles; scrolling up never hides it again |
| Already in view | Never hidden: only what is below the fold when the page is set up starts hidden |
| No script | Fully visible: the hidden state exists only under `html.reveal-ready`, which script sets |
| Reduced motion | Nothing hidden, nothing moves; script does not run the reveal |
| Print | Fully visible: the rules apply on `screen` only |
| Not revealed | Forms, decorative layers, positioned overlays, anything with its own transform; the signed-in app |

### Hover and press (public site)

| Element | Pointer with hover | Touch |
|---|---|---|
| Buttons | Lift 2px (`translate`); press returns to 0 and scales to 0.98 | Press only |
| Linked cards (`card-interactive`), how-it-works steps | Lift with a soft shadow (existing card motion); press settles to 0 and 0.995 | Press only |
| Footer links (`site-link`) | 1px underline slides in from the left (`--motion-base`) | None |

Lifts apply only under `(hover: hover) and (pointer: fine)`. With reduced motion, colours still change but nothing lifts or presses. Focus outlines are unchanged.

Existing shared transitions (button and link colour, card border and shadow) predate this and are not yet changed.

### Contrast (WCAG 2.1 AA)

The header glass is white at 96% opacity. Over the darkest section (ink) that is `#f6f6f6`.

| Pair | Ratio |
|---|---|
| Inactive nav `#555555` on the pill over a dark section | 6.90 |
| Inactive nav `#555555` on white | 7.46 |
| Active nav ink on the pill over a dark section | 16.90 |
| Muted `#707070` on white / on `subtle` | 4.95 / 4.61 |
| Faint `#707070` on white / on `subtle` (placeholders too) | 4.95 / 4.61 |
| `on-dark-faint` `#8f8f8f` on ink | 5.65 |
| `line-control` `#8a8a8a` (field and switch borders) on white / on `subtle` | 3.45 / 3.21 |
| `on-dark-muted` `#a6a6a6` on ink | 7.50 |
| Back to top: white fill against a dark section / ink border against white | 18.26 / 18.26 |
| Ink on accent | 15.23 |

