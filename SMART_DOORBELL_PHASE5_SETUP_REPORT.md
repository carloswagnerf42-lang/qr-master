# QR MASTER — SMART DOORBELL: RELATÓRIO DA FASE 5
## PREPARAÇÃO DE INFRAESTRUTURA E HOMOLOGAÇÃO FÍSICA

**Data:** 23 de Novembro de 2026  
**Ambiente:** Local / Homologação Controlada  
**Status Operacional:** PRONTO PARA CONFIGURAÇÃO DE CREDENCIAIS DEFINITIVAS  
**Segurança / Publicação:** ZERO DEPLOY EM PRODUÇÃO / ZERO MIGRAÇÃO REMOTA NO SUPABASE  

---

## 1. AUDITORIA DE CONFIGURAÇÃO EXISTENTE

Inspecionamos todo o fluxo de autenticação, sinalização, transmissão multimídia e push notifications do subsistema da Campainha Inteligente.

### 1.1 Mapeamento de Chaves VAPID (RFC 8292)
- **Frontend (Cliente PWA):**
  - **Arquivo:** `src/components/doorbell/PushNotificationToggle.tsx`
  - **Variável:** `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
  - **Uso:** Utilizada como `applicationServerKey` no método `serviceWorkerRegistration.pushManager.subscribe()`.
  - **Isolamento:** A chave pública é consumida exclusivamente pelo cliente para derivar a autorização de recebimento.
  - **Tratamento de Ausência:** Caso a variável não esteja preenchida no `.env`, o componente renderiza um banner amarelo informativo esclarecendo que as notificações push em segundo plano estão desativadas por ausência de chaves, permitindo o uso normal da chamada em primeiro plano sem erros de runtime.

- **Backend (Servidor Next.js):**
  - **Arquivos:** `src/lib/doorbell/vapid.ts` e `src/lib/doorbell/push.ts`
  - **Variável:** `VAPID_PRIVATE_KEY` e `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
  - **Uso:** Utilizadas para assinar criptograficamente (ECDSA sobre a curva NIST P-256 com SHA-256) os headers `Authorization: vapid t=...` enviados aos endpoints de push (Google FCM, Apple Push Notification service, Mozilla autopush) conforme a RFC 8292.
  - **Isolamento:** A variável `VAPID_PRIVATE_KEY` **não possui** o prefixo `NEXT_PUBLIC_`, permanecendo rigorosamente isolada no runtime Node.js do servidor. O bundle JavaScript enviado ao navegador não contém qualquer menção ou fragmento da chave privada.

### 1.2 Mapeamento de Credenciais TURN / ICE (RFC 5766 / RFC 7635)
- **Serviço de Resolução ICE:**
  - **Arquivo:** `src/lib/doorbell/webrtc.ts` (`getIceServers`)
  - **Consumo:** Acionado no endpoint `src/app/api/doorbell/public/[slug]/call/route.ts` ao inicializar a sessão de chamada.
  - **Esquemas Suportados:**
    - `stun:` (Porta padrão 19302) — fallback ativo para desenvolvimento.
    - `turn:... transport=udp` (Porta padrão 3478) — baixa latência em redes convencionais.
    - `turn:... transport=tcp` (Porta 3478 ou 80) — travessia de firewalls corporativos restritivos.
    - `turns:... transport=tcp` (Porta 5349 ou 443 com TLS) — travessia segura em redes restritas com inspeção profunda de pacotes (DPI).
  - **Mecanismos de Autenticação:**
    - *Credenciais Estáticas:* `WEBRTC_TURN_USERNAME` e `WEBRTC_TURN_CREDENTIAL`.
    - *Credenciais Efêmeras / Dinâmicas (RFC 7635):* Ativadas automaticamente caso `WEBRTC_TURN_SECRET` seja fornecido. Gera um username com timestamp de expiração (`${expiry}:${callId}`) e calcula a credencial via HMAC-SHA1 Base64, impedindo o vazamento de credenciais reutilizáveis entre sessões.

---

## 2. PROCEDIMENTO SEGURO DE CONFIGURAÇÃO VAPID

Para evitar a regeneração acidental a cada inicialização (o que invalidaria todas as assinaturas push dos dispositivos já registrados), implementamos um gerador definitivo independente de dependências externas.

