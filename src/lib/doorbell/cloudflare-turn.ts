/**
 * Adaptador Isolado Cloudflare Realtime TURN para Campainha Inteligente
 * 
 * Comunica-se exclusivamente no backend com a API oficial da Cloudflare:
 * POST https://rtc.live.cloudflare.com/v1/turn/keys/{TURN_KEY_ID}/credentials/generate-ice-servers
 * 
 * Requisitos e Arquitetura de Segurança:
 * 1. Requisição HTTP somente pelo backend (runtime Node.js).
 * 2. Validação rigorosa de status HTTP e estrutura da resposta.
 * 3. Validação de presença obrigatória de iceServers, urls, username e credential.
 * 4. Zero vazamento de API Token ou Key ID para o frontend ou logs.
 * 5. Tratamento de timeout com AbortController.
 * 6. Sem reutilização de credenciais entre chamadas (zero cache global).
 * 7. Isolamento de transporte cliente-servidor (UDP, TCP, TLS) sem afirmação de relé TCP RFC 6062.
 */

import { WebRtcIceConfig, IceServerConfig } from "./types";

export interface CloudflareTurnOptions {
  callId?: string;
  ttlSeconds?: number;
  timeoutMs?: number;
  // Permite injeção de fetch customizado para testes e isolamento de rede
  fetchFn?: typeof fetch;
}

export type CloudflareTurnErrorCode =
  | "MISSING_ENV"
  | "HTTP_ERROR"
  | "TIMEOUT"
  | "INVALID_RESPONSE"
  | "MISSING_CREDENTIALS";

export interface CloudflareTurnResult {
  success: boolean;
  config?: WebRtcIceConfig;
  errorCode?: CloudflareTurnErrorCode;
  status?: number;
  message?: string;
}

const CLOUDFLARE_TURN_ENDPOINT_BASE = "https://rtc.live.cloudflare.com/v1/turn/keys";
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_TTL_SECONDS = 3600;

/**
 * Sanitiza e valida o TTL configurado (entre 60s e 86400s)
 */
export function resolveCloudflareTtl(customTtl?: number): number {
  if (typeof customTtl === "number" && !isNaN(customTtl) && customTtl > 0) {
    return Math.min(Math.max(Math.floor(customTtl), 60), 86400);
  }

  const envTtlStr = process.env.CLOUDFLARE_TURN_TTL_SECONDS?.trim();
  if (envTtlStr) {
    const parsed = parseInt(envTtlStr, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return Math.min(Math.max(parsed, 60), 86400);
    }
  }

  return DEFAULT_TTL_SECONDS;
}

/**
 * Verifica se uma string de configuração é um placeholder ou valor inválido
 */
function isConfigPlaceholder(val?: string | null): boolean {
  if (!val) return true;
  const s = val.trim().toLowerCase();
  return (
    s.length === 0 ||
    s.includes("cole_aqui") ||
    s.includes("your-") ||
    s.includes("[your-") ||
    s.includes("xxxx")
  );
}

/**
 * Retorna se o Cloudflare TURN possui credenciais preenchidas no ambiente
 */
export function isCloudflareTurnConfigured(): boolean {
  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_TURN_API_TOKEN?.trim();
  return !isConfigPlaceholder(keyId) && !isConfigPlaceholder(apiToken);
}

/**
 * Solicita credenciais efêmeras à API oficial do Cloudflare Realtime TURN
 */
