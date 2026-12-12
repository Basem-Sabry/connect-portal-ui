import { Component, computed, input } from '@angular/core';
import { ConversationStatus } from '../../../core/models/conversation.model';
import { Badge, BadgeTone, BADGE_DOTS } from '../badge/badge';

const TONES: Record<ConversationStatus, BadgeTone> = {
  open: 'ok',
  pending: 'warn',
  resolved: 'neutral',
  snoozed: 'info',
};

const LABELS: Record<ConversationStatus, string> = {
  open: 'Open',
  pending: 'Pending',
  resolved: 'Resolved',
  snoozed: 'Snoozed',
};

/**
 * `dot` is the compact conversation row's status: the same tone, with the word removed because
 * the row is 52px and the word does not fit. The label does not disappear with it — it becomes
 * the dot's accessible name and its tooltip, so the status is still reachable by pointer and by
 * screen reader, and the fill ordering in [[BADGE_DOTS]] keeps the four apart without hue.
 */
@Component({
  selector: 'ui-status-badge',
  imports: [Badge],
  template: `
    @if (display() === 'dot') {
      <span class="inline-block h-[7px] w-[7px] shrink-0 rounded-full ring-inset"
            role="img" [attr.aria-label]="label()" [title]="label()" [class]="dotClasses()"></span>
    } @else {
      <ui-badge [tone]="tone()" [size]="size()">{{ label() }}</ui-badge>
    }
  `,
})
export class StatusBadge {
  readonly status = input.required<ConversationStatus>();
  readonly display = input<'pill' | 'dot'>('pill');
  readonly size = input<'sm' | 'md'>('md');

  protected readonly tone = computed(() => TONES[this.status()]);
  protected readonly label = computed(() => LABELS[this.status()]);
  protected readonly dotClasses = computed(() => BADGE_DOTS[this.tone()]);
}
