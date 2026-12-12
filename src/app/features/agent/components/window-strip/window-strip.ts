import { Component, computed, input, output } from '@angular/core';
import { WindowStatus, formatRemaining, windowRemainingFraction } from '../../../../core/util/time.util';

/**
 * The 24-hour customer-care window, welded to the top of the composer.
 *
 * It replaces two things. One was a chip in the thread header carrying `hidden … lg:inline-flex`,
 * so the only message about whether a customer is still reachable disappeared below 1024px —
 * exactly the width where an agent is most likely to be on a laptop in a hurry. The other was an
 * amber banner that *replaced* the composer when the window shut, so the agent's half-typed
 * reply went off screen at the moment they most wanted it. The composer never disappears now; it
 * changes mode, and this strip says why.
 *
 * The meter is not animated and does not pulse. It is a fact about a deadline, not an alarm, and
 * an agent sees it for hours at a time.
 */
@Component({
  selector: 'ui-window-strip',
  template: `
    <div class="flex items-center gap-3 rounded-t-xl border border-b-0 px-3 py-2" [class]="chrome()">
      <span class="flex shrink-0 items-center gap-2 text-meta font-medium">
        <span class="h-1.5 w-1.5 shrink-0 rounded-full" [class]="dot()"></span>
        {{ word() }}
      </span>

      <!-- Below 1024px the meter goes and the words stay. A bar with no label is decoration. -->
      @if (status().minutesRemaining !== null) {
        <!-- A fixed width, not flex-1: stretched across a 1440px thread the bar stops reading
             as an instrument and starts reading as a rule under the header. -->
        <div class="hidden h-1 w-50 shrink-0 overflow-hidden rounded-full lg:block" [class]="track()">
          <div class="h-full rounded-full" [class]="fill()" [style.width.%]="percent()"></div>
        </div>
        <span class="shrink-0 text-meta tabular-nums">{{ remaining() }} left</span>
      }
      <span class="flex-1"></span>

      @if (status().state === 'closed') {
        <button type="button" (click)="chooseTemplate.emit()"
                class="shrink-0 rounded-lg bg-panel-raised px-3 py-1 text-meta font-medium text-ink transition hover:bg-panel">
          Choose a template
        </button>
      }
    </div>
  `,
})
export class WindowStrip {
  readonly status = input.required<WindowStatus>();
  readonly contactName = input<string>('the customer');
  readonly chooseTemplate = output<void>();

  protected readonly remaining = computed(() => formatRemaining(this.status().minutesRemaining));
  protected readonly percent = computed(() => windowRemainingFraction(this.status().minutesRemaining) * 100);

  /**
   * Closed is a slab rather than a louder amber or a red. It is not an error and not a warning
   * — it is the normal, expected state of a WhatsApp conversation more than a day old, and the
   * agent has a way forward. Amber is already spoken for by the last hour, where there is still
   * something to do about it.
   *
   * `slab-raised` and not `slab`: slab is #0b0b0e in dark, which is *darker* than the dark
   * canvas, so the strongest of the three states rendered as the quietest. A fill meant to stand
   * out has to rise above its background in both themes, not only the one it was drawn in.
   */
  protected readonly chrome = computed(() => ({
    open: 'border-ok-line bg-ok-soft text-ok-ink',
    closing: 'border-warn-line bg-warn-muted text-warn-ink',
    closed: 'border-slab-raised bg-slab-raised text-on-slab',
  })[this.status().state]);

  protected readonly dot = computed(() => ({
    open: 'bg-ok',
    closing: 'bg-warn-strong',
    closed: 'bg-on-slab-muted',
  })[this.status().state]);

  protected readonly track = computed(() =>
    this.status().state === 'closing' ? 'bg-warn-line' : 'bg-ok-line');

  protected readonly fill = computed(() =>
    this.status().state === 'closing' ? 'bg-warn-strong' : 'bg-ok');

  protected readonly word = computed(() => {
    switch (this.status().state) {
      case 'closed': return `Window closed — ${this.contactName()} needs a template`;
      case 'closing': return 'Window closing';
      default: return 'Window open';
    }
  });
}
