import { HttpRequest } from '@angular/common/http';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, TestRequest, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { AgentFormModal } from './agent-form-modal';

const AGENTS = `${environment.api}/agents`;
const PROVISION = `${environment.api}/agents/provision`;

/**
 * Adding an agent, with and without email verification.
 *
 * What matters is that the two paths are never confused: which endpoint is called, whether a
 * password is required and where it may travel, and whether the confirmation screen tells the
 * admin the truth about what actually reached the agent.
 */
describe('AgentFormModal', () => {
  let fixture: ComponentFixture<AgentFormModal>;
  let http: HttpTestingController;

  /** Every request the component made, in order, for assertions after the fact. */
  let captured: HttpRequest<unknown>[];

  /** How the provision endpoint answers. Overridden by the tests about refusals. */
  let answerProvision: (request: TestRequest) => void;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(AgentFormModal);
    http = TestBed.inject(HttpTestingController);
    captured = [];
    answerProvision = (request) =>
      request.flush({
        id: 77, name: 'Sara Ahmed', email: 'sara@example.com', role: 'agent',
        confirmed: true, invitationSent: false, matchedExistingUser: false,
      });

    fixture.detectChanges();
    // The services load the agent and inbox lists on construction; not what is under test.
    http.match(() => true).forEach((r) => r.flush([]));
  });

  /** Answers one request the way the real backends would. */
  const answer = (request: TestRequest): void => {
    captured.push(request.request);
    const url = request.request.url;
    if (url === PROVISION) return answerProvision(request);
    if (url.includes('inbox_members')) return request.flush({});
    if (request.request.method === 'POST' && url === AGENTS) {
      return request.flush({
        id: 5, name: 'Sara Ahmed', email: 'sara@example.com', role: 'agent', confirmed: false,
      });
    }
    return request.flush([]);
  };

  /**
   * Runs a submission to completion.
   *
   * Each await in the service chain costs one microtask, and the follow-up calls - the list
   * refresh and the inbox memberships - do not exist until the create resolves. So this yields
   * repeatedly, answering whatever has appeared, until the work settles. Yielding a fixed few
   * times instead is what makes these tests hang: the request to answer has not been made yet.
   */
  const settle = async (work: Promise<unknown>): Promise<void> => {
    let finished = false;
    const tracked = work.finally(() => {
      finished = true;
    });
    for (let round = 0; round < 40 && !finished; round++) {
      await Promise.resolve();
      http.match(() => true).forEach(answer);
    }
    await tracked;
    fixture.detectChanges();
  };

  const component = () =>
    fixture.componentInstance as unknown as {
      name: { set(v: string): void };
      email: { set(v: string): void };
      password: { set(v: string): void };
      inboxIds: { set(v: number[]): void };
      requireEmailVerification: () => boolean;
      setRequireEmailVerification(v: boolean): void;
      canSubmit: () => boolean;
      submit(): Promise<void>;
      error: () => string | null;
      notice: () => string | null;
      done: () => boolean;
    };

  const fillBasics = () => {
    const c = component();
    c.name.set('Sara Ahmed');
    c.email.set('sara@example.com');
    c.inboxIds.set([1]);
  };

  const withPassword = (password: string) => {
    fillBasics();
    component().setRequireEmailVerification(false);
    component().password.set(password);
  };

  const sentTo = (url: string) => captured.filter((r) => r.url === url);
  const text = () => fixture.nativeElement.textContent as string;

  // ------------------------------------------------------------------ the choice

  /**
   * Chatwoot's own default is the opposite, and so was this one. An operator here provisions
   * staff directly, and the invite depends on outbound mail and a live FRONTEND_URL; a link to
   * a dead host fails after the admin has moved on. The verification path is one click away.
   */
  it('defaults to setting a password, so creating an agent sends no email', () => {
    expect(component().requireEmailVerification()).toBe(false);
  });

  it('does not require a password when email verification is on', () => {
    component().setRequireEmailVerification(true);
    fillBasics();
    expect(component().canSubmit()).toBe(true);
  });

  /** The agent has no other way in, so an empty password cannot be allowed through. */
  it('requires a password when email verification is off', () => {
    fillBasics();
    component().setRequireEmailVerification(false);
    expect(component().canSubmit()).toBe(false);

    component().password.set('S3cret-pass');
    expect(component().canSubmit()).toBe(true);
  });

  it('rejects a password shorter than Chatwoot own minimum', () => {
    withPassword('Ab1!');
    expect(component().canSubmit()).toBe(false);
  });

  /**
   * Chatwoot refuses on complexity, not only length, and used to do it with a 500 after the
   * form had already accepted the password. Each of these is long enough and still refused.
   */
  it('rejects a long password missing any of Chatwoot complexity rules', () => {
    withPassword('123456789');        // the one that produced the 500
    expect(component().canSubmit()).toBe(false);

    component().password.set('alllowercase!');  // no upper case
    expect(component().canSubmit()).toBe(false);

    component().password.set('ALLUPPERCASE!');  // no lower case
    expect(component().canSubmit()).toBe(false);

    component().password.set('NoSymbols123');   // no special character
    expect(component().canSubmit()).toBe(false);

    component().password.set('S3cret-pass');    // satisfies all four
    expect(component().canSubmit()).toBe(true);
  });

  // ------------------------------------------------------------------ the two paths

  it('uses the ordinary agents endpoint when verification is on', async () => {
    component().setRequireEmailVerification(true);
    fillBasics();
    await settle(component().submit());

    const creates = sentTo(AGENTS).filter((r) => r.method === 'POST');
    expect(creates).toHaveLength(1);
    expect(sentTo(PROVISION)).toHaveLength(0);
    // No password may travel on this path at all.
    expect((creates[0].body as Record<string, unknown>)['password']).toBeUndefined();
    expect(component().done()).toBe(true);
  });

  it('uses the provision endpoint with the password when verification is off', async () => {
    withPassword('S3cret-pass');
    await settle(component().submit());

    const creates = sentTo(PROVISION);
    expect(creates).toHaveLength(1);
    const body = creates[0].body as Record<string, unknown>;
    expect(body['password']).toBe('S3cret-pass');
    // The UI role has to be translated to one Chatwoot understands.
    expect(body['role']).toBe('agent');
    // And the invitation endpoint must not also be called.
    expect(sentTo(AGENTS).filter((r) => r.method === 'POST')).toHaveLength(0);
  });

  it('does not claim an email was sent when none was', async () => {
    withPassword('S3cret-pass');
    await settle(component().submit());

    expect(text()).toContain('No email was sent');
    expect(text()).not.toContain('An invite email was sent');
  });

  it('still says an email was sent on the invitation path', async () => {
    component().setRequireEmailVerification(true);
    fillBasics();
    await settle(component().submit());

    expect(text()).toContain('An invite email was sent');
  });

  /** Switching back must not leave a password behind to be sent where it has no use. */
  it('discards a typed password when verification is switched back on', async () => {
    withPassword('S3cret-pass');
    component().setRequireEmailVerification(true);
    await settle(component().submit());

    const creates = sentTo(AGENTS).filter((r) => r.method === 'POST');
    expect(creates).toHaveLength(1);
    expect((creates[0].body as Record<string, unknown>)['password']).toBeUndefined();
    expect(sentTo(PROVISION)).toHaveLength(0);
  });

  // ------------------------------------------------------------------ the awkward answers

  /** The gateway says the password was ignored, so the admin has to be told. */
  it('surfaces the notice when the email already had an account', async () => {
    answerProvision = (request) =>
      request.flush({
        id: 9, name: 'Sara Ahmed', email: 'sara@example.com', role: 'agent',
        confirmed: true, invitationSent: false, matchedExistingUser: true,
        notice: 'This email already had an account on this instance. The password you entered was NOT applied.',
      });

    withPassword('S3cret-pass');
    await settle(component().submit());

    expect(component().notice()).toContain('NOT applied');
    expect(text()).toContain('NOT applied');
  });

  /** A refusal used to leave the modal spinning with nothing said. */
  it('shows the gateway refusal instead of spinning forever', async () => {
    answerProvision = (request) =>
      request.flush(
        { message: 'Account limit exceeded. Please purchase more licenses' },
        { status: 402, statusText: 'Payment Required' },
      );

    withPassword('S3cret-pass');
    await settle(component().submit());

    expect(component().error()).toContain('Account limit exceeded');
    expect(text()).toContain('Account limit exceeded');
    // And the success screen must not be shown as well.
    expect(component().done()).toBe(false);
  });
});
