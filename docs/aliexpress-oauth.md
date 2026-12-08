# Integração AliExpress Affiliate API (OAuth) — ByteStore Promos

Este documento descreve o **callback OAuth** preparado neste projeto para a integração com a AliExpress Open Platform (Affiliate API).  
**Escopo desta etapa:** receber/validar o retorno de autorização (`code` + `state`) com segurança.  
**Fora de escopo (intencional):** troca do `code` por tokens e busca de produtos (depende de confirmação da documentação oficial atual).

## 1) O que foi implementado

- Rota de callback (App Router): `src/app/api/aliexpress/callback/route.ts`
- Helpers de validação/segurança: `src/lib/aliexpress/oauth.ts`
- Exemplo de variáveis de ambiente: `.env.example`
- Esta documentação: `docs/aliexpress-oauth.md`

A rota **não** expõe segredos, **não** loga `code`/tokens e **não** realiza troca de token (ver “Limitações”).

## 2) URL de callback (produção)

URL pública a cadastrar no AliExpress Open Platform:

```text
https://bytestorepromos.vercel.app/api/aliexpress/callback
```

> O valor deve corresponder exatamente ao cadastrado no console do app (redirect/callback URL) e ao `ALIEXPRESS_REDIRECT_URI` configurado no ambiente.

## 3) Como a rota funciona

Endpoint:
- `GET /api/aliexpress/callback` (Route Handler do Next.js)

Comportamento:
- **`code` ausente** → `400` JSON `{ ok:false, status:"missing_code", ... }`
- **erro OAuth do provedor** (`error` param) → `400` JSON com o código de erro sanitizado (sem vazar detalhes sensíveis)
- **`state` inválido / mismatch / ausente quando esperado** → `400` JSON `{ ok:false, status:"state_validation_failed", ... }`
- **`code` presente e válido (formato básico) e `state` ok** → `200` JSON `{ ok:true, status:"ready_for_token_exchange", ... }`
  - A resposta confirma recebimento do `code` **sem** ecoar o valor do código.
  - Inclui `env_presence` (apenas booleanos) para diagnosticar configuração.
  - Inclui os próximos passos para implementar a troca de token no servidor.

### Validação de `state` (CSRF)

Implementada em `src/lib/aliexpress/oauth.ts` usando padrão *double-submit cookie*:

- Cookie: `aliexpress_oauth_state` (HttpOnly, SameSite=Lax, Secure, Path=/)
- Se o cookie existe, o callback **exige** `state` igual.
- Se `state` é enviado, o callback **exige** cookie correspondente.
- Se ambos existem, compara em tempo constante e valida formato (`[A-Za-z0-9._~-]{16,128}`).
- O cookie de state é limpo na resposta do callback.

> Observação: este projeto **ainda não** possui a rota de início do OAuth (que geraria o `state`, setaria o cookie e redirecionaria para a autorização do AliExpress). Quando essa rota for criada, ela deve gerar um `state` criptograficamente aleatório e gravar o cookie antes do redirect.

### Segurança

- Nenhum segredo/token é exposto ao cliente.
- Sem `NEXT_PUBLIC_` para credenciais.
- `code`/tokens **nunca** são logados.
- Respostas com `Cache-Control: no-store`.
- Validação básica de formato/tamanho do `code` (defensiva; não reflete o valor).

## 4) Variáveis de ambiente

Definidas em `.env.example` (configure no `.env.local` local e no painel da Vercel; **não commitar valores reais**):

- `ALIEXPRESS_APP_KEY` — App Key (console AliExpress). **Segredo do servidor**.
- `ALIEXPRESS_APP_SECRET` — App Secret. **Segredo do servidor**.
- `ALIEXPRESS_REDIRECT_URI` — deve ser exatamente a callback URL cadastrada.
- `ALIEXPRESS_ACCESS_TOKEN` — (futuro) access token obtido pela troca server-side.
- `ALIEXPRESS_REFRESH_TOKEN` — (futuro) refresh token obtido pela troca server-side.

## 5) Como testar localmente

