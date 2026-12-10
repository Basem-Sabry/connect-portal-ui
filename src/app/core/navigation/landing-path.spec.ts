import { landingPathFor } from './landing-path';

describe('landingPathFor', () => {
  it('sends an administrator to settings', () => {
    expect(landingPathFor('admin')).toBe('/settings');
  });

  it('sends an agent to the inbox', () => {
    expect(landingPathFor('agent')).toBe('/inbox');
  });

  it('sends a user with no established view to the inbox rather than settings', () => {
    // `adminGuard` would bounce them out of /settings; the inbox is safe for any member.
    expect(landingPathFor(null)).toBe('/inbox');
  });

  /**
   * Regression guard. The account switcher originally navigated to '/', which the route table
   * maps to `redirectTo: 'login'` with no session check — so every account switch dumped the
   * user on the login screen despite a perfectly valid session.
   */
  it('never returns the root path, which redirects to login', () => {
    for (const view of ['admin', 'agent', null] as const) {
      expect(landingPathFor(view)).not.toBe('/');
    }
  });
});
