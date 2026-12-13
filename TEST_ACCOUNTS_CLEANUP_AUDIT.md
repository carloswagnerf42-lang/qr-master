# QR MASTER — RELATÓRIO DE AUDITORIA DE CONTAS (DRY-RUN 01)
**Data da Auditoria:** 02/10/2026  
**Ambiente:** Produção (`https://qrmasterdigital.com`)  
**Branch:** `main`  
**Escopo:** Auditoria de leitura, inventário, mapeamento de dependências e plano de limpeza preventiva.  
**Mutação Realizada:** **ZERO** (0 INSERTs, 0 UPDATEs, 0 DELETEs, 0 migrations, 0 alterações de Storage/Auth/Gateways).

---

## 1. TOTAL DE CONTAS ENCONTRADAS

Foram auditadas e catalogadas **24 contas (usuários)** na base de dados de produção do QR MASTER.

* **Contas KEEP (Preservação Absoluta):** 2
* **Contas Candidatas à Limpeza (Testes Sintéticos):** 17
* **Contas com Necessidade de Revisão (Histórico Financeiro/Ativos Reais):** 5

---

## 2. IDENTIFICAÇÃO CONFIRMADA DO ADMINISTRADOR PRINCIPAL

A conta administrativa principal da plataforma foi identificada e confirmada:

* **Classificação:** `KEEP_ADMIN`
* **Declarativo Obrigatório:**
  ```text
  KEEP_USER_ADMIN = cmudggqyb0001y7arfrb3e3ff
  ```
* **Dados Administrativos:**
  * **User ID:** `cmudggqyb0001y7arfrb3e3ff`
  * **Email:** `masterdigitalqr@gmail.com`
  * **Nome:** `Master Digital`
  * **Role:** `ADMIN`
  * **Plano:** `BUSINESS` (Tier vitalício administrativo)
  * **Criado em:** `2026-09-23T01:59:55.763Z`
  * **Status:** Ativo
* **Provedores de Autenticação:**
  * Email/Senha com hash bcrypt
  * Google OAuth vinculado (`AuthAccount` com `provider="google"`, `providerAccountId="102098558496361250010"`)
* **Ativos e Dependências:**
  * 1 QR Code dinâmico ativo (`instagram qr master`, `shortCode: rblAMYBt`, tipo `social`, 2 scans registrados)
  * 1 arquivo físico em Supabase Storage (`GeneratedFile`: `users/cmudggqyb0001y7arfrb3e3ff/exports/instagram_qr_master_1790276610707_058dde5a.png`, 35.173 bytes no bucket `qrmaster-files`)
  * 25 ActivityLogs administrativos
  * 8 sessões server-side (`Session`)
  * 1 token de redefinição de senha (`PasswordResetToken`)
  * 0 registros em `QRCodeCreationUsage`
  * 0 assinaturas em gateways terceiros

---

## 3. IDENTIFICAÇÃO CONFIRMADA DA CONTA "joaolucas"

A conta de homologação histórica com pagamento comercial foi localizada, cruzada e confirmada via banco de dados:

* **Classificação:** `KEEP_JOAOLUCAS`
* **Declarativo Obrigatório:**
  ```text
  KEEP_USER_JOAOLUCAS = cmu7kt6i00001963f259rdlcj
  ```
* **Dados Administrativos:**
  * **User ID:** `cmu7kt6i00001963f259rdlcj`
  * **Email:** `itzjhonzin@gmail.com`
  * **Nome Exato:** `joaolucas`
  * **Role:** `USER`
  * **Plano:** `PRO`
  * **Criado em:** `2026-09-18T23:14:57.192Z`
  * **Status:** Ativo
