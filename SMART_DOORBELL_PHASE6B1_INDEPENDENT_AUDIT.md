# QR MASTER — FASE 6B.1: AUDITORIA TÉCNICA INDEPENDENTE DO ADAPTADOR CLOUDFLARE TURN

> **Data da Auditoria:** 28 de Novembro de 2026  
> **Status:** Concluída  
> **Parecer Final:** **APROVADO COM RESSALVAS**  
> **Ambiente Avaliado:** Código-fonte e arquitetura local da Campainha Inteligente (Smart Doorbell)

---

## 1. ESCOPO E OBJETIVO DA AUDITORIA

Esta auditoria técnica independente examinou detalhadamente a implementação da **Fase 6B** (suporte ao provedor Cloudflare Realtime TURN) com o objetivo de verificar se o código está correto, seguro, resiliente e tecnicamente preparado para receber credenciais reais da Cloudflare, sem realizar alterações em arquivos ou configurações neste momento.

### Arquivos Inspecionados:
1. `src/lib/doorbell/cloudflare-turn.ts` (Adaptador isolado Cloudflare TURN)
2. `src/lib/doorbell/webrtc.ts` (Fábrica ICE e diagnósticos WebRTC)
3. `src/app/api/doorbell/public/[slug]/call/route.ts` (Endpoint público de chamada do visitante)
4. `src/app/api/doorbell/calls/[callId]/ice-config/route.ts` (Endpoint protegido de configuração ICE para participantes)
5. `src/lib/rate-limit.ts` (Mecanismo central de limitação de taxa)
6. `tests/test-cloudflare-turn.ts` (Suíte automatizada de testes do adaptador)
7. `.env.example` (Especificação e documentação de variáveis de ambiente)
8. `src/app/doorbell/[slug]/page.tsx` (Componente de chamada do visitante)
9. `src/components/doorbell/IncomingCallModal.tsx` (Componente de atendimento do morador)

---

## 2. RESULTADO DETALHADO POR CATEGORIA DE VERIFICAÇÃO

### 2.1 Integração Cloudflare Realtime TURN

| Item Verificado | Resultado | Evidência no Código | Detalhamento Técnico |
| :--- | :---: | :--- | :--- |
| **Endpoint Oficial e Método HTTP** | **CONFORME** | `cloudflare-turn.ts:42, 110, 119` | Endpoint base `https://rtc.live.cloudflare.com/v1/turn/keys/{TURN_KEY_ID}/credentials/generate-ice-servers` com método `POST` e `encodeURIComponent` no `keyId`. |
| **Autenticação Bearer no Backend** | **CONFORME** | `cloudflare-turn.ts:121` | Enviado exclusivamente via cabeçalho `Authorization: Bearer ${apiToken}` em requisição server-side Node.js. |
| **Proteção de Segredos Mestres** | **CONFORME** | `cloudflare-turn.ts:84-85, 95-96`<br>`.env.example:69-70` | As variáveis `CLOUDFLARE_TURN_KEY_ID` e `CLOUDFLARE_TURN_API_TOKEN` não possuem prefixo `NEXT_PUBLIC_` e jamais são repassadas ao browser. |
| **Validação de Estrutura da Resposta** | **CONFORME** | `cloudflare-turn.ts:151-213` | Parse JSON protegido em bloco `try/catch`. Valida se `iceServers` é um array não-vazio e itera filtrando URLs válidas, separando STUN e validando presença obrigatória de `username` e `credential` para servidores TURN (`hasValidTurn`). |
| **Timeout e Tratamento de Erros** | **CONFORME** | `cloudflare-turn.ts:43, 112-116, 225-231` | Implementa `AbortController` com timeout configurável (padrão 5000ms). Trata status específicos (401, 403, 429, 500/503) com mensagens sanitizadas. |
| **Validação e Clamping de TTL** | **CONFORME** | `cloudflare-turn.ts:49-63, 124` | Função `resolveCloudflareTtl` limita o TTL entre o piso seguro de 60s e o teto seguro de 86400s (24h), assumindo 3600s como padrão. Envia `{ ttl }` no corpo da requisição. |
| **Credenciais Temporárias Efêmeras** | **CONFORME** | `cloudflare-turn.ts:215-221` | O navegador recebe apenas credenciais temporárias emitidas pela Cloudflare com tempo de expiração vinculado ao TTL. Nenhuma credencial estática permanente é gerada pelo adaptador. |
| **Isolamento de Credenciais por Chamada** | **CONFORME** | `cloudflare-turn.ts:13, 92` | Não há cache em memória ou banco global de credenciais. Cada chamada recebe credenciais isoladas. |

