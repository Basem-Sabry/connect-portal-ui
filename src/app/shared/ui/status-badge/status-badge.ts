import { Component, computed, input } from '@angular/core';
import { ConversationStatus } from '../../../core/models/conversation.model';

const STYLES: Record<ConversationStatus, string> = {
  open: 'bg-success-50 text-success-700 ring-1 ring-inset ring-success-200',
  pending: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-200',
  resolved: 'bg-ink-100 text-ink-600 ring-1 ring-inset ring-ink-200',
  snoozed: 'bg-accent-50 text-accent-600 ring-1 ring-inset ring-accent-100',
};

const LABELS: Record<ConversationStatus, string> = {
  open: 'Open',
  pending: 'Pending',
  resolved: 'Resolved',
  snoozed: 'Snoozed',
};

@Component({
  selector: 'ui-status-badge',
  template: `
    <span class="inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium" [class]="style()">
      {{ label() }}
    </span>
  `,
})
export class StatusBadge {
  readonly status = input.required<ConversationStatus>();
  protected readonly style = computed(() => STYLES[this.status()]);
  protected readonly label = computed(() => LABELS[this.status()]);
}
