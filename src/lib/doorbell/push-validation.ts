import net from "net";

export interface PushSubscriptionValidationResult {
  valid: boolean;
  error?: string;
}

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  "web.push.apple.com",
  "fcm.googleapis.com",
  "updates.push.services.mozilla.com",
]);

const ALLOWED_PUSH_SUFFIX_HOSTS = [
  ".push.apple.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
];

function decodeBase64Flexible(input: string): Buffer {
  const normalized = input.trim().replace(/-/g, "+").replace(/_/g, "/");
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(normalized)) {
    throw new Error("Formato base64 inválido.");
  }
  const padding = normalized.length % 4 === 0 ? "" : "=".repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + padding, "base64");
}

export function isAllowedPushEndpointUrl(rawEndpoint: string): PushSubscriptionValidationResult {
  if (!rawEndpoint || typeof rawEndpoint !== "string" || rawEndpoint.length > 1024) {
    return { valid: false, error: "Endpoint Web Push inválido." };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawEndpoint.trim());
  } catch {
    return { valid: false, error: "URL de endpoint Web Push malformada." };
  }

  if (parsed.protocol !== "https:") {
    return { valid: false, error: "Endpoint Web Push deve utilizar HTTPS." };
  }

  if (parsed.username || parsed.password) {
    return { valid: false, error: "Endpoint Web Push não pode conter credenciais na URL." };
  }

  if (parsed.port && parsed.port !== "443") {
    return { valid: false, error: "Porta não autorizada para endpoint Web Push." };
  }

  const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
  if (!host) {
    return { valid: false, error: "Host do endpoint Web Push ausente." };
  }

  // Rejeita literais IP (v4/v6), localhost e domínios internos/locais (SSRF)
  const unbracketed = host.startsWith("[") && host.endsWith("]") ? host.slice(1, -1) : host;
  if (
    net.isIP(unbracketed) !== 0 ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    return { valid: false, error: "Endereços locais ou IPs privados não são permitidos como endpoint Web Push." };
  }

  const isExactAllowed = ALLOWED_PUSH_EXACT_HOSTS.has(host);
  const isSuffixAllowed = ALLOWED_PUSH_SUFFIX_HOSTS.some(
    (suffix) => host.endsWith(suffix) && host.length > suffix.length
  );

  if (!isExactAllowed && !isSuffixAllowed) {
    return {
      valid: false,
      error: "Provedor de endpoint Web Push não autorizado (permitidos: Apple, FCM, Mozilla, WNS).",
    };
  }

  if (!parsed.pathname || parsed.pathname === "/") {
    return { valid: false, error: "Caminho do endpoint Web Push inválido." };
  }

  return { valid: true };
}

export function validatePushSubscriptionInput(input: {
  endpoint?: string | null;
  p256dh?: string | null;
  auth?: string | null;
}): PushSubscriptionValidationResult {
  if (!input.endpoint || !input.p256dh || !input.auth) {
    return { valid: false, error: "Dados de subscrição Web Push incompletos." };
  }

  const endpointCheck = isAllowedPushEndpointUrl(input.endpoint);
  if (!endpointCheck.valid) {
    return endpointCheck;
  }

  try {
    const p256dhBuf = decodeBase64Flexible(input.p256dh);
    if (p256dhBuf.length !== 65 || p256dhBuf[0] !== 0x04) {
      return {
        valid: false,
        error: "Chave p256dh inválida (esperado ponto P-256 uncompressed de 65 bytes).",
      };
    }
  } catch {
    return { valid: false, error: "Chave p256dh com codificação inválida." };
  }

  try {
    const authBuf = decodeBase64Flexible(input.auth);
    if (authBuf.length !== 16) {
      return {
        valid: false,
        error: "Segredo auth inválido (esperado exatamente 16 bytes).",
      };
    }
  } catch {
    return { valid: false, error: "Segredo auth com codificação inválida." };
  }

  return { valid: true };
}
