import { SessionView } from '../services/session.service';

/**
 * Where a signed-in user belongs when no particular screen was asked for.
 *
 * Used after signing in and after switching account — two places that must agree, because both
 * land a user whose role has just been (re)established. Keeping the rule here rather than
 * repeating the ternary means a change cannot be applied to one and forgotten in the other.
 *
 * Deliberately never `/`: that path is a static `redirectTo: 'login'` in the route table, with no
 * session check, so sending a signed-in user there drops them on the login screen.
 *
 * An agent must not be sent to `/settings` either — `adminGuard` bounces them straight back out,
 * which looks like the navigation silently failing.
 */
export function landingPathFor(view: SessionView): string {
  return view === 'admin' ? '/settings' : '/inbox';
}
