import { Component, input } from '@angular/core';

@Component({
  selector: 'ui-empty-state',
  template: `
    <div class="flex h-full flex-col items-center justify-center gap-2 px-8 py-12 text-center">
      <div class="flex h-12 w-12 items-center justify-center rounded-full bg-surface-muted text-2xl">
        {{ icon() }}
      </div>
      <p class="font-display text-base font-semibold text-ink-900">{{ title() }}</p>
      @if (description()) {
        <p class="max-w-sm text-sm text-ink-500">{{ description() }}</p>
      }
      <ng-content />
    </div>
  `,
  // The inner `h-full` only means anything if the host has a height to be full of; without this
  // the block collapses to content height and the state sits at the top of its pane.
  host: { class: 'block h-full' },
})
export class EmptyState {
  readonly icon = input('💬');
  readonly title = input.required<string>();
  readonly description = input<string>('');
}
