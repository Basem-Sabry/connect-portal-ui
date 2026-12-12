import { Injectable, computed, effect, signal } from '@angular/core';

export type ThemeChoice = 'light' | 'dark' | 'system';

const STORAGE_KEY = 'connect.theme';
const QUERY = '(prefers-color-scheme: dark)';

/**
 * Light and dark come from one token set: `styles.css` declares every colour as a role that
 * resolves through a `--c-*` variable, and this service decides which block of `--c-*` values
 * is in force by putting `dark` on <html>. There is no second stylesheet and no duplicated
 * utility set, so a theme is one class away.
 *
 * `system` is the default and is a live choice, not a one-time read: an agent whose machine
 * switches at dusk follows it without reloading. An explicit light or dark overrides the OS
 * until they pick `system` again.
 *
 * `index.html` sets the same class inline before Angular boots. Without that the first paint is
 * light and then flips, which on a console someone opens fifty times a day is worse than the
 * flash sounds.
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly stored = signal<ThemeChoice>(readStored());
  private readonly systemPrefersDark = signal(matchesDark());

  /** What the user picked, which may be `system`. */
  readonly choice = this.stored.asReadonly();

  /** What is actually on screen once `system` is resolved. */
  readonly resolved = computed<'light' | 'dark'>(() => {
    const choice = this.stored();
    if (choice === 'system') return this.systemPrefersDark() ? 'dark' : 'light';
    return choice;
  });

  constructor() {
    // jsdom has no matchMedia, so a unit test that touches any root service would otherwise
    // fail here rather than in the thing it is testing.
    const media = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia(QUERY)
      : null;
    media?.addEventListener('change', (event) => this.systemPrefersDark.set(event.matches));

    apply(this.resolved());
    effect(() => apply(this.resolved()));
  }

  set(choice: ThemeChoice): void {
    this.stored.set(choice);
    try {
      if (choice === 'system') localStorage.removeItem(STORAGE_KEY);
      else localStorage.setItem(STORAGE_KEY, choice);
    } catch {
      // Private browsing, or storage full. The choice still holds for this session.
    }
  }

  /** Flips to the opposite of what is on screen, which leaves `system` behind on purpose. */
  toggle(): void {
    this.set(this.resolved() === 'dark' ? 'light' : 'dark');
  }
}

function readStored(): ThemeChoice {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (value === 'light' || value === 'dark') return value;
  } catch {
    // Unreadable storage is the same as no preference.
  }
  return 'system';
}

function matchesDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(QUERY).matches;
}

function apply(theme: 'light' | 'dark'): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('dark', theme === 'dark');
}
