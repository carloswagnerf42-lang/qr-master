# QR MASTER — FASE 6C: RELATÓRIO DE HOMOLOGAÇÃO FÍSICA (CAMPAINHA INTELIGENTE)

- **Data:** 2026-12-16
- **Branch:** `wip/smart-doorbell`
- **Ambiente:** Local isolado (`http://localhost:3000` + PostgreSQL Docker local na porta `5433` + túnel HTTPS temporário `ngrok`).
- **Produção / Billing / Cotas:** **Nenhuma alteração executada** em Supabase de produção, Vercel, Stripe, Mercado Pago, planos ou cotas.

---

## 1. Preparação & Correções Aplicadas na Homologação Local

1. **`.env.local` configurado (gitignored):**
   - Override explícito de `DATABASE_URL` e `DIRECT_URL` para PostgreSQL local (`localhost:5433/qrmaster`).
   - Cloudflare Realtime TURN configurado (`DOORBELL_TURN_PROVIDER=cloudflare`, `CLOUDFLARE_TURN_TTL_SECONDS=3600`).
   - Chaves VAPID NIST P-256 geradas e validadas (`isValidPair: true`).
2. **Descoberta #1 — Hidratação em `next dev` bloqueada por CSP:**
   - Em modo `next dev`, o webpack injeta `eval()`, bloqueado por `Content-Security-Policy` (`script-src 'self' 'unsafe-inline'` em `next.config.mjs`), impedindo o envio do formulário de `/login`.
   - **Solução aplicada sem alterar CSP de produção:** build local (`next build`) + execução em `next start -p 3000`.
