"use client";

import Image from "next/image";
import { formatPrice } from "@/lib/format";
import type { Product } from "@/lib/products";

interface ShopeeProductCardProps {
  product: Product;
  onSelect?: (product: Product) => void;
}

/**
 * Card de produto da Shopee.
 *
 * Exibe preço, imagem, título, nome da loja (seller), avaliação (quando
 * disponível) e um botão "Comprar na Shopee" que direciona ao affiliateUrl
 * (ou productUrl como fallback).
 *
 * Não redesenha o site nem altera a identidade visual: reaproveita os estilos
    do ProductCard existente com adaptações mínimas para campos de marketplace.
 */
export default function ShopeeProductCard({
  product,
  onSelect,
}: ShopeeProductCardProps) {
  const buyUrl = product.affiliateUrl || product.productUrl || "#";
  const hasAffiliate = Boolean(product.affiliateUrl);
  const discount = product.discountPercentage
    ? ` ${product.discountPercentage}% OFF`
    : "";
  const ratingLabel = product.rating !== undefined
    ? ` ★ ${product.rating}`
    : "";

  return (
    <div className="glow-green group flex h-full w-[90%] flex-col rounded-2xl bg-black3 p-4 text-left transition-transform duration-300 hover:-translate-y-1 sm:w-full">
      <div className="flex h-40 items-center justify-center overflow-hidden rounded-xl bg-black4">
        {product.img ? (
          <Image
            src={product.img}
            alt={product.title ?? product.name}
            width={160}
            height={160}
            className="h-36 w-36 object-contain transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="h-36 w-36 flex items-center justify-center rounded-lg bg-black4 text-white1/40 text-[12px]">
            Sem imagem
          </div>
        )}
      </div>

      <h3 className="mt-3 line-clamp-2 min-h-[2.5rem] text-sm font-semibold leading-snug text-white1">
        {product.title ?? product.name}{discount}
      </h3>

      {product.seller && (
        <p className="mt-1 text-[12px] text-white1/50">
          {product.seller}{ratingLabel}
        </p>
      )}

      <span className="mt-2 block text-lg font-extrabold text-green3">
        {formatPrice(product.price)}
      </span>

      {product.originalPrice &&
        product.originalPrice > product.price && (
          <span className="mt-1 text-[12px] text-white1/40 line-through">
            {formatPrice(product.originalPrice)}
          </span>
        )}

      {buyUrl !== "#" ? (
        <a
          href={buyUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-auto w-full rounded-lg bg-green2 px-4 py-2.5 text-sm text-center hover:bg-green3 hover:text-black transition"
        >
          Comprar na Shopee{hasAffiliate ? " (afiliado)" : ""}
        </a>
      ) : (
        <button
          type="button"
          onClick={() => onSelect?.(product)}
          className="mt-auto w-full rounded-lg bg-green2 px-4 py-2.5 text-sm hover:bg-green3 hover:text-black transition"
        >
          Visualizar
        </button>
      )}
    </div>
  );
}
