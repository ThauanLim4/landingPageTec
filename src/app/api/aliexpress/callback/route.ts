import { NextRequest, NextResponse } from "next/server";
import {
  ALIEXPRESS_OAUTH_STATE_COOKIE,
  isValidOAuthStateValue,
  readAliExpressOAuthEnv,
  sanitizeOAuthErrorCode,
  validateOAuthState,
} from "@/lib/aliexpress/oauth";

export const dynamic = "force-dynamic";

type CallbackStatus =
  | "ready_for_token_exchange"
  | "missing_code"
  | "invalid_request"
  | "state_validation_failed"
  | "oauth_error";

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  options?: { clearStateCookie?: boolean },
): NextResponse {
  const res = NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store, no-cache, must-revalidate",
      Pragma: "no-cache",
    },
  });

  if (options?.clearStateCookie) {
    res.cookies.set({
      name: ALIEXPRESS_OAUTH_STATE_COOKIE,
      value: "",
      path: "/",
      maxAge: 0,
      httpOnly: true,
      sameSite: "lax",
      secure: true,
    });
  }

  return res;
}

/**
 * AliExpress OAuth callback (server-side authorization code flow).
 *
 * Expected (per official OAuth docs, to be confirmed before token exchange):
 * - `code`: authorization code to exchange for tokens (server-side only)
 * - `state`: opaque anti-CSRF value (optional in AliExpress docs, validated when used)
 *
 * This route DOES NOT exchange the code for tokens. Token exchange requires
 * confirming the current official endpoint/params on https://open.aliexpress.com/
 * and must be implemented server-side only.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);

  const code = searchParams.get("code");
  const stateParam = searchParams.get("state");
  const error = sanitizeOAuthErrorCode(searchParams.get("error"));
  const errorDescription = searchParams.get("error_description")
    ? "See AliExpress OAuth documentation / app console for details."
    : undefined;

  const stateCookie = request.cookies.get(ALIEXPRESS_OAUTH_STATE_COOKIE)?.value;
  const stateValidation = validateOAuthState({ stateParam, stateCookie });

  // If the provider returned an explicit OAuth error, surface it safely (no secrets).
  if (error) {
    const body: Record<string, unknown> = {
      ok: false,
      status: "oauth_error" satisfies CallbackStatus,
      message: "AliExpress OAuth returned an error.",
      error,
      ...(errorDescription ? { error_description: errorDescription } : {}),
      next:
        "Check the AliExpress Open Platform app configuration and the official OAuth documentation before retrying.",
    };
    return jsonResponse(body, 400, { clearStateCookie: Boolean(stateCookie) });
  }

  if (!stateValidation.ok) {
    const messages: Record<typeof stateValidation.reason, string> = {
      missing_state:
        "State cookie was present but the callback did not include a `state` parameter.",
      missing_state_cookie:
        "A `state` parameter was provided but no matching state cookie was found. Start the OAuth flow from this application to establish CSRF protection.",
      state_mismatch: "The `state` parameter does not match the expected value.",
      invalid_state_format: "The `state` value has an invalid format.",
    };

    return jsonResponse(
      {
        ok: false,
        status: "state_validation_failed" satisfies CallbackStatus,
        message: messages[stateValidation.reason],
        next:
          "Restart the OAuth authorization flow from this application. Ensure the flow generates and stores a cryptographic `state` before redirecting to AliExpress.",
      },
      400,
      { clearStateCookie: Boolean(stateCookie) },
    );
  }

  // Reject obviously malformed codes without reflecting them back.
  // (AliExpress code format is not guaranteed by this project; we only do basic size/charset guarding.)
  if (code !== null) {
    const trimmed = code.trim();
    if (trimmed.length < 1 || trimmed.length > 512 || !/^[A-Za-z0-9._=-]+$/.test(trimmed)) {
      return jsonResponse(
        {
          ok: false,
          status: "invalid_request" satisfies CallbackStatus,
          message: "The `code` parameter is present but has an invalid format.",
        },
        400,
        { clearStateCookie: Boolean(stateCookie) },
      );
    }
  }

  if (!code) {
    return jsonResponse(
      {
        ok: false,
        status: "missing_code" satisfies CallbackStatus,
        message:
          "Missing `code` query parameter. This endpoint expects the AliExpress OAuth authorization redirect.",
        expected_callback_url:
          process.env.ALIEXPRESS_REDIRECT_URI || "https://bytestorepromos.vercel.app/api/aliexpress/callback",
        next:
          "Start the OAuth flow from the AliExpress authorization URL (per official docs) and ensure the app redirect URI matches this callback exactly.",
      },
      400,
      { clearStateCookie: Boolean(stateCookie) },
    );
  }

  // State was valid (matched) or absent on both sides. If absent, we warn in the payload
  // because the official flow supports/benefits from CSRF protection via `state`.
  const stateWasUsed = Boolean(stateParam && stateCookie);
  if (stateParam && !isValidOAuthStateValue(stateParam)) {
    // Should be unreachable due to validateOAuthState, kept as defensive guard.
    return jsonResponse(
      {
        ok: false,
        status: "state_validation_failed" satisfies CallbackStatus,
        message: "The `state` value has an invalid format.",
      },
      400,
      { clearStateCookie: Boolean(stateCookie) },
    );
  }

  const env = readAliExpressOAuthEnv();
  const envPresence = {
    ALIEXPRESS_APP_KEY: Boolean(env.appKey),
    ALIEXPRESS_APP_SECRET: Boolean(env.appSecret),
    ALIEXPRESS_REDIRECT_URI: Boolean(env.redirectUri),
  };

  return jsonResponse(
    {
      ok: true,
      status: "ready_for_token_exchange" satisfies CallbackStatus,
      message:
        "Authorization code received. Token exchange is NOT performed by this route yet.",
      received: {
        code: true,
        state: stateWasUsed ? "validated" : "not_provided",
      },
      security: {
        code_exposed_to_client: false,
        token_exchange_implemented: false,
        csrf_state_validated: stateWasUsed,
      },
      env_presence: envPresence,
      next: [
        "Confirm the current official AliExpress OAuth token-exchange endpoint and required parameters at https://open.aliexpress.com/.",
        "Implement a server-side-only token exchange using ALIEXPRESS_APP_KEY/SECRET and the received code.",
        "Persist access/refresh tokens securely (server-side storage), never in NEXT_PUBLIC_ vars or client code.",
        "Add an auth-start route that generates a cryptographic `state`, stores it in an HttpOnly cookie, and redirects to the official AliExpress authorization URL.",
      ],
    },
    200,
    { clearStateCookie: Boolean(stateCookie) },
  );
}
