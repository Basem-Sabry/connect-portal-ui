import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, firstValueFrom, map, of, shareReplay, tap } from 'rxjs';
import { environment } from '@env/environment';
import { ApiError } from '../http/api-error';
import { Agent } from '../models/agent.model';

export type SessionView = 'agent' | 'admin' | null;

/** What the gateway's /api/auth endpoints return. Deliberately carries no credentials. */
interface GatewayUser {
  id: number;
  name: string;
  email: string;
  role: string;
  accountId: number;
  isAdministrator: boolean;
  /**
   * Chatwoot's `users.type = 'SuperAdmin'`, as the gateway read it at sign-in.
   *
   * Presentation only: it decides what this app RENDERS. Every super admin endpoint re-checks
   * the server-side session, so tampering with this value in the browser gains nothing.
   */
  isSuperAdmin: boolean;
  accounts: { id: number; name: string; role: string }[];

  /**
   * True while this session is viewing Chatwoot as somebody else.
   *
   * Always paired with `isSuperAdmin: false` — an impersonated session carries the target's
   * authority, not the operator's, so the gateway builds it without the privilege.
   */
  impersonating: boolean;

  /** The operator whose authority started the impersonation, or null when there is none. */
  impersonatedBy: string | null;
}

/**
 * Real authentication against the gateway.
 *
 * The app holds NO credential: sign-in posts to the gateway, which calls Chatwoot, keeps both
 * Chatwoot tokens server-side and returns an opaque session id in an HttpOnly cookie. Nothing
 * here ever sees a Chatwoot token, so an XSS cannot steal one that outlives the session.
 *
 * The shape the rest of the app depends on — `view`, `currentUser`, `isSignedIn` — is unchanged
 * from the mock version, so guards and components did not need rewriting. `view` is now derived
 * from the real Chatwoot role rather than chosen on a login screen.
 *
 * One consequence to design around: after a reload there is no synchronous way to know whether
 * a session exists, because the cookie cannot be read by script. {@link restore} asks the
 * gateway once and the guards await it.
 */
