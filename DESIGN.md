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

---

# Design system — type

Six steps, declared in [`src/styles.css`](src/styles.css). The scale is closed: `--text-*: initial`
drops Tailwind's own, so `text-sm` resolves to nothing.

| Step | Size / line-height | For |
|---|---|---|
| `display-lg` | 25 / 30, −0.01em | Page title, one `h1` per screen |
| `display` | 18 / 24, −0.005em | Section title, panel and modal title |
| `title` | 15 / 20 | Card title, group heading |
| `body` | 14 / 20 | The default |
| `meta` | 12.5 / 17 | Labels, timestamps, secondary text |
| `micro` | 11 / 14 | Chips, badges, uppercase group labels |

There is no `body-strong` token. Tailwind's `--text-*` namespace carries size and line-height,
not weight, so a size token differing from `body` only in weight would be a trap. Write
`text-body font-semibold`.

This replaced four sizes doing one job. A page title was 24px in the admin console, 20px in
super admin, 20px on contacts and 18px in the settings shell; the admin settings page set no
size at all on its six section headings, so they rendered at the browser default and read as
body text. A small uppercase group label was 12px in the contacts panel and 11px in the
conversation panel beside it.

# Shared primitives

- **`ui-badge`** — the five tones (`neutral`, `info`, `ok`, `warn`, `danger`) in one place. They
  previously existed twice, as `STYLES` in the status badge and `priorityClass()` in the agent
  shell. `emphasis="strong"` is the same pill at a heavier weight and in caps, for a rank rather
  than a state. `ui-status-badge` and `ui-priority-badge` wrap it.
- **`ui-table`** — the card shell and cell rhythm. Styles are unencapsulated and namespaced
  under `.ui-table`, because a table skin has to reach `<th>` and `<td>` the consumer writes and
  projected content keeps the parent's encapsulation attribute. Put `class="num"` on a cell
  holding a figure: right-aligned, tabular numerals.
- **`ui-icon`** — a small authored set on one 24-unit grid at one stroke weight, replacing emoji
  that were standing in for icons. An emoji is a font glyph: it ignores the stroke weight around
  it, cannot take `currentColor`, and renders as a different drawing on every platform. Emoji
  that are emoji — the composer's reaction picker — stay.

# Bidirectional text

The chrome is left-to-right. Only strings a customer wrote decide their own direction, with
`dir="auto"`, and the rule splits on container:

- **Inside a message bubble**, `dir="auto"` alone. An Arabic message sits against its own right
  edge, which is what an Arabic reader expects and what WhatsApp itself does.
- **In a list row, a table cell or a header**, `dir="auto"` plus `text-left`. Ordering still
  flips, so mixed Arabic, Latin and Arabic-Indic numerals read correctly, but the name does not
  leave the column's left edge while the email beneath it stays.

Spacing is logical (`ms-`, `me-`, `ps-`, `pe-`) rather than physical, so a gutter follows the
text when a block resolves right-to-left.

---

# The conversation row

Two densities, both fixed-height, declared on the row itself rather than summed from padding so
the measurement is the design:

| | Height | Avatar | Fields |
|---|---|---|---|
| `comfortable` | 72px (`h-18`) | 40px | name, preview, time, unread, channel, status, priority, assignee |
| `compact` | 52px (`h-13`) | 32px | name, preview, time, unread, channel, status as a dot |

The old row was ~100px and carried up to nine fields, so a 900px screen held about nine
conversations; compact holds sixteen. Neither density shrinks type to fit — the ramp has a floor
— so each drops fields by priority instead. **Labels and the inbox name are dropped at both.**
The channel the message arrived on still rides on the avatar, and that is the part of the inbox
that changes how you answer; labels remain in the thread and the context menu.

**Selection is a lifted card**, not a tint: `panel-raised` fill, a full `line-strong` border,
`rounded-row` (11px), a soft shadow. What it replaced was `bg-brand-soft` plus a 4px red bar down
the left edge — a one-sided bar on a rounded box reads as a warning rail rather than a selection,
and the tint put a brand fill on a state the agent set themselves by clicking.