### 2.1 Script Utilitário
- **Arquivo:** `scripts/generate-vapid-keys.ts`
- **Comando:** `npx tsx scripts/generate-vapid-keys.ts`
- **Garantias Técnicas:**
  1. Utiliza a API nativa `crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" })`.
  2. Produz chave pública não comprimida de 65 bytes (prefixo `0x04` + 32 bytes coordenadas X e Y) codificada em `base64url`.
  3. Produz chave privada escalar de 32 bytes codificada em `base64url`.
  4. Executa verificação matemática bit a bit via ECDH antes da exibição para assegurar consistência do par.
  5. Não sobrescreve chaves existentes sem confirmação explícita.
  6. Não grava segredos no log do sistema ou no histórico de build.

### 2.2 Validador Criptográfico de Consistência
Criamos a função `validateVapidPair(publicKey, privateKey)` em `src/lib/doorbell/vapid.ts`. Ela deriva a chave pública da chave privada através de `crypto.createECDH("prime256v1")` e compara com a chave pública cadastrada. Se o desenvolvedor configurar uma chave privada de um par e a chave pública de outro, a aplicação acusa erro imediato no diagnóstico sem tentar enviar requisições inválidas às operadoras de push.

---

## 3. ESPECIFICAÇÃO DE REQUISITOS TURN PARA REDES MÓVEIS (4G/5G)

### 3.1 Necessidade Técnica (NAT Simétrico / CGNAT)
Operadoras de telefonia celular no Brasil (Vivo, Claro, TIM) utilizam CGNAT (Carrier-Grade NAT) simétrico agressivo. Dois celulares conectados diretamente via 4G/5G **não conseguem** estabelecer conexão WebRTC direta ponto a ponto utilizando apenas STUN (que apenas descobre o IP externo reflexivo, mas não abre porta bidirecional previsível).

O servidor TURN atua como relay de mídia intermediário com IP público direto:
```
[ Visitante 4G (CGNAT) ] ---> [ Servidor TURN Relay (IP Público) ] <--- [ Morador Wi-Fi / 4G ]
                               (Portas 3478 UDP/TCP ou 5349 TURNS)
```

### 3.2 Opções Recomendadas de Serviço TURN
1. **Metered.ca (Recomendação Inicial de Homologação):**
   - Oferece 50 GB/mês gratuitos para desenvolvimento.
   - Fornece suporte simultâneo a UDP, TCP e TURNS sobre TLS (porta 443).
   - Suporta chave secreta para geração de credenciais efêmeras RFC 7635.
2. **Twilio Network Traversal Service:**
   - Cobrança por GB trafegado, alta redundância global com servidores na América do Sul (São Paulo).
3. **Coturn Auto-Hospedado (Infraestrutura Própria):**
   - Instalação em VPS (Ubuntu / Debian) com IP público dedicado.
   - Configuração de certificados Let's Encrypt para suporte a TURNS na porta 5349.

---

## 4. AUDITORIA DE SEGURANÇA E ISOLAMENTO LOCAL

Verificamos rigorosamente todas as regras de integridade e isolamento:

| Requisito de Isolamento | Status | Evidência Técnica |
| :--- | :---: | :--- |
| **Banco Remoto Supabase** | **INTACTO** | Nenhuma conexão ou migração remota disparada. |
| **Migrações em Produção** | **ZERO EXECUÇÃO** | `prisma migrate deploy` não foi executado no Supabase. |
| **Cotas de Criação FREE / PRO** | **PRESERVADAS** | Validadas pelas suítes `test-product-quota-ux.ts` e `test-smart-doorbell.ts`. |
| **Renovação de Ciclos e Ledger** | **INTACTO** | Nenhuma alteração nas tabelas `Subscription` ou `QRCodeCreationUsage`. |
| **Gateways (Stripe e Mercado Pago)** | **INTACTO** | Arquivos de checkout, webhooks e idempotência sem alterações. |
| **Exposição de Segredos no Git** | **SEGURO** | `.env` e `.env.local` constam no `.gitignore` e não há segredos nos commits. |
| **Travamento de Portão** | **TRAVADO** | `GateController` retorna rigidamente `DISABLED_PHASE_1`. |

---

## 5. RESULTADOS DAS VALIDAÇÕES TÉCNICAS

Executamos a bateria completa de validações em ambiente local:

### 5.1 Compilação Estática TypeScript
```bash
npx tsc --noEmit
# Saída: Código 0 (Zero erros de compilação ou inconsistência de tipos)
```