---

### 2.2 Arquitetura WebRTC e Consumo no Frontend

| Item Verificado | Resultado | Evidência no Código | Detalhamento Técnico |
| :--- | :---: | :--- | :--- |
| **Utilização de `getIceServersAsync` nos Dois Fluxos** | **CONFORME** | `call/route.ts:107`<br>`ice-config/route.ts:79` | Ambos os fluxos (início de chamada do visitante e atendimento do morador) invocam `await getIceServersAsync(call.id)`. |
| **Entrega Estrutural ao `RTCPeerConnection`** | **CONFORME** | `doorbell/[slug]/page.tsx:158`<br>`IncomingCallModal.tsx:174` | Ambos os clientes instanciam `new RTCPeerConnection(iceConfig)`. O formato `{ iceServers: [...], iceTransportPolicy: "all" }` atende nativamente à especificação W3C `RTCConfiguration`. |
| **Fallback Resiliente para STUN/Coturn** | **CONFORME COM RESSALVA** | `webrtc.ts:106-110` | Se a API da Cloudflare falhar ou retornar erro, `getIceServersAsync` emite `console.warn` e retorna a configuração síncrona `getIceServers(callId)` (Google STUN / Coturn). **Ressalva:** A falha é mascarada para o cliente, que recebe HTTP 200 contendo apenas STUN, sem cabeçalho ou sinalização de degradação. Em redes móveis restritas, a chamada falhará silenciosamente no handshake ICE. |
| **Distinção de Provedores e Transportes** | **CONFORME** | `webrtc.ts:122-191` | `getTurnDiagnostics()` reporta separadamente `provider: "cloudflare"`, `provider: "coturn"` e `provider: "stun"`, além dos transportes cliente-servidor `UDP`, `TCP` e `TLS`, sem qualquer afirmação de relé TCP ponta-a-ponta RFC 6062. |
| **Tratamento de ICE Restart e Reconexão de Mídia** | **NÃO IMPLEMENTADO** | `doorbell/[slug]/page.tsx`<br>`IncomingCallModal.tsx` | Não existem listeners de `oniceconnectionstatechange` nem chamadas a `pc.restartIce()`. Caso o dispositivo troque de rede (ex: Wi-Fi para 4G/5G) durante a ligação, a sessão de mídia WebRTC é interrompida sem recuperação automática. |

---

### 2.3 Segurança, Autorização e Rate Limiting

| Item Verificado | Resultado | Evidência no Código | Detalhamento Técnico |
| :--- | :---: | :--- | :--- |
| **Rate-Limit Aplicado nos Endpoints** | **CONFORME COM RESSALVA** | `call/route.ts:22-29`<br>`ice-config/route.ts:19-25` | Ambos os endpoints utilizam `checkRateLimit(clientIp, "scan")`. **Ressalva:** A ação `"scan"` possui limite de 60 requisições/minuto configurado para escaneamento de QR Code. Permitir até 60 requisições/min para emissão de credenciais TURN por IP é excessivamente permissivo e pode consumir cotas da Cloudflare rapidamente sob ataque. |
| **Proteção Contra Abuso no Endpoint Público** | **CONFORME COM RESSALVA** | `call/route.ts:61-74` | Previne chamadas simultâneas duplicadas para a mesma campainha checando status `RINGING` nos últimos 60s (retorna HTTP 409). **Ressalva:** Um agente malicioso conhecendo múltiplos slugs de campainhas pode gerar chamadas paralelas e forçar emissões na Cloudflare até o teto do IP. |
| **Isolamento Entre Chamadas** | **CONFORME** | `ice-config/route.ts:28-41, 54-76` | Validação estrita por `callId`. Bloqueio de acesso cruzado: token da Chamada A não acessa Chamada B; morador da Campainha 1 não acessa chamadas da Campainha 2. |
| **Validação de Ciclo de Vida da Chamada** | **CONFORME** | `ice-config/route.ts:44-49` | Chamadas em status `ENDED`, `DECLINED` ou `MISSED` são rejeitadas imediatamente com `HTTP 410 Gone`, impedindo emissão de credenciais para sessões inativas. |
| **Autorização de Visitante e Morador** | **CONFORME** | `ice-config/route.ts:54-76` | Visitante deve fornecer `sessionToken` idêntico ao registrado na criação (32 bytes criptográficos aleatórios via `crypto.randomBytes(32).toString("hex")`). Morador deve possuir sessão ativa autenticada e ser proprietário (`userId`) ou morador autorizado (`residents`). |
| **Redação de Credenciais em Logs** | **CONFORME** | `cloudflare-turn.ts:131-140, 225-238`<br>`webrtc.ts:106-110, 127-140` | Nenhum log ou mensagem de erro concatena o `apiToken`, `keyId` ou `credential`. As mensagens de diagnóstico e erro utilizam descrições abstratas e contadores booleanos. |