Two things this costs, both measured:

- Every row carries the border, transparent when unselected, so selecting one does not shift the
  text inside it by a pixel.
- In light the selected fill separates from the list by only 1.07:1, so the lift there rests on
  the border and the shadow rather than the fill. In dark it is 1.20:1 and the fill carries it,
  which is the right way round: a shadow does nothing on a dark surface.

**Switching density must not lose the selected conversation.** Row heights all change at once, so
the list under the scrollbar is not the list that was there a moment ago. Measured: a row parked
mid-viewport in a 120-row list lands 786px *above* the viewport after the switch, because
`scrollTop` is preserved while everything above it shrinks. `toggleDensity()` corrects it after
the rows have been laid out at the new height, with `block: 'nearest'` so a row already on screen
does not move at all.

**A status dot is not a status pill with the word removed.** At 7px, hue is the weakest channel
there is, so the four dots differ in fill as well — hollow, half, solid, solid with a halo — and
each carries the word as its accessible name and its tooltip.

---

# The 24-hour window

WhatsApp lets a business reply freely for 24 hours after the customer's last message. After that
only an approved template gets through. This is the most consequential fact on the thread screen,
so it is an instrument welded to the top of the composer, not a chip in a header.

**Three states.** `open` carries the `ok` tones, `closing` — the last hour — carries `warn`, and
`closed` is a raised slab. Closed is deliberately not red and not amber: it is the normal state of
any conversation more than a day old, not an error, and the agent has a way forward. Amber is
already spoken for by the last hour, where there is still something to do about it.

The meter is a fixed 200px, not `flex-1`. Stretched across a 1440px thread it stopped reading as
an instrument and started reading as a rule under the header. It empties as time runs out, and it
does not animate or pulse — it is a fact about a deadline that an agent looks at for hours.

**Two sources that disagree, and which one wins (D2).** `can_reply` comes from the server and
reflects the provider's real session rules; the clock is arithmetic on a timestamp. They diverge
on clock skew, provider grace, or a template that reopened the window. `can_reply` decides the
**state**, because a composer must never be enabled for a send the provider will reject. The clock
decides only the **number shown**. So a `can_reply:false` conversation reads closed whatever the
arithmetic says, and a conversation the server still calls open after 24 hours shows no number
rather than a zero beside a working composer.

**Where the countdown is anchored (D1a).** From the newest `incoming` message in the loaded
thread. It used to come from `last_activity_at`, which moves on outbound activity too — so an
agent's own reply reset the countdown and the window read as open after it had shut. The mapper no
longer claims a value it cannot know; `waLastInboundAt` is null until an inbound message proves
it. The accepted cost is that a conversation nobody has opened has no anchor, so the list shows
open or closed but never a countdown. That is what the design draws: the timer lives in the thread.

**One clock for the app.** The countdown ticks from a single root service, not a `Date.now()` in a
template — in a zoneless app that would be read once and then freeze — and not an interval per
component, which is both wasteful and visibly inconsistent when two of them disagree by a minute.

**The composer never disappears; it changes mode.** What this replaced made it vanish behind a
banner at the exact moment an agent had half a reply typed. Now the window closing moves that text
into a private note and says so. It is not posted: writing to a conversation on the agent's behalf
because a timer expired is a side effect nobody asked for.

---

# Red discipline

Red had eight jobs — unread, selected row, Reply mode, primary button, active nav, mention dot,
focus ring, link — while danger sat three hue degrees away. Nothing red read as urgent because
everything was red.

**Red keeps three jobs and no others:**

1. **The primary action on a surface.** One filled red per screen, and it is the thing meant to be
   pressed.
2. **The brand mark.** The logo, and nothing else that is merely branded.
3. **Genuine alarm.** Which in this product is rarer than it looks.

Everything else that was red is now neutral:

