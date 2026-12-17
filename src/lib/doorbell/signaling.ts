/**
 * Motor de Sinalização WebRTC para Campainha Inteligente
 *
 * Implementa transporte de mensagens de sinalização (SDP Offer/Answer, ICE Candidates)
 * utilizando Upstash Redis como fila distribuída com TTL, limite de payload e teto de mensagens.
 * Em produção (NODE_ENV === "production"), opera em modo fail-closed caso o Redis esteja ausente ou offline.
 */

import { Redis } from "@upstash/redis";
import { SignalMessage, SignalType } from "./types";

const SIGNAL_TTL_SECONDS = 300; // 5 minutos de retenção máxima por chamada
export const MAX_SIGNAL_PAYLOAD_BYTES = 16 * 1024; // 16 KB por mensagem
export const MAX_SIGNALS_PER_CALL = 200; // Teto máximo de mensagens armazenadas por chamada
export const CALL_RINGING_MAX_AGE_MS = 120 * 1000; // Chamada em RINGING expira após 2 minutos
export const CALL_MAX_AGE_MS = 60 * 60 * 1000; // Duração máxima absoluta de chamada (1 hora)

export class SignalPayloadTooLargeError extends Error {
  readonly status = 413;
  constructor(message = "Payload de sinalização excede o limite permitido.") {
    super(message);
    this.name = "SignalPayloadTooLargeError";
  }
}

export class SignalQuotaExceededError extends Error {
  readonly status = 429;
  constructor(message = "Limite máximo de mensagens de sinalização atingido para esta chamada.") {
    super(message);
    this.name = "SignalQuotaExceededError";
  }
}

export class DoorbellInfraUnavailableError extends Error {
  readonly status = 503;
  constructor(message = "Infraestrutura de sinalização WebRTC indisponível no momento.") {
    super(message);
    this.name = "DoorbellInfraUnavailableError";
  }
}

// Fallback in-memory exclusivo para desenvolvimento local e testes automatizados
const memorySignalStore = new Map<string, { nextId: number; messages: SignalMessage[] }>();

function getRedisClient(): Redis | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();

  if (
    !url ||
    !token ||
    !url.startsWith("https://") ||
    url.includes("COLE_AQUI") ||
    token.includes("COLE_AQUI")
  ) {
    return null;
  }

  try {
    return new Redis({ url, token });
  } catch {
    return null;
  }
}

export function isSignalingStoreConfigured(): boolean {
  return getRedisClient() !== null;
}

/**
 * Verifica se a chamada ainda está ativa e dentro das janelas de expiração para sinalização.
 */
export function isCallSignalingActive(call: {
  status: string;
  startedAt: Date | string;
}, nowMs: number = Date.now()): { active: boolean; reason?: string } {
  if (call.status !== "RINGING" && call.status !== "ANSWERED") {
    return { active: false, reason: "Chamada já encerrada." };
  }

  const startedMs = new Date(call.startedAt).getTime();
  if (isNaN(startedMs)) {
    return { active: false, reason: "Chamada inválida." };
  }

  const ageMs = nowMs - startedMs;
  if (call.status === "RINGING" && ageMs > CALL_RINGING_MAX_AGE_MS) {
    return { active: false, reason: "Chamada expirada sem atendimento." };
  }

  if (ageMs > CALL_MAX_AGE_MS) {
    return { active: false, reason: "Tempo máximo da chamada excedido." };
  }

  return { active: true };
}

/**
 * Publica um novo sinal para a sessão WebRTC da chamada
 */
