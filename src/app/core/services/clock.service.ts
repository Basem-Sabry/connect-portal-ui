import { DestroyRef, Injectable, inject, signal } from '@angular/core';

/** The countdown moves a minute at a time, so there is nothing to gain from a faster tick. */
const TICK_MS = 60_000;

/**
 * One clock for the whole app.
 *
 * Two reasons it is a service and not a `Date.now()` in a template. The app is zoneless, so
 * nothing re-renders because time passed — a template-side `Date.now()` would be read once and
 * then sit there, frozen, until some unrelated signal happened to change. And a countdown per
 * open component means an interval per open component, all firing at different offsets, which
 * is both wasteful and visibly inconsistent when two of them disagree by a minute on screen.
 *
 * Reading `now()` in a computed makes that computed re-run once a minute, and only then.
 */
@Injectable({ providedIn: 'root' })
export class ClockService {
  private readonly _now = signal(Date.now());

  /** Wall-clock milliseconds, updated once a minute. */
  readonly now = this._now.asReadonly();

  constructor() {
    const id = setInterval(() => this._now.set(Date.now()), TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(id));
  }

  /** For a view that must not wait up to a minute — after a message arrives, for instance. */
  sync(): void {
    this._now.set(Date.now());
  }
}
