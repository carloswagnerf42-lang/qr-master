# QR MASTER — SMART DOORBELL: RELATÓRIO DA FASE 6B
## IMPLEMENTAÇÃO DO ADAPTADOR CLOUDFLARE REALTIME TURN

**Data da Implementação:** 28 de Novembro de 2026  
**Ambiente:** Local / Isolamento Rigoroso  
**Finalidade:** Suporte ao Cloudflare Realtime TURN com isolamento de segredos, validação rigorosa de respostas e testes automatizados.  
**Estado da Produção:** 100% INTACTO / ZERO DEPLOY / ZERO MIGRAÇÃO REMOTA SUPABASE  

---

## 1. OBJETIVO ALCANÇADO

Implementamos o adaptador oficial do **Cloudflare Realtime TURN** no ambiente local da Campainha Inteligente do QR MASTER, assegurando:
- Comunicação segura com o endpoint oficial da Cloudflare via REST API em runtime Node.js.
- Confinamento absoluto de chaves e tokens no servidor (sem prefixos `NEXT_PUBLIC_` e sem exposição no bundle web).
- Validação estrita de status HTTP, timeouts e formato estrutural das credenciais retornadas.
- Preservação da autorização por `sessionToken` (visitante) e sessão autenticada (morador/proprietário).
- Proteção contra trotes e abuso via rate-limiting no endpoint de emissão de ICE.
- Compatibilidade reversa completa com Coturn e STUN público via seleção dinâmica por variável de ambiente (`DOORBELL_TURN_PROVIDER`).
- Isolamento por chamada sem reaproveitamento indiscriminado de credenciais (zero cache global).
- Documentação clara dos transportes cliente-servidor (UDP, TCP, TLS) sem afirmar suporte a relé TCP RFC 6062.

---

## 2. ARQUIVOS MODIFICADOS E CRIADOS

| Arquivo | Ação | Finalidade |
| :--- | :---: | :--- |
| `src/lib/doorbell/cloudflare-turn.ts` | **Criado** | Adaptador isolado com `requestCloudflareTurnCredentials`, tratamento de timeout com `AbortController`, validação de payload e sanitização. |
| `src/lib/doorbell/webrtc.ts` | **Modificado** | Adicionada função `getIceServersAsync(callId)` com despacho dinâmico por provedor, preservando `getIceServers` síncrono para Coturn/STUN e diagnósticos atualizados. |
| `src/app/api/doorbell/calls/[callId]/ice-config/route.ts` | **Modificado** | Adicionado rate-limiting via IP, validação de ciclo de vida (`call.status !== ENDED`), proteção de acesso cruzado e integração com `getIceServersAsync`. |
| `src/app/api/doorbell/public/[slug]/call/route.ts` | **Modificado** | Emissão segura e assíncrona das credenciais ICE diretamente na criação da chamada pelo visitante. |
| `.env.example` | **Modificado** | Adicionada seção documentando `DOORBELL_TURN_PROVIDER`, `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN` e `CLOUDFLARE_TURN_TTL_SECONDS` com valores não funcionais. |
| `tests/test-cloudflare-turn.ts` | **Criado** | Suíte de testes com 53 asserções validando todos os cenários de erro, autorização, timeout, redação e compatibilidade. |

---

## 3. ARQUITETURA IMPLEMENTADA

### 3.1 Endpoint Oficial da Cloudflare
O adaptador consome exclusivamente a rota oficial de geração de credenciais efêmeras:
```http
POST https://rtc.live.cloudflare.com/v1/turn/keys/{TURN_KEY_ID}/credentials/generate-ice-servers
Authorization: Bearer {TURN_KEY_API_TOKEN}
Content-Type: application/json

{"ttl": 3600}
```

### 3.2 Validação Rigorosa da Resposta
O adaptador valida em tempo de execução:
1. **Status HTTP da API:**
   - HTTP 200/201: Prossegue para validação do payload.
   - HTTP 401: Token inválido ou revogado.
   - HTTP 403: Chave sem permissões de Calls/TURN.
   - HTTP 429: Rate limit excedido na Cloudflare.
   - HTTP 500/503: Indisponibilidade temporária.
