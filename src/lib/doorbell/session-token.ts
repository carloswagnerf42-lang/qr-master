import crypto from "crypto";
import { NextRequest } from "next/server";

export const VISITOR_CALL_COOKIE_NAME = "qrmaster_visitor_call";

/**
 * Gera hash SHA-256 determinístico para armazenar sessionToken de chamada sem exposição em texto plano.
 */
export function hashDoorbellSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

/**
 * Compara o sessionToken recebido em tempo constante com o hash armazenado no banco.
 */
export function verifyDoorbellSessionToken(
  candidateToken: string | null | undefined,
  storedTokenHash: string | null | undefined
): boolean {
  if (!candidateToken || !storedTokenHash) return false;
  const trimmedCandidate = candidateToken.trim();
  const trimmedStored = storedTokenHash.trim();
  if (!trimmedCandidate || trimmedStored.length !== 64 || !/^[0-9a-f]{64}$/i.test(trimmedStored)) {
    return false;
  }

  const candidateHash = hashDoorbellSessionToken(trimmedCandidate);
  const a = Buffer.from(candidateHash, "hex");
  const b = Buffer.from(trimmedStored.toLowerCase(), "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Extrai o token de visitante exclusivamente de cabeçalho x-session-token, corpo JSON ou cookie HttpOnly
 * vinculado ao callId (evitando vazamento em query string / logs HTTP).
 */
export function extractVisitorSessionToken(
  req: NextRequest,
  callId: string,
  options?: { bodyToken?: string | null; allowQuery?: boolean }
): string | null {
  const headerToken = req.headers.get("x-session-token")?.trim();
  if (headerToken) return headerToken;

  const bodyToken = options?.bodyToken?.trim();
  if (bodyToken) return bodyToken;

  const cookieVal = req.cookies.get(VISITOR_CALL_COOKIE_NAME)?.value;
  if (cookieVal) {
    const sepIdx = cookieVal.indexOf(":");
    if (sepIdx > 0) {
      const cookieCallId = cookieVal.slice(0, sepIdx);
      const cookieToken = cookieVal.slice(sepIdx + 1).trim();
      if (cookieCallId === callId && cookieToken) {
        return cookieToken;
      }
    }
  }

  if (options?.allowQuery) {
    const queryToken = new URL(req.url).searchParams.get("token")?.trim();
    if (queryToken) return queryToken;
  }

  return null;
}
