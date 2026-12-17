# QR MASTER — FASE 6C: RELATÓRIO DE PREPARAÇÃO DO AMBIENTE DE HOMOLOGAÇÃO FÍSICA

> **Data:** 28 de Novembro de 2026  
> **Etapa:** Fase 6C — Etapa 1: Preparação do Ambiente Local e Roteiro de Teste Físico  
> **Status:** Ambiente Preparado — Aguardando Credenciais e Confirmação do Operador  
> **Dispositivos Alvo:** 2 Aparelhos Celulares Android (Chrome Atualizado / Contexto Seguro HTTPS)

---

## 1. ESTADO ATUAL DO PROJETO E VERIFICAÇÕES INICIAIS

Todas as verificações prévias de integridade do projeto foram executadas com sucesso:

| Verificação | Resultado | Detalhe Técnico |
| :--- | :---: | :--- |
| **Raiz do Projeto** | **CONFIRMADO** | `c:\Users\Wagner\3D Objects\New Bot Quotex\qr-master` |
| **Git Status** | **CONFIRMADO** | Branch `main`. Modificações locais preservadas sem descarte. Nenhum arquivo de produção alterado. |
| **Implementação Fase 6B.2** | **PRESENTE** | Adaptador Cloudflare TURN, Route Handlers reais, telemetria WebRTC, ICE restart, segregação de rate limits e transparência de degradação validados com **91/91 testes passando**. |
| **Checagem de Tipos TypeScript** | **0 ERROS** | `npx tsc --noEmit` executado sem nenhuma advertência ou falha de tipos. |
| **Status do `.env.local`** | **NÃO CRIADO** | O arquivo `.env.local` ainda não existe no projeto. Não há vazamento de segredos no repositório. |
| **Proteção no `.gitignore`** | **CONFIRMADO** | Linha 43 do `.gitignore` (`.env*.local`) garante que `.env.local` jamais será rastreado pelo Git. |
| **Porta Local da Aplicação** | **LIVRE** | Porta `3000` verificada via `netstat` e encontra-se totalmente disponível para inicialização do Next.js. |

---

## 2. FERRAMENTAS DE TÚNEL HTTPS DISPONÍVEIS

Para que os dois celulares Android consigam conceder permissão de câmera e microfone (`navigator.mediaDevices.getUserMedia`), o navegador Chrome exige obrigatoriamente um contexto seguro (**HTTPS**).

Foram identificadas duas ferramentas operacionais no ambiente local:

### 2.1 Opção Recomendada: Cloudflare Quick Tunnel (`cloudflared`)
- **Disponibilidade:** Verificada via `npx cloudflared --version` (v2026.11.2).
- **Vantagens:**
  - Gratuito e sem necessidade de cadastro ou conta.
  - Não exibe tela intermediária de aviso (interstitial warning), permitindo que o visitante abra a campainha diretamente no Android.
  - Opera sobre a infraestrutura global da Cloudflare com certificado TLS válido (`https://*.trycloudflare.com`).
- **Comando de execução:**
  ```bash
  npx cloudflared tunnel --url http://localhost:3000
  ```

### 2.2 Opção Alternativa: ngrok
- **Disponibilidade:** Binário instalado localmente em `C:\Users\Wagner\AppData\Local\Programs\Python\Python311\Scripts\ngrok.exe` (v3.37.6).
- **Comando de execução:**
  ```bash
  ngrok http 3000
  ```

---

## 3. PROCEDIMENTO SEGURO PARA INSERÇÃO DE CREDENCIAIS CLOUDFLARE

> [!IMPORTANT]
> **Privacidade e Segurança das Chaves**:
> - **NÃO** insira chaves no código-fonte ou em arquivos commitados.
> - **NÃO** envie credenciais ou tokens no chat.
> - As credenciais devem residir **exclusivamente no arquivo `.env.local`** na sua máquina.

