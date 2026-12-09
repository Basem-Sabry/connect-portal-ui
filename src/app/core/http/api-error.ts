import { HttpErrorResponse } from '@angular/common/http';

/**
 * Normalises every backend failure into one shape so callers branch on `status` rather than
 * string-matching messages.
 *
 * Chatwoot answers with three different error bodies, and the gateway passes them through
 * unchanged:
 *  - `{ "message": "..." }`   most Api::V1 controllers
 *  - `{ "error": "..." }`     auth failures and some channel endpoints
 *  - `{ "errors": [...] }`    ActiveRecord validation failures, and sign-in
 *
 * There is no machine-readable error code anywhere in the API, so `code` is synthesised from
 * the HTTP status and must never be parsed for meaning.
 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: string,
  ) {
    super(`${status} ${code}: ${detail}`);
    this.name = 'ApiError';
  }

  /** The session is missing, expired or revoked — the caller should sign out. */
  get isUnauthorized(): boolean {
    return this.status === 401;
  }

  /** Authorised but not permitted: a Pundit denial, or a feature flag off for the account. */
  get isForbidden(): boolean {
    return this.status === 403;
  }

  static from(err: unknown): ApiError {
    if (err instanceof ApiError) return err;
    if (!(err instanceof HttpErrorResponse)) {
      return new ApiError(0, 'UNKNOWN', err instanceof Error ? err.message : String(err));
    }

    const body = (typeof err.error === 'object' && err.error !== null ? err.error : {}) as Record<string, unknown>;
    const { message, error, errors } = body;

    const detail =
      typeof message === 'string'
        ? message
        : typeof error === 'string'
          ? error
          : Array.isArray(errors) && errors.length > 0
            ? errors.map(String).join(', ')
            : // status 0 means the request never reached the gateway: it is down, the origin in
              // environment.ts is wrong, or a CORS preflight was rejected.
              err.status === 0
              ? 'Cannot reach the gateway.'
              : err.message;

    return new ApiError(err.status, err.status === 0 ? 'NETWORK_ERROR' : `HTTP_${err.status}`, detail);
  }
}
