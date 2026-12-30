# Nest: the copress.news brand

Nest is the design system for the copress.news operator site (SATCOM). It is a dark,
newsroom-at-night look: squared corners, gold hairlines, serif headlines and mono caps for
labels. A light "Paper" theme serves the newsletter, Linear, docs and public pages.

The source of truth is the **CoPress Dashboard Design System** artifact
(https://claude.ai/artifact/EWbf2UCfqAEUePj2zGm5D4), which was extracted from this
repository. This folder is its copy for the site.

| File | What it is |
| --- | --- |
| `tokens.json` | The design system's tokens, copied verbatim (colors for the `nest` and `paper` themes, type, spacing, radius, shadow, layout). |
| `nest.css` | The tokens as CSS custom properties. Generated: run `npm run brand:nest` after changing `tokens.json`. |
| `components.css` | The design system's `cp-*` component classes (Masthead, NavItem, Button, Pill, Field, StatusLed, ModuleCard, PageHeader). |
| `favicon.svg`, `favicon-32.png`, `apple-touch-icon.png`, `icon-512.png` | The site icon. |

## Using it on a page

```html
<link href="https://fonts.googleapis.com/css2?family=Playfair+Display:ital,wght@0,400;0,700;0,900;1,700&family=DM+Sans:wght@400;500;600;700&family=DM+Mono:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/brand/nest/nest.css">
<link rel="stylesheet" href="/brand/nest/components.css">
<link rel="icon" href="/brand/nest/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/brand/nest/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/brand/nest/apple-touch-icon.png">
<meta name="theme-color" content="#070c14">
```

Use paths from the site root: campaign kits are served without a trailing slash, so
relative paths break. Light pages set `data-theme="paper"` on `<html>` and use
`#f4f2ed` for `theme-color`.

The wordmark is set in type with the Masthead component: `copress` in `gold-text`,
`.news` dimmed, a pipe, then the section name in mono caps.

## Rules that matter most

- Gold is the one accent. Use `gold-text` for gold text and `on-gold` for text on gold fills.
- `ink-muted` fails contrast: decoration and disabled states only. Readable secondary text is `ink-mid`.
- Status colors always sit beside a word. `cat-*` module colors are card top rules, never text.
- `radius-sm` (2px) on dashboard surfaces, `radius-lg` (5px) on public pages.
- Motion is 200ms and turns off under `prefers-reduced-motion`.

## The icon

There is no logo file, so the brand is set in type. The icon is a derived, type-only mark:
a Playfair Display Black lowercase "c" in gold on the Nest ground, under the gold hairline
the top bar uses. The glyph is converted to an outline, so the icon needs no web font.
Playfair Display is licensed under the SIL Open Font License 1.1. Replace the icon if a
real mark is designed.

## What uses it

Every SATCOM-owned page carries the icon and theme color. Client campaign kits, the
Villager postcard tools and the MyAppStore.biz pages keep their own brands, and so does
the public video player, which is embedded on partner sites.
