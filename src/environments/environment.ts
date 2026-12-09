/**
 * Production defaults. Change this one constant per environment — the gateway holds the
 * Chatwoot URL and credentials, so nothing about Chatwoot appears in a browser bundle.
 */
const GATEWAY_ORIGIN = 'http://localhost:8081';

export const environment = {
  production: true,
  gatewayOrigin: GATEWAY_ORIGIN,
  api: `${GATEWAY_ORIGIN}/api`,
  auth: `${GATEWAY_ORIGIN}/api/auth`,
  cable: `${GATEWAY_ORIGIN.replace(/^http/, 'ws')}/cable`,
};
