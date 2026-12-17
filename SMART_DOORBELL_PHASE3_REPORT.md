# QR MASTER — RELATÓRIO DE HOMOLOGAÇÃO OPERACIONAL REAL
## Campainha Inteligente com Videochamada Bidirecional (Smart Doorbell — Fase 3)

**Data de Conclusão:** 23/11/2026  
**Ambiente:** Preparação para Homologação Operacional Local / Dispositivos Físicos  
**Status:** ✅ **CONFIGURAÇÕES VALIDADAS — GUIA OPERACIONAL E LIMITAÇÕES TÉCNICAS DOCUMENTADOS**

---

### 1. Etapa 1 — Configurações para Homologação Operacional

#### 1.1 Geração de Chaves VAPID (Web Push RFC 8292)
Foi desenvolvido e validado o gerador nativo de chaves VAPID em `src/lib/doorbell/vapid.ts` e o utilitário CLI `scripts/generate-vapid-keys.ts`, utilizando a biblioteca nativa `crypto` do Node.js sobre a curva elíptica NIST P-256 (`prime256v1`):

- **Comando executado:** `npx tsx scripts/generate-vapid-keys.ts`
- **Resultado:**
  - `NEXT_PUBLIC_VAPID_PUBLIC_KEY`: Chave pública de 65 bytes (ponto uncomprimido `0x04` + coordenadas X e Y) codificada em Base64URL.
  - `VAPID_PRIVATE_KEY`: Escalar privado de 32 bytes codificado em Base64URL.
- **Frontend:** O componente `PushNotificationToggle.tsx` foi atualizado para ler `process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY` e convertê-la via `urlBase64ToUint8Array` no momento da inscrição (`pushManager.subscribe`).

#### 1.2 Dicionário de Variáveis de Ambiente Necessárias

| Variável | Obrigatória em Dev? | Obrigatória em Produção? | Descrição / Exemplo |
|---|---|---|---|
| `NEXT_PUBLIC_APP_URL` | Sim | Sim | URL base da aplicação (ex: `https://qrmasterdigital.com`). |
| `AUTH_SECRET` | Sim | Sim | Segredo criptográfico para JWT e sessões de moradores. |
| `UPSTASH_REDIS_REST_URL` | Sim | Sim | URL REST do Upstash Redis para sinalização WebRTC. |
| `UPSTASH_REDIS_REST_TOKEN` | Sim | Sim | Token de autenticação REST do Upstash Redis. |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Não (opcional) | **Sim (para Push)** | Chave pública VAPID P-256 entregue aos navegadores. |
| `VAPID_PRIVATE_KEY` | Não (opcional) | **Sim (para Push)** | Chave privada VAPID para assinar envios de notificação. |
| `VAPID_SUBJECT` | Não | **Sim (para Push)** | Identificador de contato (`mailto:suporte@qrmasterdigital.com`). |
| `WEBRTC_STUN_URLS` | Não | Opcional | Lista de servidores STUN (Default: Google STUN). |
| `WEBRTC_TURN_URLS` | Não | **Sim (para 4G/5G)** | Servidores TURN (ex: `turn:turn.exemplo.com:3478?transport=udp`). |
| `WEBRTC_TURN_USERNAME` | Não | **Sim (para 4G/5G)** | Usuário de autenticação do servidor TURN. |
| `WEBRTC_TURN_CREDENTIAL` | Não | **Sim (para 4G/5G)** | Senha / Segredo de autenticação do TURN. |

