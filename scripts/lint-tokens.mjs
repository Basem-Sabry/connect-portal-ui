#!/usr/bin/env node
/*
 * Fails the build on a colour class that does not resolve.
 *
 * Tailwind skips an unknown utility in silence. That is how this codebase ended up with 232
 * usages of `ink-400`, `ink-600`, `ink-50` and `ink-800` — shades that were never declared —
 * rendering as whatever colour they happened to inherit, which in the admin console's sidebar
 * meant near-black nav labels on a near-black surface. Nothing failed, nothing warned.
 *
 * Two checks:
 *   1. A role class must name a token declared in src/styles.css.
 *   2. Tailwind's default palette is off limits. The theme is the only source of colour.
 *
 * Run: npm run lint:tokens
 *
 * Classes are found by splitting lines into words rather than by one large pattern, and every
 * pattern here is a regex literal. An earlier version built them from template literals, where
 * `\s` and `\d` are invalid escapes that collapse to `s` and `d` silently — so the linter
 * reported a clean pass on a file containing `bg-amber-50`. A checker that can fail open is
 * worse than no checker.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const STYLES = 'src/styles.css';

/** Namespaces the theme owns. A class under one of these must name a declared token. */
const ROOTS = /^(canvas|panel|slab|line|ink|brand|focus|ok|warn|info|danger|on)(-|$)/;

/** Tailwind's built-in palette, which the theme replaces. */
const PALETTE = /^(red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone)-\d{2,3}$/;

/** Utilities that take a colour. */
const PREFIXES = new Set(['bg', 'text', 'border', 'ring', 'divide', 'fill', 'stroke', 'outline',
  'accent', 'caret', 'decoration', 'placeholder', 'from', 'to', 'via', 'shadow']);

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
      // Drop any variant prefixes (hover:, md:, focus-visible:, group-hover:) and an
      // opacity modifier, leaving `prefix-token`.
      const bare = word.replace(/^(?:[a-z][a-z-]*:)+/, '').replace(/\/\d+$/, '');
      const split = /^([a-z]+)-(.+)$/.exec(bare);
      if (!split) continue;
      const [, prefix, token] = split;
      if (!PREFIXES.has(prefix)) continue;
      if (PALETTE.test(token)) {
        problems.push(`${file}:${i + 1}  ${prefix}-${token}  — Tailwind's default palette; use a theme role`);
      } else if (ROOTS.test(token) && !declared.has(token)) {
        problems.push(`${file}:${i + 1}  ${prefix}-${token}  — no --color-${token} in ${STYLES}`);
      }
    }
  });
}

if (problems.length) {
  console.error(`\n${problems.length} unresolvable colour class${problems.length === 1 ? '' : 'es'}:\n`);
  for (const p of problems) console.error(`  ${p}`);
  console.error(`\n${declared.size} tokens are declared in ${STYLES}.\n`);
  process.exit(1);
}
console.log(`lint:tokens — ${files.length} files clean against ${declared.size} declared tokens`);
