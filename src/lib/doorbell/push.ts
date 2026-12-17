/**
 * Despachante de Notificações Web Push (Server-Side)
 * 
 * Implementa o protocolo Web Push RFC 8030 / RFC 8292 com assinatura VAPID,
 * suporte à remoção automática de dispositivos desinscritos (HTTP 404/410) e
 * tratamento gracioso quando as chaves VAPID estiverem ausentes.
 */

import crypto from "crypto";
import { prisma } from "@/lib/db";
import { getVapidDiagnostics } from "./vapid";
import { validatePushSubscriptionInput } from "./push-validation";

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  callId?: string;
}

export interface PushDispatchResult {
  totalDevices: number;
  dispatched: number;
  failed: number;
  removedExpired: number;
  status: "SUCCESS" | "PARTIAL" | "FAILED" | "VAPID_MISSING" | "NO_DEVICES";
  message: string;
}

function decodeBase64Flexible(input: string): Buffer {
  const normalized = input.trim().replace(/-/g, "+").replace(/_/g, "/");
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, "base64");
}

function hmacSha256(key: Buffer, data: Buffer): Buffer {
  return crypto.createHmac("sha256", key).update(data).digest();
}

/**
 * Criptografa o payload JSON segundo a especificação RFC 8291 (aes128gcm),
 * exigida por FCM (Android Chrome) e Apple Push (iOS Safari PWA).
 */
export function encryptWebPushPayload(
  payload: string | Buffer,
  p256dhBase64: string,
  authBase64: string
): Buffer {
  const uaPublic = decodeBase64Flexible(p256dhBase64);
  const authSecret = decodeBase64Flexible(authBase64);

  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error("Chave p256dh inválida (esperado ponto P-256 uncompressed de 65 bytes).");
  }
  if (authSecret.length !== 16) {
    throw new Error("Segredo auth Web Push inválido (esperado 16 bytes).");
  }

  const salt = crypto.randomBytes(16);
  const asEcdh = crypto.createECDH("prime256v1");
  asEcdh.generateKeys();
  const asPublic = asEcdh.getPublicKey();
  const sharedSecret = asEcdh.computeSecret(uaPublic);

  const prkKey = hmacSha256(authSecret, sharedSecret);
  const keyInfo = Buffer.concat([Buffer.from("WebPush: info\x00", "utf8"), uaPublic, asPublic]);
  const ikm = hmacSha256(prkKey, Buffer.concat([keyInfo, Buffer.from([0x01])]));

  const prk = hmacSha256(salt, ikm);
  const cek = hmacSha256(prk, Buffer.from("Content-Encoding: aes128gcm\x00\x01", "utf8")).subarray(0, 16);
  const nonce = hmacSha256(prk, Buffer.from("Content-Encoding: nonce\x00\x01", "utf8")).subarray(0, 12);

  const rawPayload = typeof payload === "string" ? Buffer.from(payload, "utf8") : payload;
  const paddedPlaintext = Buffer.concat([rawPayload, Buffer.from([0x02])]);

  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const encrypted = Buffer.concat([cipher.update(paddedPlaintext), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(21 + asPublic.length);
  salt.copy(header, 0);
  header.writeUInt32BE(4096, 16);
  header.writeUInt8(asPublic.length, 20);
  asPublic.copy(header, 21);

  return Buffer.concat([header, encrypted]);
}

/**
 * Gera o cabeçalho Authorization VAPID (RFC 8292) com extração exata dos bytes X/Y de P-256.
 */
export function buildVapidAuthorizationHeader(params: {
  endpoint: string;
  publicKey: string;
  privateKey: string;
  subject?: string;
}): string {
  const endpointUrl = new URL(params.endpoint);
  const audience = `${endpointUrl.protocol}//${endpointUrl.host}`;
  const expiry = Math.floor(Date.now() / 1000) + 12 * 3600;
  const rawSubject = (params.subject || "mailto:qrmasterdigital@gmail.com").trim();
  const subject =
    rawSubject.startsWith("mailto:") || rawSubject.startsWith("https://")
      ? rawSubject
      : `mailto:${rawSubject}`;

  const pubBuf = decodeBase64Flexible(params.publicKey);
  if (pubBuf.length !== 65 || pubBuf[0] !== 0x04) {
    throw new Error("Chave pública VAPID inválida.");
  }

  const jwtHeader = Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })).toString("base64url");
  const jwtPayload = Buffer.from(
    JSON.stringify({ aud: audience, exp: expiry, sub: subject })
  ).toString("base64url");
  const unsignedToken = `${jwtHeader}.${jwtPayload}`;

  const privKey = crypto.createPrivateKey({
    key: {
      kty: "EC",
      crv: "P-256",
      d: params.privateKey.trim(),
      x: pubBuf.subarray(1, 33).toString("base64url"),
      y: pubBuf.subarray(33, 65).toString("base64url"),
    },
    format: "jwk",
  });

  const signer = crypto.createSign("SHA256");
  signer.update(unsignedToken);
  const signature = signer.sign({ key: privKey, dsaEncoding: "ieee-p1363" }, "base64url");

  return `vapid t=${unsignedToken}.${signature}, k=${params.publicKey.trim()}`;
}

