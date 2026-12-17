# QR MASTER — RELATÓRIO DE AUDITORIA E HOMOLOGAÇÃO
## Campainha Inteligente com Videochamada Bidirecional (Smart Doorbell — Fase 2)

**Data da Auditoria:** 23/11/2026  
**Ambiente:** Desenvolvimento Local (Sem deploy, sem execução de migração remota)  
**Status Geral:** ✅ **CÓDIGO AUDITADO & HOMOLOGADO LOCALMENTE — PENDÊNCIAS DE AMBIENTE EXTERNO DOCUMENTADAS**

---

### 1. Auditoria Estrutural do Código e Banco de Dados (Etapa 1)

#### 1.1 Modelos Prisma (`prisma/schema.prisma`)
Foram inspecionados os 4 novos modelos adicionados ao schema:
- **`Doorbell`:** chaves primárias e estrangeiras corretas (`userId`, `qrCodeId`), índices em `slug` (único), `qrCodeId` (único), `userId` e `isActive`.
- **`DoorbellResident`:** vinculado à `Doorbell` com `onDelete: Cascade`. Índices em `doorbellId` e `email`.
- **`DoorbellDevice`:** armazena subscrição Web Push (`endpoint` único, `p256dh`, `auth`, `userAgent`, `deviceType`). Vinculado ao morador com `onDelete: Cascade`.
- **`DoorbellCall`:** identificador seguro UUID v4, `sessionToken` criptográfico único (32 bytes hex), status enumerado via string (`RINGING`, `ANSWERED`, `DECLINED`, `MISSED`, `ENDED`, `TIMEOUT`), vínculo com morador atendente via `onDelete: SetNull` (preservando o histórico caso o morador seja removido posteriormente).
- **Validação Prisma:** Executado `npx prisma validate` com resultado: `The schema at prisma\schema.prisma is valid 🚀`.

#### 1.2 Integridade das Relações
- `User.doorbells`: relação 1-para-N (`Doorbell[]`). Deleção do usuário remove em cascata suas campainhas.
- `QRCode.doorbell`: relação 1-para-1 opcional (`Doorbell?`). Deleção do QR Code zera o campo `qrCodeId` na campainha (`onDelete: SetNull`), evitando exclusão acidental da campainha e de seus históricos.

#### 1.3 Migração SQL Manual (`prisma/migrations/20261123235000_add_smart_doorbell/migration.sql`)
- A migração é **100% aditiva e não-destrutiva**:
  - 4 comandos `CREATE TABLE`.
  - 12 comandos `CREATE INDEX` / `CREATE UNIQUE INDEX`.
  - 6 comandos `ALTER TABLE ... ADD CONSTRAINT` para chaves estrangeiras.
  - Zero comandos `DROP`, zero alteração de colunas existentes.
  - **Atenção:** Nenhuma migração foi executada no banco de produção remoto, em conformidade com as regras de segurança.

#### 1.4 Autenticação e Autorização das APIs
- **Endpoints Privados do Morador:**
  - `/api/doorbell` (GET, POST, PATCH)
  - `/api/doorbell/residents` (GET, POST, DELETE)
  - `/api/doorbell/devices` (POST, DELETE)
  - Todos exigem sessão ativa (`getSession(req)`). Tentativas sem cookie de autenticação retornam `401 Unauthorized`.
  - Verificação de propriedade: nas rotas de moradores e dispositivos, o servidor valida se o usuário autenticado é de fato o proprietário daquela campainha (`doorbell.userId === session.id`).
- **Endpoints Públicos do Visitante:**
  - `GET /api/doorbell/public/[slug]`: Protegido contra vazamento de PII. Retorna estritamente `{ id, slug, name, entrance, welcomeMessage, isActive, inQuietHours, quietHoursStart, quietHoursEnd }`. Não retorna e-mails, telefones, nomes de moradores ou identificadores de usuários.
  - `POST /api/doorbell/public/[slug]/call`: Protegido por rate-limiting por hash de IP via Upstash/local (`checkRateLimit`), checagem de horário de silêncio e trava contra chamadas duplicadas simultâneas (60s). Emite token de sessão efêmero de 32 bytes (`sessionToken`).
- **Endpoints de Sessão / Sinalização:**
  - `/api/doorbell/calls/[callId]/signal`, `/events`, `/signals`, `/end`, `/ice-config`: Exigem `sessionToken` válido no cabeçalho `x-session-token` (visitante) OU sessão de morador autenticado pertencente àquela campainha. Acesso por terceiros resulta em `403 Forbidden`.

#### 1.5 Controle de Cotas (Ajuste 4)
- **Criação da Campainha:**
  - Em `POST /api/doorbell`, a cota é validada através de `checkPermission(userContext, "create_qr")`.
  - A operação ocorre dentro de uma transação com `pg_advisory_xact_lock(hashtext(session.id))` para prevenir race conditions de estouro de cota.
  - Insere registro no ledger imutável `qRCodeCreationUsage`, consumindo **exatamente 1 cota**.
