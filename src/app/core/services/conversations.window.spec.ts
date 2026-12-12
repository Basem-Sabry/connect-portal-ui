import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { Observable, Subject, filter, map } from 'rxjs';
import { signal } from '@angular/core';
import { ConversationsService } from './conversations.service';
import { CableService } from '../realtime/cable.service';

/** Stands in for the websocket relay so a frame can be delivered on demand. */
class FakeCable {
  readonly state = signal<unknown>('connected');
  private readonly events = new Subject<{ event: string; data: unknown }>();
  connect(): void {}
  on<T>(event: string): Observable<T> {
    return this.events.pipe(filter((e) => e.event === event), map((e) => e.data as T));
  }
  deliver(event: string, data: unknown): void {
    this.events.next({ event, data });
  }
}

/**
 * Regression guard for the defect in §1.3 of the redesign plan.
 *
 * `waLastInboundAt` used to be mapped from Chatwoot's `last_activity_at`, which moves on
 * outbound activity too — so an agent's own reply reset the 24-hour countdown and the window
 * read as open long after it had shut. That was survivable while the UI showed only open or
 * closed, because `can_reply` covered for it. It stops being survivable the moment a number is
 * on screen, which is what this phase puts there.
 */
describe('ConversationsService — the reply window anchor', () => {
  let service: ConversationsService;
  let http: HttpTestingController;
  let cable: FakeCable;
  const CONVERSATION = 42;

  const message = (id: number, type: number, createdAt: string) => ({
    id,
    conversation_id: CONVERSATION,
    message_type: type,
    content: `m${id}`,
    created_at: Math.floor(Date.parse(createdAt) / 1000),
  });

  const loadThreadWith = async (payload: unknown[]) => {
    const pending = service.loadThread(CONVERSATION);
    http.expectOne(`${environment.api}/conversations/${CONVERSATION}/messages`).flush({ payload });
    await pending;
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: CableService, useClass: FakeCable },
      ],
    });
    service = TestBed.inject(ConversationsService);
    http = TestBed.inject(HttpTestingController);
    cable = TestBed.inject(CableService) as unknown as FakeCable;
  });

  it('anchors on the newest incoming message, not the newest message', async () => {
    await loadThreadWith([
      message(1, 0, '2026-12-11T09:00:00.000Z'), // customer
      message(2, 1, '2026-12-11T23:00:00.000Z'), // agent replies much later
    ]);

    expect(service.lastInboundAtFor(CONVERSATION)).toBe('2026-12-11T09:00:00.000Z');
  });

  /** The defect, stated as behaviour: the agent's reply must not buy more time. */
  it('does not let an outbound reply extend the window', async () => {
    await loadThreadWith([
      message(1, 0, '2026-12-11T09:00:00.000Z'),
      message(2, 1, '2026-12-12T08:00:00.000Z'),
    ]);

    // 25 hours after the customer wrote, but only two after the agent did.
    const now = Date.parse('2026-12-12T10:00:00.000Z');
    expect(service.windowStateFor(CONVERSATION, now).state).toBe('closed');
  });

  it('counts from the latest customer message when there are several', async () => {
    await loadThreadWith([
      message(1, 0, '2026-12-11T09:00:00.000Z'),
      message(2, 1, '2026-12-11T10:00:00.000Z'),
      message(3, 0, '2026-12-12T08:00:00.000Z'), // customer writes again, window reopens
    ]);

    const now = Date.parse('2026-12-12T10:00:00.000Z');
    const status = service.windowStateFor(CONVERSATION, now);
    expect(status.state).toBe('open');
    expect(status.minutesRemaining).toBe(22 * 60);
  });

  it('ignores activity lines, which are not messages from anybody', async () => {
    await loadThreadWith([
      message(1, 0, '2026-12-11T09:00:00.000Z'),
      message(2, 2, '2026-12-12T09:00:00.000Z'), // "Agent resolved the conversation"
    ]);

    expect(service.lastInboundAtFor(CONVERSATION)).toBe('2026-12-11T09:00:00.000Z');
  });

  /**
   * D1(a)'s accepted cost: a conversation nobody has opened has no anchor. It must read as open
   * with no countdown, never as closed — refusing to let an agent reply because a thread has
   * not loaded yet would be a far worse failure than showing no number.
   */
  it('has no anchor for a thread that has never been opened', () => {
    expect(service.lastInboundAtFor(999)).toBeNull();
    const status = service.windowStateFor(999, Date.now());
    expect(status.state).toBe('open');
    expect(status.minutesRemaining).toBeNull();
  });
  /**
   * The strip has to come back to life on its own. An agent watching a closed conversation when
   * the customer writes again must see the composer reopen without reloading the page — and
   * because the window state is derived from the messages rather than pushed separately, the
   * same frame that renders the message is what reopens it.
   */
  it('reopens when a customer message arrives over the socket', async () => {
    await loadThreadWith([message(1, 0, '2026-12-11T09:00:00.000Z')]);
    const now = Date.parse('2026-12-12T10:00:00.000Z');
    expect(service.windowStateFor(CONVERSATION, now).state).toBe('closed');

    cable.deliver('message.created', {
      id: 77,
      conversation_id: CONVERSATION,
      message_type: 0,
      content: 'are you there?',
      created_at: Math.floor(now / 1000),
    });

    const status = service.windowStateFor(CONVERSATION, now);
    expect(status.state).toBe('open');
    expect(status.minutesRemaining).toBe(24 * 60);
  });
});
