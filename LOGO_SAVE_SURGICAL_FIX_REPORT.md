# RELATÓRIO TÉCNICO: LOGO SAVE BUG 02 — SURGICAL FIX & SECURITY REGRESSION

**Projeto:** QR MASTER  
**Ambiente:** Homologação Local / Produção (https://qrmasterdigital.com)  
**Branch:** `main`  
**Status da Correção:** LOGO SAVE BUG 02 — FIX VALIDATED LOCALLY — READY FOR REVIEW  

---

## 1. Causa Raiz Confirmada

No fluxo `/create`, o upload de logotipo lê a imagem selecionada pelo usuário via `FileReader.readAsDataURL(file)` e a armazena em memória no estado React como uma string Data URI Base64 (`data:image/png;base64,...`).

Ao submeter a criação do QR Code via `POST /api/qr` (e edição via `PUT /api/qr/[id]`), o backend executa `isSafeImageUrl(logoUrl)` definida em `src/lib/dynamic-redirect.ts`.

A implementação introduzida no commit `6c49619` continha:
```typescript
if (clean.startsWith("data:") && (clean.includes("svg") || clean.includes("xml") || clean.includes("html"))) {
  return false;
}
```
Essa lógica executava `.includes("svg")`, `.includes("xml")` e `.includes("html")` sobre **toda a string da Data URI**, incluindo as centenas de milhares de caracteres do corpo Base64 codificado.

Como resultado:
- Qualquer imagem raster legítima cujos bytes binários comprimidos gerassem os trigramas `"svg"`, `"xml"` ou `"html"` era sumariamente rejeitada por falso positivo;
- Imagens exportadas por ferramentas de design (Photoshop, Canva, Figma, Illustrator) possuem metadados XMP em chunks `iTXt`/EXIF que contêm declarações XML (`<?xpacket ... xmlns:x="adobe:ns:meta/" ... <rdf:RDF ...>`), codificando `"xml"` no Base64 e causando rejeição em 100% dos uploads reais analisados;
- 8 de 10 PNGs de marca oficiais do próprio repositório em `public/brand/` eram rejeitados.

---

## 2. Implementação Realizada

A correção foi aplicada de forma estritamente cirúrgica em `src/lib/dynamic-redirect.ts`:

1. **Separação Estrutural de Cabeçalho e Payload:**
   - A Data URI é dividida exatamente no primeiro delimitador de vírgula (`,`): `header` antes da vírgula, `payload` após a vírgula.
2. **Validação Estrita de MIME no Cabeçalho:**
   - O cabeçalho deve começar com `data:image/` e terminar com `;base64`.
   - Rejeição categórica de `"svg"`, `"xml"` ou `"html"` exclusivamente dentro da string do cabeçalho.
   - Allowlist estrita de MIME types raster suportados:
     - `data:image/png;base64`
     - `data:image/jpeg;base64`
     - `data:image/jpg;base64`
     - `data:image/webp;base64`
     - `data:image/gif;base64`
3. **Validação Estrutural do Payload Base64:**
   - Rejeição de payloads vazios;
   - Validação de conjunto de caracteres Base64 (`/^[A-Za-z0-9+/]+={0,2}$/`);
   - Rejeição de comprimentos com módulo inválido (`payload.length % 4 === 1`).
4. **Inspeção Segura de Magic Bytes:**
   - Decodifica no máximo 64 caracteres Base64 (até 48 bytes binários) em memória, sem decodificar a imagem inteira.
   - Valida deterministicamente a assinatura binária autêntica do formato declarado:
     - **PNG:** `89 50 4E 47 0D 0A 1A 0A` (8 bytes)
     - **JPEG:** `FF D8 FF` (3 bytes)
     - **WEBP:** `RIFF....WEBP` (12 bytes)
     - **GIF:** `GIF87a` ou `GIF89a` (6 bytes)
   - Isso bloqueia categoricamente qualquer ataque de MIME spoofing (ex: `<script>` ou `<svg>` disfarçado de `data:image/png;base64`).
5. **Hardening de URLs Remotas HTTP/HTTPS:**
   - Utilização do parser nativo `new URL()`;
   - Rejeição de `userinfo` (`user:password@host`);
   - Restrição a portas padrão de web (80, 443, 8080);
   - Bloqueio de `localhost` e loopback (`127.0.0.0/8`, `::1`);
   - Bloqueio de IPs privados (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`);
   - Bloqueio de link-local e metadados de nuvem (`169.254.0.0/16`, `fe80::/10`);
   - Allowlist segura de domínios remotos autorizados (`*.supabase.co`, `*.googleusercontent.com`, `*.qrmasterdigital.com`, `*.vercel.app`) com checagem estrutural estrita (`.endsWith()`), eliminando host spoofing (`trusted.supabase.co.attacker.com`).

---

## 3. Arquivos Alterados

1. `src/lib/dynamic-redirect.ts` — Implementação cirúrgica de `isSafeImageUrl()`, `getInitialBytesFromBase64()` e `isAllowedRemoteImageHost()`.
2. `tests/test-logo-validation.ts` — Criação da suíte oficial de testes de regressão de segurança para logos.

---

## 4. Comportamento Antigo vs. Novo

| Cenário | Comportamento Anterior (Bug) | Comportamento Novo (Fix Cirúrgico) |
|---|---|---|
| **PNG raster com "svg" no Base64** | Rejeitado (400 Bad Request) | **Aprovado (200 OK)** |
| **PNG com metadados XMP ("xml" no Base64)** | Rejeitado (400 Bad Request) | **Aprovado (200 OK)** |
| **PNG com "html" no Base64** | Rejeitado (400 Bad Request) | **Aprovado (200 OK)** |
| **10 PNGs de Marca em `public/brand/`** | 8 Rejeitados / 2 Aprovados | **10/10 Aprovados (100%)** |
| **SVG Data URI (`data:image/svg+xml`)** | Bloqueado | **Bloqueado** |
| **HTML/Script disfarçado de PNG** | Bloqueado por substring | **Bloqueado por Magic Bytes** |
| **Localhost / 127.0.0.1** | Permitido (vulnerável) | **Bloqueado** |
| **IP Privado / 169.254.169.254** | Permitido (vulnerável) | **Bloqueado** |
| **Userinfo (`user@attacker.com`)** | Permitido (vulnerável) | **Bloqueado** |
| **Host spoofing (`supabase.co.attacker.com`)** | Permitido (vulnerável) | **Bloqueado** |
| **Supabase Storage legítimo** | Permitido | **Permitido** |
| **Avatares Google OAuth** | Permitido | **Permitido** |

---

## 5. Matriz Completa de Testes Determinísticos [A] a [Y]

Executados na suíte `tests/test-logo-validation.ts`:

- [A] PNG Data URI legítimo => **TRUE (PASS)**
- [B] PNG Data URI legítimo cujo Base64 contém literalmente "svg" => **TRUE (PASS)**
- [C] PNG Data URI legítimo cujo Base64 contém literalmente "xml" (Adobe XMP) => **TRUE (PASS)**
- [D] PNG Data URI legítimo cujo Base64 contém literalmente "html" => **TRUE (PASS)**
- [E] JPEG Data URI legítimo => **TRUE (PASS)**
- [F] WEBP Data URI legítimo => **TRUE (PASS)**
- [G] SVG Data URI => **FALSE (PASS)**
- [H] SVG Base64 malicioso => **FALSE (PASS)**
- [I] data:text/html => **FALSE (PASS)**
- [J] data:application/xml => **FALSE (PASS)**
- [K] javascript: => **FALSE (PASS)**
- [L] blob: => **FALSE (PASS)**
- [M] URL malformada => **FALSE (PASS)**
- [N] Supabase Storage legítimo => **TRUE (PASS)**
- [O] localhost => **FALSE (PASS)**
- [P] 127.0.0.1 => **FALSE (PASS)**
- [Q] 169.254.169.254 => **FALSE (PASS)**
- [R] 192.168.x.x => **FALSE (PASS)**
- [S] 10.x.x.x => **FALSE (PASS)**
- [T] 172.16-31.x.x => **FALSE (PASS)**
- [U] userinfo URL => **FALSE (PASS)**
- [V] hostname spoofing => **FALSE (PASS)**
- [W] payload Base64 inválido => **FALSE (PASS)**
- [X] payload vazio => **FALSE (PASS)**
- [Y] MIME falso: data:image/png;base64,<HTML> => **FALSE (PASS)**

---

## 6. Teste do Endpoint de Criação `POST /api/qr`

- Validação com logotipo raster legítimo com metadados: **Status 200 (Aprovado)**.
- Validação com logotipo SVG malicioso: **Status 400 com erro `"URL de logotipo inválida ou não permitida por motivos de segurança."` (Bloqueado)**.
- Validação sem logotipo (`logoUrl: null`): **Status 200 (Aprovado)**.

---

## 7. Regressão com Imagens Reais do Repositório

Testados os 10 arquivos oficiais em `public/brand/`:
1. `apple-touch-icon.png` (7.564 bytes) -> **PASS**
2. `favicon-16.png` (282 bytes) -> **PASS**
3. `favicon-192.png` (8.370 bytes) -> **PASS**
4. `favicon-32.png` (636 bytes) -> **PASS**
5. `favicon-512.png` (45.746 bytes) -> **PASS**
6. `logo-dark.png` (47.505 bytes) -> **PASS**
7. `logo-horizontal-dark.png` (47.505 bytes) -> **PASS**
8. `logo-horizontal-light.png` (45.746 bytes) -> **PASS**
9. `logo-light.png` (45.746 bytes) -> **PASS**
10. `symbol.png` (45.746 bytes) -> **PASS**

Resultado: **10/10 PASS (100% de sucesso vs. 20% antes da correção)**.

---

## 8. Análise SSRF e Mapeamento de Sinks

Auditamos todos os pontos de consumo de `logoUrl` e `avatarUrl` no backend:
- Ambos os campos são exclusivamente armazenados no banco de dados e repassados para componentes de apresentação no cliente (`<img>` e `<image href=...>`).
- **Nenhum sink server-side realiza `fetch()`, `axios` ou chamadas HTTP para `logoUrl` ou `avatarUrl`**.
- Mesmo assim, para garantir defesa em profundidade, URLs remotas HTTP/HTTPS foram estritamente isoladas para impedir o registro de destinos internos de loopback, ranges privados e manipulação de credenciais via userinfo.

---

## 9. Suítes de Regressão Executadas

1. `tests/test-logo-validation.ts`: **40/40 PASS**
2. `tests/test-image-content-security.ts`: **70/70 PASS**
3. `tests/test-xss-injection-defense.ts`: **110/111 PASS** (1 fail em contagem estática pré-existente de `dangerouslySetInnerHTML` do GA4)
4. `tests/test-ssrf-defense.ts`: **56/56 PASS**
5. `tests/test-qr-content.ts`: **93/93 PASS**
6. `tests/test-dynamic-qrs.ts`: **50/50 PASS**
7. `npx tsc --noEmit`: **0 erros TypeScript**
8. `npm run build`: **Build de produção compilado com sucesso (46 rotas)**

---

## 10. Respostas Obrigatórias da Revisão de Segurança

1. **Um PNG/JPEG/WEBP raster legítimo pode conter as strings "svg", "xml" ou "html" no Base64 sem ser rejeitado?**  
   **SIM**. A busca por essas strings no payload binário foi eliminada. A validação inspeciona apenas o cabeçalho MIME e autentica a integridade via Magic Bytes.

2. **SVG continua bloqueado pelo MIME?**  
   **SIM**. Qualquer cabeçalho contendo `svg` ou não listado na allowlist raster é rejeitado.

3. **HTML/XML continua bloqueado?**  
   **SIM**. Rejeitado estruturalmente no cabeçalho e pelo verificador de Magic Bytes.

4. **javascript: continua bloqueado?**  
   **SIM**. Bloqueado no filtro inicial de esquemas proibidos.

5. **blob: continua bloqueado?**  
   **SIM**. Bloqueado no filtro inicial de esquemas proibidos.

6. **localhost/IP privado continuam bloqueados conforme política implementada?**  
   **SIM**. Bloqueados via parser e análise numérica de octetos IPv4/IPv6.

7. **spoofing de hostname continua bloqueado?**  
   **SIM**. Comparação de domínio exige correspondência exata ou sufixo com ponto (`.endsWith(".supabase.co")`), neutralizando domínios como `supabase.co.attacker.com`.

8. **Supabase Storage legítimo continua aceito?**  
   **SIM**. Hostnames `*.supabase.co` são aceitos normalmente.

9. **Alguma proteção foi removida?**  
   **NÃO**. A segurança foi aprimorada com a adição de validação de Magic Bytes e bloqueio de SSRF/userinfo para URLs remotas.

10. **Existe algum novo sink SSRF?**  
    **NÃO**. Nenhuma chamada de rede de saída foi adicionada ao servidor.

---

## 11. Confirmação de Zero Alteração em Produção

- **Banco de produção:** 0 alterações
- **Prisma schema / migrations:** 0 alterações
- **Billing / Stripe / Mercado Pago:** 0 alterações
- **Quotas / Usuários:** 0 alterações
- **Git status:** Modificado exclusivamente `src/lib/dynamic-redirect.ts` e criado `tests/test-logo-validation.ts`.

---

LOGO SAVE BUG 02 — FIX VALIDATED LOCALLY — READY FOR REVIEW
