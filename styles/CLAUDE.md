# Styling rules (loads when working under styles/)

Moved from the root `CLAUDE.md`; the root keeps a short summary of the essentials.

## Styling Rules

### SCSS Architecture

- **Never use CSS Modules (`.module.scss`)** — use the CSS Handles convention with global SCSS files in `styles/components/`.
- Every component SCSS file starts with `@use '../../styles/globals' as *;` (adjust relative depth for nested components).
- Filenames in `styles/components/` are **camelCase** (e.g. `creatureCard.scss`).
- The owning component imports its SCSS directly: `import '@/styles/components/creatureCard.scss';`. If a sub-component shares styles with its parent (rather than owning distinct ones), it does not add its own import — the parent's stylesheet covers it.
- **Never** hardcode hex colors, raw px font-sizes, or raw px spacing/margins — always go through the tokens/mixins below.
- **Exception — the forum portal** (`app/(portal)/embed/portal`, `components/Portal/`, `styles/components/portal.scss` + `styles/components/portal/`): it is a pixel-exact port of the static forum portal, with its own palette, fonts (Georgia/system-ui) and px measurements. Hex colors live only in `styles/components/portal/_palette.scss`; px sizes, font weights and font sizes copied from the reference may stay in the other `portal/` partials. Those partials never `@use globals` (the reset and noise overlay would alter the portal) and use only `_palette` and `config/mixins`. The portal has its own root layout, so it does not load `app/globals.css`, Cinzel or the theme toggle.

### Design Tokens

**Always prefer a semantic token over a primitive, and a primitive over a hardcoded value.** The visual identity is the forum/portal palette: dark = deep slate-green with a brass hairline (never pure black), light = "pergaminho" parchment with a rust accent. There is no glow and no gold gradient anywhere. If you're about to write a hex value or reach for a raw primitive for text or a border, check the semantic list first.

**Colors** (`styles/config/_colors.scss`):

```scss
// Primitives — static hex, the same in both themes. Components should rarely
// touch them; they feed the $theme-dark / $theme-light maps.
$slate-*      // dark surfaces: bg, surface, raised, elevated, code, bar, line, ink (text over brass fill)
$parchment-*  // light surfaces: bg, surface, raised, elevated, float, code, line, line-strong
$ink-*        // text: $ink-text-dark/-light, $ink-muted-*, $ink-subtle-*
$brass-100…500 // dark accent;  $rust-100…500 // light accent;  $focus-dark / $focus-light
$state-*-dark / $state-*-light, $danger-*, $ok-*   // state text variants per theme
$seal-*       // status seals (read/new/lock/ox/ink/edge): fixed in both themes
$art-shade    // dark tint over artwork; use it for alpha MASKS (mask-image) and scrims
$ink-light    // sepia base of light-mode shadows/overlay
$success (#4caf50) / $info (#2196f3) / $warning (#ff9800) / $error (#f44336)  // fills and bars only

// Semantic tokens — same Sass names, but the VALUE is a theme custom property
// (`var(--color-…)`) generated from the `$theme-dark` / `$theme-light` maps at
// the end of _colors.scss. They flip with the theme on their own.
//
// surfaces (an elevation ladder; pair each step with `elevation($level)`):
$overlay                                             // elevation 0 — backdrop
$surface / $surface-raised / $surface-elevated / $surface-float   // elevation 1-4
$accent-overlay / $accent-overlay-hover              // accent tints (hover backgrounds)
$glow-gold / $glow-gold-strong                       // legacy names; both are `0 0 0 0 transparent`

// text & borders:
$color-bg                    // page background
$color-sunk                  // quote / sunken block background
$color-code                  // code background
$color-text / $color-text-muted / $color-text-subtle
$color-text-on-accent        // text over $color-accent-fill / primary buttons
$color-border / $color-border-strong
$color-border-control        // input / select / secondary-button outline (>= 3:1)

// accent (brass in dark, rust in light — the hue changes with the theme):
$color-accent / $color-accent-hover      // accent text, icons, titles
$color-accent-line / $color-accent-line-2 // hairlines, ◆, borders (use with-alpha), pips — ornament only, NEVER text (fails AA)
$color-accent-fill                       // small solid accent fill (active pip, badge)
$color-focus                             // focus ring, focused-input border

// controls & misc:
$color-input-bg / $color-placeholder / $color-scrollbar
$shadow-ink                              // RGB triplet: rgba(#{$shadow-ink}, .3)
$accent-gradient / $accent-fill-gradient / $accent-fill-gradient-hover  // legacy names: solid color, not a gradient

// states — text/icon: $color-success / $color-warning / $color-error / $color-info
//   ($color-error in dark is the TEXT variant, #f57a70, >= 4.5:1 also on elevated;
//    the primitive $error stays #f44336 for fills)
// states — background & border tints: $success-bg / $success-border (same for warning, error, info)
$color-danger                // destructive action text (Apagar)
$color-ok                    // success text (>= 4.5:1 on elevated)

// Static (do NOT follow the theme): every primitive above and $school-*.

// Semantic — spell schools (accent only: side bar, glyph, haze; never text/fill):
// $school-abjuracao … $school-transmutacao, $school-outra, and the $school-colors map
// ($school-adivinhacao-light is its light-mode variant). Pinned hex, independent of the palette.
```

