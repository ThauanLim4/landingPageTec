/**
 * Hooks de frontend para consumir a API Shopee do ByteStore Promos.
 *
 * Estes rodam exclusivamente no cliente e se comunicam com as próprias
 * API Routes do projeto (/api/shopee/...), nunca com a Shopee diretamente.
 * Credenciais nunca expostas ao navegador.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { Product } from "@/lib/products";

interface UseShopeeProductsOptions {
  keyword?: string;
  page?: number;
  limit?: number;
  sortType?: 1 | 2 | 3 | 4 | 5;
  enabled?: boolean;
}

interface UseShopeeProductsReturn {
  products: Product[];
  pageInfo: { page?: number; limit?: number; hasNextPage?: boolean } | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

/**
 * Busca produtos da Shopee via API Route do próprio projeto.
 * Suporta re-fetch manual e evita chamadas duplicadas enquanto carrega.
 */
export function useShopeeProducts({
  keyword,
  page = 1,
  limit = 20,
  sortType,
  enabled = true,
}: UseShopeeProductsOptions = {}): UseShopeeProductsReturn {
  const [products, setProducts] = useState<Product[]>([]);
  const [pageInfo, setPageInfo] = useState<{
    page?: number;
    limit?: number;
    hasNextPage?: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const fetchProducts = useCallback(async () => {
    if (!enabled) return;

    // Cancela requisição anterior se ainda estiver em andamento.
    if (abortRef.current) abortRef.current.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);

    const searchParams = new URLSearchParams();
    if (keyword) searchParams.set("keyword", keyword);
    searchParams.set("page", String(page));
    searchParams.set("limit", String(limit));
    if (sortType) searchParams.set("sortType", String(sortType));

    try {
      const response = await fetch(`/api/shopee/search?${searchParams}`, {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });

      if (!response.ok) {
        if (response.status === 429) {
          setError("Limite de requisições da Shopee atingido. Tente novamente em breve.");
        } else if (response.status === 401) {
          error;
          setError("Erro de autenticação com a Shopee. Contate o suporte.");
        } else {
          setError(`Erro ao buscar produtos da Shopee (${response.status}).`);
        }
        setLoading(false);
        return;
      }

      const data = await response.json();

      if (!controller.signal.aborted) {
        if (data.ok) {
          setProducts(data.products ?? []);
          setPageInfo(data.pageInfo ?? null);
          setError(null);
        } else {
          setError(data.error || "Erro desconhecido da Shopee.");
          setProducts([]);
        }
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        if (err instanceof Error && err.name === "AbortError") {
          // Requisição cancelada; não é erro de usuário.
          return;
        }
        setError("Não foi possível conectar ao serviço de produtos da Shopee.");
        setProducts([]);
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [keyword, page, limit, sortType, enabled]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  const refetch = useCallback(() => {
    fetchProducts();
  }, [fetchProducts]);

  return { products, pageInfo, loading, error, refetch };
}