### 5.2 Validação de Esquema Prisma
```bash
npx prisma validate
# Saída: The schema at prisma\schema.prisma is valid 🚀
```

### 5.3 Suíte da Campainha Inteligente (`tests/test-smart-doorbell.ts`)
```
==========================================================
🔔 SUÍTE DE TESTES: CAMPAINHA INTELIGENTE (FASE 1)
==========================================================
▶ 1. Testando Motor de Horário de Silêncio:                ✓ 6/6 PASS
▶ 2. Testando Política de Segurança do Portão (Fase 1):    ✓ 3/3 PASS
▶ 3. Testando Configuração de Servidores ICE (STUN/TURN):  ✓ 3/3 PASS
▶ 4. Testando Sinalização WebRTC e LastEventId:           ✓ 7/7 PASS
▶ 5. Testando Controle Atômico de Concorrência:            ✓ 6/6 PASS
▶ 6. Testando Proteção de PII na API Pública (LGPD):       ✓ 7/7 PASS
▶ 7. Testando Regra de Negócio de Preservação de Cotas:    ✓ 5/5 PASS
▶ 8. Testando Criptografia VAPID (NIST P-256):            ✓ 7/7 PASS
▶ 9. Testando Servidores ICE e TURN RFC 7635:              ✓ 11/11 PASS
==========================================================
TOTAL DE TESTES: 55 | APROVADOS: 55 | FALHAS: 0
==========================================================
```

### 5.4 Simulação de Ciclo de Vida de Videochamada (`tests/test-lifecycle-simulation.ts`)
```
==========================================================
🔄 SIMULAÇÃO DE CICLO DE VIDA COMPLETO (DISP A & DISP B)
==========================================================
▶ 1. Visitante aciona a campainha (Dispositivo A)          ✓ 2/2 PASS
▶ 2. Morador atende a chamada (Dispositivo B)              ✓ 2/2 PASS
▶ 3. Visitante envia SDP Offer (Dispositivo A)             ✓ 1/1 PASS
▶ 4. Morador responde com SDP Answer (Dispositivo B)       ✓ 1/1 PASS
▶ 5. Troca contínua de Candidatos ICE                      ✓ 2/2 PASS
▶ 6. Auditoria da Sequência de Mensagens no Buffer         ✓ 7/7 PASS
▶ 7. Encerramento da Chamada                               ✓ 2/2 PASS
==========================================================
TOTAL DE TESTES DO CICLO: 17 | APROVADOS: 17 | FALHAS: 0
==========================================================
```

### 5.5 Regressão do Sistema Geral QR MASTER (`tests/run-tests.ts`)
- **Total de Asserções:** 36/36 aprovadas.
- **Módulos Validados:** Pix BR Code EMV, vCard, Sanitização de Storage, LGPD Hashing, Anti-Path Traversal.
- **Validação de Logotipos:** 40/40 asserções aprovadas em `test-logo-validation.ts`.
- **Validação de Cotas de Produto:** 22/22 asserções aprovadas em `test-product-quota-ux.ts`.

---

## 6. PENDÊNCIAS EXCLUSIVAS PARA TESTE FÍSICO COM DOIS CELULARES

Para executar o teste prático de dois celulares em redes móveis (4G/5G com Wi-Fi), restam unicamente as seguintes definições externas fornecidas pelo operador:

1. **Par VAPID Definitivo:**
   - Executar localmente `npm run generate-vapid` e preencher no `.env`:
     - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
     - `VAPID_PRIVATE_KEY`
2. **Serviço TURN Credenciado:**
   - Contratar/configurar as credenciais reais no `.env` (ex: Metered ou Coturn):
     - `WEBRTC_TURN_URLS`
     - `WEBRTC_TURN_USERNAME` e `WEBRTC_TURN_CREDENTIAL` (ou `WEBRTC_TURN_SECRET`)
3. **Túnel HTTPS com Certificado Válido:**
   - Iniciar `ngrok http 3000` ou `cloudflared tunnel` para fornecer URL HTTPS válida nos dois smartphones.

---

> [!IMPORTANT]
> **Aviso de Conformidade:** Nenhuma modificação foi enviada para produção, nenhum deploy Vercel foi acionado e nenhuma tabela do Supabase remoto foi alterada. Todo o ambiente de homologação e infraestrutura permanece preparado localmente aguardando autorização.