The `-inverse` tokens and the `$primary-*`/`$gold-*`/`$neutral-*` ramps no longer exist.

### Theming (light "Pergaminho" / dark)

Dark is the default (deep slate-green surfaces, brass hairlines, never pure black); light is a parchment theme with a rust accent (the accent changes hue between themes). The theme follows the OS (`prefers-color-scheme`) unless the user chose manually: `<html data-theme="light|dark">` (absent = follow the system). The choice is stored in `localStorage` under `ifdb-theme` and applied by an inline script in the `<head>` of `app/(app)/layout.tsx` before hydration (so `<html>` has `suppressHydrationWarning`). The selector (System / Light / Dark) lives in the NavDrawer footer (`components/ThemeSwitch`, `hooks/useThemePreference`). Embeds (`app/(embed)`) follow the OS, have no switch, and accept `?tema=claro|escuro` on the iframe URL.

**How it works.** `$theme-dark` / `$theme-light` (in `styles/config/_colors.scss`) are the only place theme values live. `styles/_globals.scss` emits them as `--color-*`, `--shadow-*`, `--glow-*`, gradient and `--page-texture` custom properties on `:root` (also consumed by `app/globals.css`). The semantic Sass tokens resolve to those properties, so **components keep writing `$color-*` / `$surface*` and get both themes for free**.

**Rules of use**

- Paper roles go through semantic tokens: background `$color-bg`/`$surface*`, text `$color-text*`, borders `$color-border*`, accent text/icons `$color-accent`, accent lines/ornaments `$color-accent-line` (never as text color: it fails AA), state text `$color-error` etc., state fills `$error-bg`/`$error-border`.
- Use a primitive (`$slate-*`, `$brass-*`, `$success`…) only when the color is meant to be the same in both themes (school bars, HP bar, spell-slot pips via `slot-pip`). No `#fff`, `white` or `rgba(0,0,0,…)` literals.
- Semantic tokens are `var()`: **never** pass them to `rgba()`, `color.adjust()`, `mix()`. Use `with-alpha($token, $amount)` (returns `color-mix`). Sass color math on a primitive is fine. `theme-value($theme, $key)` gives the static value when truly needed.
- `@include light { }` / `@include dark { }` keep their API and now respect `data-theme`, but are for **exceptions** only (an image filter, a per-school color, an alpha that needs a different number). Do not use them to swap a token for another one (the semantic tokens already flip). Inside a block, repeat state selectors (`&:hover`) that touch the same property. `@include light` must be inside a selector, and `&` must be the first compound of the nested selector: put it inside the final selector (`.parent:hover .x { @include light { … } }`), not as `.parent:hover & { }` within a block. At `:root` level use `theme-root(light)` (only `_globals.scss`).
- `@include theme-scope(dark)` (or `light`) forces a theme on a subtree: use it for labels/controls placed **directly over artwork**, which stays dark in both themes. Put it before typography mixins.
- Buttons and fields use the mixins: `btn-primary` (solid accent fill, `$color-text-on-accent`), `btn-secondary`, `btn-ghost`, `btn-danger`, `field-input` (typography/padding/radius stay in the component). The primary button is never light text on light gold.
- The "premium" mixins (`premium-card`, `elevation`, `gold-border`, `gold-gradient-text`, `focus-ring`, `slot-pip`…) already use theme tokens; don't add local light overrides on top of them.
- Text must keep WCAG AA (4.5:1; 3:1 for large text and non-text like control borders/focus). Check both themes. Borderline pairs exist on purpose (e.g. `$color-text-subtle` on `$surface-elevated` in dark is 4.51:1): do not darken/lighten a surface or text token without re-measuring.
- In dark, `$color-error` is the text variant of the error color; use the primitive `$error` only for fills and bars.
- Flat theme: radii are 2/4/6/6px (`$radius-sm/md/lg/xl`); the light page has a parchment texture (`--page-texture`, set on the page background) and there is no noise overlay.
- The app's tokens are mirrored by the forum (`.forum-frontend/`, gitignored) as `--if-*` custom properties. When you change a value in `$theme-dark`/`$theme-light`, run `npm run check:forum-tokens` (reads `.forum-frontend/css-base.css`, exits 1 on divergence; skipped with a warning if the folder is absent) and update both sides together.
- Turbopack caches Sass: a token newly added under `styles/config/` can fail in `next dev` with "Undefined variable" until `.next/dev/cache` is deleted (a restart is not enough).
- Never add a colored side border to a card (`border-left: 3px solid …`).

