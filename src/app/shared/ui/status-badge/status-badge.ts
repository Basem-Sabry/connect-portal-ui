import { Component, computed, input } from '@angular/core';
import { ConversationStatus } from '../../../core/models/conversation.model';
import { Badge, BadgeTone } from '../badge/badge';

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

@Component({
  selector: 'ui-status-badge',
  imports: [Badge],
  template: `<ui-badge [tone]="tone()">{{ label() }}</ui-badge>`,
})
export class StatusBadge {
  readonly status = input.required<ConversationStatus>();
  protected readonly tone = computed(() => TONES[this.status()]);
  protected readonly label = computed(() => LABELS[this.status()]);
}
