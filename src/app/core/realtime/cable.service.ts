import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Observable, Subject, filter, map } from 'rxjs';
import { environment } from '@env/environment';

export type CableState = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

/** ActionCable protocol frames, which are not application events. */
interface CableFrame {
  type?: 'welcome' | 'ping' | 'confirm_subscription' | 'reject_subscription' | 'disconnect';
  identifier?: string;
  message?: { event: string; data: unknown };
}

const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * Live updates, relayed by the gateway.
 *
 * The browser connects to the GATEWAY's `/cable`, not Chatwoot's, and subscribes with **no
 * credentials**: the gateway authenticates the handshake from the session cookie, then rewrites
 * the subscribe frame to add Chatwoot's `pubsub_token`, `account_id` and `user_id` before
 * forwarding. No Chatwoot credential exists in this app at any point.
 *
 * Two event namespaces arrive on this socket:
 *  - `message.created`, `conversation.updated`, … relayed verbatim from Chatwoot's ActionCable;
 *  - `gateway.message_created`, … re-broadcast by the gateway from Chatwoot's outbound
 *    webhooks. The prefix exists so the same event arriving by both paths is distinguishable
 *    rather than handled twice.
 */
@Injectable({ providedIn: 'root' })
export class CableService {
  private socket: WebSocket | null = null;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** Set when the caller asked to disconnect, so the close handler does not reconnect. */
  private deliberateClose = false;

  private readonly events$ = new Subject<{ event: string; data: unknown }>();
  private readonly _state = signal<CableState>('idle');

  readonly state = this._state.asReadonly();

  constructor() {
    inject(DestroyRef).onDestroy(() => this.disconnect());
  }

  /** Opens the socket and subscribes. Safe to call repeatedly. */
  connect(): void {
    if (this.socket && (this.socket.readyState === WebSocket.OPEN || this.socket.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.deliberateClose = false;
    this._state.set(this.attempt === 0 ? 'connecting' : 'reconnecting');

    const socket = new WebSocket(environment.cable);
    this.socket = socket;

    socket.addEventListener('open', () => {
      // Deliberately bare: the gateway fills in the credentials server-side.
      socket.send(JSON.stringify({ command: 'subscribe', identifier: JSON.stringify({ channel: 'RoomChannel' }) }));
    });
    socket.addEventListener('message', (ev) => this.onFrame(ev));
    socket.addEventListener('close', () => {
      this._state.set('closed');
      if (!this.deliberateClose) this.scheduleReconnect();
    });
    // 'error' is always followed by 'close', which owns the reconnect.
    socket.addEventListener('error', () => this._state.set('closed'));
  }

  disconnect(): void {
    this.deliberateClose = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
    this.attempt = 0;
    this._state.set('idle');
  }

  /** Every application event, unwrapped from the ActionCable envelope. */
  on<T>(event: string): Observable<T> {
    return this.events$.pipe(
      filter((m) => m.event === event),
      map((m) => m.data as T),
    );
  }

  /** Any event whose name starts with the prefix, e.g. every `conversation.*`. */
  onPrefix<T>(prefix: string): Observable<{ event: string; data: T }> {
    return this.events$.pipe(
      filter((m) => m.event.startsWith(prefix)),
      map((m) => ({ event: m.event, data: m.data as T })),
    );
  }

  private onFrame(ev: MessageEvent<string>): void {
    let frame: CableFrame;
    try {
      frame = JSON.parse(ev.data) as CableFrame;
    } catch {
      return; // an unparseable frame is not worth tearing the socket down for
    }

    // `ping` is ActionCable's heartbeat, arriving every few seconds.
    if (frame.type === 'ping' || frame.type === 'welcome') return;

    if (frame.type === 'confirm_subscription') {
      this.attempt = 0; // only a CONFIRMED subscription counts as healthy
      this._state.set('open');
      return;
    }

    if (frame.type === 'reject_subscription') {
      // The gateway refused, which reconnecting cannot fix — usually an expired session.
      this.deliberateClose = true;
      this._state.set('closed');
      return;
    }

    if (frame.message?.event) this.events$.next(frame.message);
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    const delay = RECONNECT_DELAYS_MS[Math.min(this.attempt, RECONNECT_DELAYS_MS.length - 1)];
    this.attempt += 1;
    this._state.set('reconnecting');
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }
}
