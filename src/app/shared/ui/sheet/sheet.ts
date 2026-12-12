import {
  AfterViewInit,
  Component,
  ElementRef,
  HostListener,
  OnDestroy,
  input,
  output,
  viewChild,
} from '@angular/core';

/**
 * A right-anchored panel for authoring, where [[Modal]] is for deciding.
 *
 * The split is the point. A modal takes the screen away to ask one question; filling in a new
 * agent is not one question, and the thing an admin most needs while doing it — the list of
 * people who already exist — is exactly what a centred modal covers up. The sheet leaves the
 * table visible, so "is this person already here?" is answered by looking rather than by
 * cancelling, checking, and starting again.
 *
 * The API deliberately matches [[Modal]]'s — `title`, `width`, `dismiss` — so moving a form
 * between the two is one tag. The modal is untouched and still serves its other consumers.
 */
@Component({
  selector: 'ui-sheet',
  template: `
    <div class="fixed inset-0 z-50 flex justify-end">
      <!--
        A light scrim and no blur. 40% with a 2px blur is the house default, but this sheet
        exists so the admin can read the table behind it; blurring the names and dimming the
        email column to 4.23 is the one thing it must not do. 25% still says the page behind
        is inert and leaves secondary text at 5.92 in dark, 7.35 in light.
      -->
      <div class="absolute inset-0 bg-slab/25" (click)="dismiss.emit()"></div>

      <div #panel role="dialog" aria-modal="true" [attr.aria-label]="title()"
           class="relative flex h-full w-full flex-col overflow-hidden border-s border-line bg-panel-raised shadow-2xl"
           [style.max-width.px]="width()">
        <div class="flex shrink-0 items-center justify-between border-b border-line px-6 py-4">
          <h2 class="font-display text-display font-semibold text-ink">{{ title() }}</h2>
          <button type="button" (click)="dismiss.emit()"
                  class="rounded-full p-1.5 text-ink-muted transition hover:bg-panel hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  aria-label="Close">
            <svg class="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                 stroke-width="1.5" stroke-linecap="round">
              <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />
            </svg>
          </button>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          <ng-content />
        </div>
      </div>
    </div>
  `,
})
export class Sheet implements AfterViewInit, OnDestroy {
  private readonly panel = viewChild.required<ElementRef<HTMLElement>>('panel');

  /** Captured at construction, before the sheet takes focus for itself. */
  private readonly openedFrom =
    typeof document !== 'undefined' ? (document.activeElement as HTMLElement | null) : null;

  private previousOverflow = '';

  readonly title = input.required<string>();
  readonly width = input<number>(460);
  readonly dismiss = output<void>();

  ngAfterViewInit(): void {
    if (typeof document === 'undefined') return;
    // The page behind must not scroll with the sheet: a scrollbar that keeps working under an
    // overlay is how an admin loses their place in the table they opened the sheet to read.
    this.previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    this.focusable()[0]?.focus();
  }

  ngOnDestroy(): void {
    if (typeof document === 'undefined') return;
    document.body.style.overflow = this.previousOverflow;
    // Back to the control they opened it from, not the top of the document.
    this.openedFrom?.focus?.();
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.dismiss.emit();
  }

  /**
   * A focus trap rather than `inert` on the rest of the page: the sheet is rendered inside the
   * very subtree it would have to mark inert, so the browser would take the sheet with it.
   */
  @HostListener('document:keydown.tab', ['$event'])
  @HostListener('document:keydown.shift.tab', ['$event'])
  onTab(rawEvent: Event): void {
    // @HostListener hands back a plain Event; the binding only ever fires for key events.
    const event = rawEvent as KeyboardEvent;
    const items = this.focusable();
    if (items.length === 0) return;

    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;

    if (!this.panel().nativeElement.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  private focusable(): HTMLElement[] {
    return Array.from(
      this.panel().nativeElement.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ).filter((el) => {
      // Not offsetParent: it is null for anything inside a fixed-position subtree in some
      // engines and in every headless DOM, which would empty the trap without any sign.
      if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return false;
      const style = typeof getComputedStyle === "function" ? getComputedStyle(el) : null;
      return !style || (style.display !== "none" && style.visibility !== "hidden");
    });
  }
}
