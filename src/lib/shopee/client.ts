/**
 * Cliente central da Shopee Affiliate Open API.
 *
 * Responsabilidades:
 * - Ler credenciais do ambiente (somente servidor).
 * - Gerar timestamp em segundos (Unix).
 * - Serializar o payload GraphQL.
 * - Calcular assinatura SHA-256: SHA256(AppId + Timestamp + Payload + Secret).
 * - Enviar requisições GraphQL para o endpoint oficial.
 * - Interpretar respostas (data / errors).
 * - Tratar erros HTTP e GraphQL (incluindo rate limit 10030).
 * - Aplicar timeout.
 * - Impedir exposição de credenciais (nunca logar Secret, nunca retornar ao cliente).
 *
 * Endpoint oficial (Brasil):
 *   https://open-api.affiliate.shopee.com.br/graphql
 *
 * Autenticação (documentada):
 *   Authorization: SHA256 Credential={AppId}, Timestamp={Timestamp}, Signature={Signature}
 *   Signature = SHA256(AppId + Timestamp + Payload + Secret)
 *
 * IMPORTANTE:
 * - Todo o cálculo de assinatura ocorre no backend.
 * - Não modificar o payload depois de calcular a assinatura.
 * - Não confundir com APIs de vendedores ou outras modalidades da Shopee.
 */

import { createHash } from "crypto";
import { readShopeeEnv } from "./env";
import type {
  ShopeeGraphQLResponse,
  ShopeeProductOfferResponse,
  ShopeeShortLinkResponse,
  ShopeeSearchParams,
  ShopeeShortLinkParams,
} from "./types";

const SHOPEE_GRAPHQL_ENDPOINT =
  "https://open-api.affiliate.shopee.com.br/graphql";

/** Timeout padrão para requisições (ms). */
const DEFAULT_TIMEOUT_MS = 15_000;

/** Erros conhecidos da API Shopee (extensions.code). */
export const SHOPEE_ERROR_CODES = {
  INVALID_SIGNATURE: 10020,
  RATE_LIMIT: 10030,
  NO_API_ACCESS: 10035,
} as const;

/**
 * Erro estruturado da Shopee. Mantém informações úteis para diagnóstico
 * sem expor credenciais.
 */
export class ShopeeApiError extends Error {
  public readonly status: number;
  public readonly code?: number;
  public readonly path?: (string | number)[];
  public readonly extensions?: Record<string, unknown>;
  public readonly isRateLimit: boolean;
  public readonly isAuthError: boolean;

  constructor({
    message,
    status = 500,
    code,
    path,
    extensions,
    isRateLimit = false,
    isAuthError = false,
  }: {
    message: string;
    status?: number;
    code?: number;
    path?: (string | number)[];
    extensions?: Record<string, unknown>;
    isRateLimit?: boolean;
    isAuthError?: boolean;
  }) {
    super(message);
    this.name = "ShopeeApiError";
    this.status = status;
    this.code = code;
    this.path = path;
    this.extensions = extensions;
    this.isRateLimit = isRateLimit;
    this.isAuthError = isAuthError;
  }
}

/**
 * Gera timestamp Unix em segundos (não milissegundos), conforme exigido
 * pela documentação da Shopee.
 */
export function shopeeTimestampSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/**
 * Calcula a assinatura SHA-256 da requisição Shopee.
 *
 * Signature = SHA256(AppId + Timestamp + Payload + Secret)
 *
 * O `payload` deve ser exatamente a string JSON enviada no corpo da requisição.
 * Não modificar o payload depois de calcular esta assinatura.
 */
export function calculateShopeeSignature({
  appId,
  timestamp,
  payload,
  secret,
}: {
  appId: string;
  timestamp: number;
  payload: string;
  secret: string;
}): string {
  const input = `${appId}${timestamp}${payload}${secret}`;
  return createHash("sha256").update(input, "utf8").digest("hex");
}

/**
 * Monta o header Authorization da Shopee.
 */
export function buildShopeeAuthHeader({
  appId,
  timestamp,
  signature,
}: {
  appId: string;
  timestamp: number;
  signature: string;
}): string {
  return `SHA256 Credential=${appId}, Timestamp=${timestamp}, Signature=${signature}`;
}

/**
 * Serializa o body GraphQL para string JSON de forma determinística.
 * Usado tanto para enviar quanto para calcular a assinatura.
 */
export function serializeGraphQLBody({
  query,
  variables,
}: {
  query: string;
  variables?: Record<string, unknown>;
}): string {
  const body: Record<string, unknown> = { query };
  if (variables && Object.keys(variables).length > 0) {
    body.variables = variables;
  }
  return JSON.stringify(body);
}

/**
 * Envia uma requisição GraphQL para a Shopee Affiliate Open API.
 * Retorna os dados ou lança ShopeeApiError.
 */
