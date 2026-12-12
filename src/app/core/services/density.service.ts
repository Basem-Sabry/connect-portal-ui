import { Injectable, signal } from '@angular/core';

export type Density = 'comfortable' | 'compact';

const STORAGE_KEY = 'connect.density';

/**
 * How many conversations an agent sees at once.
 *
 * The old row was ~100px and carried up to nine fields, which meant about nine conversations
 * on a 900px screen. Neither density shrinks type to fit — the ramp has a floor — so each one
 * drops fields instead, by priority:
 *
 *   comfortable (72px)  name, preview, time, unread, channel, status, assignee, priority
 *   compact     (52px)  name, preview, time, unread, channel, status (as a dot)
 *
 * Labels and the inbox *name* are dropped at both. The channel the message arrived on still
 * rides on the avatar, which is the part of the inbox that changes how you answer.
 *
 * Per D3 in the plan this lives in localStorage, not the gateway: it is a display preference,
 * so it is not worth a round trip or a migration, and losing it on a new machine costs one
 * click. [[ThemeService]] stores its choice the same way for the same reason.
 */
@Injectable({ providedIn: 'root' })
export class DensityService {
  private readonly stored = signal<Density>(readStored());

  readonly density = this.stored.asReadonly();

  set(density: Density): void {
    this.stored.set(density);
    try {
      localStorage.setItem(STORAGE_KEY, density);
    } catch {
      // Private browsing, or storage full. The choice still holds for this session.
    }
  }

  toggle(): void {
    this.set(this.stored() === 'compact' ? 'comfortable' : 'compact');
  }
}

function readStored(): Density {
  try {
    if (localStorage.getItem(STORAGE_KEY) === 'compact') return 'compact';
  } catch {
    // Unreadable storage is the same as no preference.
  }
  return 'comfortable';
}
