# Design system — colour

The agent console, admin console and super admin share one colour contract. It lives in
[`src/styles.css`](src/styles.css) and nothing else is allowed to name a colour.

## How a theme works

Every colour is declared twice:

- In `@theme`, as a **role** that points at a variable — `--color-panel: var(--c-panel)`.
  Tailwind compiles `bg-panel` to `background-color: var(--color-panel)` once.
- In `:root` and `.dark`, as the **value** that variable takes — `--c-panel: #eeeef1` and
  `#191920`.

So a theme is one class on `<html>`. There is no second stylesheet, no duplicated utility set,
and no `dark:` variant to remember on each element. `ThemeService`
([`src/app/core/services/theme.service.ts`](src/app/core/services/theme.service.ts)) owns the
class; a small inline script in `index.html` sets it before first paint so the console does not
flash light on load. The two must keep the same storage key, `connect.theme`.

`@theme` begins with `--color-*: initial`, which clears Tailwind's built-in palette. `bg-red-500`
resolves to nothing on purpose — the theme is the only source of colour.

## The roles

| Role | Light | Dark | For |
|---|---|---|---|
| `canvas` | `#f7f7f8` | `#101014` | The page behind everything |
| `panel` | `#eeeef1` | `#191920` | An inset or muted area, a hover fill |
| `panel-raised` | `#ffffff` | `#22222a` | A card, a menu, a row lifted off the page |
| `slab` | `#19191c` | `#0b0b0e` | Deliberately dark in both themes: login, scrims, code |
| `slab-raised` | `#3c3c42` | `#22222a` | Hover on a slab |
| `line` | `#e2e2e6` | `#2b2b35` | Divides |
| `line-strong` | `#c9c9d1` | `#3a3a46` | Encloses |
| `ink` | `#19191c` | `#f2f2f5` | Primary text |
| `ink-soft` | `#3c3c42` | `#c7c7d2` | Secondary text |
| `ink-muted` | `#67676f` | `#8a8a98` | Timestamps, labels, placeholders |
| `on-slab` / `on-slab-muted` | `#f2f2f5` / `#a3a3ac` | same | Text on a slab |
| `on-warn` | `#19191c` | same | Text on any warn fill |
| `brand` | `#e00800` | `#e00800` | Brand fill. Carries white. |
| `brand-hover` | `#b20600` | `#ff3a33` | |
| `brand-soft` / `brand-line` | `#ffeeed` / `#ff7570` | `#3a0f0d` / `#7a1b17` | |
| `brand-ink` | `#b20600` | `#ff8a85` | Brand **as type** |
| `focus` | `#ff0900` | `#ff3a33` | The focus ring, and only that |
| `ok` `warn` `info` `danger` | see `styles.css` | | Status, each with `-soft`, `-line`, `-ink` |

## Rules

1. **A fill and its text are separate roles.** `brand` is a fill that carries white; `brand-ink`
   is brand as type. `#e00800` on a dark panel is 2.8:1 and fails — this is the one place a
   naive theme flip breaks, which is why the two roles exist.
2. **A text role flips between themes; a coloured fill does not.** So `text-ink` on `bg-warn`
   is a bug: it is dark on amber in light and near-white on amber in dark. Anything on a warn
   fill uses `text-on-warn`; anything on a slab uses `text-on-slab` or `text-on-slab-muted`.
3. **An opacity modifier on `white` is a veil, not a surface.** `hover:bg-white/10` lightens
   whatever is beneath it and stays literal white. It is not `panel-raised`.
4. **Body text clears 4.5:1, large text 3:1, in both themes.** `ink-muted` is `#67676f`, not a
   lighter grey, because `#85858f` is 3.65:1 on white and fails at the 11–12px sizes it was
   wanted for.
5. **Avatar and channel colours stay literal hexes.** They are identity, not theme —
   WhatsApp green is WhatsApp green in both themes.

## The guardrail

`npm run lint:tokens` fails on a class that names an undeclared token or reaches into Tailwind's
default palette. Run it in CI.

It exists because Tailwind skips an unknown utility in silence. Before Phase 1 this codebase had
232 usages of `ink-400`, `ink-600`, `ink-50` and `ink-800` — shades that were never declared.
They emitted no CSS, so each one inherited whatever colour was above it. In the admin console's
sidebar that meant `#19191c` nav labels on a `#19191c` background: a measured contrast of
**1.00:1**, readable only on hover. Nothing failed and nothing warned.
