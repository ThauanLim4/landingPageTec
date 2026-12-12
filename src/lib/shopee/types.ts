/**
 * Tipos da Shopee Affiliate Open API (GraphQL).
 *
 * Baseado na documentação oficial disponível em:
 * https://www.affiliateshopee.com.br/documentacao
 *
 * Campos são opcionais porque a API pode não retornar todos em cada resposta.
 * Não inventar campos nem valores.
 */

/** Resultado de busca de produtos (productOfferV2) */
export interface ShopeeProductNode {
  itemId?: string | number;
  productName?: string;
  productLink?: string;
  offerLink?: string;
  imageUrl?: string;
  priceMin?: number | string;
  priceMax?: number | string;
  priceDiscountRate?: number | string;
  sales?: number;
  ratingStar?: number;
  commissionRate?: string;
  sellerCommissionRate?: string;
  shopeeCommissionRate?: string;
  commission?: string;
  shopId?: string | number;
  shopName?: string;
  shopType?: number;
  periodStartTime?: number;
  periodEndTime?: number;
}

export interface ShopeeProductOfferPageInfo {
  page?: number;
  limit?: number;
  hasNextPage?: boolean;
}

export interface ShopeeProductOfferResponse {
  productOfferV2?: {
    nodes?: ShopeeProductNode[];
    pageInfo?: ShopeeProductOfferPageInfo;
  };
}

/** Resultado de geração de link curto (generateShortLink) */
export interface ShopeeShortLinkResponse {
  generateShortLink?: {
    shortLink?: string;
  };
}

/** Parâmetros de entrada para busca de produtos */
export interface ShopeeSearchParams {
  keyword?: string;
  shopId?: number;
  itemId?: number;
  listType?: 0 | 1 | 2; // 0=Recomendados, 1=Maior comissão, 2=Top performance
  sortType?: 1 | 2 | 3 | 4 | 5; // 1=Relevância, 2=Vendidos, 3=Maior preço, 4=Menor preço, 5=Comissão
  isAMSOffer?: boolean;
  isKeySeller?: boolean;
  page?: number;
  limit?: number;
}

/** Parâmetros de entrada para geração de link curto */
export interface ShopeeShortLinkParams {
  originUrl: string;
  subIds?: string[]; // até 5, ex: ["bytestore_site", "bytestore_catalog"]
}

/** Erro retornado pela API Shopee (campo extensions.code) */
export interface ShopeeGraphQLError {
  message: string;
  path?: (string | number)[];
  locations?: { line: number; column: number }[];
  extensions?: {
    code?: number;
    message?: string;
  };
}

export interface ShopeeGraphQLResponse<T = unknown> {
  data?: T;
  errors?: ShopeeGraphQLError[];
}
