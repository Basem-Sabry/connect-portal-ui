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

export function isWindowOpen(waLastInboundAt: string): boolean {
  return Date.now() - new Date(waLastInboundAt).getTime() < 24 * HOUR;
}

export function windowClosesIn(waLastInboundAt: string): string {
  const closesAt = new Date(waLastInboundAt).getTime() + DAY;
  const remaining = closesAt - Date.now();
  if (remaining <= 0) return 'closed';
  const h = Math.floor(remaining / HOUR);
  const m = Math.floor((remaining % HOUR) / MINUTE);
  return `${h}h ${m}m`;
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
