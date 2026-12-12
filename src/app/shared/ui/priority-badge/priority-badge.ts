import { Component, computed, input } from '@angular/core';
import { ConversationPriority } from '../../../core/models/conversation.model';
import { Badge, BadgeTone } from '../badge/badge';

/**
 * Priority is a rank, so unlike a status its tones are ordered: each step up is a denser fill
 * and a stronger ring, not just a different hue.
 *
 * Urgent stops at a dense tint with a full-strength ring rather than a solid red fill. A solid
 * red here would be the second filled red on a conversation row, competing with the primary
 * action for the same meaning — see the red-discipline phase, which decides whether urgent
 * earns one.
 */
const TONES: Record<ConversationPriority, BadgeTone> = {
  low: 'neutral',
  medium: 'info',
  high: 'warn',
  urgent: 'danger',
};

@Component({
  selector: 'ui-priority-badge',
  imports: [Badge],
  template: `<ui-badge [tone]="tone()" emphasis="strong" [size]="size()">{{ priority() }}</ui-badge>`,
})
export class PriorityBadge {
  readonly priority = input.required<ConversationPriority>();
  readonly size = input<'sm' | 'md'>('md');
  protected readonly tone = computed(() => TONES[this.priority()]);
}