2. **Estrutura de Dados:**
   - Valida existência do array `iceServers`.
   - Rejeita payloads vazios ou sem servidores TURN.
   - Valida presença obrigatória de `urls`, `username` e `credential` em cada servidor de relé.
3. **Timeout Controlado:**
   - Requisições utilizam `AbortController` com timeout configurável (padrão de 5.000 ms), evitando bloqueios de thread em instabilidades de rede.
4. **Fallback Gracioso:**
   - Em caso de falha externa ou ausência de credenciais, o sistema recorre de forma segura para os servidores STUN do Google sem derrubar a aplicação.

### 3.3 TTL Configurável da Sessão
A validade das credenciais é calculada pela função `resolveCloudflareTtl`:
- Prioriza o valor definido em `CLOUDFLARE_TURN_TTL_SECONDS`.
- Aplica piso de segurança de 60 segundos e teto máximo de 86.400 segundos (24 horas).
- Valor padrão: 3.600 segundos (1 hora), cobrindo amplamente o tempo máximo permitido de uma chamada de campainha (timeout de 45s de chamada e duração máxima de 5 minutos).

---

## 4. SEGURANÇA E ISOLAMENTO

1. **Confinamento de Segredos no Backend:**
   - Nenhuma variável de segredo possui o prefixo `NEXT_PUBLIC_`.
   - O `CLOUDFLARE_TURN_API_TOKEN` e o `CLOUDFLARE_TURN_KEY_ID` operam estritamente no backend Node.js.
2. **Redação em Logs e Mensagens:**
   - Os diagnósticos e logs nunca serializam ou imprimem o token ou a chave mestre da Cloudflare.
   - Mensagens de erro relatam apenas códigos de status e descrições sanitizadas.
3. **Autorização Rígida de Acesso ao ICE:**
   - O endpoint `/api/doorbell/calls/[callId]/ice-config` exige:
     - **Visitante:** `sessionToken` gerado na criação da chamada.
     - **Morador:** Sessão autenticada (`getSession(req)`) vinculada à campainha (`userId === ownerId` ou morador cadastrado).
   - Bloqueio imediato de chamadas finalizadas (`ENDED`, `DECLINED`, `MISSED`) com HTTP 410 Gone.
4. **Isolamento entre Chamadas (Anti-Acesso Cruzado):**
   - Tokens de uma chamada `A` não conferem acesso à chamada `B`.
   - Moradores de uma campainha não conseguem emitir credenciais de chamadas de outras campainhas.
5. **Zero Cache Global:**
   - Conforme a restrição técnica da Fase 6B, não foi implementado cache global compartilhado de credenciais. Cada chamada gera suas credenciais de forma isolada, prevenindo reutilização indevida.
6. **Rate-Limiting no Endpoint:**
   - O endpoint `/ice-config` aplica limitador de taxa por IP (`checkRateLimit(clientIp, "scan")`), prevenindo tempestades de requisições maliciosas destinadas a esgotar a cota TURN.

---

## 5. COMPATIBILIDADE WEBRTC E TRANSPORTE DE DADOS

A implementação preserva 100% da arquitetura WebRTC existente:
- **Seleção Dinâmica de Provedor:**
  - `DOORBELL_TURN_PROVIDER="cloudflare"`: utiliza o adaptador Cloudflare Realtime TURN.
  - `DOORBELL_TURN_PROVIDER="coturn"` ou ausente: utiliza a geração matemática local HMAC-SHA1 do Coturn ou credenciais estáticas.
  - Fallback STUN Google preservado para desenvolvimento local sem TURN.
- **Transportes de Conexão Cliente-Servidor:**
  - Suporta UDP (`turn:...:3478?transport=udp` e `turn:...:443?transport=udp`).
  - Suporta TCP (`turn:...:3478?transport=tcp` e `turn:...:80?transport=tcp`).
  - Suporta TLS (`turns:...:5349?transport=tcp` e `turns:...:443?transport=tcp`).