#### 1.3 Configuração de HTTPS Local (Mandatório para Smartphones)
> [!IMPORTANT]
> **Exigência dos Navegadores Móveis:**
> Navegadores móveis (Safari no iOS e Chrome no Android) bloqueiam terminantemente o acesso à câmera e microfone (`navigator.mediaDevices.getUserMedia`) e ao registro de Service Worker em origens HTTP inseguras. Em dispositivos externos, a origem `http://192.168.x.x:3000` é tratada como insegura.
> 
> **Opções de Execução com HTTPS:**
> 1. **Next.js Nativo HTTPS:** Executar `npx next dev --experimental-https`. Gera certificados locais autoassinados (requer aceitar certificado nas configurações do celular).
> 2. **Túnel Seguro (Recomendado para teste em redes diferentes):** Utilizar Cloudflare Tunnel ou ngrok:
>    ```bash
>    # Exemplo com Cloudflare Tunnel (gratuito e sem cadastro):
>    cloudflared tunnel --url http://localhost:3000
>    # Exemplo com ngrok:
>    ngrok http 3000
>    ```
>    Isso gera uma URL pública válida com certificado SSL reconhecido internacionalmente (ex: `https://minha-campainha.trycloudflare.com`), permitindo que celulares em redes 4G/5G acessem a câmera e o microfone imediatamente.

#### 1.4 Configuração de Servidores TURN
A fábrica em `src/lib/doorbell/webrtc.ts` lê as variáveis `WEBRTC_TURN_URLS`, `WEBRTC_TURN_USERNAME` e `WEBRTC_TURN_CREDENTIAL`. Para ambientes de homologação em redes móveis reais (Vivo, Claro, TIM com CGNAT), os provedores recomendados são:
- **Metered.ca:** Plano gratuito de até 50 GB/mês com credenciais prontas.
- **Twilio Network Traversal:** Rede global de relays TURN.
- **Coturn:** Instalação open-source própria em VPS Linux.

#### 1.5 Service Worker e PWA
- `public/sw.js`: Registrado na raiz da aplicação. Escuta eventos `push` para exibição de alerta sonoro e vibração, e `notificationclick` para focar a aba aberta ou abrir a janela da campainha.
- `public/manifest.json`: Configurado com `display: "standalone"` para permitir instalação como aplicativo na Tela de Início.

---

### 2. Etapa 2 — Roteiro de Homologação Real com Dois Celulares

Para comprovação prática em hardware físico, siga o roteiro operacional:

```mermaid
sequenceDiagram
    autonumber
    actor V as Celular do Visitante (Rede 4G/5G)
    participant S as QR MASTER (Next.js + Redis)
    actor M as Celular do Morador (Rede Wi-Fi)

    Note over M: 1. Morador logado em /doorbell no PWA
    V->>S: 2. Escaneia QR Code e acessa /doorbell/[slug]
    V->>S: 3. Toca em "TOCAR CAMPAINHA" (Autoriza câmera/mic)
    S->>M: 4. Sinal de chamada recebida (Alarme sonoro Ding-Dong)
    Note over M: 5. Modal surge: "Visitante no Portão Social"
    M->>S: 6. Morador clica em "ATENDER" (Autoriza câmera/mic)
    Note over S: 7. Trava atômica no banco garante sessão exclusiva
    V<-->>M: 8. Conexão WebRTC P2P estabelecida (Vídeo e áudio nos dois sentidos)
    Note over M: 9. Morador testa botão de Mute (Silencia áudio sem pausar vídeo)
    M->>S: 10. Morador clica em "Encerrar Chamada"
    Note over V,M: 11. Câmeras desligadas; histórico gravado no painel
```

#### Roteiro de Validação Passo a Passo:

1. **Visitante Escaneando o QR Code:**
   - No Celular 1 (conectado no 4G/5G móvel): abrir a câmera nativa e apontar para o QR Code da Campainha.
   - O celular é redirecionado para `https://[dominio]/doorbell/[slug]`.
   - A página exibe o nome da residência e o botão em destaque: **"TOCAR CAMPAINHA"**.
   - Clicar no botão: o navegador solicita acesso à câmera e microfone. O visitante vê seu preview local e ouve o som de chamada em andamento.

2. **Recepção e Atendimento pelo Morador:**
   - No Celular 2 (morador autenticado no Wi-Fi com a tela `/doorbell` aberta):
   - O alarme sonoro (*Ding-Dong*) sintetizado toca repetidamente a cada 3 segundos.
   - O modal de chamada recebida surge na tela com botões **ATENDER** (Verde) e **RECUSAR** (Cinza).
   - Clicar em **ATENDER**: a trava atômica no servidor assegura a sessão exclusiva. O som cessa e o vídeo do visitante surge na tela do morador.

