import { Component, computed, input } from '@angular/core';
import { AgentPresence } from '../../../core/models/agent.model';

@Component({
  selector: 'ui-avatar',
  template: `
    <span class="relative inline-flex shrink-0 items-center justify-center rounded-full font-display font-semibold text-white"
          [style.background-color]="color()"
          [style.width.px]="size()"
          [style.height.px]="size()"
          [style.font-size.px]="fontSize()">
      {{ initials() }}
      @if (presence(); as p) {
        <span class="absolute -bottom-0.5 -right-0.5 rounded-full ring-2 ring-white"
              [style.width.px]="dotSize()"
              [style.height.px]="dotSize()"
              [class.bg-success-500]="p === 'online'"
              [class.bg-warn-500]="p === 'busy'"
              [class.bg-ink-300]="p === 'offline'"></span>
      }
    </span>
  `,
})
export class Avatar {
  readonly initials = input.required<string>();
  readonly color = input<string>('#647066');
  readonly size = input<number>(36);
  readonly presence = input<AgentPresence | undefined>(undefined);

  protected readonly fontSize = computed(() => Math.round(this.size() * 0.38));
  protected readonly dotSize = computed(() => Math.max(9, Math.round(this.size() * 0.28)));
}