**Typography** (`styles/config/_typography.scss`) — three font families, each with the same size scale and mixin signature `@mixin family-size($color, $weight, $line-height: 1.5, $spacing: 0, $align: left)`:

| Family                 | Mixin prefix | Use case                                         |
| ---------------------- | ------------ | ------------------------------------------------ |
| Cinzel (serif)         | `cinzel-*`   | Headings, creature/citizen names, section titles |
| Consolas (monospace)   | `mono-*`     | Code, technical/stat data                        |
| Segoe UI/Roboto (sans) | `main-*`     | Body text, labels, descriptions                  |

Sizes: `xs`(12px) `sm`(14px) `md`(16px) `lg`(18px) `xl`(20px) `2xl`(24px) `3xl`(32px).

Display size: `$font-size-display` (`clamp(2.5rem, 4.2vw, 4rem)`) for hero titles above `3xl` — set it as `font-size` after the `cinzel-*` mixin.

Extended mixins: `caption($color, $weight)` (10px, uppercase, letter-spacing) and `stat-value($color, $weight: bold)` (22px, monospace, centered — for RPG stat displays).

**Font-weight tokens:** `$font-weight-light`(300) `$font-weight-regular`(400) `$font-weight-medium`(500) `$font-weight-semibold`(600) `$font-weight-bold`(700) — pass one of these as the `$weight` argument instead of a raw number or a string like `'bold'`, so weight usage stays consistent across call sites.

**Spacing & radius** (`styles/config/_spacing.scss`): `$spacing-1` (0.25rem) through `$spacing-20` (5rem), 0.25rem increments. `$radius-sm` / `$radius-md` / `$radius-lg` / `$radius-xl` (2/4/6/6px) / `$radius-full`.

**Flex layout** (`styles/config/_flex.scss`): `flex-center`, `flex-col-center`, `flex-col-start`, `flex-col-end`, `flex-row-center`, `flex-row-start`, `flex-row-end`, `flex-col-between`, `flex-row-between`.

**Responsive & theme** (`styles/config/_mixins.scss`):

- `@include desktop { }` → `min-width: 750px` (the default; no media query needed for desktop styles themselves)
- `@include mobile { }` → `max-width: 749px` (override)
- `@include dark { }` / `@include light { }` → theme override honoring `prefers-color-scheme` **and** `data-theme` (**dark is the default**; see Theming for when to use them)
- `theme-root($theme)`, `theme-vars($theme)`, `theme-scope($theme)`, `theme-value($theme, $key)`, `with-alpha($color, $amount)` — theme plumbing, see Theming

**"Premium" decorative mixins** (`styles/config/_mixins.scss` — previously undocumented, already used across the codebase, use these instead of hand-rolling accent/elevation effects). The theme is flat: there is no glow and no gradient anymore (glow tokens are `0 0 0 0 transparent`, not `none`, so they stay valid inside box-shadow lists; `gold-gradient-text` is a solid color; `gold-border` is a solid hairline; `premium-card` is plain). The `gold-*` names are legacy and kept for call-site stability:

```scss
@include gold-border($width: 1px, $opacity: 0.4) // solid accent hairline via ::before mask
  @include gold-decorative-line($width: 48px, $height: 2px) // gold underline via ::after
  @include gold-gradient-text // solid accent text color
  @include premium-input-focus // gold focus ring for inputs
  @include premium-card($padding: $spacing-5) // card surface + border + hover border
  @include
  corner-ornament($size: 8px, $color: $color-accent-line, $opacity: 0.3) // ◆ corner decoration via ::before
  @include elevation($level: 0-4) // themed box-shadow elevation scale (var(--shadow-N))
  @include slot-pip($color: $color-accent-line-2) // spell-slot diamond
  // Controls — color, border and states only; typography/padding/radius stay in the component:
  @include btn-primary / btn-secondary / btn-ghost / btn-danger @include
  field-input; // input/textarea/select: bg, border, placeholder, focus
```

**Accessibility mixin** (also in `_mixins.scss`, not decorative — use on any custom interactive element): `@include focus-ring($color: $color-focus)` sets a `:focus-visible` outline (keyboard nav only, never shows on mouse click). Prefer this over `premium-input-focus` for anything that isn't a text input.

**Animation** (`styles/config/_animations.scss`): keyframes `fadeIn`/`fadeOut`/`slideUp`/`slideDown`/`scaleIn`/`shimmer`/`spin`, plus mixins `fade-in($duration)`, `slide-up($duration)`, `scale-in($duration)`.