- **Operações com Custo Zero de Cota:**
  - `PATCH /api/doorbell` (edição de configurações): 0 cota consumida.
  - `POST /api/doorbell/residents` (adicionar morador): 0 cota consumida.
  - `POST /api/doorbell/devices` (adicionar dispositivo): 0 cota consumida.
  - Chamadas recebidas (`DoorbellCall`): 0 cota consumida.
- **Auditoria Comercial:**
  - `git diff HEAD -- src/app/api/billing src/lib/permissions.ts src/lib/mercadopago.ts src/app/api/webhooks` retornou vazio. Nenhuma tabela comercial, ciclo de renovação, Stripe ou Mercado Pago foi alterado.

---

### 2. Auditoria da Videochamada WebRTC & TURN (Etapa 2)

#### 2.1 Testes Executados e Comprovados
- **Ciclo de Sinalização:**
  - O fluxo de criação de oferta (`offer`), resposta (`answer`) e candidatos ICE (`ice-candidate`) foi testado e validado.
  - O motor de sinalização em `src/lib/doorbell/signaling.ts` atribui IDs sequenciais monotônicos (`1, 2, 3...`) no Upstash Redis, permitindo recuperação de mensagens perdidas após desconexão temporária (`getSignalsAfter(callId, lastId)`).
- **Controles de Mídia:**
  - Mute de microfone implementado via manipulação direta da track de áudio (`track.enabled = !track.enabled`), sem fechar a conexão WebRTC.
  - Preview local (PiP) e tela principal do vídeo remoto estruturados com `<video autoPlay playsInline />`.
  - Encerramento de chamada via `POST /api/doorbell/calls/[callId]/end`, liberando os dispositivos de mídia (`MediaStream.getTracks().forEach(t => t.stop())`) e calculando duração real no banco.
- **Travamento de Portão na Fase 1:**
  - A classe `GateController.requestGateOpen()` retorna estritamente `{ allowed: false, status: "DISABLED_PHASE_1" }`. O botão na interface permanece desabilitado com o tooltip *"Abertura de portão disponível na Fase 2"*.

#### 2.2 Limitações Reais e Pendências para Homologação em Produção
> [!WARNING]
> **Evidências Reais & Restrições de Conectividade Externa:**
> 1. **Necessidade de HTTPS para Câmera/Microfone:** Navegadores móveis (Safari no iOS e Chrome no Android) bloqueiam terminantemente o acesso a `navigator.mediaDevices.getUserMedia` em conexões HTTP inseguras. Em ambiente local, funciona apenas em `localhost` na própria máquina. Para homologação entre dois celulares reais em redes distintas, a aplicação precisará ser acessada via túnel seguro HTTPS (ex: Cloudflare Tunnel / ngrok) ou em ambiente de staging.
> 2. **Servidor TURN para Redes Móveis (4G/5G):** Em ambiente local e redes Wi-Fi residenciais simples, os servidores STUN do Google (`stun:stun.l.google.com:19302`) realizam a travessia NAT com sucesso. No entanto, em redes celulares 4G/5G com CGNAT ou NAT Simétrico, entre 15% e 25% das tentativas de conexão P2P direta falharão sem um servidor TURN de retransmissão de pacotes.
> 3. **Configuração Pendente:** Para produção, será necessário cadastrar variáveis de ambiente de um servidor TURN (ex: Twilio Network Traversal, Metered ou Cloudflare Calls):
>    - `WEBRTC_TURN_URLS`
>    - `WEBRTC_TURN_USERNAME`
>    - `WEBRTC_TURN_CREDENTIAL`

---

### 3. Auditoria de Notificações Web Push & Mobile PWA (Etapa 3)

#### 3.1 Implementação Auditada
- `public/sw.js`: Service worker configurado com listeners para eventos `push` e `notificationclick`.
- `PushNotificationToggle.tsx`: Interface para solicitação explícita de permissão do navegador (`Notification.requestPermission()`) e registro no banco de dados.
- `PwaInstallBanner.tsx`: Detecção de iOS Safari e exibição de guia passo a passo para o usuário adicionar à Tela de Início.

