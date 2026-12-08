/**
 * AliExpress OAuth helpers.
 *
 * IMPORTANT:
 * - Do NOT expose secrets/tokens to the client.
 * - Do NOT log authorization codes or tokens.
 * - Token exchange is intentionally NOT implemented yet. Before implementing it,
 *   confirm the current official AliExpress Open Platform OAuth docs:
 *   https://open.aliexpress.com/ (OAuth / Authorization Management)
 *   and the authorization/token endpoints + required params.
 */

export const ALIEXPRESS_OAUTH_STATE_COOKIE = "aliexpress_oauth_state";

export type AliExpressOAuthEnv = {
  appKey?: string;
  appSecret?: string;
  redirectUri?: string;
  accessToken?: string;
  refreshToken?: string;
};

export function readAliExpressOAuthEnv(): AliExpressOAuthEnv {
  return {
    appKey: process.env.ALIEXPRESS_APP_KEY,
    appSecret: process.env.ALIEXPRESS_APP_SECRET,
    redirectUri: process.env.ALIEXPRESS_REDIRECT_URI,
    accessToken: process.env.ALIEXPRESS_ACCESS_TOKEN,
    refreshToken: process.env.ALIEXPRESS_REFRESH_TOKEN,
  };
}

/** Constant-time string comparison to avoid leaking state via timing. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export function isValidOAuthStateValue(value: string): boolean {
  // Opaque, URL-safe state value (generated server-side in a future auth-start route).
  return /^[A-Za-z0-9._~-]{16,128}$/.test(value);
}

export type StateValidationResult =
  | { ok: true }
  | { ok: false; reason: "missing_state" | "missing_state_cookie" | "state_mismatch" | "invalid_state_format" };

/**
 * Validates OAuth `state` using a double-submit cookie pattern.
 *
 * Rules:
 * - If a state cookie exists, the callback MUST include a matching `state`.
 * - If a `state` param exists, the callback MUST have a matching state cookie.
 * - If neither exists, validation passes here but the caller should treat the
 *   callback as incomplete for a CSRF-protected flow (see route handling).
 */
export function validateOAuthState(params: {
  stateParam: string | null;
  stateCookie: string | undefined;
}): StateValidationResult {
  const { stateParam, stateCookie } = params;

  if (!stateParam && !stateCookie) return { ok: true };
  if (stateCookie && !stateParam) return { ok: false, reason: "missing_state" };
  if (stateParam && !stateCookie) return { ok: false, reason: "missing_state_cookie" };

  // Both present.
  if (!isValidOAuthStateValue(stateParam!) || !isValidOAuthStateValue(stateCookie!)) {
    return { ok: false, reason: "invalid_state_format" };
  }
  if (!safeEqual(stateParam!, stateCookie!)) {
    return { ok: false, reason: "state_mismatch" };
  }
  return { ok: true };
}

export function sanitizeOAuthErrorCode(value: string | null): string | null {
  if (!value) return null;
  // Keep only a short, safe error code for display/log-free diagnostics.
  const trimmed = value.trim().slice(0, 64);
  return /^[A-Za-z0-9._-]+$/.test(trimmed) ? trimmed : "invalid_error";
}