| Was | Is | Why |
|---|---|---|
| Active nav, `bg-brand text-white` | Lifted pill — `panel-raised`, border, ink | The same idiom a selected conversation row uses, so "this one" means one thing |
| Active nav on the dark admin sidebar | `slab-raised` + a white hairline | The same pill translated to a dark surface |
| Unread count, red fill | `slab-raised` pill | Must be scannable down a list, which is why it is not the plan's literal `panel-raised`: a white chip with a hairline ring on a white row cannot be scanned |
| Sidebar tallies, red fill | Weight alone, `text-ink font-semibold` | A tally is a number; importance is weight |
| Mention dot, `bg-brand` | `bg-ink` | The loudest mark available that is not an action |
| Sign out, `text-danger-ink` | `text-ink-soft` | Signing out undoes nothing and loses nothing |
| Destructive buttons, `bg-danger text-white` | Outlined — `border-danger text-danger-ink` | 11 of them. Outlined red ink keeps the warning and gives the filled red back to the primary action |

The focus ring moved to the `focus` role in Phase 1 and needed nothing here: 93 sites, zero
`ring-brand` remaining.

**Destructive actions are two steps and name their target.** Deactivating an agent used to be one
click on a red word in a row of other words, with no confirmation at all. It is now behind a `⋯`
row menu and a confirm that says *"Mona Khalil will be signed out"* — not *"Are you sure?"*, which
asks about nothing and reads as agreement to an admin who opened the menu on the wrong row.

That is a real interaction regression for an admin who does this all day: two steps instead of
one. It is deliberate, and whoever signs this off should know it was chosen rather than overlooked.
Every item stays reachable by keyboard — the trigger and the items are all buttons in DOM order,
and Escape closes — though it is not a full ARIA menu with arrow-key navigation.

---

# Sheets and modals

Two containers, split by what they ask of the person in front of them.

**A modal asks one question.** It takes the screen away, names a single decision, and gives it two
answers. Deactivating an agent is a modal. Deleting a label is a modal.

**A sheet is for authoring.** It is right-anchored, 460px, and it leaves the page behind it
visible on purpose. Adding an agent is not one question, and the thing an admin most needs while
doing it — the list of people who already exist — is exactly what a centred modal covers up. With
the sheet, *"is this person already here?"* is answered by looking, instead of cancelling,
checking, and starting over.

That reason sets the scrim. The house default of 40% with a 2px backdrop blur would have blurred
the names and pushed the email column to **4.23** in dark — just past AA, and illegible for the
one task the sheet exists to support. It is **25% and no blur**: still clearly inert, and
secondary text behind it measures **7.35** in light and **5.92** in dark.

`ui-sheet` mirrors `ui-modal`'s API — `title`, `width`, `dismiss` — so moving a form between them
is one tag. It traps focus, locks the page's scroll, closes on Escape or the backdrop, and returns
focus to the control it was opened from. All four are tested, because all four are invisible in a
screenshot and are only ever noticed by someone navigating without a mouse.

The trap filters by computed style, not `offsetParent`. `offsetParent` is null inside a
fixed-position subtree in some engines and in every headless DOM, so the trap would have silently
contained nothing at all.

## The warning that has to arrive early

Chatwoot provisions users **instance-wide**, not per account. An email that already exists anywhere
on the instance resolves to that user, who is then *added* to this account — and the password the
admin just typed is never applied, because that person already has one.

An admin cannot see the instance, only this account. So the sheet says both things before the
submit button: an exact match in this account is named outright, and every other case gets the
general rule. Learning this from an error afterwards is how an admin comes to believe they set a
password that was quietly discarded.

---

# Super admin

Super admin had its own table system, its own big-number cards, and an amber band. It is the same
product, so it gets the same objects.

**Every table is now `ui-table`** — seven of them: accounts, the audit trail, bots, both instance
settings tables, the user detail memberships, and the users list that was already converted. Same
card, same gutters, same cell rhythm as the admin console. Figures carry `class="num"`, which
right-aligns them in tabular numerals so columns of numbers line up and digits do not shift width
as values change.

**The instance figures are one strip, not four cards.** Four big-number cards invite comparison
between figures that have nothing to do with each other: 12 accounts next to ~48,000 conversations
reads as a ranking. A strip of label-and-value cells states them for what they are — the size of
the instance, read at a glance.

