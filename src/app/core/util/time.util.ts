const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export function minutesAgo(n: number): string {
  return new Date(Date.now() - n * MINUTE).toISOString();
}

export function hoursAgo(n: number): string {
  return new Date(Date.now() - n * HOUR).toISOString();
}

export function daysAgo(n: number): string {
  return new Date(Date.now() - n * DAY).toISOString();
}

export function minutesFromNow(n: number): string {
  return new Date(Date.now() + n * MINUTE).toISOString();
}

export function relativeTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < MINUTE) return 'now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
  const days = Math.floor(diff / DAY);
  if (days < 7) return `${days}d`;
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

export function fullDateTime(iso: string): string {
  // Not every record from Chatwoot carries a timestamp — its /agents payload has no created_at,
  // for instance. An em dash is honest; "Invalid Date" reads as a bug and the epoch reads as
  // real data from 1970.
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export type WindowState = 'open' | 'closing' | 'closed';

export interface WindowStatus {
  state: WindowState;
  /**
   * Whole minutes left, or null when there is nothing honest to say — no inbound message is
   * known, or the server says the window is open while our arithmetic says it expired. A null
   * renders as no number at all, never as a zero or a guess.
   */
  minutesRemaining: number | null;
  closesAt: string | null;
}

/**
 * The state of a channel's reply window.
 *
 * Two sources, and they disagree in practice — clock skew between the browser and the provider,
 * a provider grace period, a template that reopened the window. Decision D2 splits them: the
 * server's `canReply` decides the *state*, because it reflects the provider's real session
 * rules and we must never enable a composer whose send the provider will reject; the clock is
 * advisory and decides only the *number shown*.
 *
 * So when canReply is false this returns closed whatever the arithmetic says. And when canReply
 * is true but the arithmetic says the window expired, the state stays open and the number goes
 * away: showing "0m" beside an enabled composer would be the instrument contradicting itself.
 */
export function windowStatus(anchorIso: string | null, canReply: boolean, now = Date.now()): WindowStatus {
  const closesAtMs = anchorIso ? new Date(anchorIso).getTime() + DAY : NaN;
  const closesAt = Number.isNaN(closesAtMs) ? null : new Date(closesAtMs).toISOString();

  if (!canReply) return { state: 'closed', minutesRemaining: null, closesAt };
  if (Number.isNaN(closesAtMs)) return { state: 'open', minutesRemaining: null, closesAt: null };

  const remaining = closesAtMs - now;
  if (remaining <= 0) return { state: 'open', minutesRemaining: null, closesAt };

  return {
    // "Closing" is the last hour. Exactly 1h00m is still open; 59m is closing.
    state: remaining < HOUR ? 'closing' : 'open',
    minutesRemaining: Math.floor(remaining / MINUTE),
    closesAt,
  };
}

/** Whether the 24 hours are up by this machine's clock. False when there is no anchor. */
export function windowExpired(anchorIso: string | null, now = Date.now()): boolean {
  if (!anchorIso) return false;
  const closesAt = new Date(anchorIso).getTime() + DAY;
  return !Number.isNaN(closesAt) && closesAt - now <= 0;
}

/** "23h 14m", "47m". Empty for an unknown remainder, so a caller cannot print a fake zero. */
export function formatRemaining(minutes: number | null): string {
  if (minutes === null || minutes < 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h === 0 ? `${m}m` : `${h}h ${m}m`;
}

/**
 * How much of the 24 hours is left, 0 to 1, for the meter. Remaining rather than elapsed, so
 * the bar empties as the time runs out: a bar that fills up as you lose time reads backwards.
 */
export function windowRemainingFraction(minutesRemaining: number | null): number {
  if (minutesRemaining === null) return 1;
  return Math.min(1, Math.max(0, minutesRemaining / (24 * 60)));
}

/**
 * The label above a day's messages: "Today", "Yesterday", a weekday within the last week,
 * then a full date. Matches how a reader actually thinks about recency.
 */
export function dayLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(new Date()) - startOf(date)) / DAY);

  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return date.toLocaleDateString(undefined, { weekday: 'long' });
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/** Stable per-day key, used to decide where a separator goes. Local time, not UTC. */
export function dayKey(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
}
