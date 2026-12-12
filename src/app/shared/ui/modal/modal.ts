import { Component, HostListener, input, output } from '@angular/core';

@Component({
  selector: 'ui-modal',
  template: `
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div class="absolute inset-0 bg-slab/40 backdrop-blur-[2px]" (click)="dismiss.emit()"></div>
      <div class="relative flex max-h-[85vh] w-full flex-col overflow-hidden rounded-2xl bg-panel-raised shadow-2xl"
           [style.max-width.px]="width()" role="dialog" aria-modal="true">
        <div class="flex items-center justify-between border-b border-line px-6 py-4">
          <h2 class="font-display text-display font-semibold text-ink">{{ title() }}</h2>
          <button type="button" (click)="dismiss.emit()"
                  class="rounded-full p-1.5 text-ink-muted hover:bg-panel hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
                  aria-label="Close">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
              <path fill-rule="evenodd" d="M4.293 4.293a1 1 0 011.414 0L10 8.586l4.293-4.293a1 1 0 111.414 1.414L11.414 10l4.293 4.293a1 1 0 01-1.414 1.414L10 11.414l-4.293 4.293a1 1 0 01-1.414-1.414L8.586 10 4.293 5.707a1 1 0 010-1.414z" clip-rule="evenodd" />
            </svg>
          </button>
        </div>
        <div class="overflow-y-auto px-6 py-5">
          <ng-content />
        </div>
      </div>
    </div>
  `,
})
export class Modal {
  readonly title = input.required<string>();
  readonly width = input<number>(520);
  readonly dismiss = output<void>();

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.dismiss.emit();
  }
}