### Como Obter as Credenciais no Painel Cloudflare:
1. Acesse o Cloudflare Dashboard: [https://dash.cloudflare.com](https://dash.cloudflare.com).
2. No menu lateral esquerdo, navegue até **Realtime** (ou **Calls**) > **TURN Keys**.
3. Clique em **Create TURN Key**.
4. Copie o **Key ID** (`CLOUDFLARE_TURN_KEY_ID`).
5. Copie o **API Token** gerado com permissões de Calls/TURN (`CLOUDFLARE_TURN_API_TOKEN`).
   *(Referência oficial: [Cloudflare Realtime TURN Documentation](https://developers.cloudflare.com/realtime/turn/generate-credentials/))*

### Como Configurar no Arquivo `.env.local`:
Crie o arquivo `qr-master/.env.local` com o seguinte conteúdo:

```env
# ==============================================================================
# SMART DOORBELL — HOMOLOGAÇÃO FÍSICA CLOUDFLARE TURN (FASE 6C)
# ==============================================================================
DOORBELL_TURN_PROVIDER="cloudflare"
CLOUDFLARE_TURN_KEY_ID="seu_key_id_aqui"
CLOUDFLARE_TURN_API_TOKEN="seu_api_token_aqui"
CLOUDFLARE_TURN_TTL_SECONDS="3600"
```

---

## 4. PREPARAÇÃO DA CAMPAINHA DE HOMOLOGAÇÃO (SEM AFETAR PRODUÇÃO)

Para testar a experiência completa sem interferir em dados reais ou produção:

1. **Conta de Morador de Teste**:
   - Com o servidor local ativo, o testador pode registrar uma conta local (ex: `morador.teste@homologacao.local`).
   - Acessar o painel em `/doorbell`.

2. **Criação da Campainha de Teste**:
   - Criar uma campainha intitulada `"Residência Homologação"` com entrada `"Portão Social"`.
   - Um QR Code exclusivo e um link público de visitante serão gerados automaticamente (`/doorbell/<slug>`).

3. **Validação do Fluxo com Dois Aparelhos Android**:

| Etapa | Aparelho 1: Morador (Atendedor) | Aparelho 2: Visitante (Chamador) |
| :---: | :--- | :--- |
| **Conectividade** | Conectado na rede **Wi-Fi** local. | Conectado em **Rede Móvel 4G/5G** (dados celulares Claro, Vivo ou TIM com CGNAT). |
| **Acesso** | Acessa `https://<URL_TUNNEL>/doorbell` logado. | Acessa `https://<URL_TUNNEL>/doorbell/<slug>` via leitura do QR Code ou link direto. |
| **Permissões** | Concede permissão de microfone e câmera no Chrome. | Concede permissão de microfone e câmera no Chrome. |
| **Acionamento** | Aguarda na página com som ativado. | Toca no botão **"Tocar Campainha"**. |
| **Atendimento** | Ouve o toque ("Ding-Dong"), vê o modal e clica em **"Atender"**. | Vê a tela de chamada conectando e aguarda o atendimento. |
| **Transmissão** | Vídeo do visitante aparece no modal; áudio bidirecional ativo. | Vídeo do morador aparece na tela; áudio bidirecional ativo. |
| **Diagnóstico** | Verifica no console `[WebRTC Telemetria]` se o tipo é `relay (cloudflare)` ou `direct (P2P)`. | Inspeciona `selectedCandidatePair` e latência percebida. |
| **Encerramento** | Clica em **"Encerrar"**; valida se o modal fecha e se a câmera é desligada. | Recebe sinal `call:ended`; valida se a câmera é desligada. |

---

## 5. PENDÊNCIAS PARA INICIAR OS TESTES FÍSICOS

Para disparar a execução prática, restam as seguintes ações operacionais:

1. [ ] **Operador:** Obter a `TURN Key` e `API Token` no painel Cloudflare e preencher o `.env.local` na máquina de desenvolvimento.
2. [ ] **Operador:** Confirmar a autorização para iniciar o servidor Next.js local (`npm run dev`) na porta `3000`.
3. [ ] **Operador:** Confirmar a autorização para iniciar o túnel HTTPS temporário (`cloudflared`).
4. [ ] **Operador:** Ter em mãos os 2 aparelhos celulares Android com Google Chrome atualizado (um no Wi-Fi e um no 4G/5G).

---

## 6. GARANTIAS E RESTRIÇÕES CUMPRIDAS

- **Nenhum deploy realizado.**
- **Nenhuma migração executada.**
- **Nenhum banco de dados ou Supabase remoto modificado.**
- **Nenhum faturamento, plano, Stripe ou Mercado Pago alterado.**
- **Abertura física de portão mantida travada (status `DISABLED_PHASE_1`).**

---
*Relatório gerado em estrita conformidade com as diretrizes da Fase 6C — Etapa 1.*  
*Aguardando confirmação do operador para os próximos passos.*
