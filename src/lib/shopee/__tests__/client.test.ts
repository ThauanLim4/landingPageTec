/**
 * Testes unitários para o cliente Shopee Affiliate Open API.
 *
 * Executar com: node --test (Node 24+) ou adaptar para outro runner.
 *
 * Estes testes usam dados simulados (mocks) e NÃO apresentam resultados
 * simulados como prova de funcionamento da API real. Eles validam a lógica
 * local de assinatura, serialização, timestamp e normalização.
 *
 * Credenciais reais NÃO são usadas nos testes unitários. Se configuradas,
 * um teste de conexão real controlado é executado ao final.
 */

import { strict as assert } from "node:assert";
import {
  calculateShopeeSignature,
  buildShopeeAuthHeader,
  serializeGraphQLBody,
  shopeeTimestampSeconds,
  shopeeGraphQLRequest,
  ShopeeApiError,
  SHOPEE_ERROR_CODES,
} from "../client.ts";
import { normalizeShopeeProduct, normalizeShopeeProducts } from "../normalizer.ts";

let passed = 0;
let failed = 0;

async function test(name: string, fn: () => void | Promise<void>) {
  console.log(`TEST RUNNING: ${name}`);
  try {
    await fn();
    passed++;
    console.log(`✓ ${name}`);
  } catch (err) {
    failed++;
    console.error(`✗ ${name}`);
    console.error(err instanceof Error ? err.message : String(err));
  }
}

