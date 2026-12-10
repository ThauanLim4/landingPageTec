import { CATEGORY_META, PRODUCTS } from "./products-data";

export interface Product {
  id: number;
  name: string;
  title?: string;        // alias para name (usado por marketplaces)
  price: number;
  img: string;
  images?: string[];     // lista de imagens (usa img como primeira quando ausente)
  characteristics: string[];
  brand?: string;

  // Campos de marketplace (opcionais, preenchidos apenas quando o produto
  // vem de um marketplace externo via API).
  externalId?: string;
  marketplace?: "shopee" | "aliexpress" | "mercadolivre";
  productUrl?: string;   // URL original do produto no marketplace
  affiliateUrl?: string; // Link de afiliado rastreável (quando disponível)
  seller?: string;       // Nome da loja/vendedor
  rating?: number;       // Avaliação (0-5), quando a API fornecer
  reviewCount?: number;  // Quantidade de avaliações, quando a API fornecer
  soldQuantity?: number; // Quantidade vendida, quando a API fornecer
  discountPercentage?: number; // Percentual de desconto, quando derivável
  originalPrice?: number;      // Preço anterior, quando a API fornecer
  lastUpdated?: string;        // ISO 8601 da última sincronização
  description?: string;        // Descrição do produto, quando a API fornecer
  specifications?: Record<string, string>; // Especificações técnicas, quando disponível
}

export interface Category {
  key: string;
  title: string;
  titleLower: string;
  img: string;
  products: Product[];
}

// Categorias na ordem exibida no site original (0..8)
export const CATEGORIES: Category[] = PRODUCTS.map((products, index) => ({
  key: CATEGORY_META[index].key,
  title: CATEGORY_META[index].title,
  titleLower: CATEGORY_META[index].titleLower,
  img: CATEGORY_META[index].img,
  products,
}));

export function getAllProducts(): Product[] {
  return PRODUCTS.flat();
}

export function getCategoryByKey(key: string): Category | undefined {
  return CATEGORIES.find((c) => c.key === key);
}

export function shuffle<T>(array: T[]): T[] {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}