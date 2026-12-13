# QR MASTER — RELATÓRIO DE EXECUÇÃO CONTROLADA CLEANUP 02
**Timestamp da Execução:** 2026-10-03T13:52:43.631Z  
**Ambiente:** Produção (`https://qrmasterdigital.com`)  
**Branch:** `main`  
**Objetivo:** Execução controlada da limpeza exclusivamente das 17 contas artificiais (`CANDIDATE_TEST_ACCOUNT`), preservando 100% das 2 contas KEEP e das 5 contas REVIEW.

---

## 1. CONTAGEM INICIAL DE USUÁRIOS
* **Total Inicial:** 24 usuários

---

## 2. ALLOWLIST DAS 17 CONTAS AUTORIZADAS
Exclusivamente estes 17 User IDs foram autorizados e processados:
1. `cmueaj6pw00014m2nsvkifvsn` (`idemp_test_user_1@qrmaster.com`)
2. `cmueaj7h200034m2nk28zsaig` (`idemp_test_user_2@qrmaster.com`)
3. `cmuenx1yc000112nh14u6sdhf` (`checkout_audit_user_a@qrmaster.com`)
4. `cmuenx2s6000312nhohz8u90t` (`checkout_audit_user_b@qrmaster.com`)
5. `cmuetajqy0001xlipbb539yr5` (`funnel_free_user@qrmaster.com`)
6. `cmuetakjo0003xlipfsqjlumw` (`funnel_pro_user@qrmaster.com`)
7. `cmuetalc10005xlip6im8fazy` (`funnel_biz_user@qrmaster.com`)
8. `cmuetam460007xlipi3vuxapz` (`funnel_victim_user@qrmaster.com`)
9. `cmuioqphk0001u9hurn2cry8z` (`alice_save_ratelimit@test.local`)
10. `cmuioqq9v0003u9huv18s2s3p` (`bob_save_ratelimit@test.local`)
11. `cmuivfx1d0001pvv6s8bkl0q6` (`repro_hard02@test.local`)
12. `cmuivpsdr0001jw70kdmrtl8p` (`alice_hard02@test.local`)
13. `cmuivpt6n0003jw70wp1n6ofu` (`bob_hard02@test.local`)
14. `cmuivptz30005jw70h4mxqrlj` (`charlie_hard02@test.local`)
15. `cmujsyy64000012qgarp5maaz` (`alice_hard12@test.local`)
16. `cmujsyz07000112qggqgfne4b` (`bob_hard12@test.local`)
17. `cmujsyzt1000212qgl09mn5mm` (`charlie_hard12@test.local`)

---

## 3. RESULTADO DO PRE-FLIGHT
* **Validação de Tamanho da Allowlist:** Exatamente 17 IDs.
* **Validação de Não-Sobreposição:** 0 IDs da allowlist coincidem com contas KEEP (`ADMIN`, `joaolucas`) ou REVIEW (`sodefumados`, `daianny`, `carloswagnerf42`, `lojainstashopng`, `analivia`).
* **Verificação de QR Codes e Scans dos Candidatos:** Exatamente 0 QR Codes e 0 Scans encontrados.
* **Verificação Financeira dos Candidatos:** 0 registros em Mercado Pago, 0 clientes reais no Stripe, 0 WebhookEvents financeiros vinculados.
* **Resultado:** **PASS TOTAL — PRE-FLIGHT APROVADO**.

---

## 4. BACKUP REALIZADO
* **Formato:** Backup JSON estruturado, expurgado de dados sensíveis (sem hashes de senhas, sem segredos ou tokens).
* **Localização Externa:**
  `C:/Users/Wagner/.gemini/antigravity/brain/aafbf3d6-d79f-4018-8556-91022be4e7fe/scratch/backup_17_accounts.json`
* **Status no Git:** Armazenado fora da árvore do repositório, garantindo zero exposição.

---

## 5. OBJETOS DE STORAGE REMOVIDOS
* **Usuário Afetado:** `cmuenx1yc000112nh14u6sdhf` (`checkout_audit_user_a@qrmaster.com`)
* **Prefixo Restrito Executado:** `users/cmuenx1yc000112nh14u6sdhf/`
* **Arquivos Físicos Expurgados via API do Supabase Storage:**
  * `users/cmuenx1yc000112nh14u6sdhf/exports/test_1_1790524479652_7132c859.png`
  * `users/cmuenx1yc000112nh14u6sdhf/exports/test_2_1790524486922_a962b0af.png`
* **Proteção de Storage:** Nenhum prefixo abrangente (`users/` ou `exports/`) foi utilizado. Os storages de ADMIN, joaolucas, sodefumados e daianny permaneceram 100% intocados.

---

## 6. REGISTROS REMOVIDOS POR TABELA (TRANSAÇÃO ATÔMICA)

| Modelo / Tabela | Quantidade Antes | Quantidade Removida | Quantidade Depois |
| :--- | :---: | :---: | :---: |
| **User** | 24 | **17** | **7** |
| **QRCode** | 34 | **0** | **34** |
| **QRCodeScan** | 11 | **0** | **11** |
| **QRCodeCreationUsage** | 38 | **14** | **24** |
| **Subscription** | 8 | **5** | **3** |
| **ActivityLog** | 277 | **176** | **101** |
| **Session** | 252 | **228** | **24** |
| **AuthAccount** | 3 | **0** | **3** |
| **PasswordResetToken** | 1 | **0** | **1** |
| **GeneratedFile** | 15 | **2** | **13** |
| **Campaign** | 0 | **0** | **0** |
| **Category** | 21 | **0** | **21** |
| **MultiLinkPage** | 0 | **0** | **0** |
| **UserSettings** | 7 | **0** | **7** |
| **WebhookEvent** | 360 | **0** | **360** |