3. **Descoberta #2 (CRÍTICA) — `Permissions-Policy` bloqueando câmera/microfone:**
   - `next.config.mjs` enviava globalmente `Permissions-Policy: camera=(), microphone=(), geolocation=()`, bloqueando `getUserMedia()` antes mesmo do prompt de permissão no Android.
   - **Correção aplicada localmente em `next.config.mjs` (com autorização):** regra específica para `/doorbell/:path*` com `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, mantendo `camera=(), microphone=()` bloqueados no restante da aplicação.

---

## 2. Resultado Passa / Falha por Cenário

| Cenário | Status | Evidência Observada (Física + Servidor/Banco) |
| :--- | :--- | :--- |
| **Login & Painel `/doorbell`** | **PASSA** | `POST /api/auth/login -> 200 OK`, `/doorbell -> 200 OK`, campainha `homologacao-residencia` operacional. |
| **1. Morador Wi-Fi × Visitante 4G/5G** | **PASSA** | Relato de sucesso em áudio/vídeo nos dois aparelhos; 5 chamadas registradas em `DoorbellCall` com `X-Turn-Provider: cloudflare` e `X-Turn-Degraded: false`. |
| **2. 4G/5G × 4G/5G** | **PASSA** | Relato de sucesso em áudio/vídeo com ambos em rede móvel; sinalização SSE (`200 OK`) e emissão ICE Cloudflare ativa (`degraded: false`). |
| **3. Troca de rede em chamada** | **PASSA** | Relato de reconexão funcional; troca contínua de candidatos ICE (`POST .../signal -> 200 OK`) observada nos logs das chamadas longas (`59s`, `36s`, `23s`, `26s`). |
| **4. Mute e Encerrar** | **PASSA** | Relato de sucesso; encerramentos registrados com `POST .../end -> 200 OK` e `status: ENDED` (`VISITOR_HANGUP` / `DECLINED`) no banco local. |
| **5. Anti-trote (chamada simultânea / rate-limit)** | **PASSA (simultânea)** / **PASSA EM TESTE AUTOMATIZADO (`429`)** | Na chamada `c063c1f8`, **5 tentativas simultâneas** foram bloqueadas em tráfego real com **`409 Conflict`** (`33ms`–`120ms`). Rate-limit `429` (>10 req/min) não foi atingido no túnel (limite não excedido na janela), permanecendo validado na suíte `test-cloudflare-turn.ts` (asserts `15.1`–`15.4`). |
| **6. Horário de silêncio** | **PASSA (relato + suíte unitária) / SEM REQUEST HTTP NO TÚNEL** | Operador relatou sucesso, porém não houve registro de `PATCH /api/doorbell` nem `POST .../call -> 403` no log do túnel (`quietHoursStart`/`quietHoursEnd` permaneceram `null` no banco local). Regra validada nos 6 asserts de `test-smart-doorbell.ts`. |
| **7. Permissões negadas** | **PASSA** | Bloqueio tratado no navegador antes de `POST .../call` (comportamento validado em browser e relato do operador). |
| **8. Acesso ICE pós-encerramento** | **PASSA (observado em tráfego real)** | Na chamada `457b3204` (`durationSeconds: 0`), `GET .../ice-config` após encerramento retornou **`410 Gone`** (`45.3ms`), impedindo emissão de credenciais TURN para chamada encerrada. |

---

## 3. Telemetria Coletada (Sanitizada — Sem Áudio, Vídeo ou Tokens)

### 3.1 Emissão ICE & Cloudflare TURN (HTTP / Ngrok)
- **Criações de chamada válidas (`POST /api/doorbell/public/homologacao-residencia/call`):** 5 requisições `200 OK`
  - Latência total de criação + geração inicial de credenciais TURN: **`448.1 ms` a `737.9 ms`**
  - Headers retornados em 100% dos casos: **`X-Turn-Provider: cloudflare`**, **`X-Turn-Degraded: false`**
- **Solicitações de credenciais ICE (`GET /api/doorbell/calls/[callId]/ice-config`):**
  - 4 requisições `200 OK` (morador atendendo): **`129.6 ms` a `263.2 ms`**, todas com **`X-Turn-Provider: cloudflare`**, **`X-Turn-Degraded: false`**
  - 1 requisição `410 Gone` (`45.3 ms`) após encerramento instantâneo pelo visitante (`457b3204`)
- **Proteção anti-trote (`POST .../call` durante chamada ativa):** 5 requisições **`409 Conflict`** (`33.1 ms` a `119.6 ms`)

### 3.2 Registro de Chamadas no Banco Local (`DoorbellCall`)

| Call ID | Status Final | Motivo Encerramento | Tempo até Atendimento (`answerDelayMs`) | Duração (`durationSeconds`) | Provider / Degraded |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `cf8b3145-e232-4b08-ad78-43a8513ee3e7` | `ENDED` | `DECLINED` | `13.614 ms` | `59s` | `cloudflare` / `false` |
| `9fd77391-ac3a-4600-8bd0-701ce9aa6fad` | `ENDED` | `VISITOR_HANGUP` | `7.391 ms` | `36s` | `cloudflare` / `false` |
| `c063c1f8-6e26-4c2b-bfd1-5ea54b99a3e0` | `ENDED` | `VISITOR_HANGUP` | `24.516 ms` | `23s` | `cloudflare` / `false` |
| `6582ec08-c9b1-4984-8858-fa1d0041f8e8` | `ENDED` | `VISITOR_HANGUP` | `4.423 ms` | `26s` | `cloudflare` / `false` |
| `457b3204-da8b-4237-8ba4-622b7aa01ae9` | `ENDED` | `VISITOR_HANGUP` | `27.164 ms` | `0s` | `cloudflare` / `false` |

> **Nota sobre telemetria `RTCPeerConnection.getStats()` (`relay` vs `direct`, `timeToConnectMs`):** no código atual (`src/lib/doorbell/telemetry.ts`), essas métricas ficam apenas no console do navegador cliente (`logWebRtcTelemetry`) e no selo visual da chamada; não existe endpoint backend de ingestão de telemetria WebRTC.

---

## 4. Regressão Pós-Homologação

- `npx tsx tests/test-smart-doorbell.ts`: **55/55** aprovados.
- `npx tsx tests/test-cloudflare-turn.ts`: **91/91** aprovados.
- `npx tsc --noEmit`: **0 erros**.

---

## 5. Bloqueios Antes de Produção

1. **Incluir correção de `Permissions-Policy` (`next.config.mjs`) no código de produção:** sem liberar `camera=(self), microphone=(self)` em `/doorbell/:path*`, câmera e microfone são bloqueados em produção.
2. **Merge ordenado da `wip/smart-doorbell` com a `main` atual:** a `main` já possui regras comerciais da Issue #1, cron e migrações recentes; é necessário fazer merge/rebase sem sobrescrever as regras comerciais de produção.
3. **Banco de produção (Supabase) sem schema da Campainha e sem RLS:**
   - Aplicar a migration da Campainha (`Doorbell`, `DoorbellResident`, `DoorbellDevice`, `DoorbellCall`) apenas quando autorizado.
   - **Obrigatório na mesma entrega:** criar migration habilitando **Row Level Security (RLS)** nessas novas tabelas backend (seguindo o padrão aplicado em `20261216233000_enable_rls_backend_tables`).
4. **Redis compartilhado (`UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`) na Vercel:** essencial em ambiente serverless multi-instância para sinalização SSE (`signaling.ts`) e rate-limit distribuído (`rate-limit.ts`).
5. **Variáveis Cloudflare TURN + VAPID na Vercel Production:** cadastrar `DOORBELL_TURN_PROVIDER=cloudflare`, `CLOUDFLARE_TURN_KEY_ID`, `CLOUDFLARE_TURN_API_TOKEN`, `CLOUDFLARE_TURN_TTL_SECONDS`, `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT`.
6. **Web Push com aplicativo fechado (`DoorbellDevice: 0`):** nos testes locais o atendimento ocorreu com `/doorbell` aberto (polling 3s), não havendo dispositivo registrado para Web Push em background; validar entrega push com app minimizado/fechado antes do lançamento amplo.
7. **Endpoint de telemetria WebRTC persistida (recomendado):** hoje `connectionType` (`relay` vs `direct`) e `timeToConnectMs` do `RTCPeerConnection.getStats()` ficam só no browser console/UI; enviar resumo sanitizado ao backend facilitará suporte em produção.
8. **Bug menor observado no motivo de encerramento (`endReason`):** na chamada `cf8b3145`, `answeredAt` foi preenchido e a chamada durou `59s`, mas `endReason` foi salvo como `DECLINED` em vez de `RESIDENT_HANGUP` (revisar `IncomingCallModal.tsx` / `/api/doorbell/calls/[callId]/end`).