**The top band says what the place does to you**: that everything done here is written to the
audit log, and which instance it is pointed at. The instance label is read from the gateway origin,
not from a build flag — `environment.production` is `true` in the same file that points at
localhost, so it says nothing about where an operator actually is. The host cannot lie.

## The impersonation band, and why dark is not a colour

The band is filled with `ink`, the text colour, so it is the inverse of the page: a dark band in
the light theme, a bright one in the dark theme, carrying no hue at all.

The plan asked for it dark. Dark is a light-theme instruction. Measured against the canvas:

| Fill | Light | Dark |
|---|---|---|
| `slab` | 16.38 | **1.04** |
| `slab-raised` | 10.23 | **1.20** |
| `ink` | 16.38 | 16.99 |

Every dark surface in the system is *darker than the dark canvas*, so a slab band is unmistakable
in one theme and invisible in the other. `ink` is the only token in the palette that separates from
the canvas in both — by construction, because being far from the page is the whole job of a text
colour. Name reads at 16.38/16.99 on it, the email line at 9.55/8.02.

The super-admin header stays the quieter `slab-raised`. The two can appear at once, and when they
do the band has to win: impersonation is a state you need reminding of, while the header is just
where you are.

---

# What the verification pass found

Contrast was measured over the **54 colour pairs the product actually renders** — extracted by
reading every `class` attribute in the source and pairing each background token with each
foreground token beside it — rather than a synthetic cross-product of the palette. Each pair was
composited through a canvas and measured in both themes.

Decorative dividers were not held to the 3:1 non-text floor. That floor is for information
required to identify a component or its state; a hairline between two rows is neither, and
enforcing it would turn the product into a grid of heavy boxes.

Four things the matrix caught, all now fixed:

**The focus ring was drawn on the thing it was meant to outline.** Two brand-filled buttons set
`focus-visible:outline-none` and replaced the browser's ring with `ring-focus` — which measures
**1.26** against the brand fill in light and **1.40** in dark. They had traded a visible ring for
an invisible one. A ring offset moves it onto the canvas, where the same token measures 3.71 and
5.34. The other 24 brand-filled elements never set a custom ring, so they keep the browser's own;
there is no global `outline: none` in this stylesheet, which is the only reason that is safe.

**Hover made the primary button unreadable in dark.** `brand-hover` lightened to `#ff3a33`, which
drops white text to **3.56** across 47 buttons. `#e81f16` is still lighter than the brand, so hover
still lightens as a dark theme expects, and white holds at 4.53.

**Phase 5's unread badges nearly vanished in dark.** `slab-raised` is 10.23 against the light
canvas and **1.20** against the dark one. The count an agent scans a list for was invisible in one
of the two themes. They use `ink` now — the inverse of the page, 16.38 and 16.99 — which is the
third time that reasoning has been needed, after the window strip and the impersonation band.

**The 24-hour meter appeared exactly where it did not fit.** It switched on at `lg`, and at
precisely 1024px the sidebar, the list and the strip's fixed contents overflowed the document by
23px. It appears at `xl` now. Below that the strip degrades to its label and remaining time, which
is what it was designed to do — just one breakpoint later than it claimed.

## Motion

184 transition and animation utilities shipped with nothing for `prefers-reduced-motion`.
Transitions and animations now collapse to nothing under it, with one exception: spinners keep
turning, slowed to 1.5s. A spinner frozen mid-rotation does not read as motion withheld, it reads
as a hung request. The reconnecting dot does stop — it is already warn-coloured, so the pulse was
reinforcement, not the signal.

## Layout

No horizontal overflow in either theme at 1024, 1280 or 1440, and none at 900 where the sidebar
collapses.

## Arabic content, and the fix that was wrong

This product is aimed at Egypt and the MENA region, so customer names and messages arrive in
Arabic. There is no Arabic UI and no full RTL mode: the chrome is English and left-to-right,
and Arabic appears as *content* inside it. That is a deliberate shape for an agent console, not
an oversight, but it has to be got right, because the two directions meet in the same line.

