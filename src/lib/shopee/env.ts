/**
 * Variáveis de ambiente da Shopee Affiliate Open API.
 *
 * IMPORTANTE:
 * - Somente servidor (server-side). Nunca usar NEXT_PUBLIC_.
 * - Nunca expor SHOPEE_PARTNER_KEY em logs, respostas HTTP ou frontend.
 * - Copie .env.example para .env.local e preencha localmente.
 * - Na Vercel, configure em Project Settings → Environment Variables.
 */

export type ShopeeEnv = {
  partnerId: string;
  partnerKey: string;
};

/**
 * Lê as credenciais da Shopee do ambiente. Lança erro claro se faltarem,
 * para falhar cedo e de forma visível apenas no servidor.
 */
export function readShopeeEnv(): ShopeeEnv {
  const partnerId = process.env.SHOPEE_PARTNER_ID;
  const partnerKey = process.env.SHOPEE_PARTNER_KEY;

  const missing: string[] = [];
  if (!partnerId) missing.push("SHOPEE_PARTNER_ID");
  if (!partnerKey) missing.push("SHOPEE_PARTNER_KEY");

  if (missing.length > 0) {
    throw new Error(
      `[Shopee] Variáveis de ambiente ausentes: ${missing.join(", ")}. ` +
        "Configure SHOPEE_PARTNER_ID e SHOPEE_PARTNER_KEY no .env.local (dev) ou na Vercel (produção).",
    );
  }

  // Após a validação acima, ambos são strings (não undefined).
  return { partnerId: partnerId!, partnerKey: partnerKey! };
}

/**
 * Retorna apenas booleans de presença de cada variável (útil para diagnósticos
 * sem expor valores). Seguro para logs e respostas de API.
 */
export function shopeeEnvPresence(): {
  SHOPEE_PARTNER_ID: boolean;
  SHOPEE_PARTNER_KEY: boolean;
} {
  return {
    SHOPEE_PARTNER_ID: Boolean(process.env.SHOPEE_PARTNER_ID),
    SHOPEE_PARTNER_KEY: Boolean(process.env.SHOPEE_PARTNER_KEY),
  };
}