*Observação Crucial:* **Zero DELETEs em WebhookEvent**. Todos os 360 eventos de auditoria financeira foram preservados.

---

## 7. VALIDAÇÃO DAS 7 CONTAS PRESERVADAS

### 7.1. Validação KEEP ADMIN (`cmudggqyb0001y7arfrb3e3ff`)
* **Email:** `masterdigitalqr@gmail.com`
* **Role:** `ADMIN`
* **Plano:** `BUSINESS`
* **QR Codes:** 1 QR dinâmico ativo (`rblAMYBt`, tipo `social`, 2 scans mantidos).
* **Storage:** 1 arquivo PNG de exportação mantido intacto.
* **Status:** **100% ÍNTEGRO**.

### 7.2. Validação KEEP joaolucas (`cmu7kt6i00001963f259rdlcj`)
* **Email:** `itzjhonzin@gmail.com`
* **Nome:** `joaolucas`
* **Role:** `USER`
* **Plano:** `PRO`
* **Assinatura Mercado Pago (#178856033673):** `cmu8hps850003e0kf40520blk` ativa e mantida.
* **Webhook Mercado Pago:** `mp_payment_178856033673` ativo e mantido.
* **QR Code:** 1 QR dinâmico ativo (`Auejtw2I`, tipo `url`, 1 scan mantido).
* **Ledger de Quota:** 1 criação mantida intacta.
* **Status:** **100% ÍNTEGRO**.

### 7.3. Validação REVIEW sodefumados7l@gmail.com (`cmufhmh550001itcoxhhoi61e`)
* **Nome:** `wagner ferreira`
* **Assinatura Mercado Pago (#180730936696):** `cmug42fqn00035hytpz6oga3t` ativa e mantida.
* **Webhooks Associados:** `mp_payment_180730936696` e `mp_claim_180730936696` mantidos.
* **QR Codes:** 12 QR codes mantidos (6 dinâmicos, 6 scans mantidos).
* **Storage:** 8 arquivos PNG mantidos intactos.
* **Status:** **100% ÍNTEGRO**.

### 7.4. Validação REVIEW daiannyjl@gmail.com (`cmukd5zga0001lxp4t5kq2awe`)
* **Nome:** `daianny esposa`
* **QR Codes:** 20 QR codes mantidos (13 dinâmicos com shortCodes públicos ativos, 2 scans mantidos).
* **Storage:** 4 arquivos PNG mantidos intactos.
* **Ledger de Quota:** 16 registros mantidos intactos.
* **Status:** **100% ÍNTEGRO**.

### 7.5. Validação REVIEW carloswagnerf42@gmail.com (`cmul5ivy20001pvxe6fllq572`)
* Google OAuth vinculado (`google:117703806959785333983`) mantido intacto.
* **Status:** **100% ÍNTEGRO**.

### 7.6. Validação REVIEW lojainstashopng@gmail.com (`cmuot0hao000hrxdnfihkl6c1`)
* Cadastro recente do operador mantido intacto.
* **Status:** **100% ÍNTEGRO**.

### 7.7. Validação REVIEW analivia@gmail.con (`cmuh5ho220001m0ji40mf63rj`)
* Cadastro mantido intacto.
* **Status:** **100% ÍNTEGRO**.

---

## 8. INTEGRIDADE DE QR CODES, SCANS E LEDGER DE QUOTA
* **QR Codes Globais:** Antes: 34 | Depois: 34 (Redução: 0).
* **Scans Globais:** Antes: 11 | Depois: 11 (Redução: 0).
* **Ledger de Quota (`QRCodeCreationUsage`):**
  * Redução estritamente igual a 14 (registros de testes das contas de funil).
  * Ledger dos 7 usuários preservados permanece 100% idêntico (Total: 24).

---

## 9. SMOKE TESTS EM PRODUÇÃO (`https://qrmasterdigital.com`)
* `GET /` -> Status `200 OK` (174.157 bytes)
* `GET /login` -> Status `200 OK` (18.585 bytes)
* `GET /register` -> Status `200 OK` (27.815 bytes)
* `GET /q/Auejtw2I` (QR dinâmico de joaolucas) -> Status `307 Temporary Redirect`
* `GET /q/rblAMYBt` (QR dinâmico de ADMIN) -> Status `307 Temporary Redirect`
* **Status Operacional:** Aplicação 100% online, estável e operacional.

---

## 10. STATUS FINAL DO GIT
* `git status --short`:
  * `?? TEST_ACCOUNTS_CLEANUP_AUDIT.md` (relatório da Fase 01, untracked)
  * `?? TEST_ACCOUNTS_CLEANUP_EXECUTION.md` (relatório da Fase 02, untracked)
* `git diff --stat`: 0 files changed.
* `git diff`: Vazio.
* Zero commits, zero pushes, zero deploys realizados.

---

CLEANUP 02 COMPLETE — 17 TEST ACCOUNTS REMOVED — 7 PROTECTED ACCOUNTS PRESERVED
