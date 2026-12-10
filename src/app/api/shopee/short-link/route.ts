/**
 * API Route server-side: geração de link curto de afiliado da Shopee.
 *
 * Endpoint: POST /api/shopee/short-link
 * Body: { originUrl: string, subIds?: string[] }
 *
 * Este roda exclusivamente no servidor. Credenciais da Shopee nunca vazam
 * para o navegador. Valida a URL recebida antes de gerar o link.
 */

import { NextRequest, NextResponse } from "next/server";
import { generateShopeeShortLink } from "@/lib/shopee/client";
import { shopeeEnvPresence } from "@/lib/shopee/env";
import type { ShopeeApiError } from "@/lib/shopee/client";

export const dynamic = "force-dynamic";

function jsonResponse(body: Record<string, unknown>, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

/**
 * Valida que a URL é um link da Shopee antes de gerar link afiliado.
 * Evita que o endpoint seja usado como proxy irrestrito para qualquer URL.
 */
function isValidShopeeUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    return (
      host === "shopee.com.br" ||
      host === "www.shopee.com.br" ||
      host.endsWith(".shopee.com.br") ||
      host === "shope.ee" ||
      host === "www.shope.ee"
    );
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  // Verificação de presença de credenciais (sem expor valores).
  const envPresence = shopeeEnvPresence();
  if (!envPresence.SHOPEE_PARTNER_ID || !envPresence.SHOPEE_PARTNER_KEY) {
    return jsonResponse(
      {
        ok: false,
        error: "shopee_credentials_missing",
        message: "Credenciais da Shopee não configuradas no servidor.",
        next: "Configure SHOPEE_PARTNER_ID e SHOPEE_PARTNER_KEY no ambiente da Vercel.",
      },
      500,
    );
  }

  let body: { originUrl?: unknown; subIds?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { ok: false, error: "invalid_json", message: "Corpo da requisição inválido." },
      400,
    );
  }

  const originUrl = typeof body.originUrl === "string" ? body.originUrl.trim() : undefined;
  const subIds = Array.isArray(body.subIds)
    ? body.subIds.filter((s) => typeof s === "string").slice(0, 5)
    : undefined;

  if (!originUrl) {
    return jsonResponse(
      { ok: false, error: "missing_origin_url", message: "Parâmetro 'originUrl' é obrigatório." },
      400,
    );
  }

  if (!isValidShopeeUrl(originUrl)) {
    return jsonResponse(
      {
        ok: false,
        error: "invalid_origin_url",
        message: "A URL deve ser um link válido da Shopee (shopee.com.br ou shope.ee).",
      },
      400,
    );
  }

  try {
    const response = await generateShopeeShortLink({
      params: { originUrl, subIds },
    });

    const shortLink = response.generateShortLink?.shortLink;

    if (!shortLink) {
      return jsonResponse(
        {
          ok: false,
          error: "no_short_link",
          message: "A Shopee não retornou um short link.",
          retryable: true,
        },
        502,
      );
    }

    return jsonResponse(
      {
        ok: true,
        originUrl,
        shortLink,
        subIds: subIds ?? [],
      },
      200,
    );
  } catch (error) {
    if (error instanceof Error && error.name === "ShopeeApiError") {
      const shopeeError = error as ShopeeApiError;

      if (shopeeError.isRateLimit) {
        return jsonResponse(
          {
            ok: false,
            error: "shopee_rate_limit",
            message: "Limite de requisições da Shopee atingido. Tente novamente em alguns instantes.",
            retryable: true,
          },
          429,
        );
      }

      if (shopeeError.isAuthError) {
        return jsonResponse(
          {
            ok: false,
            error: "shopee_auth_error",
            message: "Erro de autenticação com a Shopee. Verifique as credenciais configuradas.",
            retryable: false,
          },
          401,
        );
      }

      return jsonResponse(
        {
          ok: false,
          error: "shopee_api_error",
          message: shopeeError.message,
          retryable: true,
        },
        shopeeError.status ?? 500,
      );
    }

    return jsonResponse(
      {
        ok: false,
        error: "unexpected_error",
        message: "Erro inesperado ao gerar link de afiliado da Shopee.",
        retryable: true,
      },
      500,
    );
  }
}