1. Instale dependências (se necessário) e rode o dev server:
   ```bash
   npm run dev
   ```
2. Teste o caso de parâmetro ausente:
   ```bash
   curl -i "http://localhost:3000/api/aliexpress/callback"
   ```
   Esperado: HTTP `400`, JSON com `status: "missing_code"`.

3. Teste o caso de `code` presente (simulação de redirect; **não é** autenticação real):
   ```bash
   curl -i "http://localhost:3000/api/aliexpress/callback?code=TEST_CODE_PLACEHOLDER"
   ```
   Esperado: HTTP `200`, JSON com `status: "ready_for_token_exchange"` e `received.code: true` (o código não é retornado).

4. Teste falha de state (state enviado sem cookie):
   ```bash
   curl -i "http://localhost:3000/api/aliexpress/callback?code=TEST_CODE_PLACEHOLDER&state=abc123def456ghi789"
   ```
   Esperado: HTTP `400`, `status: "state_validation_failed"`.

5. Build/lint do projeto:
   ```bash
   npm run lint
   npm run build
   ```

## 6) Como publicar na Vercel

1. No projeto da Vercel, configure as variáveis de ambiente (Production/Preview conforme necessário):
   - `ALIEXPRESS_APP_KEY`
   - `ALIEXPRESS_APP_SECRET`
   - `ALIEXPRESS_REDIRECT_URI=https://bytestorepromos.vercel.app/api/aliexpress/callback`
   - (`ALIEXPRESS_ACCESS_TOKEN` / `ALIEXPRESS_REFRESH_TOKEN` somente após troca real)
2. Faça o deploy (push para o repositório conectado ou `vercel --prod`).
3. Valide em produção:
   - `https://bytestorepromos.vercel.app/api/aliexpress/callback` → deve responder `400 missing_code` (JSON), confirmando que a rota está ativa.

A rota usa `export const dynamic = "force-dynamic"`, compatível com Vercel (execução server-side por requisição).

## 7) Fluxo OAuth / documentação oficial (confirmar antes da troca de token)

Fontes oficiais a consultar (não inventar endpoints/parâmetros):
- Portal: https://open.aliexpress.com/
- Doc de autorização (exemplo encontrado na plataforma): https://open.aliexpress.com/doc.htm?docId=118169&docType=1 (confirmar que é a versão vigente para o seu app/produto)
- Console do app: https://console.aliexpress.com/ (configuração do Redirect/Callback URL)

Pontos que **devem ser confirmados na doc oficial vigente** antes de implementar a troca:
- URL de autorização exata para o seu tipo de app (há variações como `oauth.aliexpress.com/authorize` e `api-sg.aliexpress.com/oauth/authorize` em materiais distintos).
- Parâmetros obrigatórios (`response_type=code`, `client_id`/`app_key`, `redirect_uri`, `state`, `sp=ae`, etc. variam por fluxo).
- Endpoint oficial de troca de token (ex.: `https://oauth.aliexpress.com/token` / `.../rest/auth/token/security/create` aparecem em materiais; **confirmar o correto para Affiliate/Open Platform atual**).
- Método HTTP, parâmetros (grant_type, code, client_id/secret, redirect_uri, sp) e formato de resposta.
- Regras de expiração/refresh do token e escopos.
- Exigência de HTTPS e correspondência exata do redirect URI.

## 8) Limitações / próximos passos (aguardando confirmação)

- **Troca de `code` por access/refresh token NÃO implementada** (intencional). Implementar somente após confirmar o endpoint/parâmetros oficiais atuais.
- **Rota de início do OAuth NÃO implementada** (gerar `state`, setar cookie, redirecionar para autorização). Necessária para um fluxo CSRF-completo ponta a ponta.
- **Persistência segura de tokens NÃO implementada** (definir storage server-side: DB/secret store/Vercel KV etc., conforme necessidade).
- **Busca de produtos/afiliados NÃO implementada** (próxima etapa).

Nenhuma autenticação foi simulada e nenhuma resposta da API foi inventada.