export async function requestCloudflareTurnCredentials(
  options: CloudflareTurnOptions = {}
): Promise<CloudflareTurnResult> {
  const keyId = process.env.CLOUDFLARE_TURN_KEY_ID?.trim();
  const apiToken = process.env.CLOUDFLARE_TURN_API_TOKEN?.trim();

  if (isConfigPlaceholder(keyId) || isConfigPlaceholder(apiToken)) {
    return {
      success: false,
      errorCode: "MISSING_ENV",
      message: "Credenciais Cloudflare TURN (KEY_ID ou API_TOKEN) não configuradas no ambiente.",
    };
  }

  const ttl = resolveCloudflareTtl(options.ttlSeconds);
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const fetchImpl = options.fetchFn ?? fetch;

  const url = `${CLOUDFLARE_TURN_ENDPOINT_BASE}/${encodeURIComponent(keyId!)}/credentials/generate-ice-servers`;

  const controller = new AbortController();
  const timeoutTimer = setTimeout(() => {
    controller.abort();
  }, timeoutMs);

  try {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ ttl }),
      signal: controller.signal,
    });

    clearTimeout(timeoutTimer);

    if (!res.ok) {
      let statusDesc = "Erro na requisição Cloudflare TURN";
      if (res.status === 401) {
        statusDesc = "Autenticação rejeitada pela Cloudflare TURN API (Token inválido ou revogado).";
      } else if (res.status === 403) {
        statusDesc = "Permissão negada pela Cloudflare TURN API (Verifique permissões de Calls/TURN da chave).";
      } else if (res.status === 429) {
        statusDesc = "Taxa de requisições excedida na Cloudflare TURN API (Rate limit).";
      } else if (res.status >= 500) {
        statusDesc = `Serviço Cloudflare TURN indisponível no momento (HTTP ${res.status}).`;
      }

      return {
        success: false,
        errorCode: "HTTP_ERROR",
        status: res.status,
        message: statusDesc,
      };
    }

    let data: any;
    try {
      data = await res.json();
    } catch {
      return {
        success: false,
        errorCode: "INVALID_RESPONSE",
        status: res.status,
        message: "A resposta da Cloudflare TURN API não contém um JSON válido.",
      };
    }

    if (!data || !Array.isArray(data.iceServers) || data.iceServers.length === 0) {
      return {
        success: false,
        errorCode: "INVALID_RESPONSE",
        status: res.status,
        message: "A resposta da Cloudflare TURN API não contém o array 'iceServers'.",
      };
    }

    // Validação estrita da estrutura dos iceServers
    const validatedIceServers: IceServerConfig[] = [];
    let hasValidTurn = false;

    for (const server of data.iceServers) {
      if (!server || !server.urls) continue;

      const urls = Array.isArray(server.urls)
        ? server.urls.filter((u: any) => typeof u === "string" && u.trim().length > 0)
        : typeof server.urls === "string" && server.urls.trim().length > 0
        ? [server.urls.trim()]
        : [];

      if (urls.length === 0) continue;

      const isTurn = urls.some((u: string) => u.startsWith("turn:") || u.startsWith("turns:"));

      if (isTurn) {
        const username = typeof server.username === "string" ? server.username.trim() : "";
        const credential = typeof server.credential === "string" ? server.credential.trim() : "";

        if (username.length > 0 && credential.length > 0) {
          hasValidTurn = true;
          validatedIceServers.push({
            urls,
            username,
            credential,
          });
        }
      } else {
        // Servidor STUN (não requer username/credential)
        validatedIceServers.push({ urls });
      }
    }

    if (!hasValidTurn || validatedIceServers.length === 0) {
      return {
        success: false,
        errorCode: "MISSING_CREDENTIALS",
        status: res.status,
        message: "Nenhum servidor TURN com credenciais válidas (username e credential) foi retornado pela API.",
      };
    }

    return {
      success: true,
      config: {
        iceServers: validatedIceServers,
        iceTransportPolicy: "all",
        provider: "cloudflare",
        degraded: false,
      },
    };
  } catch (err: any) {
    clearTimeout(timeoutTimer);

    if (err.name === "AbortError") {
      return {
        success: false,
        errorCode: "TIMEOUT",
        message: `Tempo limite de ${timeoutMs}ms esgotado ao contatar Cloudflare TURN API.`,
      };
    }

    return {
      success: false,
      errorCode: "HTTP_ERROR",
      message: "Falha de rede ao conectar com Cloudflare TURN API.",
    };
  }
}
