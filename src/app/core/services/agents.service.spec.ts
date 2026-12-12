import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Observable, Subject, filter, map } from 'rxjs';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { AgentsService } from './agents.service';
import { CableService } from '../realtime/cable.service';

/** Enough of CableService to push a frame at the service under test. */
class FakeCable {
  readonly frames$ = new Subject<{ event: string; data: unknown }>();

  on<T>(event: string): Observable<T> {
    return this.frames$.pipe(
      filter((f) => f.event === event),
      map((f) => f.data as T),
    );
  }
}

const AGENTS_PAYLOAD = [
  { id: 1, name: 'Bassem', email: 'bassem@example.com', role: 'administrator', availability_status: 'online' },
  { id: 41, name: 'Test', email: 'test@example.com', role: 'agent', availability_status: 'online' },
];

/**
 * Availability has to reach the server to mean anything.
 *
 * Chatwoot's round-robin assigns only to agents whose status is exactly `online`, so an
 * availability that lives in the browser alone leaves a "Busy" agent still taking new
 * conversations. That is what this service used to do: `setPresence` updated a signal and
 * stopped there.
 */
describe('AgentsService availability', () => {
  let service: AgentsService;
  let http: HttpTestingController;
  let cable: FakeCable;

  beforeEach(() => {
    cable = new FakeCable();
    TestBed.configureTestingModule({
      providers: [
        AgentsService,
        { provide: CableService, useValue: cable },
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });
    service = TestBed.inject(AgentsService);
    http = TestBed.inject(HttpTestingController);

    // The constructor loads the list; every test below needs it populated.
    http.expectOne(`${environment.api}/agents`).flush(AGENTS_PAYLOAD);
  });

  it('posts the availability to the profile endpoint', async () => {
    const done = service.setMyAvailability(1, 41, 'busy');

    const req = http.expectOne(`${environment.api}/profile/availability`);
    // POST, not PUT: Chatwoot declares `post :availability` on the profile member.
    expect(req.request.method).toBe('POST');
    // Availability belongs to the account MEMBERSHIP, so the account id has to travel with it.
    expect(req.request.body).toEqual({ profile: { account_id: 1, availability: 'busy' } });
    req.flush({});

    await done;
    expect(service.getById(41)?.presence).toBe('busy');
  });

  it('puts the previous availability back when the server refuses', async () => {
    const done = service.setMyAvailability(1, 41, 'busy');
    // Set optimistically, so the menu answers the click without waiting for the round trip.
    expect(service.getById(41)?.presence).toBe('busy');

    http.expectOne(`${environment.api}/profile/availability`).flush(
      { message: 'nope' },
      { status: 422, statusText: 'Unprocessable Entity' },
    );
    await expect(done).rejects.toThrow();

    // A dot reading "Busy" over a membership that still says `online` is worse than no change.
    expect(service.getById(41)?.presence).toBe('online');
  });

  it('treats an agent missing from a presence broadcast as offline', () => {
    // Chatwoot broadcasts only the agents inside the presence window; anyone else is absent
    // rather than listed as offline. Keeping the old value left agents green after they left.
    service.applyPresence({ '1': 'online' });

    expect(service.getById(1)?.presence).toBe('online');
    expect(service.getById(41)?.presence).toBe('offline');
  });

  it('applies a presence.update arriving on the websocket', () => {
    // `applyPresence` existed before this subscription did and nothing ever called it, which is
    // why every dot sat frozen at whatever /agents returned on page load.
    cable.frames$.next({
      event: 'presence.update',
      data: { account_id: 1, users: { '41': 'busy' } },
    });

    expect(service.getById(41)?.presence).toBe('busy');
    expect(service.getById(1)?.presence).toBe('offline');
  });

  it('ignores a broadcast with no users key rather than throwing', () => {
    cable.frames$.next({ event: 'presence.update', data: { account_id: 1 } });

    expect(service.getById(41)?.presence).toBe('offline');
  });
});