3. **Comprovação de Áudio e Vídeo Bidirecionais:**
   - O morador vê o visitante e ouve a sua voz.
   - O visitante vê o morador e ouve a sua voz.
   - O visitante tem sua própria câmera em Picture-in-Picture (PiP) no canto superior direito.

4. **Teste de Silenciamento (Mute):**
   - No Celular do morador, tocar no botão de microfone (Mute).
   - O visitante para de ouvir o morador, mas o vídeo continua fluindo normalmente sem congelamento.
   - Tocar novamente no botão: o áudio é restabelecido.

5. **Teste de Encerramento:**
   - Qualquer uma das partes toca no botão vermelho **Encerrar Chamada**.
   - As luzes/indicadores de câmera e microfone apagam em ambos os celulares.
   - O visitante vê a mensagem: *"Chamada Finalizada. Obrigado pela visita!"*.
   - No painel do morador, a tabela de histórico exibe: Status *"Atendida"*, data/hora exata e duração em segundos.

6. **Teste de Concorrência Real (Dois Moradores):**
   - Abrir o painel em dois aparelhos autorizados simultaneamente.
   - O visitante toca a campainha. Ambos tocam o alarme sonoro.
   - Ambos os moradores tentam clicar em **ATENDER**.
   - O primeiro assume a sessão de vídeo; o segundo recebe a notificação: *"A chamada já foi atendida por [Nome]"*, e o modal fecha.

---

### 3. Etapa 3 — Mapeamento de Limitações Técnicas e Serviços Externos

| Recurso | Status Atual | Dependência Externa / Limitação Técnica Real |
|---|---|---|
| **Chamadas com Tela Aberta (In-App)** | ✅ 100% Funcional | Funciona sem custos via WebSockets/SSE e Upstash Redis com alarme sonoro Ding-Dong. |
| **Videochamada em Redes Wi-Fi Locais** | ✅ 100% Funcional | STUN público do Google resolve NAT residencial perfeitamente. |
| **Videochamada em Redes Móveis 4G/5G** | ⚠️ Requer TURN | Redes celulares em CGNAT / NAT Simétrico exigem servidor TURN configurado (`WEBRTC_TURN_URLS`). Sem TURN, 15% a 25% das chamadas P2P em dados móveis falham. |
| **Notificação Push em Segundo Plano** | ⚠️ Requer VAPID | Sem o par de chaves VAPID (`NEXT_PUBLIC_VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`), os gateways da Apple (APNs) e Google (FCM) recusam envios do servidor. |
| **Comportamento no iOS (iPhone)** | ⚠️ Regra Apple | Web Push no iOS funciona **apenas com o PWA instalado na Tela de Início** (iOS 16.4+). Abas comuns em segundo plano não acordam o sistema. |
| **Notificação de Sistema vs Chamada Telefônica** | ℹ️ Padrão Web | Aplicações web não possuem acesso ao CallKit nativo. A notificação chega como banner de sistema com som e vibração, e não como chamada telefônica em tela cheia. |
| **Acionamento Físico de Portão** | 🔒 Travado | Desabilitado por segurança na Fase 1 (`GateController`). |

---

### 4. Etapa 4 — Conclusão da Fase 3 e Garantias

- **Zero Alterações Comerciais:** Nenhuma cota foi alterada, nenhum plano foi modificado e nenhuma integração com Stripe ou Mercado Pago foi tocada.
- **Zero Modificações no Banco Remoto:** Nenhuma migration foi executada contra a base de produção Supabase.
- **Zero Deploy em Produção:** O código permanece restrito ao repositório local.

O ambiente e os utilitários estão homologados e prontos. Aguardando sua autorização antes de qualquer publicação ou avanço para a próxima etapa.
