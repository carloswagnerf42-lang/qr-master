/**
 * Utilitários VAPID (RFC 8292) para Web Push Notifications
 * 
 * Implementação nativa em Node.js (crypto) sem necessidade de bibliotecas externas pesadas.
 */

import crypto from "crypto";

export interface VapidKeys {
  publicKey: string;  // Base64URL string (65 bytes uncompressed P-256 point)
  privateKey: string; // Base64URL string (32 bytes scalar)
}

/**
 * Gera um par de chaves VAPID criptograficamente seguro na curva NIST P-256 (prime256v1).
 */
export function generateVapidKeys(): VapidKeys {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });

  const pubJwk = publicKey.export({ format: "jwk" });
  const privJwk = privateKey.export({ format: "jwk" });

  if (!pubJwk.x || !pubJwk.y || !privJwk.d) {
    throw new Error("Falha ao exportar JWK das chaves VAPID.");
  }

  // Chave pública uncomprimida: 0x04 + X (32 bytes) + Y (32 bytes) = 65 bytes
  const rawPub = Buffer.concat([
    Buffer.from([0x04]),
    Buffer.from(pubJwk.x, "base64url"),
    Buffer.from(pubJwk.y, "base64url"),
  ]);

  const rawPriv = Buffer.from(privJwk.d, "base64url");

  return {
    publicKey: rawPub.toString("base64url"),
    privateKey: rawPriv.toString("base64url"),
  };
}

/**
 * Converte chave pública VAPID de string Base64URL para Uint8Array para uso no navegador
 */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Valida se um par de chaves VAPID (pública e privada) é matematicamente consistente
 * na curva elíptica NIST P-256.
 */
export function validateVapidPair(publicKey: string, privateKey: string): boolean {
  if (!publicKey || !privateKey) return false;
  try {
    const ecdh = crypto.createECDH("prime256v1");
    ecdh.setPrivateKey(Buffer.from(privateKey, "base64url"));
    const derivedPub = ecdh.getPublicKey("base64url");
    return derivedPub === publicKey;
  } catch {
    return false;
  }
}

export interface VapidDiagnostics {
  configured: boolean;
  hasPublicKey: boolean;
  hasPrivateKey: boolean;
  isValidPair: boolean;
  message: string;
}

/**
 * Retorna o diagnóstico operacional de configuração das chaves VAPID sem expor a chave privada.
 */
export function getVapidDiagnostics(): VapidDiagnostics {
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
  const priv = process.env.VAPID_PRIVATE_KEY?.trim() || "";

  const hasPublicKey = Boolean(pub && !pub.includes("COLE_AQUI") && !pub.includes("[YOUR-"));
  const hasPrivateKey = Boolean(priv && !priv.includes("COLE_AQUI") && !priv.includes("[YOUR-"));

  if (!hasPublicKey && !hasPrivateKey) {
    return {
      configured: false,
      hasPublicKey: false,
      hasPrivateKey: false,
      isValidPair: false,
      message: "Chaves VAPID não configuradas no arquivo .env. Notificações com navegador fechado estão desabilitadas.",
    };
  }

  if (hasPublicKey !== hasPrivateKey) {
    return {
      configured: false,
      hasPublicKey,
      hasPrivateKey,
      isValidPair: false,
      message: hasPublicKey
        ? "NEXT_PUBLIC_VAPID_PUBLIC_KEY está presente, mas VAPID_PRIVATE_KEY está ausente no servidor."
        : "VAPID_PRIVATE_KEY está presente, mas NEXT_PUBLIC_VAPID_PUBLIC_KEY está ausente no frontend.",
    };
  }

  const isValidPair = validateVapidPair(pub, priv);

  if (!isValidPair) {
    return {
      configured: false,
      hasPublicKey: true,
      hasPrivateKey: true,
      isValidPair: false,
      message: "ERRO DE INCONSISTÊNCIA: A chave pública NEXT_PUBLIC_VAPID_PUBLIC_KEY não corresponde à chave privada VAPID_PRIVATE_KEY.",
    };
  }

  return {
    configured: true,
    hasPublicKey: true,
    hasPrivateKey: true,
    isValidPair: true,
    message: "Chaves VAPID configuradas e validadas com sucesso (NIST P-256).",
  };
}