export async function publishSignal(
  callId: string,
  type: SignalType,
  sender: "visitor" | "resident",
  payload?: any,
  senderName?: string
): Promise<SignalMessage> {
  if (payload !== undefined) {
    const serializedBytes = Buffer.byteLength(JSON.stringify(payload), "utf8");
    if (serializedBytes > MAX_SIGNAL_PAYLOAD_BYTES) {
      throw new SignalPayloadTooLargeError(
        `Payload de sinalização (${serializedBytes} bytes) excede o máximo de ${MAX_SIGNAL_PAYLOAD_BYTES} bytes.`
      );
    }
  }

  const isProd = process.env.NODE_ENV === "production";
  const redis = getRedisClient();
  const now = Date.now();

  if (isProd && !redis) {
    throw new DoorbellInfraUnavailableError(
      "Sinalização em tempo real indisponível: Upstash Redis não configurado em produção."
    );
  }

  if (redis) {
    try {
      const counterKey = `doorbell:sig_seq:${callId}`;
      const listKey = `doorbell:signals:${callId}`;

      const currentLen = await redis.llen(listKey);
      if (currentLen >= MAX_SIGNALS_PER_CALL) {
        throw new SignalQuotaExceededError();
      }

      // Incrementa ID sequencial monotônico para garantir ordenação e lastEventId
      const id = await redis.incr(counterKey);
      await redis.expire(counterKey, SIGNAL_TTL_SECONDS);

      const message: SignalMessage = {
        id,
        callId,
        type,
        sender,
        senderName,
        payload,
        timestamp: now,
      };

      await redis.rpush(listKey, JSON.stringify(message));
      await redis.ltrim(listKey, 0, MAX_SIGNALS_PER_CALL - 1);
      await redis.expire(listKey, SIGNAL_TTL_SECONDS);

      return message;
    } catch (err) {
      if (err instanceof SignalQuotaExceededError || err instanceof SignalPayloadTooLargeError) {
        throw err;
      }
      if (isProd) {
        console.error("Falha crítica ao publicar sinal no Upstash Redis em produção.");
        throw new DoorbellInfraUnavailableError();
      }
      console.warn("Falha ao publicar sinal no Upstash Redis, utilizando store em memória:", err);
    }
  }

  // Fallback em memória apenas em ambiente não-produtivo
  let entry = memorySignalStore.get(callId);
  if (!entry) {
    entry = { nextId: 1, messages: [] };
    memorySignalStore.set(callId, entry);
  }

  if (entry.messages.length >= MAX_SIGNALS_PER_CALL) {
    throw new SignalQuotaExceededError();
  }

  const id = entry.nextId++;
  const message: SignalMessage = {
    id,
    callId,
    type,
    sender,
    senderName,
    payload,
    timestamp: now,
  };

  entry.messages.push(message);
  return message;
}

/**
 * Recupera mensagens de sinalização enviadas após `afterId`
 */
export async function getSignalsAfter(
  callId: string,
  afterId: number = 0
): Promise<SignalMessage[]> {
  const isProd = process.env.NODE_ENV === "production";
  const redis = getRedisClient();

  if (isProd && !redis) {
    throw new DoorbellInfraUnavailableError(
      "Sinalização em tempo real indisponível: Upstash Redis não configurado em produção."
    );
  }

  if (redis) {
    try {
      const listKey = `doorbell:signals:${callId}`;
      const items = await redis.lrange(listKey, 0, MAX_SIGNALS_PER_CALL - 1);

      if (items && Array.isArray(items)) {
        const messages: SignalMessage[] = items
          .map((item) => {
            if (typeof item === "string") {
              try {
                return JSON.parse(item) as SignalMessage;
              } catch {
                return null;
              }
            }
            return item as SignalMessage;
          })
          .filter((m): m is SignalMessage => m !== null && m.id > afterId);

        return messages;
      }
    } catch (err) {
      if (isProd) {
        console.error("Falha crítica ao ler sinais no Upstash Redis em produção.");
        throw new DoorbellInfraUnavailableError();
      }
      console.warn("Falha ao recuperar sinais no Upstash Redis, utilizando store em memória:", err);
    }
  }

  // Fallback em memória apenas em ambiente não-produtivo
  const entry = memorySignalStore.get(callId);
  if (!entry) return [];

  return entry.messages.filter((m) => m.id > afterId);
}

/**
 * Remove sinais da chamada após conclusão ou timeout
 */
export async function clearSignals(callId: string): Promise<void> {
  const redis = getRedisClient();

  if (redis) {
    try {
      await Promise.all([
        redis.del(`doorbell:sig_seq:${callId}`),
        redis.del(`doorbell:signals:${callId}`),
      ]);
    } catch {
      // Ignora falha de deleção
    }
  }

  memorySignalStore.delete(callId);
}