#### 3.2 Limitações Técnicas Reais Identificadas
> [!IMPORTANT]
> **Comportamento em Dispositivos Móveis:**
> 1. **iOS / Safari:** Notificações Web Push no iOS funcionam **exclusivamente se o usuário tiver adicionado o app à Tela de Início (modo PWA Standalone)** no iOS 16.4+. Abas normais do Safari em segundo plano não recebem Web Push.
> 2. **Chamadas em Segundo Plano:** O Web Push **não é equivalente a uma ligação telefônica nativa**. Ele emite uma notificação de sistema com vibração e som configurado. Não existe tela cheia nativa de atendimento (CallKit) para aplicações web.
> 3. **Navegador Encerrado (Closed):**
>    - No Android: o Service Worker consegue despertar em segundo plano para exibir a notificação, desde que as chaves VAPID estejam ativas.
>    - No iOS: se o app PWA for forçado a fechar pelo multitarefa, as notificações dependem do ciclo de entrega do Apple Push Notification service (APNs).
> 4. **Configuração Externa Pendente (VAPID Keys):**
>    - O projeto ainda não possui as variáveis de ambiente `NEXT_PUBLIC_VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY` configuradas.
>    - Para que o servidor envie notificações push reais via endpoints do Google FCM ou Apple APNs quando o morador estiver fora do site, será necessário instalar a biblioteca oficial `web-push` e injetar o par de chaves VAPID no ambiente de produção.

---

### 4. Auditoria do Controle de Concorrência Atômico (Etapa 4)

#### 4.1 Comprovação da Condição de Corrida
O teste foi executado através de simulação simultânea no arquivo `tests/test-smart-doorbell.ts`:
- **Cenário:** Chamada com status `RINGING`. Dois moradores (Morador 1: João Silva e Morador 2: Maria Santos) tentam clicar em **ATENDER** na mesma fração de segundo.
- **Mecanismo:** A consulta no banco executa:
  ```sql
  UPDATE "DoorbellCall"
  SET status = 'ANSWERED', "answeredById" = $1, "answeredAt" = NOW()
  WHERE id = $2 AND "doorbellId" = $3 AND status = 'RINGING'
  RETURNING *;
  ```
- **Resultado Comprovado:**
  - Requisição do Morador 1: `count === 1` ➔ Retorno `200 OK`, sessão atribuída a João Silva.
  - Requisição do Morador 2: `count === 0` ➔ Retorno `409 Conflict`, erro `CALL_ALREADY_ANSWERED`, mensagem: *"A chamada já foi atendida por João Silva"*.
  - Requisição do Morador 3: `count === 0` ➔ Retorno `409 Conflict`.
- **Efeito Visual no Frontend:** O modal do segundo morador interrompe o toque sonoro e exibe aviso amigável informando quem assumiu a chamada, fechando-se automaticamente.

---

### 5. Auditoria de Regressão & Compilação (Etapa 5)

| Teste / Validação | Comando Executado | Resultado | Detalhes |
|---|---|---|---|
| **Prisma Schema Validation** | `npx prisma validate` | ✅ **Sucesso** | Schema íntegro e sintaxe válida. |
| **Checagem de Tipos TypeScript** | `npx tsc --noEmit` | ✅ **Sucesso** | 0 erros de compilação em todo o projeto. |
| **Suíte de Testes da Campainha** | `npx tsx tests/test-smart-doorbell.ts` | ✅ **37/37 Aprovados** | Concorrência, LGPD, STUN/TURN, horários e cotas testados. |
| **Suíte de Regressão QR MASTER** | `npx tsx tests/run-tests.ts` | ✅ **36/36 Aprovados** | CRC16, Pix, Wi-Fi, vCard, rate limits e storage sem regressão. |
| **Build de Produção Local** | `npm run build` (`next build`) | ✅ **Sucesso** | 47 rotas compiladas e otimizadas em 8.0s sem falhas. |

---

### 6. Matriz de Riscos de Segurança e Pendências para Produção

| Item | Nível de Risco | Mitigação Implementada | Ação Pendente para Produção |
|---|---|---|---|
| **Exposição de Dados Privados** | BAIXO | API pública filtra 100% dos dados de moradores. Apenas nome da campainha e entrada são retornados. | Nenhuma. Homologado. |
| **Trote / Spam de Chamadas** | MÉDIO | Rate limiting por IP via Upstash/local + trava de chamada duplicada em 60s. | Ajustar limites de tolerância com base no tráfego real. |
| **Travamento de Portão** | ALTO | Bloqueado por software e arquitetura na Fase 1 (`GateController`). | Manter bloqueado até a Fase 2. |
| **Falha de Conexão em 4G/5G** | ALTO | Configuração pronta para ler credenciais TURN. | Contratar/configurar serviço TURN para produção (ex: Metered / Twilio). |
| **Entrega de Push em Segundo Plano** | MÉDIO | Service Worker instalado e preparado. | Gerar e configurar par de chaves VAPID (`web-push`). |
| **Migração do Banco de Produção** | CRÍTICO | Script SQL preparado (`migration.sql`) sem comandos destrutivos. | Executar `prisma migrate deploy` em produção apenas após aprovação. |

---

### 7. Conclusão da Homologação

A implementação da **Fase 1 da Campainha Inteligente** encontra-se tecnicamente sólida, robusta contra concorrência simultânea, protegida contra vazamento de dados pessoais (LGPD) e sem qualquer impacto nas operações de faturamento existentes.

Nenhum deploy ou mutação foi enviado para o ambiente de produção.
Aguardando autorização do usuário para os próximos passos.
