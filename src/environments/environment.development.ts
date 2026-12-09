/**
 * Development. The app talks ONLY to the gateway; Chatwoot is never contacted from the browser.
 *
 * Authentication is an HttpOnly session cookie the gateway sets, so there is no token here and
 * none in browser storage. Every request needs `withCredentials` for the cookie to travel —
 * `authInterceptor` applies that centrally.
 */
const GATEWAY_ORIGIN = 'http://localhost:8081';

export const environment = {
  production: false,
  gatewayOrigin: GATEWAY_ORIGIN,
  /** Proxied Chatwoot API. The gateway injects the account scope, so no account id appears here. */
  api: `${GATEWAY_ORIGIN}/api`,
  /** The gateway's own auth endpoints: /login, /logout, /me. */
  auth: `${GATEWAY_ORIGIN}/api/auth`,
  /** The gateway's cable relay; it injects the Chatwoot pubsub token server-side. */
  cable: `${GATEWAY_ORIGIN.replace(/^http/, 'ws')}/cable`,
};
