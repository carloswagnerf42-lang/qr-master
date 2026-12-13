/**
 * Motor de Sinalização WebRTC para Campainha Inteligente
 * 
 * Implementa transporte de mensagens de sinalização (SDP Offer/Answer, ICE Candidates)
 * utilizando Upstash Redis como fila distribuída com TTL e ordenação por ID sequencial.
 * 
 * Em caso de indisponibilidade do Redis ou em testes locais, utiliza fallback automático
 * resiliente em memória.
 */

import { Redis } from "@upstash/redis";
import { SignalMessage, SignalType } from "./types";

const SIGNAL_TTL_SECONDS = 300; // 5 minutos de retenção máxima por chamada

// Fallback in-memory para testes e ambientes de desenvolvimento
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
  const redis = getRedisClient();
  const now = Date.now();

  if (redis) {
    try {
      const counterKey = `doorbell:sig_seq:${callId}`;
      const listKey = `doorbell:signals:${callId}`;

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
      await redis.expire(listKey, SIGNAL_TTL_SECONDS);

      return message;
    } catch (err) {
      console.warn("Falha ao publicar sinal no Upstash Redis, utilizando store em memória:", err);
    }
  }

  // Fallback em memória
  let entry = memorySignalStore.get(callId);
  if (!entry) {
    entry = { nextId: 1, messages: [] };
    memorySignalStore.set(callId, entry);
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

  // Limpeza de chamadas antigas em memória (> 5 min)
  if (entry.messages.length > 200) {
    entry.messages = entry.messages.slice(-100);
  }

  return message;
}

/**
 * Recupera mensagens de sinalização enviadas após `afterId`
 * Permite reconexão transparente e tratamento de perda temporária de pacotes.
 */
export async function getSignalsAfter(
  callId: string,
  afterId: number = 0
): Promise<SignalMessage[]> {
  const redis = getRedisClient();

  if (redis) {
    try {
      const listKey = `doorbell:signals:${callId}`;
      const items = await redis.lrange(listKey, 0, -1);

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
      console.warn("Falha ao recuperar sinais no Upstash Redis, utilizando store em memória:", err);
    }
  }

  // Fallback em memória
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
