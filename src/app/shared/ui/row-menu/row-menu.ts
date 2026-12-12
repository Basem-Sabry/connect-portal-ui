import { Component, ElementRef, HostListener, ViewEncapsulation, inject, input, signal } from '@angular/core';
import { Icon } from '../icon/icon';

/**
 * The overflow menu on a table row.
 *
 * It exists so that destructive actions stop sitting in the open as one-click text buttons.
 * Deactivating an agent used to be a single click on a red word in a row of other words, with
 * no confirmation at all — the kind of control that is fine until the day somebody's cursor is
 * one row off.
 *
 * The cost is honest and should be said out loud to whoever signs this off: every action in here
 * is now two steps instead of one. That is the point, but it is still a regression for an admin
 * who deactivates people all day.
 *
 * Items are projected and styled through an unencapsulated `.ui-row-menu` namespace, the same
 * arrangement [[Table]] uses, because projected content keeps the consumer's encapsulation
 * attribute and scoped styles would never reach it.
 */
@Component({
  selector: 'ui-row-menu',
  imports: [Icon],
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="ui-row-menu relative inline-block text-left">
      <button type="button" (click)="open.set(!open())" [attr.aria-expanded]="open()"
              aria-haspopup="menu" [attr.aria-label]="label()"
              class="flex h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition hover:bg-panel hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus">
        <ui-icon name="more" [size]="16" />
      </button>

      @if (open()) {
        <div role="menu" (click)="open.set(false)"
             class="absolute right-0 z-30 mt-1 min-w-44 overflow-hidden rounded-xl border border-line bg-panel-raised py-1 text-left shadow-lg">
          <ng-content />
        </div>
      }
    </div>
  `,
  styles: `
    .ui-row-menu [role='menu'] > button {
      display: flex;
      width: 100%;
      align-items: center;
      gap: 0.5rem;
      padding: 0.4375rem 0.875rem;
      font-size: var(--text-body);
      line-height: var(--text-body--line-height);
      color: var(--color-ink-soft);
      text-align: left;
    }
    .ui-row-menu [role='menu'] > button:hover:not(:disabled) {
      background-color: var(--color-panel);
      color: var(--color-ink);
    }
    .ui-row-menu [role='menu'] > button:disabled {
      opacity: 0.5;
    }
    /* A destructive item is named, not coloured in. Red ink, never a red fill: the only filled
       red on a screen is the thing meant to be pressed. */
    .ui-row-menu [role='menu'] > button.danger {
      color: var(--color-danger-ink);
    }
    .ui-row-menu [role='menu'] > button.danger:hover:not(:disabled) {
      background-color: var(--color-danger-soft);
      color: var(--color-danger-ink);
    }
  `,
})
export class RowMenu {
  private readonly host = inject(ElementRef<HTMLElement>);

  readonly label = input<string>('More actions');
  protected readonly open = signal(false);

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.open()) return;
    if (!this.host.nativeElement.contains(event.target as Node)) this.open.set(false);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.open.set(false);
  }
}
