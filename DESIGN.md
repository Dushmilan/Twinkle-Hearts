# Design System: Twinkle-Hearts (Letterpress Atelier)

> **Status:** Shipped. Single source of truth for the storefront visual language.
> A prior v2 draft described a dark berry/cocoa system; it was never shipped and is superseded by this document.

## 1. Idea

A warm paper-and-ink letterpress atelier. Morning light on cream paper, one
terracotta accent, ink text. Quiet, honest, no decoration without a job.

## 2. Palette (`twinkle` in `frontend/tailwind.config.js`)

| Token | Hex | Role |
|---|---|---|
| `canvas` | `#fff8f1` | Page background |
| `sage` | `#44664b` | Support tint, About band |
| `mist` | `#dfd3c8` | Borders, hairlines |
| `rose` | `#a6381e` | The single interactive accent: CTAs, prices, active states, focus |
| `ink` | `#1f1b12` | Text, dark surfaces |

Accent lock: rose is the only accent. Sage never competes with it for CTA duty.
Light mode is locked; there is no dark theme.

## 3. Type

- Display: Playfair Display (brand-appropriate serif for a card atelier).
- Body: Public Sans. Prices use Public Sans with tabular numerals, never mono.
- Tamil/Sinhala: Noto Serif Tamil / Noto Serif Sinhala, `lang` attributes set.
- Four families, loaded with `font-display: swap`. No mono webfont ships.

## 4. Shape and depth

Radius: cards `1rem`, containers `1.5rem`, seals `50%`. Paper-tinted shadows
(`paper`, `paper-md`, `paper-lg`); no pure-black drop shadows on light surfaces.

## 5. Motion

Entry and scroll reveals only, transform/opacity only, via the shared
`Reveal` component (IntersectionObserver). Everything collapses under
`prefers-reduced-motion`. No scroll listeners, no per-card mouse physics,
no particle fields, no infinite loops except the logo pulse.

## 6. Page composition rules

- Hero: one H1, subtext under 20 words, shop primary plus WhatsApp secondary.
- Max one eyebrow pill per three sections. No trust micro-strips in heroes.
- Each section uses its own layout family; no repeated card grids.
- One CTA label per intent, everywhere. WhatsApp number comes from
  `frontend/src/utils/whatsapp.ts` (`VITE_WHATSAPP_NUMBER`), never hardcoded.
- Copy: no em/en-dashes, no invented stats, no invented testimonials,
  real product imagery only, curly quotes for customer words.

## 7. What was removed

Aceternity `3d-card`, `sparkles`, `text-generate-effect`; hero stats and
micro-strip; div-built fake product cards; `framer-motion`; dead badge,
review, and stat CSS; the dark-theme draft this file replaced.
