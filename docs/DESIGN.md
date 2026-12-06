# Design System: Share-to-Unlock Resource Pages

This document is the visual source of truth for the app. Every screen that is built follows it. Product behavior is defined in the PRD, `docs/PRD.en.md` and `docs/PRD.id.md` (version 1.1; the Indonesian version is the reference). This document defines how that behavior looks, reads, and moves.

- **Base theme:** "Amber Slate" (dark mode) by Serafim on 21st.dev, <https://21st.dev/@serafimcloud/themes/amber-slate>. It is the closest public theme: graphite neutrals, a single orange accent, and an 8px base radius. §2.7 lists where this system departs from it.
- **Visual reference:** <https://bruce-stickstyle.pages.dev/>, the single-resource page that this app generalizes.
- **Scope:** dark mode only in v1. The interface is in English.
- **How to read this document:** §1 to §7 are the rules. §8 is the token sheet that carries them into code. §9 lists the screens and states to cover. §10 and §11 state how the coding agent applies the system and when a screen is done.

## 1. Visual Theme & Atmosphere

A dark, editorial "creator toolkit" page: a near-black canvas with a faint dot grid at the top, oversized tight-tracked display type that ends in an accent period, small monospaced uppercase labels, hairline borders, and exactly one warm accent that marks every action. The atmosphere is calm and technical, like a well-printed spec sheet. Nothing glows and nothing floats. Hierarchy comes from type size, spacing, and one color.

- **Density:** 4 of 10. Gallery-airy public pages, balanced admin screens.
- **Variance:** 5 of 10. Left-aligned; one column on phones; a two-column split on desktop.
- **Motion:** 2 of 10. Static and restrained. CSS transitions only. The public page works with JavaScript off.
- **Depth:** flat. Cards are separated by 1px hairlines. The unlock card carries the only shadow.

## 2. Color Palette & Roles

Dark mode is the only mode (`color-scheme: dark`).

### 2.1 Brand accent: one color, set by the owner

