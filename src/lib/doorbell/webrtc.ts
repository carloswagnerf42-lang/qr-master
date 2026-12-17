/**
 * Configuração e fábrica de Servidores ICE (STUN/TURN) para WebRTC
 * 
 * Suporta:
 * 1. STUN público para desenvolvimento local.
 * 2. TURN sobre UDP, TCP e TLS (TURNS).
 * 3. Credenciais estáticas ou credenciais temporárias efêmeras (RFC 7635 REST API).
 * 4. Diagnóstico transparente de conectividade.
 */

import crypto from "crypto";
import { WebRtcIceConfig, IceServerConfig } from "./types";
import {
  isCloudflareTurnConfigured,
  requestCloudflareTurnCredentials,
} from "./cloudflare-turn";

const DEFAULT_STUN_SERVERS = [
  "stun:stun.l.google.com:19302",
  "stun:stun1.l.google.com:19302",
];

export interface TurnDiagnostics {
  configured: boolean;
  provider?: "cloudflare" | "coturn" | "stun";
  urlsCount: number;
  transports: ("udp" | "tcp" | "tls")[];
  hasCredentials: boolean;
  isEphemeralSecret: boolean;
  message: string;
}

/**
 * Retorna as configurações dos servidores ICE para os navegadores.
 * Suporta credenciais estáticas (TURN_USERNAME / TURN_CREDENTIAL)
 * ou geração dinâmica temporária (TURN_SECRET) conforme RFC 7635.
 */
export function getIceServers(callId?: string): WebRtcIceConfig {
  const iceServers: IceServerConfig[] = [];

  // 1. Configuração de STUN (Público ou customizado)
  const envStun = process.env.WEBRTC_STUN_URLS;
  if (envStun) {
    const urls = envStun.split(",").map((s) => s.trim()).filter(Boolean);
    if (urls.length > 0) {
      iceServers.push({ urls });
    }
  } else {
    iceServers.push({ urls: DEFAULT_STUN_SERVERS });
  }

  // 2. Configuração de TURN (Crítico para travessia em redes móveis 4G/5G com CGNAT)
  const envTurn = process.env.WEBRTC_TURN_URLS;
  const turnSecret = process.env.WEBRTC_TURN_SECRET;
  let turnUser = process.env.WEBRTC_TURN_USERNAME;
  let turnPass = process.env.WEBRTC_TURN_CREDENTIAL;

  // Geração dinâmica de credenciais temporárias (RFC 7635) se WEBRTC_TURN_SECRET estiver definido
  if (envTurn && turnSecret && !turnUser) {
    const ttlSeconds = 3600; // 1 hora de validade
    const expiryTimestamp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const username = `${expiryTimestamp}:${callId || "session"}`;
    const credential = crypto
      .createHmac("sha1", turnSecret)
      .update(username)
      .digest("base64");

    turnUser = username;
    turnPass = credential;
  }

  if (envTurn) {
    const turnUrls = envTurn.split(",").map((u) => u.trim()).filter(Boolean);
    if (turnUrls.length > 0) {
      const serverConfig: IceServerConfig = {
        urls: turnUrls,
      };

      if (turnUser) serverConfig.username = turnUser;
      if (turnPass) serverConfig.credential = turnPass;

      iceServers.push(serverConfig);
    }
  }

  const hasTurn = Boolean(envTurn && iceServers.some((s) => Boolean(s.username && s.credential)));

  return {
    iceServers,
    iceTransportPolicy: "all",
    provider: hasTurn ? "coturn" : "stun",
    degraded: false,
  };
}

/**
 * Retorna as configurações dos servidores ICE de forma assíncrona,
 * suportando provedores gerenciados via REST API (como Cloudflare Realtime TURN)
 * e mantendo fallback estrito para Coturn e STUN público.
 */