An audit found 21 of 30 customer-text sites with no `dir` attribute, which looks damning. It is
not. Seven realistic Arabic strings were rendered through the shipped stylesheet and measured
glyph by glyph, with and without `dir="auto"`. **Six of the seven rendered identically.** Unicode
bidi already resolves them. The separator in `content · 14:32` lands at the left for an Arabic
message because the digits take the direction of the Arabic run they follow, so the whole line
reads right-to-left and the time is at its end. That is correct, and nothing needed doing.

The seventh changed, and adding `dir="auto"` made it *worse*:

| `محمد Ahmed · 14:32` | renders as |
|---|---|
| as shipped | `محمد Ahmed · 14:32` — name intact |
| with `dir="auto"` | `Ahmed · 14:32 محمد` — **name split, timestamp wedged inside it** |
| with `<bdi>` on the content | `Ahmed محمد · 14:32` — name intact, read right-to-left |

So the blanket fix, applied to all 21 sites, would have broken mixed Arabic/Latin names across
the product. Do not add `dir="auto"` to these fields. A standalone name in its own element has
no neighbour to disturb and needs nothing.

What was real: in `content · separator · ourOwnText`, the timestamp's position depends on the
message's language. Measured as a fraction of the bubble width, it sat at **6%** for an Arabic
message and **50%** for a Latin one — in a mixed thread it jumps from one edge to the other
between consecutive rows. Wrapping only the user's content in `<bdi>` isolates it, and the time
then follows the text (41% and 50%) instead of teleporting. Two sites had the pattern with user
content leading: the message bubble's meta line and the conversation header's channel line. The
other two start with our own numerals, which anchor the line left-to-right already.

Alignment is a separate, open question. `dir="auto"` is paired with `text-left` in the
conversation list, so Arabic rows resolve to RTL but stay flush left with a ragged right edge;
`text-start` would flush them right. Consistent left alignment keeps a mixed-language list
scannable, so this is a judgement call and has deliberately been left alone rather than changed
on a measurement that does not settle it.

## Flushing Arabic to the right, and where `dir="auto"` stops working

Arabic names and previews now flush right in the conversation list, the contacts list and the
thread header; Latin ones are untouched, because `dir="auto"` resolves per row from the content
itself. `text-left` became `text-start` so alignment follows that resolved direction.

Two things make this harder than swapping a utility class, and both were found by measuring:

**`text-align` needs width to act in.** The first attempt put `dir="auto"` on each line and
`text-start` beside it, and the name did not move at all. The line resolved RTL correctly, but
as a content-sized flex item it had no spare width for `text-align`, so it stayed at the row's
start. `min-w-0 flex-1` on the name is what makes `text-start` mean anything there.

**An ancestor's `dir="auto"` ignores any descendant that carries its own `dir`.** Moving `dir`
up to the wrapping block looks like the fix, and works only if the lines give theirs up: while
they kept it, the block skipped them, resolved from the `OPEN`/`URGENT` badges below, and came
out LTR. Worth knowing before reaching for a block-level `dir` — though the conversation row
does not use one, for the reason below.

**A second line in the other script needs the block, not the line.** In the contacts list the
name is Arabic and the email is Latin. Aligning each line on its own left the name hard right
and the email hard left in one stack. With the direction on the block they flush together, and
an LTR email right-aligned under an RTL name is what an RTL layout should do.

The conversation row keeps `dir` on its two text lines rather than on the block, so only those
move. A block-level `dir` mirrors everything else inside it as well — the status dot jumps to
the right of the name and the badge row flushes right. That is coherent RTL, but it rearranges
far more of the row than the names, so the badges and the dot stay where they were.

The thread header keeps its name content-sized beside the status badge for the same reason:
giving the name width there would push the badge out to the far edge. `text-start` shows there
only when the name truncates.

One site was deliberately left alone. An attachment's filename sits beside its file icon, and
flushing it right would strand it at the far edge of the row away from the icon it belongs to.