* **Histórico Financeiro Comprovado (Mercado Pago #178856033673):**
  * **Assinatura (`Subscription`):**
    * `id`: `cmu8hps850003e0kf40520blk`
    * `status`: `ACTIVE`
    * `gateway`: `mercadopago`
    * `gatewaySubscriptionId`: `178856033673` (CONFIRMADO)
    * `gatewayCustomerId`: `1558792313`
    * `currentPeriodStart`: `2026-09-19T14:36:05.862Z`
    * `currentPeriodEnd`: `2026-10-19T14:36:05.862Z`
    * `cancelAtPeriodEnd`: `false`
  * **Evento de Webhook (`WebhookEvent`):**
    * `id`: `cmu8howg40000e0kfeln3zi5p`
    * `gateway`: `mercadopago`
    * `eventId`: `mp_payment_178856033673` (CONFIRMADO)
    * `eventType`: `payment.approved`
    * `status`: `PROCESSED`
    * `createdAt`: `2026-09-19T14:35:24.868Z`
    * `payload` cruzado com: `external_reference: "cmu7kt6i00001963f259rdlcj"`, `payer.email: "itzjhonzin@gmail.com"`
* **Ativos e Dependências:**
  * 1 QR Code dinâmico ativo (`Pix Cobrança`, `shortCode: Auejtw2I`, tipo `url`, 1 scan registrado)
  * 1 scan na tabela `QRCodeScan`
  * 1 registro no ledger de quota (`QRCodeCreationUsage`)
  * 10 ActivityLogs de auditoria
  * 0 arquivos em Supabase Storage

---

## 4. INVENTÁRIO COMPLETO DOS 24 USUÁRIOS

| # | User ID | Nome | Email | Role | Plano | QRs | Scans | Usages | Sub Gateway | Webhooks | Auth | Classificação |
| :-: | :--- | :--- | :--- | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :-: | :--- |
| 1 | `cmudggqyb0001y7arfrb3e3ff` | Master Digital | `masterdigitalqr@gmail.com` | ADMIN | BUSINESS | 1 | 2 | 0 | - | 0 | Email + Google | **KEEP_ADMIN** |
| 2 | `cmu7kt6i00001963f259rdlcj` | joaolucas | `itzjhonzin@gmail.com` | USER | PRO | 1 | 1 | 1 | Mercado Pago (#178856033673) | 1 | Email | **KEEP_JOAOLUCAS** |
| 3 | `cmufhmh550001itcoxhhoi61e` | wagner ferreira | `sodefumados7l@gmail.com` | USER | PRO | 12 | 6 | 7 | Mercado Pago (#180730936696) | 2 | Google | **REVIEW_REQUIRED_FINANCIAL_HISTORY** |
| 4 | `cmukd5zga0001lxp4t5kq2awe` | daianny esposa | `daiannyjl@gmail.com` | USER | PRO | 20 | 2 | 16 | Stripe (Mock) | 0 | Email | **REVIEW_REQUIRED** |
| 5 | `cmul5ivy20001pvxe6fllq572` | Carlos Wagner | `carloswagnerf42@gmail.com` | USER | FREE | 0 | 0 | 0 | - | 0 | Google | **REVIEW_REQUIRED** |
| 6 | `cmuot0hao000hrxdnfihkl6c1` | Carlos Wagner | `lojainstashopng@gmail.com` | USER | FREE | 0 | 0 | 0 | - | 0 | Email | **REVIEW_REQUIRED** |
| 7 | `cmuh5ho220001m0ji40mf63rj` | Ana livia | `analivia@gmail.con` | USER | FREE | 0 | 0 | 0 | - | 0 | Email | **REVIEW_REQUIRED** |
| 8 | `cmueaj6pw00014m2nsvkifvsn` | Idempotency Test User 1 | `idemp_test_user_1@qrmaster.com` | USER | FREE | 0 | 0 | 0 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 9 | `cmueaj7h200034m2nk28zsaig` | Idempotency Test User 2 | `idemp_test_user_2@qrmaster.com` | USER | FREE | 0 | 0 | 0 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 10 | `cmuenx1yc000112nh14u6sdhf` | Checkout Audit User A | `checkout_audit_user_a@qrmaster.com` | USER | PRO | 0 | 0 | 0 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 11 | `cmuenx2s6000312nhohz8u90t` | Checkout Audit User B | `checkout_audit_user_b@qrmaster.com` | USER | FREE | 0 | 0 | 0 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 12 | `cmuetajqy0001xlipbb539yr5` | Funnel Free User | `funnel_free_user@qrmaster.com` | USER | FREE | 0 | 0 | 10 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 13 | `cmuetakjo0003xlipfsqjlumw` | Funnel Pro User | `funnel_pro_user@qrmaster.com` | USER | PRO | 0 | 0 | 2 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 14 | `cmuetalc10005xlip6im8fazy` | Funnel Biz User | `funnel_biz_user@qrmaster.com` | USER | BUSINESS | 0 | 0 | 0 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 15 | `cmuetam460007xlipi3vuxapz` | Funnel Victim User | `funnel_victim_user@qrmaster.com` | USER | PRO | 0 | 0 | 2 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 16 | `cmuioqphk0001u9hurn2cry8z` | Alice Save RL Test | `alice_save_ratelimit@test.local` | USER | PRO | 0 | 0 | 0 | Stripe (Mock) | 0 | Sem Senha | **CANDIDATE_TEST_ACCOUNT** |
| 17 | `cmuioqq9v0003u9huv18s2s3p` | Bob Save RL Test | `bob_save_ratelimit@test.local` | USER | PRO | 0 | 0 | 0 | Stripe (Mock) | 0 | Sem Senha | **CANDIDATE_TEST_ACCOUNT** |
| 18 | `cmuivfx1d0001pvv6s8bkl0q6` | Repro User HARD-02 | `repro_hard02@test.local` | USER | PRO | 0 | 0 | 0 | Stripe (Mock) | 0 | Sem Senha | **CANDIDATE_TEST_ACCOUNT** |
| 19 | `cmuivpsdr0001jw70kdmrtl8p` | Alice HARD-02 | `alice_hard02@test.local` | USER | PRO | 0 | 0 | 0 | Stripe (Mock) | 0 | Sem Senha | **CANDIDATE_TEST_ACCOUNT** |
| 20 | `cmuivpt6n0003jw70wp1n6ofu` | Bob HARD-02 | `bob_hard02@test.local` | USER | PRO | 0 | 0 | 0 | Stripe (Mock) | 0 | Sem Senha | **CANDIDATE_TEST_ACCOUNT** |
| 21 | `cmuivptz30005jw70h4mxqrlj` | Charlie Free HARD-02 | `charlie_hard02@test.local` | USER | FREE | 0 | 0 | 0 | - | 0 | Sem Senha | **CANDIDATE_TEST_ACCOUNT** |
| 22 | `cmujsyy64000012qgarp5maaz` | Alice HARD-12 | `alice_hard12@test.local` | USER | - | 0 | 0 | 0 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 23 | `cmujsyz07000112qggqgfne4b` | Bob HARD-12 | `bob_hard12@test.local` | USER | - | 0 | 0 | 0 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |
| 24 | `cmujsyzt1000212qgl09mn5mm` | Charlie HARD-12 | `charlie_hard12@test.local` | USER | - | 0 | 0 | 0 | - | 0 | Email | **CANDIDATE_TEST_ACCOUNT** |

*Nota de Segurança:* Nenhuma senha, hash bcrypt, token de sessão ou credencial de acesso é revelada neste relatório.

---

## 5. CONTAS QUE EXIGEM REVISÃO OBRIGATÓRIA (NÃO EXCLUIR CEGAMENTE)

A auditoria identificou **5 contas** que NÃO devem sofrer hard delete automático, sob pena de perda irreversível de histórico financeiro, ativos de produção e identidades do operador:

1. **`sodefumados7l@gmail.com` (`wagner ferreira` - ID: `cmufhmh550001itcoxhhoi61e`):**
   * **Histórico Financeiro Real:** Assinatura ativa no Mercado Pago sob a transação/subscription ID `180730936696`.
   * **Webhooks:** Possui 2 eventos registrados (`mp_payment_180730936696` e `mp_claim_180730936696`).
   * **Ativos Reais:** Possui 12 QR Codes (6 dinâmicos com 6 scans em produção) e 8 arquivos de imagem PNG no Supabase Storage.
   * **Identidade:** Conta pessoal/comercial do operador Wagner Ferreira, com login Google OAuth ativo (`google:109242755518345833129`).
2. **`daiannyjl@gmail.com` (`daianny esposa` - ID: `cmukd5zga0001lxp4t5kq2awe`):**
   * **Ativos Reais:** Possui **20 QR Codes** (13 dinâmicos com shortCodes públicos ativos e 7 estáticos).
   * **Arquivos em Storage:** Possui 4 arquivos PNG exportados no bucket `qrmaster-files`.
   * **Ledger de Quota:** Possui 16 registros em `QRCodeCreationUsage`.
   * **Impacto Operacional:** A exclusão desta conta derrubará 13 endpoints dinâmicos `/q/[shortCode]` que estão em circulação.
3. **`carloswagnerf42@gmail.com` (`Carlos Wagner` - ID: `cmul5ivy20001pvxe6fllq572`):**
   * Conta pessoal com Google OAuth ativo (`google:117703806959785333983`).
4. **`lojainstashopng@gmail.com` (`Carlos Wagner` - ID: `cmuot0hao000hrxdnfihkl6c1`):**
   * Conta recente criada em 01/10/2026 com nome do operador.
5. **`analivia@gmail.con` (`Ana livia` - ID: `cmuh5ho220001m0ji40mf63rj`):**
   * Registro com nome de pessoa física real e erro de digitação no domínio (`.con`).

---

## 6. MAPEAMENTO DE DEPENDÊNCIAS E FOREIGN KEYS (POSTGRESQL REAL)

Foram auditadas as regras de integridade referencial diretamente na tabela `information_schema.referential_constraints` do PostgreSQL:

| Tabela Filha | Coluna FK | Tabela Pai | Regra ON DELETE | Risco de Órfãos |
| :--- | :--- | :--- | :---: | :--- |
| `UserSettings` | `userId` | `User` | **CASCADE** | Zero (removido via cascade) |
| `Subscription` | `userId` | `User` | **CASCADE** | Zero no banco; risco de gateway órfão |
| `Subscription` | `planId` | `Plan` | **RESTRICT** | Bloqueia exclusão de Plano, permite de Usuário |
| `Category` | `userId` | `User` | **CASCADE** | Zero |
| `Campaign` | `userId` | `User` | **CASCADE** | Zero |
| `QRCode` | `userId` | `User` | **CASCADE** | Zero no banco; quebra URL `/q/[shortCode]` |
| `QRCode` | `categoryId` | `Category` | **SET NULL** | Seguro |
| `QRCode` | `campaignId` | `Campaign` | **SET NULL** | Seguro |
| `QRCodeScan` | `qrCodeId` | `QRCode` | **CASCADE** | Zero (deletado em cascata com o QR) |
| `GeneratedFile` | `userId` | `User` | **CASCADE** | Zero no banco; deixa arquivos órfãos no Storage |
| `GeneratedFile` | `qrCodeId` | `QRCode` | **SET NULL** | Seguro |
| `MultiLinkPage` | `userId` | `User` | **CASCADE** | Zero |
| `ActivityLog` | `userId` | `User` | **CASCADE** | Zero |
| `Session` | `userId` | `User` | **CASCADE** | Zero |
| `AuthAccount` | `userId` | `User` | **CASCADE** | Zero |
| `PasswordResetToken` | `userId` | `User` | **CASCADE** | Zero |
| `QRCodeCreationUsage`| `userId` | `User` | **CASCADE** | Zero |
| `QRCodeCreationUsage`| `qrCodeId` | `QRCode` | **SET NULL** | Seguro |
| `User` | `planId` | `Plan` | **SET NULL** | Seguro |
| `WebhookEvent` | *(Sem FK)* | - | **N/A** | Registro independente; payloads JSON preservados |

---

## 7. AUDITORIA FINANCEIRA CRÍTICA

### Pagamento Histórico Obrigatório: #178856033673
* **Status:** 100% preservado e inalterado.
* **Vínculos:**
  * Assinatura `cmu8hps850003e0kf40520blk` vinculada a `itzjhonzin@gmail.com` (`joaolucas`).
  * Evento `cmu8howg40000e0kfeln3zi5p` no Mercado Pago confirmado como `payment.approved`.
  * Não há qualquer alteração, migração ou recálculo previsto para este registro.

### Assinatura Adicional Mercado Pago: #180730936696
* **Status:** Pertencente a `sodefumados7l@gmail.com` (`wagner ferreira`).
* **Vínculos:** Assinatura ativa PRO com webhooks `cmug4082s000014b5feeoyz6s` e `cmug42fgm00015hyttyykoviv`.
* **Proteção:** A conta não será tocada nesta etapa.

### Assinaturas das 17 Contas Candidatas:
* As contas candidatas (como Alice e Bob) possuem apenas registros de mock do Stripe com IDs nulos (`gatewaySubscriptionId: null`, `gatewayCustomerId: null`), originados de testes de isolamento de plano. Não existem transações bancárias, cobranças de cartão ou faturas reais associadas. Podem ser removidas com segurança.

---

## 8. QR CODES, SCANS E ROTA PÚBLICA `/q/[shortCode]`

* **Total de QR Codes no Sistema:** 34
  * 21 dinâmicos
  * 13 estáticos
  * 11 scans registrados no total
* **Distribuição:**
  * `Master Digital` (ADMIN): 1 QR dinâmico (`rblAMYBt`, 2 scans) -> **PRESERVADO**
  * `joaolucas`: 1 QR dinâmico (`Auejtw2I`, 1 scan) -> **PRESERVADO**
  * `wagner ferreira`: 12 QRs (6 dinâmicos: `j36x1zLB`, `oCmwdWQ3`, `Yu4u7fgx`, `nJdwMz56`, `3PByWKqy`, `cQSBDbqX`, 6 estáticos, 6 scans) -> **PRESERVADO EM REVISÃO**
  * `daianny esposa`: 20 QRs (13 dinâmicos, 7 estáticos, 2 scans) -> **PRESERVADO EM REVISÃO**
  * **As 17 Contas Candidatas à Limpeza:** **POSSUEM EXATAMENTE 0 QR CODES**.
* **Impacto nos Endpoints `/q/[shortCode]`:**
  * A limpeza das 17 contas de teste tem **impacto zero** sobre a rota `/q/`. Nenhum QR code público será desativado.

---

## 9. LEDGER DE QUOTA (`QRCodeCreationUsage`)

* **Regra Fundamental de Negócio:** `Quota != Quantidade Atual de QR Codes`. A criação consome quota do ciclo de forma imutável; a exclusão de um QR code não repõe quota.
* **Inventário do Ledger:** Total de **38 registros** no banco.
  * `joaolucas`: 1 registro (preservado).
  * `wagner ferreira`: 7 registros (preservados em revisão).
  * `daianny esposa`: 16 registros (preservados em revisão).
  * Contas de teste (`funnel_free_user`, `funnel_pro_user`, `funnel_victim_user`): 14 registros de simulação.
  * Demais contas: 0 registros.
* **Garantia de Não-Interferência:** Como as consultas de quota utilizam estritamente `where: { userId }`, a remoção dos registros das contas de teste não afeta de nenhuma maneira as quotas ou históricos de ADMIN e joaolucas.

---

## 10. SUPABASE AUTH E IDENTIDADE EXTERNA

* **Arquitetura Comprovada:** A plataforma QR MASTER **NÃO utiliza Supabase Auth para a gestão de usuários**. A autenticação é executada pela aplicação via JWT, sessão em banco de dados (`Session`), hash bcrypt em `User.passwordHash` e OAuth Google via `AuthAccount`.
* **Mapeamento de Identidades Externas:**
  * Apenas 3 contas possuem vínculo com Google OAuth:
    1. `masterdigitalqr@gmail.com` (ADMIN)
    2. `sodefumados7l@gmail.com` (Wagner)
    3. `carloswagnerf42@gmail.com` (Carlos Wagner)
  * As 17 contas de teste utilizam exclusivamente credenciais sintéticas locais.
* **Procedimento de Limpeza Anti-Órfãos:**
  * A exclusão de um usuário deve remover seu registro correspondente em `AuthAccount` e em `Session`. Não há risco de ressuscitação por tokens de terceiros.

---

## 11. SUPABASE STORAGE (ARQUIVOS FÍSICOS)

O armazenamento utiliza a API REST do Supabase Storage sobre os buckets `qrmaster-files` (público) e `qrmaster-private` (privado):

* **Arquivos Mapeados no Banco (`GeneratedFile`):** Total de 15 arquivos.
  * ADMIN: 1 arquivo (`users/cmudggqyb0001y7arfrb3e3ff/exports/...`)
  * `checkout_audit_user_a@qrmaster.com` (Conta Teste): 2 arquivos (`users/cmuenx1yc000112nh14u6sdhf/exports/test_1_...png` e `test_2_...png`)
  * `wagner ferreira`: 8 arquivos (`users/cmufhmh550001itcoxhhoi61e/exports/...`)
  * `daianny esposa`: 4 arquivos (`users/cmukd5zga0001lxp4t5kq2awe/exports/...`)
* **Procedimento Futuro para as Contas de Teste:**
  * Invocar o endpoint REST do Supabase Storage para deletar o prefixo `users/cmuenx1yc000112nh14u6sdhf/` antes de deletar o usuário no banco de dados.

---

## 12. ESTRATÉGIA RECOMENDADA: HARD DELETE VS PRESERVAÇÃO

| Categoria | Estratégia Recomendada | Justificativa Técnica |
| :--- | :---: | :--- |
| **17 Contas de Teste (`CANDIDATE_TEST_ACCOUNT`)** | **HARD DELETE COMPLETO** | Não possuem transações financeiras reais, QR codes públicos, vínculos legais ou ativos comerciais. A limpeza definitiva remove 100% do ruído. |
| **ADMIN Principal (`KEEP_ADMIN`)** | **PRESERVAÇÃO OBRIGATÓRIA** | Conta proprietária master da plataforma. |
| **joaolucas (`KEEP_JOAOLUCAS`)** | **PRESERVAÇÃO OBRIGATÓRIA** | Conta comercial de referência com pagamento aprovado no Mercado Pago #178856033673. |
| **5 Contas em Revisão (`REVIEW_REQUIRED`)** | **PRESERVAÇÃO COM BLOQUEIO** | Contêm assinatura ativa no Mercado Pago (#180730936696), 32 QR codes reais de produção e identidades do operador. Nenhuma ação automática autorizada. |

---

## 13. PLANO DE EXECUÇÃO: ORDEM SEGURA DE FUTURA LIMPEZA

Na futura etapa de execução (Fase 02), cada conta elegível para limpeza deverá ser excluída seguindo estritamente a ordem de dependências transacionais:

1. **Storage:** Exclusão física dos arquivos e diretórios virtuais no Supabase Storage (`users/{userId}/`).
2. **Scans:** Exclusão de `QRCodeScan` dos QR codes da conta (caso existam).
3. **Ledger:** Exclusão de `QRCodeCreationUsage` associados ao usuário.
4. **Arquivos:** Exclusão de `GeneratedFile` associados ao usuário.
5. **QR Codes:** Exclusão de `QRCode` do usuário.
6. **MultiLinks / Campanhas / Categorias:** Exclusão de `MultiLinkPage`, `Campaign` e `Category`.
7. **Assinaturas:** Exclusão de `Subscription` de teste associadas.
8. **Configurações:** Exclusão de `UserSettings`.
9. **Auditoria:** Exclusão de `ActivityLog` associados.
10. **Autenticação:** Exclusão de `Session`, `AuthAccount` e `PasswordResetToken`.
11. **Usuário:** Exclusão final do registro `User`.

*Todas as exclusões no banco devem ser envelopadas em `prisma.$transaction` atômica por usuário.*

---

## 14. ESTRATÉGIA DE BACKUP E ROLLBACK

Antes de qualquer execução na Fase 02:
1. **Exportação Fria (JSON):** Exportar o dump completo (em formato JSON legível) de todas as linhas que serão deletadas das 17 contas de teste.
2. **Backup do Banco:** Ponto de restauração manual (Point-in-Time Backup) registrado no dashboard do Supabase.
3. **Validação de Invariantes Pré/Pós:**
   * Contagem inicial: 24 usuários.
   * Contas candidatas a deletar: 17.
   * Contagem esperada pós-limpeza: 7 usuários (ADMIN + joaolucas + 5 em revisão).
   * Verificação obrigatória de integridade:
     * `KEEP_USER_ADMIN` (`cmudggqyb0001y7arfrb3e3ff`) com plano BUSINESS e QR Code intactos.
     * `KEEP_USER_JOAOLUCAS` (`cmu7kt6i00001963f259rdlcj`) com assinatura #178856033673 e QR Code intactos.

---

## 15. GARANTIAS DE NÃO-MUTAÇÃO (CONFIRMAÇÃO FOCAL)

Durante toda a execução desta auditoria dry-run:
* **0** DELETEs executados
* **0** UPDATEs executados
* **0** INSERTs executados
* **0** Migrations criadas
* **0** Alterações no Prisma Schema
* **0** Alterações no Supabase Auth ou Storage
* **0** Alterações no Mercado Pago ou Stripe
* **0** Alterações em QR Codes, Scans ou Quotas
* **0** Commits, Push ou Deploy realizados

---

CLEANUP PLAN READY — NO DATA MODIFIED
