import { Component, input } from '@angular/core';

export type IconName =
  | 'inbox' | 'search' | 'chat' | 'agents' | 'settings' | 'close' | 'check'
  | 'rows-comfortable' | 'rows-compact' | 'more';

/**
 * A small authored set, drawn on one 24-unit grid at one stroke weight.
 *
 * It replaces emoji that were standing in for icons — 📭, 🔍, 👋 in the empty states, 🧑‍💼,
 * 📥, ⚙️ in the admin nav, ✕ on the close buttons. An emoji is a font glyph: it ignores the
 * stroke weight around it, it cannot take `currentColor`, it renders as a different drawing on
 * every platform, and at 12px on Windows several of these are unreadable. None of that is true
 * of a path.
 *
 * Emoji that are emoji rather than icons — the reaction picker in the composer — stay as they
 * are. The rule is about what they are being asked to do, not about the characters.
 *
 * Each case is written out rather than looked up in a map, so the SVG is static and typed and
 * never passes through innerHTML.
 */
@Component({
  selector: 'ui-icon',
  template: `
    <svg
      [attr.width]="size()"
      [attr.height]="size()"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      @switch (name()) {
        @case ('inbox') {
          <path d="M5.6 5h12.8a1.5 1.5 0 0 1 1.48 1.25L21 13v5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18v-5l1.12-6.75A1.5 1.5 0 0 1 5.6 5Z" />
          <path d="M3 13h4.3l1.5 2.6h6.4l1.5-2.6H21" />
        }
        @case ('search') {
          <circle cx="10.8" cy="10.8" r="6.3" />
          <path d="m19.5 19.5-4.2-4.2" />
        }
        @case ('chat') {
          <path d="M20.2 11.6a7.6 7.6 0 0 1-10.9 6.9L4.4 20l1.5-4.6a7.6 7.6 0 1 1 14.3-3.8Z" />
          <path d="M9 11.6h.01M12.5 11.6h.01M16 11.6h.01" />
        }
        @case ('agents') {
          <circle cx="9.2" cy="8.4" r="3.6" />
          <path d="M3.4 19.6a5.8 5.8 0 0 1 11.6 0" />
          <path d="M16.2 5.3a3.6 3.6 0 0 1 0 6.2" />
          <path d="M17.6 14.4a5.8 5.8 0 0 1 3 5.2" />
        }
        @case ('settings') {
          <path d="M4 7.5h8.5M17.5 7.5H20M4 16.5h2.5M11.5 16.5H20" />
          <circle cx="15" cy="7.5" r="2.5" />
          <circle cx="9" cy="16.5" r="2.5" />
        }
        @case ('close') {
          <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
        }
        @case ('rows-comfortable') {
          <rect x="3.5" y="4.5" width="17" height="6" rx="1.5" />
          <rect x="3.5" y="13.5" width="17" height="6" rx="1.5" />
        }
        @case ('rows-compact') {
          <path d="M3.5 5.5h17M3.5 10h17M3.5 14.5h17M3.5 19h17" />
        }
        @case ('more') {
          <circle cx="5.5" cy="12" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="12" cy="12" r="1.25" fill="currentColor" stroke="none" />
          <circle cx="18.5" cy="12" r="1.25" fill="currentColor" stroke="none" />
        }
        @case ('check') {
          <path d="m5.5 12.5 4.3 4.3 8.7-9.6" />
        }
      }
    </svg>
  `,
  host: { class: 'inline-flex shrink-0' },
})
export class Icon {
  readonly name = input.required<IconName>();
  readonly size = input(20);
}