@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly http = inject(HttpClient);

  private readonly _user = signal<GatewayUser | null>(null);
  private readonly _signingIn = signal(false);
  private readonly _error = signal<string | null>(null);
  /** False until the first /me has settled, so guards know whether they may decide yet. */
  private readonly _restored = signal(false);

  /** Cached so concurrent guards trigger exactly one /me request. */
  private restoreRequest: Observable<GatewayUser | null> | null = null;

  /**
   * Inboxes this user may work in. Chatwoot scopes GET /inboxes by membership, so the inboxes
   * returned there ARE this user's scope; InboxesService pushes them here after loading.
   * Kept as a signal rather than fetched here to avoid a dependency cycle through HttpClient.
   */
  private readonly _visibleInboxIds = signal<number[]>([]);

  readonly signingIn = this._signingIn.asReadonly();
  readonly error = this._error.asReadonly();
  readonly restored = this._restored.asReadonly();

  /**
   * Which UI to show. Derived from the Chatwoot role rather than picked by the user:
   * an administrator gets the admin view, everyone else the agent view.
   */
  readonly view = computed<SessionView>(() => {
    const user = this._user();
    if (!user) return null;
    return user.isAdministrator ? 'admin' : 'agent';
  });

  readonly isSignedIn = computed(() => this._user() !== null);

  /**
   * Adapts the gateway's user onto the Agent shape the existing components already render.
   *
   * Several fields have no equivalent in Chatwoot and are filled honestly rather than invented:
   * `inboxIds` is empty here because inbox membership is loaded separately by InboxesService —
   * this computed must stay synchronous.
   */
  readonly currentUser = computed<Agent | null>(() => {
    const user = this._user();
    if (!user) return null;
    return {
      id: user.id,
      chatwootUserId: user.id,
      name: user.name,
      email: user.email,
      role: user.isAdministrator ? 'inbox-admin' : 'inbox-agent',
      inboxIds: this._visibleInboxIds(),
      status: 'active',
      // No `presence` here, deliberately. The session knows who you are, not whether you are
      // available: that lives in Chatwoot and reaches the app through AgentsService. This used
      // to say `'online'`, which meant choosing "Busy" could never change your own dot.
      avatarColor: avatarColorFor(user.id),
      initials: initialsFor(user.name),
      createdAt: new Date().toISOString(),
    };
  });

  /** Called by InboxesService once it knows which inboxes this user can see. */
  setVisibleInboxIds(ids: number[]): void {
    this._visibleInboxIds.set(ids);
  }

  /** True once we know the answer, whichever way it went. */
  readonly accountId = computed(() => this._user()?.accountId ?? null);


  /** Accounts this user belongs to, for the switcher. Empty until /me or /login has settled. */
  readonly accounts = computed(() => this._user()?.accounts ?? []);

  /**
   * Whether to offer the super admin surface at all.
   *
   * Unlike `view`, this does NOT change when the user switches account: Chatwoot stores it on
   * the user row rather than on a membership, so it is a property of the person.
   */
  readonly isSuperAdmin = computed(() => this._user()?.isSuperAdmin ?? false);

  /**
   * Whether this session is viewing Chatwoot as another user.
   *
   * Drives the banner. The app must surface this somewhere permanent: an impersonated session is
   * otherwise indistinguishable from the operator's own, which is how someone acts as another
   * person without realising it.
   */
  readonly impersonating = computed(() => this._user()?.impersonating ?? false);

  /** The operator's own address, shown in the banner so it is clear whose access is in use. */
  readonly impersonatedBy = computed(() => this._user()?.impersonatedBy ?? null);

  /** The impersonated (or signed-in) user's own name and address, for the banner. */
  readonly name = computed(() => this._user()?.name ?? '');
  readonly email = computed(() => this._user()?.email ?? '');

  /**
   * Moves the session to another account this user belongs to.
   *
   * Membership is checked by the GATEWAY, not here: the list below only decides what to offer,
   * and a request for an account the user does not belong to is refused with a 403. The reply
   * carries the role for the NEW account, which can differ from the old one — a user may be an
   * administrator in one and an agent in another.
   *
   * Callers must reload the app afterwards rather than carry on. Account-scoped data is cached
   * across a dozen-odd services (conversations, inboxes, contacts, labels, teams, canned
   * responses, automations, custom attributes, reports…) and the websocket sends the account id
   * in its subscribe frame when it opens. Invalidating each by hand would work right up until
   * someone adds a service and forgets — and that failure shows one tenant's data under
   * another's name, so the blunt route is the safe one here.
   */
  async switchAccount(accountId: number): Promise<boolean> {
    if (accountId === this._user()?.accountId) return true;
    this._error.set(null);

    try {
      const user = await firstValueFrom(
        this.http.post<GatewayUser>(`${environment.auth}/switch-account`, { accountId }),
      );
      this._user.set(user);
      return true;
    } catch (err) {
      this._error.set(`Could not switch account: ${ApiError.from(err).detail}`);
      return false;
    }
  }
  async signIn(email: string, password: string): Promise<boolean> {
    if (this._signingIn()) return false;
    this._signingIn.set(true);
    this._error.set(null);

    try {
      const user = await firstValueFrom(
        this.http.post<GatewayUser>(`${environment.auth}/login`, { email, password }),
      );
      this._user.set(user);
      this._restored.set(true);
      this.restoreRequest = null;
      return true;
    } catch (err) {
      const apiError = ApiError.from(err);
      // Chatwoot answers a wrong password and an UNCONFIRMED account with the same 401 and the
      // same text, so its message is passed through rather than replaced with a guess.
      this._error.set(apiError.isUnauthorized ? apiError.detail : `Could not sign in: ${apiError.detail}`);
      return false;
    } finally {
      this._signingIn.set(false);
    }
  }

  /**
   * Asks the gateway who we are. Returns null when there is no valid session rather than
   * erroring, because "not signed in" is an ordinary outcome here, not a failure.
   */
  restore(): Observable<GatewayUser | null> {
    if (this._restored()) return of(this._user());
    if (this.restoreRequest) return this.restoreRequest;

    this.restoreRequest = this.http.get<GatewayUser>(`${environment.auth}/me`).pipe(
      catchError(() => of(null)),
      tap((user) => {
        this._user.set(user);
        this._restored.set(true);
      }),
      shareReplay({ bufferSize: 1, refCount: false }),
    );

    return this.restoreRequest;
  }

  async signOut(): Promise<void> {
    try {
      await firstValueFrom(this.http.post<void>(`${environment.auth}/logout`, {}));
    } catch {
      // Ending the local session matters more than the response; a network failure still
      // signs the user out of this tab.
    }
    this.clearLocalState();

    // A document load, not a router navigation, and that distinction is the whole point.
    // Every cached service in this app is a root singleton holding the signed-out user's
    // data -- inboxes, contacts, conversations, labels, teams, templates, agents -- and
    // none of them is cleared from here. Most guard their fetch behind a 'loaded' flag, so
    // after a router navigation the next person to sign in on this tab never refetches and
    // simply inherits what the last one loaded. That is how an agent assigned to a single
    // inbox came to be shown all seven the administrator before them had.
    //
    // Resetting each service by hand would work until somebody adds the twentieth and
    // forgets. Reloading the document cannot be forgotten. Impersonation already leaves the
    // same way, for the same reason.
    window.location.assign('/login');
  }

  /** Clears in-memory state without calling the gateway, e.g. after a 401 from any endpoint. */
  clearLocalState(): void {
    this._user.set(null);
    this._visibleInboxIds.set([]);
    this._restored.set(true);
    this.restoreRequest = null;
  }
}

/** Stable per-user colour, so the same agent always renders the same avatar tint. */
function avatarColorFor(id: number): string {
  const palette = ['#2563eb', '#7c3aed', '#059669', '#d97706', '#dc2626', '#0891b2'];
  return palette[id % palette.length];
}

function initialsFor(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join('') || '?'
  );
}
