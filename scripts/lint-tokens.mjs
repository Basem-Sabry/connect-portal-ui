#!/usr/bin/env node
/*
 * Fails the build on a class that does not resolve to something the design system declares.
 *
 * Tailwind skips an unknown utility in silence. That is how this codebase ended up with 232
 * usages of `ink-400`, `ink-600`, `ink-50` and `ink-800` — shades that were never declared —
 * rendering as whatever colour they happened to inherit, which in the admin console's sidebar
 * meant near-black nav labels on a near-black surface. Nothing failed, nothing warned.
 *
 * Three checks:
 *   1. A role class must name a colour token declared in src/styles.css.
 *   2. Tailwind's default palette is off limits. The theme is the only source of colour.
 *   3. A font size must come from the ramp, not Tailwind's scale or a bracketed value.
 *
 * Run: npm run lint:tokens
 *
 * Classes are found by splitting lines into words rather than by one large pattern, and the
 * size checks use plain string comparisons. Earlier versions built patterns inside template
 * literals, where `\s` and `\d` are invalid escapes that collapse to `s` and `d` without a
 * warning — so the linter passed a file containing `bg-amber-50`, and later one containing
 * `text-[13px]`. A checker that can fail open is worse than no checker.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const STYLES = 'src/styles.css';

/** Namespaces the theme owns. A class under one of these must name a declared token. */
const ROOTS = /^(canvas|panel|slab|line|ink|brand|focus|ok|warn|info|danger|on)(-|$)/;

/** Tailwind's built-in palette, which the theme replaces. */
const PALETTE = /^(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}$/;

/** Tailwind's own size scale, replaced by the ramp. */
const RAW_SIZES = new Set(['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl', '4xl', '5xl', '6xl', '7xl', '8xl', '9xl']);

/** Utilities that take a colour. */
const PREFIXES = new Set(['bg', 'text', 'border', 'ring', 'divide', 'fill', 'stroke', 'outline',
  'accent', 'caret', 'decoration', 'placeholder', 'from', 'to', 'via', 'shadow']);

/**
 * Side-scoped variants of the same utilities: border-t-, divide-y-, and the logical forms.
 *
 * This set exists because it was missing. `border-t-brand-500` split as prefix `border` and
 * token `t-brand-500`, which matches no root, so two dead classes sat in a spinner for three
 * phases while the linter reported every file clean. A guardrail that only checks the shapes
 * you remembered is a guardrail that fails open.
 */
const SIDES = new Set(['t', 'r', 'b', 'l', 's', 'e', 'x', 'y']);

const declared = new Set(
  [...readFileSync(STYLES, 'utf8').matchAll(/--color-([a-z0-9-]+)\s*:/g)].map((m) => m[1]),
);
declared.delete('*');

const files = [];
(function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(html|ts)$/.test(entry)) files.push(p);
  }
})('src');

const problems = [];
for (const file of files) {
  readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
    for (const word of line.split(/[^A-Za-z0-9:/_[\].#%-]+/)) {
      if (!word) continue;
      // Drop variant prefixes (hover:, md:, focus-visible:) and an opacity modifier,
      // leaving `prefix-token`.
      const bare = word.replace(/^(?:[a-z][a-z-]*:)+/, '').replace(/\/\d+$/, '');
      let split = /^([a-z]+)-(.+)$/.exec(bare);
      // border-t-brand -> prefix "border", token "brand".
      if (split && PREFIXES.has(split[1])) {
        const sided = /^([a-z]+)-(.+)$/.exec(split[2]);
        if (sided && SIDES.has(sided[1])) split = [split[0], split[1], sided[2]];
      }
      if (!split) continue;
      const [, prefix, token] = split;
      if (!PREFIXES.has(prefix)) continue;

      const bracketed = token.startsWith('[') && token.endsWith(']');
      if (prefix === 'text' && (RAW_SIZES.has(token) || bracketed)) {
        problems.push(`${file}:${i + 1}  text-${token}  — use a ramp step (see DESIGN.md)`);
      } else if (PALETTE.test(token)) {
        problems.push(`${file}:${i + 1}  ${prefix}-${token}  — Tailwind's default palette; use a theme role`);
      } else if (ROOTS.test(token) && !declared.has(token)) {
        problems.push(`${file}:${i + 1}  ${prefix}-${token}  — no --color-${token} in ${STYLES}`);
      }
    }
  });
}

if (problems.length) {
  console.error(`\n${problems.length} unresolvable class${problems.length === 1 ? '' : 'es'}:\n`);
  for (const p of problems) console.error(`  ${p}`);
  console.error(`\n${declared.size} colour tokens are declared in ${STYLES}.\n`);
  process.exit(1);
}
console.log(`lint:tokens — ${files.length} files clean against ${declared.size} colour tokens and the type ramp`);
