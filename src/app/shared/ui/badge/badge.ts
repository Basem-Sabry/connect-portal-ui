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

@Component({
  selector: 'ui-badge',
  template: `
    <span class="inline-flex items-center gap-1 rounded-full px-2 py-0.5 ring-1 ring-inset" [class]="classes()">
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

  protected readonly classes = computed(() =>
    `${BADGE_TONES[this.tone()]} ${
      this.emphasis() === 'strong'
        ? 'text-micro font-semibold uppercase tracking-wide'
        : 'text-meta font-medium'
    }`,
  );
}