---

### 2.4 Qualidade dos Testes Automatizados

| Item Verificado | Resultado | Evidência no Código | Detalhamento Técnico |
| :--- | :---: | :--- | :--- |
| **Exercício do Código de Produção (Adaptador)** | **CONFORME** | `test-cloudflare-turn.ts:105-266` | A função de produção `requestCloudflareTurnCredentials` é chamada diretamente com injeção de `fetchFn`, validando todos os ramos de execução, status HTTP (200, 401, 403, 429, 503), timeout, JSON corrompido e ausência de campos. |
| **Exercício do Código de Produção (WebRTC)** | **CONFORME** | `test-cloudflare-turn.ts:374-429` | Testa diretamente `getIceServersAsync`, `getIceServers` e `getTurnDiagnostics`. |
| **Testes de Autorização e Acesso Cruzado** | **RESSALVA TÉCNICA** | `test-cloudflare-turn.ts:284-367` | Os cenários 9, 10, 11 e 12 da suíte de testes utilizam uma função inline simulada (`evaluateIceConfigAccess`) dentro do próprio arquivo de teste em vez de importar e disparar requisições contra o Route Handler de `ice-config/route.ts`. A lógica avaliada está idêntica à da rota, mas o teste automatizado unitário não valida o middleware/NextRequest real. |
| **Cobertura de Concorrência e Falha Prolongada** | **NÃO COBERTO** | `test-cloudflare-turn.ts` | Todos os testes rodam de forma sequencial. Não há teste de carga concorrente (ex: 50 requisições paralelas) nem circuit breaker para indisponibilidade persistente da Cloudflare. |

---

## 3. CLASSIFICAÇÃO DOS PROBLEMAS IDENTIFICADOS

### 3.1 Problemas Críticos (Nível P0 — Blocker)
> *Nenhum problema crítico identificado.* O código não possui brechas que exponham credenciais mestre, não vaza PII, não permite burla de autenticação e não quebra a retrocompatibilidade com Coturn e STUN.

---

### 3.2 Problemas Altos (Nível P1 — Requer Atenção Antes de Produção)

#### [ALTO-01] Desacoplamento dos Cenários de Autorização na Suíte de Testes
- **Localização:** `tests/test-cloudflare-turn.ts:284-293`
- **Diagnóstico:** Os cenários 9 a 12 validam a política de autorização (visitante, morador, acesso anônimo e acesso cruzado) através de uma função auxiliar interna do arquivo de teste (`function evaluateIceConfigAccess(...)`), e não através da execução direta do Route Handler de `src/app/api/doorbell/calls/[callId]/ice-config/route.ts`.
- **Impacto:** Se o arquivo `route.ts` for acidentalmente alterado no futuro para aceitar requisições sem validação de sessão, a suíte `test-cloudflare-turn.ts` continuará passando (falso positivo).
- **Correção Recomendada:** Criar um teste de integração que importe diretamente a função `GET` de `src/app/api/doorbell/calls/[callId]/ice-config/route.ts` e forneça instâncias simuladas de `NextRequest` com mocks do Prisma e `getSession`.

---

### 3.3 Problemas Médios (Nível P2 — Melhorias Importantes de Resiliência)

#### [MÉDIO-01] Compartilhamento do Namespace de Rate Limiting "scan" (60 req/min)
- **Localização:** `src/app/api/doorbell/public/[slug]/call/route.ts:22` e `src/app/api/doorbell/calls/[callId]/ice-config/route.ts:19`
- **Diagnóstico:** Ambos os endpoints aplicam `checkRateLimit(clientIp, "scan")`. O limitador `"scan"` foi dimensionado para leitura rápida de QR Codes no mundo físico (`maxAttempts: 60`, `windowSeconds: 60`).
- **Impacto:** Um IP individual pode solicitar até 60 emissões de credenciais Cloudflare TURN por minuto. Embora o bloqueio de chamadas simultâneas (`activeCall` em `RINGING`) mitigue o impacto em uma mesma campainha, um invasor que alterne entre slugs conhecidos pode drenar cotas da API da Cloudflare. Além disso, leituras de QR Code legítimas pelo mesmo IP concorrem na mesma cota de rate limit.
- **Correção Recomendada:** Criar uma ação dedicada no `src/lib/rate-limit.ts` (ex: `doorbellCall: { maxAttempts: 10, windowSeconds: 60 }` e `iceConfig: { maxAttempts: 15, windowSeconds: 60 }`).