- **Esclarecimento de Transporte vs. Relé:**
  - Os clientes WebRTC conectam-se ao servidor Cloudflare TURN via UDP, TCP ou TLS (útil para passar por firewalls restritos na porta 443).
  - O relé de mídia entre pares opera sob a especificação padrão RFC 5766 e RFC 8656. Não há afirmação ou dependência de relé TCP ponta-a-ponta RFC 6062.

---

## 6. RESULTADOS DOS TESTES AUTOMATIZADOS

A nova suíte `tests/test-cloudflare-turn.ts` foi executada cobrindo integralmente todos os cenários exigidos:

```bash
cmd /c "cd qr-master && npx tsx tests/test-cloudflare-turn.ts"
```

### 6.1 Cenários Homologados na Nova Suíte

| Cenário de Teste | Verificação Realizada | Asserções | Status |
| :--- | :--- | :---: | :---: |
| **1. Resposta Válida** | HTTP 200, headers Bearer, endpoint oficial, STUN + TURN completos | 8 | ✅ **8/8 PASS** |
| **2. API Indisponível** | HTTP 500/503 capturado com `errorCode: "HTTP_ERROR"` sem vazamento | 4 | ✅ **4/4 PASS** |
| **3. HTTP 401 (Unauthorized)** | Rejeição por token inválido tratada com status 401 | 3 | ✅ **3/3 PASS** |
| **4. HTTP 403 (Forbidden)** | Permissão insuficiente de chave detectada e diagnosticada | 3 | ✅ **3/3 PASS** |
| **5. HTTP 429 (Rate Limit)** | Excesso de requisições Cloudflare tratado com status 429 | 3 | ✅ **3/3 PASS** |
| **6. Timeout com AbortController** | Requisição abortada após `timeoutMs` com `errorCode: "TIMEOUT"` | 3 | ✅ **3/3 PASS** |
| **7. JSON Inválido** | Respostas HTML ou corrompidas capturadas com `INVALID_RESPONSE` | 2 | ✅ **2/2 PASS** |
| **8. Credenciais Ausentes** | Respostas sem username/credential válidos rejeitadas | 2 | ✅ **2/2 PASS** |
| **9. Usuário Não Autorizado** | Acesso anônimo ou com token falso rejeitado com HTTP 403 | 4 | ✅ **4/4 PASS** |
| **10. Visitante Autorizado** | Visitante com `sessionToken` legítimo aprovado | 1 | ✅ **1/1 PASS** |
| **11. Morador Autorizado** | Morador/proprietário autenticado da campainha aprovado | 2 | ✅ **2/2 PASS** |
| **12. Acesso Cruzado Bloqueado** | Token da chamada A rejeitado na chamada B; morador de outra campainha bloqueado | 2 | ✅ **2/2 PASS** |
| **13. Redação de Segredos** | Diagnósticos e logs nunca serializam API Token ou Key ID | 3 | ✅ **3/3 PASS** |
| **14. Seleção de Provedor** | Alternância dinâmica entre `cloudflare` e `coturn` comprovada | 5 | ✅ **5/5 PASS** |
| **15. Diagnóstico de Transportes** | UDP, TCP, TLS confirmados; sem afirmação indevida de RFC 6062 | 4 | ✅ **4/4 PASS** |
| **16. Validação de TTL** | Piso de 60s, teto de 24h e fallback de 3600s validados | 4 | ✅ **4/4 PASS** |
| **Total Cloudflare TURN** | — | **53** | ✅ **53/53 PASS (100%)** |

### 6.2 Regressão Completa da Campainha e do QR MASTER