- **Ember Orange** (#ff914d): the default brand accent. It fills the primary button, the brand mark, and the "FREE" badge, and colors the section eyebrows, the focus ring, the unlocked status, and the period after display titles. The owner can replace this one value in Settings. Every derived tone in §2.5 follows from it at run time.

### 2.2 Surfaces

- **Canvas Ink** (#080808): page background and input background. Off-black, never pure black. Also the text color on the accent.
- **Panel Ink** (#101010): unlock card, login card, admin panels. Nearly opaque, so the dot grid does not show through.
- **Well Gray** (#222222): disabled buttons, progress track, hovered table row.

### 2.3 Text

- **Paper White** (#f5f5f2): primary text. Slightly warm off-white.
- **Stone Gray** (#a5a5a5): secondary text: descriptions, taglines, helper text.
- **Fog Gray** (#999999): tertiary text: field messages, captions, footer.
- **On-Accent Ink** (#080808): text and icons on the accent. With the default accent the contrast is 9.4:1. Settings rejects any accent that gives this ink less than 4.5:1 (PRD FR-A13).

### 2.4 Lines

- **Hairline** (#292929): 1px dividers under the header, above the footer, under the card top bar, and between steps.
- **Edge Gray** (#303030): 1px outer border of cards and images.
- **Input Edge** (#666666): 1px border of inputs and neutral buttons. It is the one line that must reach 3:1 against Panel Ink, so that control boundaries meet WCAG non-text contrast. The reference page uses #363636 here, which reaches only 1.7:1.
- **Step Ring** (#3b3b3b): 1px outline of the step-number circle and of neutral status tags.
- **Separator Gray** (#555555): the " / " between meta labels.

### 2.5 Accent tones derived from the accent

The values below are the defaults for Ember Orange. The app computes them from the owner's accent with `color-mix`, using the formulas in §8.

| Name | Default | Used for |
|---|---|---|
| Accent Hover | #ffb27d | Primary button on hover |
| Accent Border | #a7744c | Border of the outline button at rest |
| Accent Tint Text | #efbd94 | Text of the outline button and of unlocked status tags |
| Accent Wash | accent at 4% to 12% over the surface | Outline button background (4%, 8% on hover), unlocked tag background (6%) and border (12%) |

### 2.6 Semantic status colors: admin and errors only

- **Signal Red** (#dc2626): fill of the Delete button, with white text (4.8:1).
- **Coral Error** (#ffb5a2): error messages and invalid input borders.
- Success reuses the brand accent. There is no warning color in v1.

### 2.7 Where this departs from the Amber Slate theme

| Role | Amber Slate (dark) | This system | Why |
|---|---|---|---|
| Background | #1a1a1a | #080808 | The reference canvas, and a higher contrast for phone screens |
| Accent | #df6035, white text | #ff914d, ink text | White on #df6035 reaches 3.6:1, which fails AA for normal text |
| Secondary text | #808080 | #a5a5a5 | #808080 on #1a1a1a reaches 4.4:1, just under AA |
| Secondary and accent surfaces | navy #284167 and #2a3656 | neutral #222222 and #1c1c1c | One accent only |
| Input border | none; only a general border #353535 | #666666 | 3:1 non-text contrast on dark surfaces |
| Base radius | 0.5rem | 0.5rem, with the per-component radii in §4 | Kept |

Alternatives that were considered on 21st.dev: **Vercel** (pure black and white, no accent, 0.5rem radius) for a stricter monochrome look, and **Claude Amber** (warm #262624 canvas, terracotta #d97757, 1rem radius) for a softer and rounder one.

## 3. Typography Rules

- **Display: Space Grotesk, weight 700.** Tight tracking. Used for the hero title, section titles, card titles, and the brand name. A display title ends with a period in the accent color.
  - Hero: `clamp(56px, 8vw, 84px)`, line-height 1, letter-spacing -4px (-3px on phones).
  - Admin page title: 32px, letter-spacing -1px.
  - Section title: 30px (27px on phones), line-height 1.2, letter-spacing -1px.
  - Gallery card title: 24px, letter-spacing -0.5px.
  - Brand name: 25px (22px on phones), letter-spacing -1px.
- **Body: DM Sans, weights 400 and 500.** 16px, line-height 1.7, in a column of at most 610px (about 61 characters). Secondary copy in Stone Gray. Small body copy is 14px.
- **Component headings: DM Sans, weight 600.** Step titles 18px (17px on phones), line-height 1.7, letter-spacing -0.3px. Column titles 16px.
- **Labels: system monospace** (`ui-monospace, SFMono-Regular, Consolas, monospace`), weight 600, uppercase. Eyebrows 12px with 1px letter-spacing, buttons 12px to 13px with 0.4px, meta lines 12px with 0.7px, footer 11px with 0.6px, status tags 10px to 11px with 0.7px. Monospace also sets the link input, file names, slugs, and the counts in the admin list.
- **Tagline: DM Sans 500, 23px (20px on phones), line-height 1.5, letter-spacing -0.5px.**
- **Banned:** Inter, generic system fonts for display or body, serif fonts, text gradients, text outlines.

## 4. Component Stylings

### Buttons

All buttons are at least 48px high with a 5px radius, monospace 600 uppercase 12px text, and 0.4px letter-spacing. Inside the unlock card they span the full width.

- **Primary:** Ember Orange fill, On-Accent Ink text, 1px border in the accent. Hover: Accent Hover. Pressed: moves down 1px. It is the only filled button on a public page: UNLOCK, and DOWNLOAD or OPEN LINK.
- **Outline:** Accent Tint Text, 1px Accent Border, 4% Accent Wash background. Hover: accent text, accent border, 8% wash. Used for FOLLOW @HANDLE and for secondary admin actions.
- **Locked (disabled):** Well Gray fill, 1px #353535 border, #929292 text, not-allowed cursor, no hover change.
- **Neutral (admin):** Paper White text, 1px Input Edge border, transparent fill. Hover: Stone Gray text.
- **Destructive (admin):** Signal Red fill, white text. Used for Delete only.
- **Ghost link (admin):** Stone Gray text, accent on hover. Used for row actions.

### Inputs and forms

- **Input:** 48px high, Canvas Ink background, 1px Input Edge border, 5px radius, monospace 13px text, placeholder #898989.
- **Textarea:** same colors, minimum 120px high, DM Sans 15px text.
- **Focus:** 2px accent outline with a 4px offset, on every interactive element.
- **Invalid:** 1px Coral Error border and a Coral Error message under the field.
- **Field message:** 12px under the input: Fog Gray by default, Coral Error for an error, Ember Orange for success. Announced through a status region.
- **Form label:** monospace uppercase 11px with 0.7px letter-spacing, Stone Gray, above the input. Helper text below the input in Fog Gray 12px.
- **Choice control (Link or File):** two outline-style segments side by side; the selected segment uses the primary style.

### Badges and tags

- **Accent badge ("FREE"):** accent fill, On-Accent Ink bold monospace 12px (10px on phones), 2px radius, 4px 9px padding.
- **Neutral status tag (LOCKED, DRAFT):** transparent, 1px Step Ring border, #b0b0b0 monospace 11px (10px on phones), 3px radius.
- **Accent status tag (UNLOCKED, PUBLISHED):** Accent Tint Text, 6% Accent Wash background, 12% accent border, 3px radius.
- **Step number:** 30px circle (25px on phones), 1px Step Ring border, monospace 13px, #b9b9b9. After unlock it shows an accent check mark.

### Cards and containers

- **Unlock card:** Panel Ink, 1px Edge Gray border, 12px radius, one soft shadow (`0 24px 70px rgba(0, 0, 0, 0.27)`). A top bar in monospace 12px with 1.2px letter-spacing and #c4c4c4, closed by a 1px Hairline. The three steps stack below it, each separated by a 1px Hairline, with the number circle at the left and a 20px gap (12px on phones).
- **Gallery card:** no box. A 16:9 cover image with a 1px Edge Gray border and a 10px radius, then the title in Space Grotesk with an accent period, a 14px Stone Gray tagline, and a monospace meta line. On hover, the image border turns to the accent.
- **Admin panel:** Panel Ink, 1px Edge Gray border, 12px radius, no shadow. Sections inside are separated by 1px Hairlines, never by nested boxes.
- **Preview figure:** full-width image, 1px Edge Gray border, 10px radius, caption in 12px #888888.
- **Content columns ("What's inside"):** three equal typographic columns on desktop, separated by whitespace only, with a 24px gap. Stacked on phones. Never boxed cards.

### Tables, uploads, and states

- **Admin table:** no zebra stripes. Rows are separated by 1px Hairlines. The header row is monospace uppercase 11px Stone Gray. Counts are monospace. Row actions are ghost links.
- **Upload:** a dashed 1px Input Edge drop zone with an 8px radius and monospace helper text. The progress bar is 4px high: Well Gray track, Ember Orange fill. RETRY is an outline button.
- **Loading:** skeleton bars in Well Gray that match the dimensions of the content they replace. No spinning icons.
- **Empty state:** a DM Sans 600 headline, one line of Stone Gray text, and one primary button for the next action.
- **404 and 500 pages:** a centered reading column with a Space Grotesk title ending in an accent period, one line of Stone Gray, and one primary button, "BACK TO RESOURCES".

### Page furniture

- **Header:** the brand lockup at the left and the handle pill at the right, closed by a 1px Hairline. Brand mark: 29px by 30px, 6px radius, accent fill, one or two letters in On-Accent Ink 22px. Brand name in Space Grotesk with an accent period. Handle pill: monospace 14px (12px on phones), #bcbcbc, 1px Hairline border, 5px radius; accent text and border on hover.
- **Footer:** 1px Hairline on top, monospace 11px Fog Gray, copyright at the left and "FIND ME ON X" at the right. Links turn accent on hover.
- **Background texture:** a dot grid of 1px Paper White dots at 7% opacity on a 12px grid, fading out over the top 1000px of the page. Decorative and static.
- **Icons:** single-weight line icons, 17px, 1.5px stroke, in `currentColor`, with no icon backgrounds. The X logo is its solid glyph.

## 5. Layout Principles

- Mobile-first. One column below 1000px. No horizontal scrolling at any width from 320px.
- **Public pages:** a contained 900px frame with 48px side padding (20px on phones). The reading column is 640px.
- **Resource page on desktop (1000px and up):** two columns. The hero takes 1fr at the left and the unlock card 1.15fr at the right, with a 40px gap. The card starts 64px lower, so the title leads. Below the fold, the content columns, the figure, and the note return to the single reading column.
- **Gallery:** two columns of cards on desktop with a 24px gap, one column on phones. The intro stays in the reading column.
- **Admin:** a 1104px frame. Forms sit in a 640px column; the resource list uses the full width. The navigation is a top bar with brand and monospace links: RESOURCES, SETTINGS, LOGOUT.
- **Spacing scale (4px base):** 4, 8, 12, 16, 20, 24, 32, 40, 52, 64. Section padding is 52px top and bottom on desktop.
- **Grids:** CSS Grid for layout. No overlapping elements. Every element owns its space.
- **Cover images:** 16:9, recommended 1200 × 675px and at most 300 KB (PRD NFR-P4).

## 6. Motion & Interaction

- Static and restrained. Only hover, focus, and state changes animate, through 150ms CSS transitions of `background-color`, `border-color`, `color`, and `opacity`.
- **Unlock:** with JavaScript, the locked control fades into the unlocked control in 150ms (opacity only), and a status region announces the result. Without JavaScript, the page reloads in the unlocked state.
- **Pressed:** buttons move down 1px.
- **Focus:** always a 2px Ember Orange outline with a 4px offset.
- **Never:** scroll-triggered animation, looping animation, parallax, layout animation, or a JavaScript animation library. The page budget is 15 KB of JavaScript (PRD NFR-P1).
- `prefers-reduced-motion: reduce` turns every transition off.
- Touch targets are at least 44px. Buttons are 48px.

## 7. Anti-Patterns (Banned)

- No emojis in the interface.
- No Inter, no generic serif fonts, no system font for display or body.
- No pure black (#000000) and no pure white (#ffffff) surfaces.
- No second accent: no purple, no blue neon, no text gradients, no glow shadows.
- No glassmorphism, no blur, no colored outer glow.
- No boxed three-card feature rows, no bento grids.
- No fabricated numbers, statistics, testimonials, or user counts.
- No filler copy: "Scroll to explore", "Elevate", "Seamless", "Unleash". No "LABEL // YEAR" formatting.
- No reward-for-follow wording. The page asks for support and never promises a reward for a follow (PRD §7.6).
- No custom cursors, marquees, or spinning loaders.
- No pill-shaped buttons and no extra-large rounding: controls stay at 5px, cards at 12px.
- No placeholder content presented as real content.

## 8. Design Tokens (CSS Variables)

The names follow shadcn/ui, so the palette stays compatible with the Amber Slate theme family. The brand accent lives in `--primary`. shadcn's `--accent` keeps its own meaning of a neutral hover surface.

```css
:root {
  color-scheme: dark;

  /* Brand accent: the one value the owner changes in Settings */
  --primary: #ff914d;             /* Ember Orange */
  --primary-foreground: #080808;  /* On-Accent Ink */
  --primary-hover: #ffb27d;       /* Accent Hover: color-mix(in srgb, var(--primary) 70%, white) */
  --primary-border: #a7744c;      /* Accent Border: color-mix(in srgb, var(--primary) 50%, #303030) */
  --primary-tint: #efbd94;        /* Accent Tint Text: color-mix(in srgb, var(--primary) 60%, #f5f5f2) */
  --primary-wash: rgb(255 145 77 / 0.04);        /* accent at 4% over the surface */
  --primary-wash-hover: rgb(255 145 77 / 0.08);  /* accent at 8% */

  --background: #080808;          /* Canvas Ink */
  --foreground: #f5f5f2;          /* Paper White */
  --card: #101010;                /* Panel Ink */
  --card-foreground: #f5f5f2;
  --popover: #101010;
  --popover-foreground: #f5f5f2;
  --secondary: #222222;           /* Well Gray */
  --secondary-foreground: #f5f5f2;
  --muted: #222222;
  --muted-foreground: #a5a5a5;    /* Stone Gray */
  --accent: #1c1c1c;              /* neutral hover surface */
  --accent-foreground: #f5f5f2;
  --destructive: #dc2626;         /* Signal Red */
  --destructive-foreground: #ffffff;
  --border: #292929;              /* Hairline */
  --input: #666666;               /* Input Edge */
  --ring: #ff914d;                /* follows the brand accent */
  --radius: 0.5rem;               /* 8px base from Amber Slate */

  /* Project additions: lines */
  --edge: #303030;                /* outer border of cards and images */
  --step-ring: #3b3b3b;
  --separator: #555555;

  /* Project additions: text */
  --text-tertiary: #999999;       /* Fog Gray */
  --placeholder: #898989;
  --error-text: #ffb5a2;          /* Coral Error */

  /* Radii, per component (§4) */
  --radius-xs: 2px;               /* accent badge */
  --radius-sm: 3px;               /* status tags */
  --radius-control: 5px;          /* buttons, inputs, handle pill */
  --radius-mark: 6px;             /* brand mark */
  --radius-image: 10px;           /* cover and preview images */
  --radius-card: 12px;            /* unlock card, admin panel */

  /* Spacing, 4px base (§5) */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 20px;
  --space-6: 24px;
  --space-8: 32px;
  --space-10: 40px;
  --space-12: 48px;
  --space-13: 52px;
  --space-16: 64px;

  /* Effects */
  --shadow-card: 0 24px 70px rgb(0 0 0 / 0.27);
  --grid-dot: rgb(255 255 255 / 0.07);
  --duration: 150ms;

  /* Fonts */
  --font-display: 'Space Grotesk', sans-serif;
  --font-sans: 'DM Sans', sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Consolas, monospace;
}
```

## 9. Screens and States

Every screen is built mobile-first. The two-column layout exists only on screens 2 and 3. The admin must be usable on a phone (PRD FR-A17).

| # | Screen | States to cover |
|---|---|---|
| 1 | Gallery `/` | Populated grid; empty state with "No resources yet." |
| 2 | Resource page `/r/[slug]`, locked | Link type and file type; empty input; invalid link error; too many attempts |
| 3 | Resource page, unlocked | DOWNLOAD with file name and size; OPEN LINK; returning visitor |
| 4 | Admin login | Wrong password; too many attempts |
| 5 | Admin resource list | Populated; empty state; notice for a missing X handle (PRD FR-A18) |
| 6 | Admin resource form | New and edit; Link selected; File selected; field errors; slug conflict; upload in progress; upload failed with RETRY; cover of the wrong type or too large |
| 7 | Admin settings | Accent rejected for contrast (PRD FR-A13); X handle change refused (PRD FR-A14) |
| 8 | Error pages | 404; 500 |

## 10. Rules for Implementation

### 10.1 Tokens

1. The token sheet in §8 lives in one stylesheet that every page loads. Components consume tokens through `var()`.
2. No color, font family, radius, or shadow value is written as a literal inside a component. When a new value is needed, it becomes a token first, and this document is updated.
3. Spacing between and inside components comes from the spacing scale. The only exceptions are the sizes and paddings that §4 lists for a specific component, such as button heights, the step circle, and badge padding.
4. The brand accent is one value. The page template sets `--primary` and `--ring` from Settings. The derived tones follow the `color-mix()` formulas in the token sheet, so they follow a changed accent automatically. The literal defaults in §2.5 are documentation, not values to copy into components.
5. The token names follow shadcn/ui on purpose, so components written for that family stay compatible. The brand accent is `--primary`. `--accent` is only a neutral hover surface.

### 10.2 Type and fonts

1. Space Grotesk (700) and DM Sans (400, 500, 600) are served from the app's own origin, latin subset only, with `font-display: swap`. No request goes to a third-party font host.
2. Monospace is the system stack. It is never a web font.
3. Button and label copy is written in sentence case in the markup. Uppercase comes from `text-transform`.
4. The hero size is `clamp(56px, 8vw, 84px)`. The other sizes are the fixed values in §3, with their phone sizes.

### 10.3 Components and styling

1. Components are Astro components with scoped styles. This document requires no UI framework and no CSS framework. If the implementation plan adopts one, the token sheet remains the single source of truth.
2. Layout is CSS Grid. Alignment inside a component is Flexbox.
3. Breakpoints are 540px and 1000px, written mobile-first as `min-width` queries. CSS custom properties cannot be used inside media queries, so these two values are repeated there.
4. Public pages ship no client-side JavaScript except the unlock enhancement of PRD FR-R8.
5. Every image has `width` and `height` attributes. The cover image loads eagerly. Images below the fold load lazily.
6. Copy comes from PRD §7.6 and §13. No invented copy, numbers, or testimonials.

### 10.4 States

1. Interactive elements style `:hover`, `:focus-visible`, and `:disabled` or `[aria-disabled="true"]`.
2. Invalid fields carry `aria-invalid="true"` and show the Coral Error message of §4.
3. The unlock card carries `data-state="locked"` or `data-state="unlocked"`. Its two looks (§9, screens 2 and 3) are styled from that attribute.

### 10.5 Accessibility

PRD §14 holds the full requirements. These are the rules that shape the visuals.

1. Focus is always the 2px `--ring` outline with a 4px offset. It is never removed.
2. Text reaches 4.5:1 against its background (3:1 at 24px, or at 19px bold). Control boundaries reach 3:1.
3. The unlock result and field messages are announced through `role="status"`.
4. Every input has a visible label. Errors are linked with `aria-describedby`.
5. Touch targets are at least 44px. Buttons are 48px.

### 10.6 Motion

1. CSS transitions only, 150ms, on `background-color`, `border-color`, `color`, and `opacity`.
2. `prefers-reduced-motion: reduce` disables all transitions.
3. No animation library, no keyframe loops, no scroll-linked animation.

## 11. Definition of Done for a Screen

- [ ] No literal design values outside the token sheet.
- [ ] No horizontal scrolling and no clipped content at 320px, 390px, 768px, and 1280px.
- [ ] Every interactive element is reachable and usable with the keyboard alone, with a visible focus ring.
- [ ] Public screens work with JavaScript disabled.
- [ ] Text and control contrast meet §10.5.
- [ ] Nothing from the banned list in §7 appears.
- [ ] The copy matches PRD §7.6 and §13.
- [ ] With the accent changed to another valid color in Settings, every accent tone follows and nothing becomes unreadable.
- [ ] A resource page ships at most 60 KB of HTML and CSS and 15 KB of JavaScript, gzipped (PRD NFR-P1).