#### [MÉDIO-02] Fallback Silencioso para STUN sem Telemetria ou Notificação ao Cliente
- **Localização:** `src/lib/doorbell/webrtc.ts:106-110`
- **Diagnóstico:** Caso a requisição para a Cloudflare falhe (token expirado, 429 ou timeout de 5s), o backend emite apenas um `console.warn` e retorna a lista padrão de servidores STUN com HTTP 200.
- **Impacto:** O navegador não sabe que o TURN falhou. Em redes celulares 4G/5G com CGNAT Simétrico (onde STUN não atravessa), o visitante e o morador tentarão conectar, a tela ficará em "Tocando..." ou "Conectando...", e a chamada cairá por timeout de 45s ("NO_ANSWER"), sem que o usuário ou o suporte técnico compreendam a causa raiz.
- **Correção Recomendada:** Incluir um cabeçalho de resposta (ex: `x-turn-degraded: true`) ou uma flag de diagnóstico no payload JSON permitindo que o frontend registre métricas ou exiba um alerta caso a conexão WebRTC falhe.

#### [MÉDIO-03] Ausência de Tratamento de ICE Restart e Mudança de Rede
- **Localização:** `src/app/doorbell/[slug]/page.tsx` e `src/components/doorbell/IncomingCallModal.tsx`
- **Diagnóstico:** Não há monitoramento de `oniceconnectionstatechange` ou `onconnectionstatechange` nas instâncias de `RTCPeerConnection`.
- **Impacto:** Em testes ou uso real com celulares Android, se um aparelho transitar de Wi-Fi para 4G/5G durante a chamada, a conexão ICE entrará em estado `disconnected` ou `failed` e a mídia congelará permanentemente.
- **Correção Recomendada:** Adicionar listener para `pc.onconnectionstatechange` e, em caso de `failed`, solicitar nova oferta SDP com `pc.restartIce()`.

---

### 3.4 Problemas Baixos (Nível P3 — Otimizações)

#### [BAIXO-01] Emissão Duplicada de Credenciais na Mesma Chamada (Falta de Cache Local por `callId`)
- **Localização:** `src/lib/doorbell/cloudflare-turn.ts:92` e `src/lib/doorbell/webrtc.ts:97`
- **Diagnóstico:** Quando o visitante inicia a chamada (`/public/[slug]/call`), uma credencial temporária é gerada. Quando o morador atende (`/calls/[callId]/ice-config`), uma segunda chamada à API da Cloudflare é disparada.
- **Impacto:** Toda chamada atendida consome exatamente 2 requisições à API da Cloudflare. Não há problema de conectividade WebRTC (já que cada par autentica de forma independente no TURN), mas o volume de chamadas à API da Cloudflare é dobrado desnecessariamente.
- **Correção Recomendada:** (Opcional) Armazenar as credenciais geradas para a chamada em cache transitório de curta duração (ex: 2 minutos no Redis com a chave `doorbell:ice:{callId}`) para que ambos os participantes utilizem o mesmo pool efêmero durante a sessão.

#### [BAIXO-02] Ausência de Telemetria de Tipo de Candidato (`candidateType`) no Frontend
- **Localização:** `src/app/doorbell/[slug]/page.tsx` e `src/components/doorbell/IncomingCallModal.tsx`
- **Diagnóstico:** O frontend não consulta `pc.getStats()` para identificar se o par selecionado foi `host`, `srflx` ou `relay`.
- **Impacto:** Durante a fase de homologação física com dois celulares Android, os testadores não conseguirão confirmar visualmente se a mídia está fluindo via Cloudflare TURN ou via P2P direto sem abrir o `chrome://webrtc-internals`.
- **Correção Recomendada:** Em ambiente de homologação, expor no console ou em modal de debug os dados do `selectedCandidatePair`.

---

## 4. DIFERENÇAS ENTRE TESTES AUTOMATIZADOS E FUNCIONAMENTO COMPROVADO

É fundamental que o time técnico e a liderança compreendam a fronteira entre o que foi **matematicamente validado nos testes automatizados** e o que **ainda não foi comprovado em campo**:

| Capacidade | Status no Código | Comprovado em Teste? | Comprovado no Mundo Físico? |
| :--- | :---: | :---: | :---: |
| Montagem correta da URL e headers da Cloudflare | Implementado | **SIM** (via mockFetch) | **NÃO** (requer chamada com token real) |
| Tratamento de status 401, 403, 429, 500/503 | Implementado | **SIM** (via mockFetch) | **NÃO** |
| Timeout com AbortController | Implementado | **SIM** (50ms simulado) | **NÃO** |
| Fallback para Coturn/STUN em falha | Implementado | **SIM** | **NÃO** |
| Emissão de credenciais temporárias reais pela Cloudflare | Preparado | **NÃO** (mocks estáticos) | **NÃO** |
| Alocação de porta TURN e relay no PoP Cloudflare | Preparado | **NÃO** | **NÃO** |
| Travessia de NAT Simétrico em operadoras celulares (Claro, Vivo, TIM) | Preparado | **NÃO** | **NÃO** |
| Áudio e vídeo bidirecional entre dois celulares Android | Preparado | **NÃO** | **NÃO** |
| Comportamento em troca de rede (Wi-Fi ➔ 4G) | Ausente ICE restart | **NÃO** | **NÃO** |

> [!WARNING]
> **Aviso de Rigor Metodológico**:  
> A aprovação em 53/53 testes automatizados comprova exclusivamente a solidez da lógica do adaptador e a conformidade das interfaces TypeScript. Ela **NÃO substitui nem comprova** a conectividade WebRTC no mundo real. Nenhuma homologação física ou prontidão para produção deve ser declarada antes dos testes em campo com aparelhos reais sob túnel HTTPS.

---

## 5. RECOMENDAÇÕES PARA A PRÓXIMA FASE (FASE 6C)

Sem alterar nenhum código nesta etapa, recomendam-se as seguintes ações para a Fase 6C (Homologação Física):

1. **Configuração Exclusiva em Ambiente Local (`.env.local` não commitado):**
   - Inserir `CLOUDFLARE_TURN_KEY_ID` e `CLOUDFLARE_TURN_API_TOKEN` gerados no Cloudflare Dashboard (`Realtime / Calls > TURN Keys`).
   - Definir `DOORBELL_TURN_PROVIDER=cloudflare`.
   - Garantir que `.env.local` permaneça estritamente no `.gitignore`.

2. **Homologação via Túnel HTTPS Seguro:**
   - O Chrome no Android exige contexto seguro (`isSecureContext`) para conceder acesso à câmera e microfone (`navigator.mediaDevices.getUserMedia`).
   - Utilizar Cloudflare Tunnel (`cloudflared tunnel --url http://localhost:3000`) ou `ngrok` para disponibilizar uma URL HTTPS pública apontando para a máquina de desenvolvimento local.

3. **Matriz de Teste com Dois Aparelhos Android Reais:**
   - **Dispositivo A (Visitante):** Conectado em rede celular 4G/5G (dados móveis). Acessa a URL da campainha via QR Code ou navegador, concede permissão de câmera/microfone e toca a campainha.
   - **Dispositivo B (Morador):** Conectado em Wi-Fi doméstico/comercial. Recebe a chamada via modal ou dashboard, atende a ligação.
   - **Verificação via `chrome://webrtc-internals`:**
     - Abrir `chrome://webrtc-internals` no Chrome do Android ou conectar via depuração USB no Chrome Desktop (`chrome://inspect`).
     - Inspecionar a tabela de candidatos ICE e confirmar que o candidato selecionado (`selectedCandidatePair`) possui `remoteCandidateType: "relay"` ou `localCandidateType: "relay"` apontando para os endereços da Cloudflare (`turn.cloudflare.com`).
     - Avaliar áudio bidirecional, vídeo, latência percebida e ação de encerramento de chamada.

---

## 6. PARECER FINAL DA AUDITORIA

### Parecer: **APROVADO COM RESSALVAS**

**Justificativa:**
O adaptador Cloudflare Realtime TURN implementado na Fase 6B é tecnicamente sólido, respeita rigorosamente as regras de segurança (segredos restritos ao backend, isolamento de chamadas, redação em logs), não altera tabelas de banco, migrações, cotas ou módulos de faturamento comercial, e mantém 100% de compatibilidade retroativa com os servidores Coturn e STUN existentes.

As ressalvas apontadas (desacoplamento de testes na rota de autorização, rate limit compartilhado com scan de QR Code, ausência de ICE restart e fallback silencioso) são vulnerabilidades de resiliência e concorrência que **não impedem a inserção de credenciais de homologação local**, mas que devem ser tratadas e priorizadas antes da publicação em ambiente produtivo.

---
*Relatório gerado em conformidade com as diretrizes da Fase 6B.1 do projeto QR MASTER.*  
*Aguardando autorização expressa do operador para os próximos passos.*
