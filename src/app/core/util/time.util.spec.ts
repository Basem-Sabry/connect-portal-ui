import { describe, expect, it } from 'vitest';
import { formatRemaining, windowExpired, windowRemainingFraction, windowStatus } from './time.util';

/**
 * The window is the one number in this product that can be a lie with consequences: an agent who
 * believes a customer is reachable writes a free-form reply the provider then rejects. The
 * boundaries are pinned here rather than left to the arithmetic.
 */
describe('windowStatus', () => {
  const NOW = Date.parse('2026-12-12T12:00:00.000Z');
  const anchorMinutesAgo = (m: number) => new Date(NOW - m * 60_000).toISOString();

  it('is open with a full day left the moment the customer writes', () => {
    const status = windowStatus(anchorMinutesAgo(0), true, NOW);
    expect(status.state).toBe('open');
    expect(status.minutesRemaining).toBe(24 * 60);
    expect(formatRemaining(status.minutesRemaining)).toBe('24h 0m');
  });

  it('is still open at exactly one hour left, because closing means under an hour', () => {
    const status = windowStatus(anchorMinutesAgo(23 * 60), true, NOW);
    expect(status.state).toBe('open');
    expect(formatRemaining(status.minutesRemaining)).toBe('1h 0m');
  });

  it('is closing at fifty-nine minutes', () => {
    const status = windowStatus(anchorMinutesAgo(23 * 60 + 1), true, NOW);
    expect(status.state).toBe('closing');
    expect(status.minutesRemaining).toBe(59);
    expect(formatRemaining(status.minutesRemaining)).toBe('59m');
  });

  /**
   * D2, the disagreement case. The arithmetic says the day is up; the provider still says it
   * will accept a reply — a grace period, or simply a clock that is a few seconds out. The
   * server wins on state, and the number disappears rather than showing a zero next to a
   * composer that works.
   */
  it('trusts can_reply over the clock when the clock says the time is up', () => {
    const status = windowStatus(anchorMinutesAgo(24 * 60), true, NOW);
    expect(status.state).toBe('open');
    expect(status.minutesRemaining).toBeNull();
    expect(formatRemaining(status.minutesRemaining)).toBe('');
  });

  /** The same rule in the other direction, which is the one that protects the agent. */
  it('is closed when can_reply is false even with hours apparently left', () => {
    const status = windowStatus(anchorMinutesAgo(60), false, NOW);
    expect(status.state).toBe('closed');
    expect(status.minutesRemaining).toBeNull();
  });

  it('is open with no number when no inbound message is known', () => {
    const status = windowStatus(null, true, NOW);
    expect(status.state).toBe('open');
    expect(status.minutesRemaining).toBeNull();
    expect(status.closesAt).toBeNull();
  });

  it('reports when the window closes, so the detail panel can state it', () => {
    const status = windowStatus(anchorMinutesAgo(0), true, NOW);
    expect(status.closesAt).toBe('2026-12-13T12:00:00.000Z');
  });

  it('survives a timestamp it cannot parse rather than rendering NaN', () => {
    const status = windowStatus('not a date', true, NOW);
    expect(status.state).toBe('open');
    expect(status.minutesRemaining).toBeNull();
  });
});

describe('windowExpired', () => {
  const NOW = Date.parse('2026-12-12T12:00:00.000Z');

  it('is false without an anchor, because nothing is known either way', () => {
    expect(windowExpired(null, NOW)).toBe(false);
  });

  it('turns true exactly on the twenty-fourth hour', () => {
    expect(windowExpired(new Date(NOW - 24 * 3_600_000 + 1).toISOString(), NOW)).toBe(false);
    expect(windowExpired(new Date(NOW - 24 * 3_600_000).toISOString(), NOW)).toBe(true);
  });
});

describe('windowRemainingFraction', () => {
  it('empties as the time runs out rather than filling up', () => {
    expect(windowRemainingFraction(24 * 60)).toBe(1);
    expect(windowRemainingFraction(12 * 60)).toBe(0.5);
    expect(windowRemainingFraction(0)).toBe(0);
  });

  it('shows a full bar when the remainder is unknown, never an empty one', () => {
    // An empty meter would read as "no time left", which is the opposite of what null means.
    expect(windowRemainingFraction(null)).toBe(1);
  });
});