/**
 * Notifica todos os dispositivos registrados e ativos dos moradores de uma campainha.
 */
export async function notifyDoorbellResidents(
  doorbellId: string,
  payload: PushNotificationPayload
): Promise<PushDispatchResult> {
  const vapid = getVapidDiagnostics();

  // 1. Busca dispositivos dos moradores com notificações ativas
  const devices = await prisma.doorbellDevice.findMany({
    where: {
      resident: {
        doorbellId,
        isNotifyEnabled: true,
      },
    },
  });

  if (devices.length === 0) {
    return {
      totalDevices: 0,
      dispatched: 0,
      failed: 0,
      removedExpired: 0,
      status: "NO_DEVICES",
      message: "Nenhum dispositivo registrado para esta campainha.",
    };
  }

  // 2. Se as chaves VAPID não estiverem configuradas, registra aviso e retorna sem crash
  if (!vapid.configured) {
    console.warn(`[Web Push] Disparo cancelado: ${vapid.message}`);
    return {
      totalDevices: devices.length,
      dispatched: 0,
      failed: devices.length,
      removedExpired: 0,
      status: "VAPID_MISSING",
      message: vapid.message,
    };
  }

  let dispatched = 0;
  let failed = 0;
  let removedExpired = 0;

  const serializedPayload = JSON.stringify({
    title: payload.title,
    body: payload.body,
    url: payload.url || "/doorbell",
    tag: payload.tag || "doorbell-call",
    callId: payload.callId,
  });

  const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!;
  const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY!;
  const vapidSubject = process.env.VAPID_SUBJECT || "mailto:qrmasterdigital@gmail.com";

  // 3. Itera sobre cada dispositivo registrado
  for (const device of devices) {
    try {
      const subValidation = validatePushSubscriptionInput({
        endpoint: device.endpoint,
        p256dh: device.p256dh,
        auth: device.auth,
      });
      if (!subValidation.valid) {
        failed++;
        console.warn("[Web Push] Dispositivo rejeitado por validação SSRF/cripto:", {
          deviceId: device.id,
        });
        continue;
      }

      const authHeader = buildVapidAuthorizationHeader({
        endpoint: device.endpoint,
        publicKey: vapidPublicKey,
        privateKey: vapidPrivateKey,
        subject: vapidSubject,
      });

      const encryptedBody = encryptWebPushPayload(
        serializedPayload,
        device.p256dh,
        device.auth
      );

      const res = await fetch(device.endpoint, {
        method: "POST",
        redirect: "error",
        headers: {
          TTL: "60",
          Urgency: "high",
          Authorization: authHeader,
          "Content-Encoding": "aes128gcm",
          "Content-Type": "application/octet-stream",
        },
        body: new Uint8Array(encryptedBody),
      });

      if (res.status === 201 || res.status === 200 || res.status === 202) {
        dispatched++;
        // Atualiza lastSeenAt do dispositivo
        await prisma.doorbellDevice.update({
          where: { id: device.id },
          data: { lastSeenAt: new Date() },
        });
      } else if (res.status === 404 || res.status === 410) {
        // Subscrição expirada ou PWA desinstalado pelo morador: limpa dispositivo órfão
        removedExpired++;
        await prisma.doorbellDevice.delete({
          where: { id: device.id },
        });
      } else {
        failed++;
        console.warn("[Web Push] Falha no envio para dispositivo:", {
          deviceId: device.id,
          status: res.status,
        });
      }
    } catch {
      failed++;
      console.warn("[Web Push] Erro ao preparar/enviar notificação:", {
        deviceId: device.id,
      });
    }
  }

  return {
    totalDevices: devices.length,
    dispatched,
    failed,
    removedExpired,
    status: dispatched > 0 ? (failed === 0 ? "SUCCESS" : "PARTIAL") : "FAILED",
    message: `Disparadas ${dispatched} de ${devices.length} notificações push. ${removedExpired} dispositivos expirados removidos.`,
  };
}
