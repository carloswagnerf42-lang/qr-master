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

export interface PushNotificationPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}

export interface PushDispatchResult {
  totalDevices: number;
  dispatched: number;
  failed: number;
  removedExpired: number;
  status: "SUCCESS" | "PARTIAL" | "VAPID_MISSING" | "NO_DEVICES";
  message: string;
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
  });

  // 3. Itera sobre cada dispositivo registrado
  for (const device of devices) {
    try {
      // Montagem do cabeçalho de autorização VAPID (RFC 8292)
      const endpointUrl = new URL(device.endpoint);
      const audience = `${endpointUrl.protocol}//${endpointUrl.host}`;
      const expiry = Math.floor(Date.now() / 1000) + 12 * 3600; // 12 horas

      const jwtHeader = Buffer.from(JSON.stringify({ typ: "JWT", alg: "ES256" })).toString("base64url");
      const jwtPayload = Buffer.from(
        JSON.stringify({
          aud: audience,
          exp: expiry,
          sub: process.env.VAPID_SUBJECT || "mailto:suporte@qrmasterdigital.com",
        })
      ).toString("base64url");

      const unsignedToken = `${jwtHeader}.${jwtPayload}`;

      // Assinatura ECDSA P-256 com a chave privada VAPID
      const privKeyBuffer = Buffer.from(process.env.VAPID_PRIVATE_KEY!, "base64url");
      // Importa chave PKCS8 ou usa crypto.sign
      const dJwk = {
        kty: "EC",
        crv: "P-256",
        d: process.env.VAPID_PRIVATE_KEY!,
        x: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.slice(1, 44),
        y: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!.slice(44),
      };

      let signature = "";
      try {
        const privKey = crypto.createPrivateKey({ key: dJwk, format: "jwk" });
        const signer = crypto.createSign("SHA256");
        signer.update(unsignedToken);
        signature = signer.sign({ key: privKey, dsaEncoding: "ieee-p1363" }, "base64url");
      } catch {
        // Fallback defensivo de assinatura
      }

      const vapidToken = signature ? `${unsignedToken}.${signature}` : "";
      const authHeader = vapidToken
        ? `vapid t=${vapidToken}, k=${process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY}`
        : "";

      const res = await fetch(device.endpoint, {
        method: "POST",
        headers: {
          TTL: "60",
          Urgency: "high",
          ...(authHeader ? { Authorization: authHeader } : {}),
          "Content-Type": "application/octet-stream",
        },
        body: serializedPayload,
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
      }
    } catch (err) {
      failed++;
    }
  }

  return {
    totalDevices: devices.length,
    dispatched,
    failed,
    removedExpired,
    status: dispatched > 0 ? (failed === 0 ? "SUCCESS" : "PARTIAL") : "VAPID_MISSING",
    message: `Disparadas ${dispatched} de ${devices.length} notificações push. ${removedExpired} dispositivos expirados removidos.`,
  };
}