export async function getIceServersAsync(callId?: string): Promise<WebRtcIceConfig> {
  const provider = (process.env.DOORBELL_TURN_PROVIDER || "").toLowerCase().trim();
  const isProd = process.env.NODE_ENV === "production";

  if (provider === "cloudflare") {
    const res = await requestCloudflareTurnCredentials({ callId });
    if (res.success && res.config) {
      return {
        ...res.config,
        provider: "cloudflare",
        degraded: false,
        unavailable: false,
      };
    }
    // Fallback para Coturn se configurado; em produção sem Coturn, sinaliza TURN indisponível
    console.warn(
      `[TURN Provider] Falha ao obter credenciais Cloudflare (${res.errorCode || "ERRO"}), avaliando fallback:`,
      res.message
    );
    const fallback = getIceServers(callId);
    const hasCoturnFallback = fallback.provider === "coturn";
    return {
      ...fallback,
      provider: fallback.provider || "stun",
      degraded: true,
      unavailable: isProd && !hasCoturnFallback,
    };
  }

  // Provedor Coturn ou STUN (síncrono existente)
  const syncConfig = getIceServers(callId);
  if (isProd && syncConfig.provider !== "coturn") {
    return {
      ...syncConfig,
      degraded: true,
      unavailable: true,
    };
  }
  return {
    ...syncConfig,
    unavailable: false,
  };
}

/**
 * Retorna diagnóstico técnico da infraestrutura TURN sem expor segredos.
 * Documenta separadamente os transportes de conexão cliente-servidor UDP, TCP e TLS
 * (sem afirmar suporte a relé de conexão TCP ponta-a-ponta RFC 6062).
 */
export function getTurnDiagnostics(): TurnDiagnostics {
  const provider = (process.env.DOORBELL_TURN_PROVIDER || "").toLowerCase().trim();

  // 1. Diagnóstico do Provedor Cloudflare Realtime TURN
  if (provider === "cloudflare") {
    const isConfigured = isCloudflareTurnConfigured();
    const transports: ("udp" | "tcp" | "tls")[] = isConfigured ? ["udp", "tcp", "tls"] : [];

    return {
      configured: isConfigured,
      provider: "cloudflare",
      urlsCount: isConfigured ? 6 : 0,
      transports,
      hasCredentials: isConfigured,
      isEphemeralSecret: true,
      message: isConfigured
        ? "Cloudflare Realtime TURN configurado com emissão dinâmica efêmera via REST API oficial. Transportes de conexão cliente-servidor: UDP, TCP e TLS (relé de mídia UDP padrão RFC 5766/8656)."
        : "Provedor Cloudflare TURN selecionado, mas credenciais (CLOUDFLARE_TURN_KEY_ID ou CLOUDFLARE_TURN_API_TOKEN) estão ausentes ou inválidas no ambiente.",
    };
  }

  // 2. Diagnóstico Coturn / STUN existente
  const envTurn = process.env.WEBRTC_TURN_URLS?.trim() || "";
  const turnSecret = process.env.WEBRTC_TURN_SECRET?.trim() || "";
  const turnUser = process.env.WEBRTC_TURN_USERNAME?.trim() || "";
  const turnPass = process.env.WEBRTC_TURN_CREDENTIAL?.trim() || "";

  if (!envTurn || envTurn.includes("COLE_AQUI") || envTurn.includes("[YOUR-")) {
    return {
      configured: false,
      provider: "stun",
      urlsCount: 0,
      transports: [],
      hasCredentials: false,
      isEphemeralSecret: false,
      message: "Servidor TURN não configurado. Utilizando STUN do Google. Redes celulares 4G/5G com CGNAT ou NAT Simétrico falharão na conexão P2P.",
    };
  }

  const turnUrls = envTurn.split(",").map((u) => u.trim()).filter(Boolean);
  const transports: ("udp" | "tcp" | "tls")[] = [];

  for (const url of turnUrls) {
    const lower = url.toLowerCase();
    if (lower.startsWith("turns:") || lower.includes("transport=tls")) {
      if (!transports.includes("tls")) transports.push("tls");
    }
    if (lower.includes("transport=tcp")) {
      if (!transports.includes("tcp")) transports.push("tcp");
    }
    if (lower.includes("transport=udp") || (!lower.includes("transport=") && lower.startsWith("turn:"))) {
      if (!transports.includes("udp")) transports.push("udp");
    }
  }

  const isEphemeral = Boolean(turnSecret);
  const hasCredentials = Boolean((turnUser && turnPass) || turnSecret);

  return {
    configured: true,
    provider: "coturn",
    urlsCount: turnUrls.length,
    transports,
    hasCredentials,
    isEphemeralSecret: isEphemeral,
    message: `TURN Coturn configurado com ${turnUrls.length} URL(s) nos transportes cliente-servidor: ${transports.join(", ").toUpperCase() || "UDP"}. ${
      isEphemeral ? "Credenciais dinâmicas efêmeras (RFC 7635) ativas." : "Credenciais estáticas ativas."
    }`,
  };
}
