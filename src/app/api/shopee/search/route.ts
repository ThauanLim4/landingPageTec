/**
 * API Route server-side: busca de produtos na Shopee Affiliate Open API.
 *
 * Endpoint: GET /api/shopee/search?keyword=...&page=...&limit=...
 *
 * Este roda exclusivamente no servidor. Credenciais da Shopee nunca vazam
 * para o navegador. O frontend consome apenas esta rota.
 */

import { NextRequest, NextResponse } from "next/server";
import { searchShopeeProducts } from "@/lib/shopee/client";
import { normalizeShopeeProducts } from "@/lib/shopee/normalizer";
import { shopeeEnvPresence } from "@/lib/shopee/env";
import type { ShopeeApiError } from "@/lib/shopee/client";

export const dynamic = "force-dynamic";

function jsonResponse(body: Record<string, unknown>, status: number): NextResponse {
  return NextResponse.json(body, {
    status,
    headers: {
      "Cache-Control": "public, max-age=60, stale-while-revalidate=120",
    },
  });
}

/**
 * Valida e normaliza parâmetros de consulta recebidos do cliente.
 * Apenas valores esperados são repassados para a Shopee (evita proxy irrestrito).
 */
function sanitizeSearchParams(searchParams: URLSearchParams) {
  const keyword = searchParams.get("keyword")?.trim() || undefined;
  const page = searchParams.get("page");
  const limit = searchParams.get("limit");
  const sortType = searchParams.get("sortType");

  const params: Record<string, unknown> = {};
  if (keyword) params.keyword = keyword;
  if (page) params.page = Math.min(Math.max(Number(page), 1), 100) || 1;
  if (limit) params.limit = Math.min(Math.max(Number(limit), 1), 50) || 20;
  if (sortType) {
    const st = Number(sortType);
    if ([1, 2, 3, 4, 5].includes(st)) params.sortType = st;
  }

  return params;
}

export async function GET(request: NextRequest) {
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

  const { searchParams } = new URL(request.url);
  const params = sanitizeSearchParams(searchParams);

  try {
    const response = await searchShopeeProducts({ params });

    const nodes = response.productOfferV2?.nodes ?? [];
    const products = normalizeShopeeProducts(nodes);

    return jsonResponse(
      {
        ok: true,
        marketplace: "shopee",
        count: products.length,
        pageInfo: response.productOfferV2?.pageInfo ?? null,
        products,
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
        message: "Erro inesperado ao consultar produtos da Shopee.",
        retryable: true,
      },
      500,
    );
  }
}