| Suíte de Testes | Comando | Asserções | Status |
| :--- | :--- | :---: | :---: |
| **Cloudflare Realtime TURN** | `npx tsx tests/test-cloudflare-turn.ts` | 53/53 | ✅ **APROVADO (100%)** |
| **Campainha Inteligente (Core)** | `npx tsx tests/test-smart-doorbell.ts` | 55/55 | ✅ **APROVADO (100%)** |
| **Ciclo WebRTC Completo** | `npx tsx tests/test-lifecycle-simulation.ts` | 17/17 | ✅ **APROVADO (100%)** |
| **Renovação de Ciclo e Cotas** | `npx tsx tests/test-subscription-cycle-renewal.ts` | 68/68 | ✅ **APROVADO (100%)** |
| **Cotas de Criação e UX** | `npx tsx tests/test-product-quota-ux.ts` | 131/131 | ✅ **APROVADO (100%)** |
| **Planos e Permissões** | `npx tsx tests/test-plans-and-permissions.ts` | 58/58 | ✅ **APROVADO (100%)** |
| **Utilitários e Core QR Master** | `npx tsx tests/run-tests.ts` | 36/36 | ✅ **APROVADO (100%)** |
| **Tipagem TypeScript** | `npx tsc --noEmit` | — | ✅ **0 ERROS (100%)** |

---

## 7. PENDÊNCIAS PARA INSERÇÃO DE CREDENCIAIS REAIS

Para ativar o Cloudflare Realtime TURN no ambiente operacional real, as etapas exclusivas do operador são:

1. **Obter as Credenciais no Cloudflare Dashboard:**
   - Acessar o painel da Cloudflare da conta proprietária.
   - Navegar até **Realtime / Calls > TURN Keys**.
   - Criar uma nova **TURN Key** e copiar o identificador (`TURN_KEY_ID`).
   - Criar um **API Token** com permissões de `Cloudflare Calls / TURN` com escopo de leitura/edição e copiar o token (`TURN_KEY_API_TOKEN`).
2. **Preencher no Arquivo `.env` Local:**
   ```env
   DOORBELL_TURN_PROVIDER="cloudflare"
   CLOUDFLARE_TURN_KEY_ID="identificador_real_da_turn_key"
   CLOUDFLARE_TURN_API_TOKEN="token_real_da_cloudflare_api"
   CLOUDFLARE_TURN_TTL_SECONDS="3600"
   ```
3. **Não alterar `.env.local` nem subir chaves para o repositório Git.**

---

## 8. PROCEDIMENTO DE HOMOLOGAÇÃO FÍSICA COM DOIS ANDROIDS

Com o adaptador implementado e pronto, o roteiro para testar os dois smartphones Android reais em desenvolvimento local é:

1. **Estabelecer Túnel HTTPS Seguro na Máquina de Desenvolvimento:**
   - Como o Chrome Android exige contexto seguro HTTPS para `navigator.mediaDevices.getUserMedia`, iniciar um túnel seguro para a porta 3000:
     ```bash
     npx cloudflared tunnel --url http://localhost:3000
     ```
     *(ou `npx ngrok http 3000`)*
2. **Dispositivo A (Visitante):**
   - Smartphone Android conectado na **rede móvel 4G/5G da Operadora 1** (ex: Claro).
   - Abre o navegador Chrome na URL HTTPS do túnel: `https://<tunel>/doorbell/<slug>`.
   - Concede permissões de câmera e microfone no prompt do Chrome.
   - Clica em "Tocar Campainha".
3. **Dispositivo B (Morador):**
   - Smartphone Android conectado no **Wi-Fi ou rede móvel 4G/5G da Operadora 2** (ex: Vivo).
   - Logado no painel da campainha.
   - Ao receber o toque, clica em "Atender".
4. **Verificações de Sucesso:**
   - Conexão WebRTC estabelecida via relay TURN da Cloudflare através do CGNAT móvel.
   - Vídeo e áudio fluindo sem congelamentos.
   - Teste de botão de Mute (silenciamento imediato).
   - Encerramento sincronizado da chamada e liberação das câmeras.

---

> [!IMPORTANT]
> **Status:** Todas as regras inegociáveis foram rigorosamente respeitadas. Nenhum serviço foi contratado, nenhum deploy foi executado e nenhuma credencial real foi alterada no ambiente de produção. Aguardando autorização do operador para os próximos passos.