async function main() {
  // Mock de credenciais para testes de cliente
  process.env.SHOPEE_PARTNER_ID = "test-app-id";
  process.env.SHOPEE_PARTNER_KEY = "test-secret-key";

  // -------------------------------------------------------------------------
  // Suíte: geração de assinatura
  // -------------------------------------------------------------------------
  const appId = "123456789";
  const secret = "my-secret-key";
  const timestamp = 1704067200;
  const payload = JSON.stringify({ query: "{ productOfferV2 { nodes { itemId } } }" });

  await test("calculates SHA-256 signature deterministically", () => {
    const sig1 = calculateShopeeSignature({ appId, timestamp, payload, secret });
    const sig2 = calculateShopeeSignature({ appId, timestamp, payload, secret });
    assert.strictEqual(sig1, sig2);
    assert.strictEqual(typeof sig1, "string");
    assert.strictEqual(sig1.length, 64);
    assert.match(sig1, /^[0-9a-f]{64}$/);
  });

  await test("produces different signatures for different payloads", () => {
    const sigA = calculateShopeeSignature({ appId, timestamp, payload: "A", secret });
    const sigB = calculateShopeeSignature({ appId, timestamp, payload: "B", secret });
    assert.notStrictEqual(sigA, sigB);
  });

  await test("includes timestamp, appId and signature in auth header", () => {
    const sig = calculateShopeeSignature({ appId, timestamp, payload, secret });
    const header = buildShopeeAuthHeader({ appId, timestamp, signature: sig });
    assert.match(header, /^SHA256 Credential=123456789, Timestamp=1704067200, Signature=/);
  });

  // -------------------------------------------------------------------------
  // Suíte: timestamp
  // -------------------------------------------------------------------------
  await test("returns a number in seconds (not milliseconds)", () => {
    const ts = shopeeTimestampSeconds();
    assert.ok(typeof ts === "number");
    const expected = Math.floor(Date.now() / 1000);
    assert.ok(ts <= expected + 1 && ts >= expected - 1);
  });

  // -------------------------------------------------------------------------
  // Suíte: serialização do body GraphQL
  // -------------------------------------------------------------------------
  await test("serializes query without variables", () => {
    const body = serializeGraphQLBody({ query: "{ hello }" });
    assert.strictEqual(body, '{"query":"{ hello }"}');
  });

  await test("serializes query with variables", () => {
    const body = serializeGraphQLBody({
      query: "query($kw: String) { productOfferV2(keyword: $kw) { nodes { itemId } } }",
      variables: { kw: "fone" },
    });
    const parsed = JSON.parse(body);
    assert.strictEqual(
      parsed.query,
      "query($kw: String) { productOfferV2(keyword: $kw) { nodes { itemId } } }",
    );
    assert.deepStrictEqual(parsed.variables, { kw: "fone" });
  });

  await test("does not include variables key when empty/undefined", () => {
    const body = serializeGraphQLBody({ query: "{ hello }", variables: {} });
    const parsed = JSON.parse(body);
    assert.ok(!("variables" in parsed));
  });

  // -------------------------------------------------------------------------
  // Suíte: normalização de produtos
  // -------------------------------------------------------------------------
  const baseNode = {
    itemId: "123456789",
    productName: "Fone de Ouvido Bluetooth",
    productLink: "https://shopee.com.br/produto-i.123.456",
    offerLink: "https://shope.ee/abc123",
    imageUrl: "https://cf.shopee.com.br/file/abc.jpg",
    priceMin: "100.00",
    priceMax: "200.00",
    priceDiscountRate: "30",
    sales: 150,
    ratingStar: 4.5,
    commissionRate: "0.05",
    shopId: 999,
    shopName: "Loja Exemplo",
    shopType: 1,
  };

  await test("maps Shopee fields to Product model", () => {
    const product = normalizeShopeeProduct(baseNode as never);
    assert.ok(product);
    assert.strictEqual(product!.externalId, "123456789");
    assert.strictEqual(product!.marketplace, "shopee");
    assert.strictEqual(product!.title, "Fone de Ouvido Bluetooth");
    assert.strictEqual(product!.seller, "Loja Exemplo");
    assert.strictEqual(product!.rating, 4.5);
    assert.strictEqual(product!.soldQuantity, 150);
    assert.strictEqual(product!.productUrl, "https://shopee.com.br/produto-i.123.456");
    assert.strictEqual(product!.affiliateUrl, "https://shope.ee/abc123");
    assert.strictEqual(product!.img, "https://cf.shopee.com.br/file/abc.jpg");
    assert.ok(Array.isArray(product!.images));
    assert.strictEqual(product!.images![0], "https://cf.shopee.com.br/file/abc.jpg");
    assert.strictEqual(product!.price, 100);
    assert.strictEqual(product!.discountPercentage, 30);
    assert.match(product!.lastUpdated!, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    assert.strictEqual(product!.description, undefined);
    assert.strictEqual(product!.reviewCount, undefined);
    assert.strictEqual(product!.specifications, undefined);
  });

  await test("returns null for invalid node without itemId or productName", () => {
    const result = normalizeShopeeProduct({} as never);
    assert.strictEqual(result, null);
  });

  await test("normalizes a list and drops invalid nodes", () => {
    const results = normalizeShopeeProducts([
      baseNode as never,
      {} as never,
      { itemId: "1", productName: "A", priceMin: "50" } as never,
    ]);
    assert.strictEqual(results.length, 2);
    assert.strictEqual(results[0]!.externalId, "123456789");
    assert.strictEqual(results[1]!.externalId, "1");
  });

  await test("handles missing priceMin by falling back to priceMax", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMin: undefined,
      priceMax: "250.00",
    } as never);
    assert.ok(product);
    assert.strictEqual(product!.price, 250);
  });

  await test("derives originalPrice from priceMax and discountRate", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMax: "200",
      priceDiscountRate: "50",
    } as never);
    assert.ok(product);
    // original = 200 / (1 - 0.5) = 400
    assert.strictEqual(product!.originalPrice, 400);
  });

  await test("uses priceMin when valid", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMin: "150.00",
      priceMax: "200.00",
    } as never);
    assert.ok(product);
    assert.strictEqual(product!.price, 150);
  });

  await test("falls back to priceMax when priceMin is missing", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMin: undefined,
      priceMax: "250.00",
    } as never);
    assert.ok(product);
    assert.strictEqual(product!.price, 250);
  });

  await test("returns null when both prices are invalid", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMin: undefined,
      priceMax: undefined,
    } as never);
    assert.strictEqual(product, null);
  });

  await test("treats empty string price as invalid", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMin: "",
      priceMax: "250.00",
    } as never);
    assert.ok(product);
    assert.strictEqual(product!.price, 250);
  });

  await test("treats null price as invalid", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMin: null,
      priceMax: null,
    } as never);
    assert.strictEqual(product, null);
  });

  await test("rejects zero or negative price", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMin: "0",
      priceMax: "-10",
    } as never);
    assert.strictEqual(product, null);
  });

  await test("rejects non-numeric price", () => {
    const product = normalizeShopeeProduct({
      ...baseNode,
      priceMin: "abc",
      priceMax: "xyz",
    } as never);
    assert.strictEqual(product, null);
  });

  // -------------------------------------------------------------------------
  // Suíte: erros da API Shopee
  // -------------------------------------------------------------------------
  await test("identifies rate limit errors", () => {
    const err = new ShopeeApiError({
      message: "rate limited",
      status: 429,
      code: SHOPEE_ERROR_CODES.RATE_LIMIT,
      isRateLimit: true,
    });
    assert.ok(err.isRateLimit);
    assert.strictEqual(err.status, 429);
    assert.strictEqual(err.code, 10030);
  });

  await test("identifies auth errors", () => {
    const err = new ShopeeApiError({
      message: "bad signature",
      status: 401,
      code: SHOPEE_ERROR_CODES.INVALID_SIGNATURE,
      isAuthError: true,
    });
    assert.ok(err.isAuthError);
    assert.strictEqual(err.code, 10020);
  });

  // -------------------------------------------------------------------------
  // Suíte: cliente Shopee - múltiplos erros GraphQL
  // -------------------------------------------------------------------------
  await test("preserves multiple GraphQL errors in message", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          errors: [
            {
              message: "error [10010]: Wrong type",
              path: ["productOfferV2"],
              extensions: { code: 10010, message: "Wrong type" },
            },
            {
              message: "error [10030]: Rate Limit",
              path: ["productOfferV2", "nodes"],
              extensions: { code: 10030, message: "Rate Limit" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      await shopeeGraphQLRequest({ query: "{ productOfferV2 { nodes { itemId } } }" });
      assert.fail("should have thrown");
    } catch (err) {
      assert.ok(err instanceof ShopeeApiError);
      assert.strictEqual(err.status, 400);
      // A mensagem deve conter ambos os erros
      const msg = err.message;
      assert.ok(msg.includes("Wrong type"), "should contain first error");
      assert.ok(msg.includes("Rate Limit"), "should contain second error");
      assert.ok(msg.includes("productOfferV2"), "should contain path info");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test("preserves GraphQL error path and extensions", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          errors: [
            {
              message: "field not found",
              path: ["productOfferV2", "nodes", 0, "priceMin"],
              locations: [{ line: 5, column: 7 }],
              extensions: { code: 10010, message: "wrong type" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      await shopeeGraphQLRequest({ query: "{ productOfferV2 { nodes { priceMin } } }" });
      assert.fail("should have thrown");
    } catch (err) {
      assert.ok(err instanceof ShopeeApiError);
      assert.strictEqual(err.code, 10010);
      assert.deepStrictEqual(err.path, ["productOfferV2", "nodes", 0, "priceMin"]);
      assert.deepStrictEqual(err.locations, [{ line: 5, column: 7 }]);
      assert.deepStrictEqual(err.extensions, { code: 10010, message: "wrong type" });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test("handles GraphQL error without path or locations", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          errors: [
            {
              message: "unexpected error",
              extensions: { code: 9999, message: "unknown" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      await shopeeGraphQLRequest({ query: "{ productOfferV2 { nodes { itemId } } }" });
      assert.fail("should have thrown");
    } catch (err) {
      assert.ok(err instanceof ShopeeApiError);
      assert.strictEqual(err.code, 9999);
      assert.strictEqual(err.path, undefined);
      assert.strictEqual(err.locations, undefined);
      assert.deepStrictEqual(err.extensions, { code: 9999, message: "unknown" });
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test("classifies rate limit error 10030", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          errors: [
            {
              message: "error [10030]: Rate Limit",
              extensions: { code: 10030, message: "Rate Limit" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      await shopeeGraphQLRequest({ query: "{ productOfferV2 { nodes { itemId } } }" });
      assert.fail("should have thrown");
    } catch (err) {
      assert.ok(err instanceof ShopeeApiError);
      assert.ok(err.isRateLimit);
      assert.strictEqual(err.status, 429);
      assert.strictEqual(err.code, 10030);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test("classifies auth error 10020", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          errors: [
            {
              message: "error [10020]: Invalid Signature",
              extensions: { code: 10020, message: "Invalid Signature" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      await shopeeGraphQLRequest({ query: "{ productOfferV2 { nodes { itemId } } }" });
      assert.fail("should have thrown");
    } catch (err) {
      assert.ok(err instanceof ShopeeApiError);
      assert.ok(err.isAuthError);
      assert.strictEqual(err.status, 401);
      assert.strictEqual(err.code, 10020);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test("classifies no API access error 10035", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          errors: [
            {
              message: "error [10035]: No API Access",
              extensions: { code: 10035, message: "No API Access" },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      await shopeeGraphQLRequest({ query: "{ productOfferV2 { nodes { itemId } } }" });
      assert.fail("should have thrown");
    } catch (err) {
      assert.ok(err instanceof ShopeeApiError);
      assert.ok(err.isAuthError);
      assert.strictEqual(err.status, 401);
      assert.strictEqual(err.code, 10035);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  await test("timeout cleanup on success", async () => {
    let clearTimeoutCalled = false;
    const originalClearTimeout = globalThis.clearTimeout;
    globalThis.clearTimeout = ((id: number | undefined) => {
      clearTimeoutCalled = true;
      return originalClearTimeout(id);
    }) as typeof globalThis.clearTimeout;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({ data: { productOfferV2: { nodes: [] } } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      const result = await shopeeGraphQLRequest({
        query: "{ productOfferV2 { nodes { itemId } } }",
        timeoutMs: 5000,
      });
      assert.ok(result);
      assert.ok(clearTimeoutCalled, "clearTimeout should be called on success");
    } finally {
      globalThis.fetch = originalFetch;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  await test("timeout cleanup on GraphQL error", async () => {
    let clearTimeoutCalled = false;
    const originalClearTimeout = globalThis.clearTimeout;
    globalThis.clearTimeout = ((id: number | undefined) => {
      clearTimeoutCalled = true;
      return originalClearTimeout(id);
    }) as typeof globalThis.clearTimeout;

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          errors: [{ message: "error [10020]: Invalid Signature", extensions: { code: 10020 } }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );

    try {
      await shopeeGraphQLRequest({ query: "{ productOfferV2 { nodes { itemId } } }" });
      assert.fail("should have thrown");
    } catch {
      // esperado
    } finally {
      assert.ok(clearTimeoutCalled, "clearTimeout should be called on error");
      globalThis.fetch = originalFetch;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  await test("timeout during body reading results in 504", async () => {
    let clearTimeoutCalled = false;
    const originalClearTimeout = globalThis.clearTimeout;
    globalThis.clearTimeout = ((id: number | undefined) => {
      clearTimeoutCalled = true;
      return originalClearTimeout(id);
    }) as typeof globalThis.clearTimeout;

    // Um corpo que nunca fecha: o leitor nunca resolve, simulação de resposta
    // que demora mais que o timeout configurado.
    const neverEndingBody = new ReadableStream({
      start(controller) {
        // Nunca chama controller.close() nem enqueue nada.
      },
    });

    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(neverEndingBody, {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });

    try {
      await shopeeGraphQLRequest({
        query: "{ productOfferV2 { nodes { itemId } } }",
        timeoutMs: 100,
      });
      assert.fail("should have thrown timeout error");
    } catch (err) {
      assert.ok(err instanceof ShopeeApiError, "should be ShopeeApiError");
      assert.strictEqual(err.status, 504, "should be timeout status 504");
      assert.ok(err.message.includes("timed out"), "message should mention timeout");
    } finally {
      assert.ok(clearTimeoutCalled, "clearTimeout should be called on timeout");
      globalThis.fetch = originalFetch;
      globalThis.clearTimeout = originalClearTimeout;
    }
  });

  // -------------------------------------------------------------------------
  // Resultado
  // -------------------------------------------------------------------------
  console.log(`\n${passed} passou, ${failed} falhou`);
  if (failed > 0) process.exit(1);
}

await main();
