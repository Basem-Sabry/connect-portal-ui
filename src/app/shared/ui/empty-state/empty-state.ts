import { Component, input } from '@angular/core';
import { Icon, IconName } from '../icon/icon';

@Component({
  selector: 'ui-empty-state',
  imports: [Icon],
  template: `
    <div class="flex h-full flex-col items-center justify-center gap-2 px-8 py-12 text-center">
      <div class="flex h-12 w-12 items-center justify-center rounded-full bg-panel text-ink-muted">
        <ui-icon [name]="icon()" [size]="24" />
      </div>
      <p class="font-display text-title font-semibold text-ink">{{ title() }}</p>
      @if (description()) {
        <p class="max-w-sm text-body text-ink-muted">{{ description() }}</p>
      }
      <ng-content />
    </div>
  `,
  // The inner `h-full` only means anything if the host has a height to be full of; without this
  // the block collapses to content height and the state sits at the top of its pane.
  host: { class: 'block h-full' },
})
export class EmptyState {
  readonly icon = input<IconName>('chat');
  readonly title = input.required<string>();
  readonly description = input<string>('');
}
