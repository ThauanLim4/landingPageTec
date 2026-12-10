"use client";

import { useEffect, useMemo, useState } from "react";
import Hero from "@/components/Hero";
import Categories from "@/components/Categories";
import ProductGrid from "@/components/ProductGrid";
import ShopeeProductCard from "@/components/ShopeeProductCard";
import { useProductViewer } from "@/components/ProductViewerProvider";
import { useShopeeProducts } from "@/lib/shopee/hooks";
import { CATEGORIES, shuffle } from "@/lib/products";
import type { Product } from "@/lib/products";

interface Selectable {
  product: Product;
  categoryKey: string;
}

export default function HomePage() {
  const { openProduct } = useProductViewer();

  const ordered = useMemo<Selectable[]>(
    () =>
      CATEGORIES.flatMap((category) =>
        category.products.map((product) => ({
          product,
          categoryKey: category.key,
        }))
      ),
    []
  );

  // embaralha apenas no cliente (como no script.js original), para não
  // quebrar a hidratação com ordens diferentes no servidor/cliente
  const [allProducts, setAllProducts] = useState<Selectable[]>(ordered);

  useEffect(() => {
    // embaralha apenas no cliente; o servidor renderiza a ordem inicial
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAllProducts(shuffle([...ordered]));
  }, [ordered]);

  // Busca produtos da Shopee via API Route do próprio projeto (server-side).
  const { products: shopeeProducts, loading: shopeeLoading, error: shopeeError } =
    useShopeeProducts({ keyword: "eletrônicos", page: 1, limit: 10, sortType: 5 });

  return (
    <main>
      <Hero />

      <Categories />

      <section
        id="sectionAllProducts"
        className="mx-auto flex max-w-page flex-col items-center gap-section py-12 sm:py-[75px]"
      >
        <h2 className="my-section text-center text-[26px] font-bold leading-tight text-white1 sm:text-[40px] lg:text-[45px]">
          Confira nossos produtos:
        </h2>

        <ProductGrid
          products={allProducts.map((i) => i.product)}
          onSelect={(product) => {
            // casa por referência: os ids (1,2,3) se repetem em todas as
            // categorias, então buscar por product.id retornava outra
            // categoria e o carrinho acabava mesclando itens diferentes
            const match = allProducts.find((i) => i.product === product);
            openProduct(product, match?.categoryKey ?? CATEGORIES[0].key);
          }}
        />
      </section>

      {shopeeProducts.length > 0 || shopeeLoading || shopeeError ? (
        <section
          id="sectionShopeeOffers"
          className="mx-auto flex max-w-page flex-col items-center gap-section py-12 sm:py-[75px] bg-black4/50"
        >
          <h2 className="my-section text-center text-[26px] font-bold leading-tight text-white1 sm:text-[40px] lg:text-[45px]">
            Ofertas da Shopee
          </h2>

          {shopeeError && (
            <p className="text-center text-white1/60 text-sm mb-6">
              {shopeeError}
            </p>
          )}

          {!shopeeError && shopeeLoading ? (
            <p className="text-center text-white1/60 text-sm">
              Carregando ofertas da Shopee...
            </p>
          ) : (
            <div
              className="grid w-full grid-cols-1 justify-items-center gap-5 sm:grid-cols-3 sm:gap-section lg:grid-cols-5"
            >
              {shopeeProducts.map((product) => (
                <ShopeeProductCard
                  key={product.externalId ?? product.id}
                  product={product}
                />
              ))}
            </div>
          )}
        </section>
      ) : null}
    </main>
  );
}