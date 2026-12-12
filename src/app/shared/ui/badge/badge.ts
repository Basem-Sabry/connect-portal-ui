import { Component, computed, input } from '@angular/core';

export type BadgeTone = 'neutral' | 'info' | 'ok' | 'warn' | 'danger';

/**
 * The five tones, in one place. Before this they existed twice: `STYLES` in the status badge
 * and `priorityClass()` in the agent shell, with the same strings copied between them.
 *
 * They are told apart by their label first — every badge in this product carries words, so
 * none of them depends on colour alone. Where colour does carry meaning on its own, which is
 * the priority rank, the tones escalate in fill density and ring strength as well as hue, so
 * the order survives greyscale and the common forms of colour blindness.
 */
export const BADGE_TONES: Record<BadgeTone, string> = {
  neutral: 'bg-panel text-ink-soft ring-line-strong',
  info: 'bg-info-soft text-info-ink ring-info-line',
  ok: 'bg-ok-soft text-ok-ink ring-ok-line',
  warn: 'bg-warn-muted text-warn-ink ring-warn-line',
  danger: 'bg-danger-muted text-danger-ink ring-danger',
};

/**
 * The same five tones as a 7px dot, for the compact conversation row where there is no room
 * for a word.
 *
 * A dot has no label, so hue would be the only channel — and at 7px, hue is the weakest
 * channel there is. These differ in *fill* as well: hollow, half, solid, solid with a halo.
 * That ordering survives greyscale, which is the same rule the pills follow. The element that
 * carries one still needs an accessible name; [[StatusBadge]] supplies it.
 */
export const BADGE_DOTS: Record<BadgeTone, string> = {
  neutral: 'ring-1 ring-ink-muted',
  info: 'bg-info/40 ring-1 ring-info',
  ok: 'bg-ok',
  warn: 'bg-warn-strong ring-2 ring-warn/30',
  danger: 'bg-danger ring-2 ring-danger/30',
};

@Component({
  selector: 'ui-badge',
  template: `
    <span class="inline-flex items-center gap-1 rounded-full ring-1 ring-inset" [class]="classes()">
      <ng-content />
    </span>
  `,
})
export class Badge {
  readonly tone = input<BadgeTone>('neutral');

  /**
   * `strong` is the same pill at a heavier weight and in caps. It is for a rank rather than a
   * state — a thing that is louder than its neighbours by design — and it is deliberately the
   * only difference, so a row of badges stays one shape.
   */
  readonly emphasis = input<'normal' | 'strong'>('normal');

  /**
   * `sm` exists for the comfortable conversation row, whose meta line is 16px tall. It drops
   * the pill to the micro step rather than scaling the normal one down, so the text still
   * lands on the ramp.
   */
  readonly size = input<'sm' | 'md'>('md');

  protected readonly classes = computed(() => {
    const size = this.size() === 'sm' ? 'px-1.5 py-0 leading-4' : 'px-2 py-0.5';
    const type = this.emphasis() === 'strong'
      ? 'text-micro font-semibold uppercase tracking-wide'
      : this.size() === 'sm'
        ? 'text-micro font-medium'
        : 'text-meta font-medium';
    return `${BADGE_TONES[this.tone()]} ${size} ${type}`;
  });
}