export async function shopeeGraphQLRequest<T = unknown>({
  query,
  variables,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: {
  query: string;
  variables?: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<ShopeeGraphQLResponse<T>> {
  const env = readShopeeEnv();
  const timestamp = shopeeTimestampSeconds();

  const body = serializeGraphQLBody({ query, variables });
  const signature = calculateShopeeSignature({
    appId: env.partnerId,
    timestamp,
    payload: body,
    secret: env.partnerKey,
  });
  const authHeader = buildShopeeAuthHeader({
    appId: env.partnerId,
    timestamp,
    signature,
  });

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(SHOPEE_GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body,
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      let detail = "";
      try {
        const text = await response.text();
        detail = text.slice(0, 500);
      } catch {
        // ignorar falha ao ler corpo do erro
      }

      // Rate limit (429) ou erro de autenticação (401/403)
      if (response.status === 429) {
        throw new ShopeeApiError({
          message: `Shopee API rate limit (HTTP 429). ${detail}`,
          status: 429,
          code: SHOPEE_ERROR_CODES.RATE_LIMIT,
          isRateLimit: true,
        });
      }
      if (response.status === 401 || response.status === 403) {
        throw new ShopeeApiError({
          message: `Shopee API authentication error (HTTP ${response.status}). ${detail}`,
          status: response.status,
          code: SHOPEE_ERROR_CODES.INVALID_SIGNATURE,
          isAuthError: true,
        });
      }

      throw new ShopeeApiError({
        message: `Shopee API HTTP error ${response.status}. ${detail}`,
        status: response.status,
      });
    }

    const json: ShopeeGraphQLResponse<T> = await response.json();

    if (json.errors && json.errors.length > 0) {
      const firstError = json.errors[0];
      const code = firstError.extensions?.code;
      const path = firstError.path;
      const extensions = firstError.extensions;

      // Diagnóstico: preservar mensagem, path e extensions sem expor credenciais.
      const diagnosticDetail = {
        message: firstError.message,
        path,
        extensions,
      };

      if (code === SHOPEE_ERROR_CODES.RATE_LIMIT) {
        throw new ShopeeApiError({
          message: `Shopee API rate limit (code 10030): ${firstError.message}`,
          status: 429,
          code,
          path,
          extensions,
          isRateLimit: true,
        });
      }
      if (
        code === SHOPEE_ERROR_CODES.INVALID_SIGNATURE ||
        code === SHOPEE_ERROR_CODES.NO_API_ACCESS
      ) {
        throw new ShopeeApiError({
          message: `Shopee API auth error (code ${code}): ${firstError.message}`,
          status: 401,
          code,
          path,
          extensions,
          isAuthError: true,
        });
      }

      throw new ShopeeApiError({
        message: `Shopee GraphQL error: ${JSON.stringify(diagnosticDetail)}`,
        status: 400,
        code,
        path,
        extensions,
      });
    }

    return json;
  } catch (error) {
    clearTimeout(timeoutId);

    if (error instanceof ShopeeApiError) {
      throw error;
    }

    if (error instanceof Error) {
      if (error.name === "AbortError") {
        throw new ShopeeApiError({
          message: `Shopee API request timed out after ${timeoutMs}ms`,
          status: 504,
        });
      }
      throw new ShopeeApiError({
        message: `Shopee API request failed: ${error.message}`,
        status: 500,
      });
    }

    throw new ShopeeApiError({
      message: "Shopee API request failed with unknown error",
      status: 500,
    });
  }
}

/**
 * Busca produtos via productOfferV2.
 * Retorna a resposta tipada (dentro de data) ou lança ShopeeApiError.
 */
export async function searchShopeeProducts({
  params,
}: {
  params: ShopeeSearchParams;
}): Promise<ShopeeProductOfferResponse> {
  const query = `
    query ProductOfferV2(
      $keyword: String
      $shopId: Int64
      $itemId: Int64
      $listType: Int
      $sortType: Int
      $isAMSOffer: Boolean
      $isKeySeller: Boolean
      $page: Int
      $limit: Int
    ) {
      productOfferV2(
        keyword: $keyword
        shopId: $shopId
        itemId: $itemId
        listType: $listType
        sortType: $sortType
        isAMSOffer: $isAMSOffer
        isKeySeller: $isKeySeller
        page: $page
        limit: $limit
      ) {
        nodes {
          itemId
          productName
          productLink
          offerLink
          imageUrl
          priceMin
          priceMax
          priceDiscountRate
          sales
          ratingStar
          commissionRate
          sellerCommissionRate
          shopeeCommissionRate
          commission
          shopId
          shopName
          shopType
          periodStartTime
          periodEndTime
        }
        pageInfo {
          page
          limit
          hasNextPage
        }
      }
    }
  `;

  const variables: Record<string, unknown> = {};
  if (params.keyword !== undefined) variables.keyword = params.keyword;
  if (params.shopId !== undefined) variables.shopId = params.shopId;
  if (params.itemId !== undefined) variables.itemId = params.itemId;
  if (params.listType !== undefined) variables.listType = params.listType;
  if (params.sortType !== undefined) variables.sortType = params.sortType;
  if (params.isAMSOffer !== undefined) variables.isAMSOffer = params.isAMSOffer;
  if (params.isKeySeller !== undefined) variables.isKeySeller = params.isKeySeller;
  if (params.page !== undefined) variables.page = params.page;
  if (params.limit !== undefined) variables.limit = params.limit;

  const json = await shopeeGraphQLRequest<ShopeeProductOfferResponse>({
    query,
    variables,
  });
  return json.data ?? {};
}

/**
 * Gera link curto de afiliado via generateShortLink.
 * Retorna a resposta tipada (dentro de data) ou lança ShopeeApiError.
 */
export async function generateShopeeShortLink({
  params,
}: {
  params: ShopeeShortLinkParams;
}): Promise<ShopeeShortLinkResponse> {
  const query = `
    mutation GenerateShortLink($originUrl: String!, $subIds: [String]) {
      generateShortLink(input: { originUrl: $originUrl, subIds: $subIds }) {
        shortLink
      }
    }
  `;

  const variables: Record<string, unknown> = {
    originUrl: params.originUrl,
  };
  if (params.subIds && params.subIds.length > 0) {
    variables.subIds = params.subIds;
  }

  const json = await shopeeGraphQLRequest<ShopeeShortLinkResponse>({
    query,
    variables,
  });
  return json.data ?? {};
}
