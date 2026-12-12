import { Component, inject } from '@angular/core';
import { ThemeChoice, ThemeService } from '../../../core/services/theme.service';

/**
 * Three states rather than a switch, because `system` is a real answer and a two-way switch
 * cannot express it: an agent who has never thought about this should keep following their
 * machine, including when it changes at dusk, and a switch would silently pin them to whatever
 * it happened to read on first load.
 *
 * Sized for a dropdown menu; it expects a `panel-raised` surface behind it.
 */
@Component({
  selector: 'ui-theme-toggle',
  template: `
    <div class="flex items-center gap-0.5 rounded-lg bg-panel p-0.5" role="radiogroup" aria-label="Theme">
      @for (option of options; track option.value) {
        <button
          type="button"
          role="radio"
          [attr.aria-checked]="theme.choice() === option.value"
          (click)="theme.set(option.value)"
          class="flex-1 rounded-md px-2 py-1 text-meta font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus"
          [class]="theme.choice() === option.value
            ? 'bg-panel-raised text-ink shadow-sm'
            : 'text-ink-muted hover:text-ink'"
        >
          {{ option.label }}
        </button>
      }
    </div>
  `,
})
export class ThemeToggle {
  protected readonly theme = inject(ThemeService);
  protected readonly options: ReadonlyArray<{ value: ThemeChoice; label: string }> = [
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' },
    { value: 'system', label: 'System' },
  ];
}
