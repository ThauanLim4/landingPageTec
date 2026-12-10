/**
 * Normalização de produtos da Shopee para o modelo Product do ByteStore Promos.
 *
 * Mapeia somente os campos que a API realmente fornece. Campos ausentes ficam
 * null/omitidos. Nunca inventar avaliações, vendas, preços anteriores,
 * especificações ou descrições.
 *
 * Fonte: https://www.affiliateshopee.com.br/documentacao (secao 1.3 Product Offer List)
 */

import type { Product } from "@/lib/products";
import type { ShopeeProductNode } from "./types";

/**
 * Converte um nó de produto da Shopee para o modelo Product.
 *
 * Regras de mapeamento:
 * - externalId: itemId da Shopee (string)
 * - marketplace: sempre "shopee"
 * - title: productName
 * - image: imageUrl (imagem principal)
 * - images: [imageUrl] quando disponível
 * - price: priceMin (ou priceMax se priceMin não existir)
 * - originalPrice: não fornecido diretamente pela API de busca;
                   pode ser derivado quando priceDiscountRate e priceMax existem
 * - discountPercentage: derivado de priceDiscountRate quando disponível
 * - rating: ratingStar
 * - soldQuantity: sales (quantidade de vendas)
 * - seller: shopName
 * - productUrl: productLink (URL original da Shopee)
 * - affiliateUrl: offerLink (link de afiliado da Shopee, quando disponível)
 * - lastUpdated: timestamp atual da normalização (ISO 8601)
 * - specifications: não fornecido pela API de busca; omitido (null)
 * - description: não fornecido pela API de busca; omitido (null)
 * - reviewCount: não fornecido pela API de busca; omitido (null)
 * - characteristics: não fornecido; omitido (null)
 * - brand: não fornecido; omitido (null)
 */
export function normalizeShopeeProduct(
  node: ShopeeProductNode,
): Product | null {
  if (!node.itemId && !node.productName) {
    return null;
  }

  const externalId = String(node.itemId ?? "");
  const title = node.productName ?? "";
  const image = node.imageUrl ?? undefined;
  const images = image ? [image] : undefined;
  const seller = node.shopName ?? undefined;
  const productUrl = node.productLink ?? undefined;
  const affiliateUrl = node.offerLink ?? undefined;
  const rating = node.ratingStar ?? undefined;
  const soldQuantity = node.sales ?? undefined;

  // Preço: usar priceMin como preço principal quando disponível.
  const priceMin = Number(node.priceMin);
  const priceMax = Number(node.priceMax);
  const price = Number.isFinite(priceMin) ? priceMin : undefined;

  // Desconto: priceDiscountRate vem como string (ex: "20" = 20%).
  const discountRate = Number(node.priceDiscountRate);
  const discountPercentage = Number.isFinite(discountRate) ? discountRate : undefined;

  // originalPrice: não fornecido diretamente. Derivar apenas quando
  // priceMax e discountRate estiverem disponíveis e forem válidos.
  let originalPrice: number | undefined;
  if (Number.isFinite(priceMax) && Number.isFinite(discountRate) && discountRate > 0 && discountRate < 100) {
    // sale = original * (1 - discount/100)  =>  original = sale / (1 - discount/100)
    const derived = priceMax / (1 - discountRate / 100);
    if (Number.isFinite(derived) && derived > 0) {
      originalPrice = derived;
    }
  }

  // Se não houver preço válido, não retornar o produto (dado essencial ausente).
  if (price === undefined) {
    return null;
  }

  return {
    id: Number(externalId) || 0, // id interno numérico para compatibilidade com Product
    name: title, // necessário pelo modelo Product existente
    externalId,
    marketplace: "shopee",
    title,
    price,
    img: image ?? "",
    characteristics: [],
    seller,
    rating,
    soldQuantity,
    productUrl,
    affiliateUrl,
    originalPrice,
    discountPercentage,
    images,
    lastUpdated: new Date().toISOString(),
    brand: undefined,
    reviewCount: undefined,
  };
}

/**
 * Normaliza uma lista de nós da Shopee, filtrando produtos inválidos.
 */
export function normalizeShopeeProducts(
  nodes: ShopeeProductNode[],
): Product[] {
  const products: Product[] = [];
  for (const node of nodes) {
    const normalized = normalizeShopeeProduct(node);
    if (normalized) {
      products.push(normalized);
    }
  }
  return products;
}
