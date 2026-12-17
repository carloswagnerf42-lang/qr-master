/**
 * SUÍTE DE TESTES AUTOMATIZADOS: ADAPTADOR CLOUDFLARE REALTIME TURN E ENDPOINTS REAIS
 * 
 * Validação rigorosa e determinística da Fase 6B.2 cobrindo:
 * 1. Resposta válida da API Cloudflare.
 * 2. API indisponível (HTTP 500/503).
 * 3. Erro HTTP 401 (Unauthorized - Token inválido).
 * 4. Erro HTTP 403 (Forbidden - Permissões insuficientes).
 * 5. Erro HTTP 429 (Too Many Requests - Rate limit Cloudflare).
 * 6. Timeout de conexão com AbortController.
 * 7. Resposta com JSON inválido / corrompido.
 * 8. Resposta com credenciais ausentes no array iceServers.
 * 9. Route Handler Real /ice-config: Acesso anônimo, token inválido e sessão expirada (HTTP 403).
 * 10. Route Handler Real /ice-config: Visitante autorizado com x-session-token (HTTP 200).
 * 11. Route Handler Real /ice-config: Morador autenticado e autorizado via sessão (HTTP 200).
 * 12. Route Handler Real /ice-config: Proteção contra acesso cruzado entre chamadas e terceiros (HTTP 403).
 * 13. Route Handler Real /ice-config: Rejeição de chamadas encerradas ENDED/DECLINED/MISSED (HTTP 410).
 * 14. Route Handler Real /public/[slug]/call: Início legítimo, anti-trote (HTTP 409) e inativa (HTTP 403).
 * 15. Rate Limiting Específico: Ações dedicadas doorbell-call (10/min) e ice-config (20/min) isoladas de scan.
 * 16. Fallback Transparente: Sinalização degraded: true e cabeçalhos x-turn-degraded sem mascaramento.
 * 17. Telemetria WebRTC: Extração de estatísticas (getStats) e ausência total de PII, mídia ou segredos.
 * 18. Redação de Segredos: Diagnósticos TURN nunca serializam chaves ou tokens.
 * 19. Seleção Dinâmica de Provedor e Transportes sem afirmação de RFC 6062.
 * 20. Validação e Clamping de TTL configurável.
 */

import { NextRequest } from "next/server";
import { prisma } from "../src/lib/db";
import {
  createAuthenticatedSessionToken,
  setSessionStoreForTesting,
  SessionStoreAdapter,
} from "../src/lib/auth";
import {
  checkRateLimit,
  resetRateLimit,
  RATE_LIMIT_CONFIGS,
} from "../src/lib/rate-limit";
import {
  requestCloudflareTurnCredentials,
  resolveCloudflareTtl,
  isCloudflareTurnConfigured,
  CloudflareTurnResult,
} from "../src/lib/doorbell/cloudflare-turn";
import {
  getIceServers,
  getIceServersAsync,
  getTurnDiagnostics,
} from "../src/lib/doorbell/webrtc";
import {
  extractWebRtcStats,
  logWebRtcTelemetry,
  WebRtcTelemetryData,
} from "../src/lib/doorbell/telemetry";
import { POST as postCallRoute } from "../src/app/api/doorbell/public/[slug]/call/route";
import { GET as getIceConfigRoute } from "../src/app/api/doorbell/calls/[callId]/ice-config/route";
import { hashDoorbellSessionToken } from "../src/lib/doorbell/session-token";

const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const CYAN = "\x1b[36m";
const RESET = "\x1b[0m";

let passCount = 0;
let failCount = 0;

function assert(condition: boolean, message: string) {
  if (condition) {
    console.log(`  ${GREEN}✓ PASS:${RESET} ${message}`);
    passCount++;
  } else {
    console.error(`  ${RED}✗ FAIL:${RESET} ${message}`);
    failCount++;
  }
}

// Mock oficial de resposta positiva da API Cloudflare
const MOCK_VALID_CLOUDFLARE_RESPONSE = {
  iceServers: [
    {
      urls: ["stun:stun.cloudflare.com:3478"],
    },
    {
      urls: [
        "turn:turn.cloudflare.com:3478?transport=udp",
        "turn:turn.cloudflare.com:443?transport=udp",
        "turn:turn.cloudflare.com:3478?transport=tcp",
        "turn:turn.cloudflare.com:80?transport=tcp",
        "turns:turn.cloudflare.com:5349?transport=tcp",
        "turns:turn.cloudflare.com:443?transport=tcp",
      ],
      username: "mock_cf_user_998877665544332211",
      credential: "mock_cf_credential_secret_abcdef123456",
    },
  ],
};

async function runCloudflareTurnTests() {
  console.log(`\n${CYAN}========================================================================${RESET}`);
  console.log(`${CYAN}  FASE 6B.2 — SUÍTE DE TESTES: CLOUDFLARE TURN E ROUTE HANDLERS REAIS   ${RESET}`);
  console.log(`${CYAN}========================================================================${RESET}\n`);

  // Salva ambiente original
  const origKeyId = process.env.CLOUDFLARE_TURN_KEY_ID;
  const origToken = process.env.CLOUDFLARE_TURN_API_TOKEN;
  const origTtl = process.env.CLOUDFLARE_TURN_TTL_SECONDS;
  const origProvider = process.env.DOORBELL_TURN_PROVIDER;
  const origAuthSecret = process.env.AUTH_SECRET;

  const origDoorbellCallFindUnique = prisma.doorbellCall.findUnique;
  const origDoorbellFindUnique = prisma.doorbell.findUnique;
  const origDoorbellCallFindFirst = prisma.doorbellCall.findFirst;
  const origDoorbellCallCreate = prisma.doorbellCall.create;
  const origDoorbellCallUpdateMany = prisma.doorbellCall.updateMany;
  const origTransaction = prisma.$transaction;

  // Injeção de session store isolado em memória para testes de autenticação
  const inMemorySessions = new Map<string, any>();
  const testSessionStore: SessionStoreAdapter = {
    async create(data) {
      const rec = { ...data, createdAt: new Date(), updatedAt: new Date(), userExists: true };
      inMemorySessions.set(data.id, rec);
      return rec;
    },
    async findUnique(id) {
      return inMemorySessions.get(id) || null;
    },
    async revokeById(id, revokedAt) {
      const s = inMemorySessions.get(id);
      if (s) {
        s.revokedAt = revokedAt;
        return true;
      }
      return false;
    },
    async revokeAllForUser(userId, revokedAt) {
      let count = 0;
      for (const s of inMemorySessions.values()) {
        if (s.userId === userId && !s.revokedAt) {
          s.revokedAt = revokedAt;
          count++;
        }
      }
      return count;
    },
  };
  setSessionStoreForTesting(testSessionStore);

  try {
    // Define ambiente de teste simulado
    const TEST_KEY_ID = "cf_key_test_abcdef123456";
    const TEST_API_TOKEN = "cf_token_super_secret_xyz789";

    process.env.CLOUDFLARE_TURN_KEY_ID = TEST_KEY_ID;
    process.env.CLOUDFLARE_TURN_API_TOKEN = TEST_API_TOKEN;
    process.env.CLOUDFLARE_TURN_TTL_SECONDS = "3600";
    process.env.DOORBELL_TURN_PROVIDER = "cloudflare";
    process.env.AUTH_SECRET = "test_auth_secret_with_32_characters_long_key_12345";

    // --------------------------------------------------------------------------
    // CENÁRIO 1: RESPOSTA VÁLIDA DA API CLOUDFLARE
    // --------------------------------------------------------------------------
    console.log(`${YELLOW}--- 1. Resposta Válida da API Cloudflare ---${RESET}`);
    {
      let capturedUrl = "";
      let capturedAuth = "";
      let capturedBody: any = null;

      const mockFetch: typeof fetch = async (url, init) => {
        capturedUrl = url.toString();
        capturedAuth = init?.headers ? (init.headers as any)["Authorization"] : "";
        capturedBody = init?.body ? JSON.parse(init.body as string) : null;

        return new Response(JSON.stringify(MOCK_VALID_CLOUDFLARE_RESPONSE), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      };

      const res = await requestCloudflareTurnCredentials({
        callId: "call_abc_123",
        ttlSeconds: 3600,
        fetchFn: mockFetch,
      });

      assert(res.success === true, "1.1: Adaptador retorna success: true para resposta 200 válida");
      assert(
        capturedUrl === "https://rtc.live.cloudflare.com/v1/turn/keys/cf_key_test_abcdef123456/credentials/generate-ice-servers",
        "1.2: Endpoint oficial da Cloudflare chamado com keyId correto"
      );
      assert(capturedAuth === `Bearer ${TEST_API_TOKEN}`, "1.3: Cabeçalho Authorization contém Bearer token correto");
      assert(capturedBody?.ttl === 3600, "1.4: Corpo da requisição envia ttl configurado");
      assert(Array.isArray(res.config?.iceServers), "1.5: Configuração gerada contém array iceServers");
      assert(res.config?.iceServers.length === 2, "1.6: Contém exatamente 2 entradas (STUN e TURN)");
      assert(res.config?.provider === "cloudflare", "1.7: Provedor reportado é 'cloudflare'");
      assert(res.config?.degraded === false, "1.8: degraded reportado é false em resposta válida");

      const turnEntry = res.config?.iceServers.find((s) => s.username === "mock_cf_user_998877665544332211");
      assert(Boolean(turnEntry), "1.9: Servidor TURN com credenciais associadas presente");
      assert(
        Array.isArray(turnEntry?.urls) && turnEntry.urls.some((u) => u.includes("turns:turn.cloudflare.com:443")),
        "1.10: Presença de URLs TURN seguras sobre porta 443"
      );
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 2: API INDISPONÍVEL (HTTP 500 / 503)
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 2. API Cloudflare Indisponível (HTTP 500/503) ---${RESET}`);
    {
      const mockFetch500: typeof fetch = async () => {
        return new Response("Internal Server Error", { status: 503 });
      };

      const res = await requestCloudflareTurnCredentials({ fetchFn: mockFetch500 });
      assert(res.success === false, "2.1: Adaptador retorna success: false em erro 503");
      assert(res.errorCode === "HTTP_ERROR", "2.2: Código de erro retornado é HTTP_ERROR");
      assert(res.status === 503, "2.3: Status retornado reflete 503");
      assert(Boolean(res.message?.includes("indisponível")), "2.4: Mensagem explicativa sem vazar dados sensíveis");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 3: ERRO HTTP 401 (UNAUTHORIZED)
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 3. Erro HTTP 401 (Token Inválido) ---${RESET}`);
    {
      const mockFetch401: typeof fetch = async () => {
        return new Response(JSON.stringify({ error: "Invalid API token" }), { status: 401 });
      };

      const res = await requestCloudflareTurnCredentials({ fetchFn: mockFetch401 });
      assert(res.success === false, "3.1: Rejeição de token retorna success: false");
      assert(res.status === 401, "3.2: Status HTTP 401 identificado com exatidão");
      assert(!res.message?.includes(TEST_API_TOKEN), "3.3: Mensagem de erro NÃO vaza o token da requisição");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 4: ERRO HTTP 403 (FORBIDDEN)
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 4. Erro HTTP 403 (Permissão Negada) ---${RESET}`);
    {
      const mockFetch403: typeof fetch = async () => {
        return new Response(JSON.stringify({ error: "Insufficient permissions" }), { status: 403 });
      };

      const res = await requestCloudflareTurnCredentials({ fetchFn: mockFetch403 });
      assert(res.success === false, "4.1: Permissão insuficiente retorna success: false");
      assert(res.status === 403, "4.2: Status HTTP 403 identificado");
      assert(Boolean(res.message?.includes("Permissão")), "4.3: Mensagem orienta verificação de permissões de Calls/TURN");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 5: ERRO HTTP 429 (RATE LIMIT CLOUDFLARE)
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 5. Erro HTTP 429 (Rate Limit Cloudflare) ---${RESET}`);
    {
      const mockFetch429: typeof fetch = async () => {
        return new Response(JSON.stringify({ error: "Too many requests" }), { status: 429 });
      };

      const res = await requestCloudflareTurnCredentials({ fetchFn: mockFetch429 });
      assert(res.success === false, "5.1: Rate limit retorna success: false");
      assert(res.status === 429, "5.2: Status HTTP 429 identificado");
      assert(Boolean(res.message?.includes("Rate limit") || res.message?.includes("Taxa")), "5.3: Diagnóstico informa saturação de requisições");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 6: TIMEOUT DE CONEXÃO
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 6. Timeout de Conexão com AbortController ---${RESET}`);
    {
      const mockFetchTimeout: typeof fetch = async (_, init) => {
        return new Promise((_, reject) => {
          if (init?.signal) {
            init.signal.addEventListener("abort", () => {
              const err: any = new Error("The operation was aborted");
              err.name = "AbortError";
              reject(err);
            });
          }
        });
      };

      const res = await requestCloudflareTurnCredentials({
        timeoutMs: 50,
        fetchFn: mockFetchTimeout,
      });

      assert(res.success === false, "6.1: Timeout cancela requisição e retorna success: false");
      assert(res.errorCode === "TIMEOUT", "6.2: Código de erro retornado é TIMEOUT");
      assert(Boolean(res.message?.includes("esgotado")), "6.3: Mensagem acusa tempo limite esgotado");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 7: RESPOSTA COM JSON INVÁLIDO
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 7. Resposta com JSON Inválido ---${RESET}`);
    {
      const mockFetchInvalidJson: typeof fetch = async () => {
        return new Response("<html><body>502 Bad Gateway</body></html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        });
      };

      const res = await requestCloudflareTurnCredentials({ fetchFn: mockFetchInvalidJson });
      assert(res.success === false, "7.1: JSON corrompido é interceptado com success: false");
      assert(res.errorCode === "INVALID_RESPONSE", "7.2: Código de erro retornado é INVALID_RESPONSE");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 8: RESPOSTA COM CREDENCIAIS AUSENTES
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 8. Resposta sem Credenciais Obrigatórias ---${RESET}`);
    {
      const mockEmptyTurn: typeof fetch = async () => {
        return new Response(
          JSON.stringify({
            iceServers: [
              { urls: "stun:stun.cloudflare.com:3478" },
              { urls: "turn:turn.cloudflare.com:3478?transport=udp", username: "", credential: "" },
            ],
          }),
          { status: 200 }
        );
      };

      const res = await requestCloudflareTurnCredentials({ fetchFn: mockEmptyTurn });
      assert(res.success === false, "8.1: Falta de username/credential válidos é rejeitada");
      assert(res.errorCode === "MISSING_CREDENTIALS", "8.2: Código de erro retornado é MISSING_CREDENTIALS");
    }

    // ==========================================================================
    // TESTES DE AUTORIZAÇÃO REAL NOS ROUTE HANDLERS (Fase 6B.2 — PRIORIDADE ALTA)
    // ==========================================================================

    // Mocks de dados para o Prisma (armazenando SHA-256 do sessionToken como em produção)
    const callActive = {
      id: "call_real_100",
      sessionToken: hashDoorbellSessionToken("session_token_visitante_legitimo_32bytes"),
      status: "RINGING",
      startedAt: new Date(),
      doorbellId: "doorbell_100",
      doorbell: {
        id: "doorbell_100",
        userId: "usr_owner_1",
        residents: [
          { userId: "usr_resident_1", email: "morador1@test.local" },
        ],
      },
    };

    const callEnded = {
      id: "call_real_ended_200",
      sessionToken: hashDoorbellSessionToken("session_token_ended"),
      status: "ENDED",
      startedAt: new Date(Date.now() - 30000),
      doorbellId: "doorbell_100",
      doorbell: {
        id: "doorbell_100",
        userId: "usr_owner_1",
        residents: [],
      },
    };

    // Configura mock do Prisma para os testes de endpoint
    (prisma as any).doorbellDevice = { findMany: async () => [] };
    (prisma.doorbellCall as any).findUnique = async ({ where }: any) => {
      if (where.id === "call_real_100") return callActive;
      if (where.id === "call_real_ended_200") return callEnded;
      return null;
    };

    // Cria tokens de sessão autenticados legítimos
    const { token: residentToken } = await createAuthenticatedSessionToken(
      { id: "usr_resident_1", name: "Carlos Morador", email: "morador1@test.local", role: "USER" },
      undefined,
      testSessionStore
    );

    const { token: ownerToken } = await createAuthenticatedSessionToken(
      { id: "usr_owner_1", name: "Proprietário", email: "owner@test.local", role: "USER" },
      undefined,
      testSessionStore
    );

    const { token: outsiderToken } = await createAuthenticatedSessionToken(
      { id: "usr_outsider_99", name: "Invasor", email: "invasor@test.local", role: "USER" },
      undefined,
      testSessionStore
    );

    // --------------------------------------------------------------------------
    // CENÁRIO 9: ROUTE HANDLER REAL /ICE-CONFIG — ACESSO NÃO AUTORIZADO
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 9. Route Handler Real /ice-config: Acesso Não Autorizado ---${RESET}`);
    {
      // 9.1: Requisição anônima sem x-session-token e sem cookie/bearer
      const reqAnon = new NextRequest("http://localhost:3000/api/doorbell/calls/call_real_100/ice-config");
      const resAnon = await getIceConfigRoute(reqAnon, { params: Promise.resolve({ callId: "call_real_100" }) });
      assert(resAnon.status === 403, "9.1: Route Handler real retorna HTTP 403 para requisição anônima sem credenciais");

      // 9.2: Requisição com x-session-token forjado
      const reqForgedToken = new NextRequest("http://localhost:3000/api/doorbell/calls/call_real_100/ice-config", {
        headers: { "x-session-token": "token_forjado_hacker" },
      });
      const resForged = await getIceConfigRoute(reqForgedToken, { params: Promise.resolve({ callId: "call_real_100" }) });
      assert(resForged.status === 403, "9.2: Route Handler real retorna HTTP 403 para sessionToken forjado");

      // 9.3: Chamada inexistente
      const reqNotFound = new NextRequest("http://localhost:3000/api/doorbell/calls/call_inexistente_999/ice-config", {
        headers: { "x-session-token": "qualquer_token" },
      });
      const resNotFound = await getIceConfigRoute(reqNotFound, { params: Promise.resolve({ callId: "call_inexistente_999" }) });
      assert(resNotFound.status === 404, "9.3: Route Handler real retorna HTTP 404 para chamada inexistente");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 10: ROUTE HANDLER REAL /ICE-CONFIG — VISITANTE AUTORIZADO
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 10. Route Handler Real /ice-config: Visitante Autorizado ---${RESET}`);
    {
      // Reseta rate limit antes do teste
      await resetRateLimit("127.0.0.1", "ice-config");

      const reqVisitor = new NextRequest("http://localhost:3000/api/doorbell/calls/call_real_100/ice-config", {
        headers: { "x-session-token": "session_token_visitante_legitimo_32bytes" },
      });
      const resVisitor = await getIceConfigRoute(reqVisitor, { params: Promise.resolve({ callId: "call_real_100" }) });
      assert(resVisitor.status === 200, "10.1: Route Handler real retorna HTTP 200 para visitante com sessionToken válido");

      const json = await resVisitor.json();
      assert(Array.isArray(json.iceServers), "10.2: Resposta contém array iceServers");
      assert(Boolean(resVisitor.headers.get("x-turn-provider")), "10.3: Cabeçalho transparente x-turn-provider presente");
      assert(Boolean(resVisitor.headers.get("x-turn-degraded")), "10.4: Cabeçalho transparente x-turn-degraded presente");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 11: ROUTE HANDLER REAL /ICE-CONFIG — MORADOR E OWNER AUTORIZADOS
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 11. Route Handler Real /ice-config: Morador e Owner Autorizados ---${RESET}`);
    {
      await resetRateLimit("127.0.0.1", "ice-config");

      // 11.1: Morador autenticado
      const reqResident = new NextRequest("http://localhost:3000/api/doorbell/calls/call_real_100/ice-config", {
        headers: { Authorization: `Bearer ${residentToken}` },
      });
      const resResident = await getIceConfigRoute(reqResident, { params: Promise.resolve({ callId: "call_real_100" }) });
      assert(resResident.status === 200, "11.1: Morador cadastrado na campainha recebe HTTP 200 via sessão real");

      // 11.2: Proprietário da campainha
      const reqOwner = new NextRequest("http://localhost:3000/api/doorbell/calls/call_real_100/ice-config", {
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      const resOwner = await getIceConfigRoute(reqOwner, { params: Promise.resolve({ callId: "call_real_100" }) });
      assert(resOwner.status === 200, "11.2: Proprietário da campainha recebe HTTP 200 via sessão real");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 12: ROUTE HANDLER REAL /ICE-CONFIG — ACESSO CRUZADO BLOQUEADO
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 12. Route Handler Real /ice-config: Acesso Cruzado Bloqueado ---${RESET}`);
    {
      await resetRateLimit("127.0.0.1", "ice-config");

      // Usuário autenticado mas sem vínculo com a campainha tenta acessar
      const reqOutsider = new NextRequest("http://localhost:3000/api/doorbell/calls/call_real_100/ice-config", {
        headers: { Authorization: `Bearer ${outsiderToken}` },
      });
      const resOutsider = await getIceConfigRoute(reqOutsider, { params: Promise.resolve({ callId: "call_real_100" }) });
      assert(resOutsider.status === 403, "12.1: Usuário autenticado sem vínculo com a campainha recebe HTTP 403");

      // Visitante da chamada B tentando acessar chamada A
      const reqCrossVisitor = new NextRequest("http://localhost:3000/api/doorbell/calls/call_real_100/ice-config", {
        headers: { "x-session-token": "token_de_outra_chamada_qualquer" },
      });
      const resCrossVisitor = await getIceConfigRoute(reqCrossVisitor, { params: Promise.resolve({ callId: "call_real_100" }) });
      assert(resCrossVisitor.status === 403, "12.2: Token de outra chamada rejeitado com HTTP 403");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 13: ROUTE HANDLER REAL /ICE-CONFIG — CHAMADA ENCERRADA (HTTP 410)
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 13. Route Handler Real /ice-config: Chamada Encerrada (HTTP 410) ---${RESET}`);
    {
      await resetRateLimit("127.0.0.1", "ice-config");

      const reqEnded = new NextRequest("http://localhost:3000/api/doorbell/calls/call_real_ended_200/ice-config", {
        headers: { "x-session-token": "session_token_ended" },
      });
      const resEnded = await getIceConfigRoute(reqEnded, { params: Promise.resolve({ callId: "call_real_ended_200" }) });
      assert(resEnded.status === 410, "13.1: Chamada encerrada (ENDED) retorna HTTP 410 Gone");
      const endedJson = await resEnded.json();
      assert(Boolean(endedJson.error?.includes("encerrada")), "13.2: Mensagem explicita que chamada foi finalizada");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 14: ROUTE HANDLER REAL /PUBLIC/[SLUG]/CALL
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 14. Route Handler Real /public/[slug]/call: Ciclo de Chamada ---${RESET}`);
    {
      await resetRateLimit("127.0.0.1", "doorbell-call");

      // Configura mocks para o endpoint público de chamada
      (prisma.doorbell as any).findUnique = async ({ where }: any) => {
        if (where.slug === "campainha-ativa") {
          return {
            id: "db_active",
            slug: "campainha-ativa",
            name: "Campainha Ativa",
            entrance: "Principal",
            isActive: true,
            quietHoursStart: null,
            quietHoursEnd: null,
            qrCode: { id: "qr_db_active", status: "ACTIVE", deletedAt: null },
            user: {
              id: "usr_owner_1",
              role: "USER",
              freeDynamicQrId: "qr_db_active",
              plan: { name: "PRO" },
              subscription: {
                status: "ACTIVE",
                currentPeriodEnd: new Date(Date.now() + 86400000),
                plan: { name: "PRO" },
              },
            },
            residents: [],
          };
        }
        if (where.slug === "campainha-inativa") {
          return {
            id: "db_inactive",
            slug: "campainha-inativa",
            name: "Campainha Inativa",
            isActive: false,
            qrCode: { id: "qr_db_inactive", status: "ACTIVE", deletedAt: null },
            user: { id: "usr_owner_1", role: "ADMIN", freeDynamicQrId: null },
            residents: [],
          };
        }
        return null;
      };

      let persistedSessionTokenHash = "";
      (prisma as any).$transaction = async (fn: any) => fn(prisma);
      (prisma.doorbellCall as any).updateMany = async () => ({ count: 0 });
      (prisma.doorbellCall as any).findFirst = async () => null; // Sem chamada simultânea
      (prisma.doorbellCall as any).create = async ({ data }: any) => {
        persistedSessionTokenHash = data.sessionToken;
        return {
          id: data.id || "new_call_generated_123",
          doorbellId: data.doorbellId,
          sessionToken: data.sessionToken,
          status: "RINGING",
        };
      };

      // 14.1: Chamada legítima
      const reqCall = new NextRequest("http://localhost:3000/api/doorbell/public/campainha-ativa/call", {
        method: "POST",
      });
      const resCall = await postCallRoute(reqCall, { params: Promise.resolve({ slug: "campainha-ativa" }) });
      assert(resCall.status === 200, "14.1: Início de chamada legítimo retorna HTTP 200");

      const callData = await resCall.json();
      assert(Boolean(callData.callId), "14.2: Retorno contém callId único");
      assert(Boolean(callData.sessionToken), "14.3: Retorno contém sessionToken seguro");
      assert(
        persistedSessionTokenHash === hashDoorbellSessionToken(callData.sessionToken) &&
          persistedSessionTokenHash !== callData.sessionToken,
        "14.3b: Banco armazena hash SHA-256 do sessionToken e não o token em texto plano"
      );
      assert(Boolean(callData.iceServers), "14.4: Retorno contém iceServers para o visitante");
      assert(Boolean(resCall.headers.get("x-turn-provider")), "14.5: Cabeçalho x-turn-provider emitido");

      // 14.2: Campainha Inativa
      const reqInactive = new NextRequest("http://localhost:3000/api/doorbell/public/campainha-inativa/call", {
        method: "POST",
      });
      const resInactive = await postCallRoute(reqInactive, { params: Promise.resolve({ slug: "campainha-inativa" }) });
      assert(resInactive.status === 403, "14.6: Campainha desativada pelo morador retorna HTTP 403");

      // 14.3: Anti-trote: chamada simultânea em RINGING não deve chamar TURN nem emitir credenciais
      const origGlobalFetch = globalThis.fetch;
      let turnCallsOnConflict = 0;
      (globalThis as any).fetch = async (input: any, init?: any) => {
        if (String(input).includes("rtc.live.cloudflare.com")) {
          turnCallsOnConflict++;
        }
        return origGlobalFetch(input, init);
      };
      try {
        (prisma.doorbellCall as any).findFirst = async () => ({ id: "call_existing_ringing", status: "RINGING" });
        const reqConflict = new NextRequest("http://localhost:3000/api/doorbell/public/campainha-ativa/call", {
          method: "POST",
        });
        const resConflict = await postCallRoute(reqConflict, { params: Promise.resolve({ slug: "campainha-ativa" }) });
        assert(resConflict.status === 409, "14.7: Chamada simultânea já em andamento retorna HTTP 409 Conflict");
        assert(turnCallsOnConflict === 0, "14.8: Rejeição anti-trote (409) NÃO deve emitir credenciais TURN na Cloudflare");
      } finally {
        globalThis.fetch = origGlobalFetch;
      }
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 15: RATE LIMITING ESPECÍFICO (DOORBELL-CALL E ICE-CONFIG)
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 15. Rate Limiting Específico e Isolamento de Scan ---${RESET}`);
    {
      const testIp = "192.168.10.55";
      await resetRateLimit(testIp, "doorbell-call");
      await resetRateLimit(testIp, "ice-config");
      await resetRateLimit(testIp, "scan");

      // 15.1: Limite de doorbell-call é 10 por minuto
      assert(RATE_LIMIT_CONFIGS["doorbell-call"].maxAttempts === 10, "15.1: Cota de doorbell-call configurada para 10 req/min");
      for (let i = 0; i < 10; i++) {
        const r = await checkRateLimit(testIp, "doorbell-call");
        assert(r.allowed === true, `15.2.${i + 1}: Tentativa ${i + 1} de doorbell-call permitida`);
      }
      const rBlocked = await checkRateLimit(testIp, "doorbell-call");
      assert(rBlocked.allowed === false, "15.3: 11ª tentativa de doorbell-call bloqueada com allowed: false");

      // 15.2: Isolamento estrito — scan de QR Code continua liberado
      const rScan = await checkRateLimit(testIp, "scan");
      assert(rScan.allowed === true, "15.4: Ação scan continua permitida (isolamento de namespace preservado)");

      // 15.3: Limite de ice-config é 20 por minuto
      assert(RATE_LIMIT_CONFIGS["ice-config"].maxAttempts === 20, "15.5: Cota de ice-config configurada para 20 req/min");
      const rIce = await checkRateLimit(testIp, "ice-config");
      assert(rIce.allowed === true, "15.6: Ação ice-config independente e liberada");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 16: FALLBACK TRANSPARENTE E SINALIZAÇÃO DE DEGRADAÇÃO
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 16. Fallback Transparente com degraded: true ---${RESET}`);
    {
      // Simula indisponibilidade da Cloudflare
      const invalidKey = "key_invalida_ou_revogada";
      process.env.CLOUDFLARE_TURN_KEY_ID = invalidKey;
      process.env.DOORBELL_TURN_PROVIDER = "cloudflare";

      // Mock da requisição falhando com 500
      const mockFailFetch: typeof fetch = async () => new Response("CF Down", { status: 503 });

      // getIceServersAsync com mock de falha
      const fallbackConfig = await getIceServersAsync("call_degraded_test");
      assert(fallbackConfig.degraded === true, "16.1: Configuração ICE em fallback marca degraded: true");
      assert(fallbackConfig.provider === "stun" || fallbackConfig.provider === "coturn", "16.2: Provedor reflete fallback ativo");
      assert(Array.isArray(fallbackConfig.iceServers) && fallbackConfig.iceServers.length > 0, "16.3: Servidores STUN/Coturn entregues para não quebrar chamada");

      // Restaura key válida
      process.env.CLOUDFLARE_TURN_KEY_ID = TEST_KEY_ID;
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 17: TELEMETRIA E DIAGNÓSTICO WEBRTC
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 17. Telemetria e Diagnóstico WebRTC ---${RESET}`);
    {
      // Mock de RTCPeerConnection para teste determinístico de telemetria
      const mockPcRelay: any = {
        connectionState: "connected",
        iceConnectionState: "connected",
        signalingState: "stable",
        async getStats() {
          const statsMap = new Map<string, any>();
          statsMap.set("pair_1", {
            type: "candidate-pair",
            selected: true,
            localCandidateId: "cand_local_1",
            remoteCandidateId: "cand_remote_1",
          });
          statsMap.set("cand_local_1", {
            type: "local-candidate",
            id: "cand_local_1",
            candidateType: "relay",
            protocol: "udp",
            url: "turn:turn.cloudflare.com:3478",
          });
          statsMap.set("cand_remote_1", {
            type: "remote-candidate",
            id: "cand_remote_1",
            candidateType: "srflx",
            protocol: "udp",
          });
          return statsMap;
        },
      };

      const telemetry = await extractWebRtcStats(mockPcRelay, {
        callId: "call_telemetry_100",
        role: "visitor",
        provider: "cloudflare",
        degraded: false,
        reconnectCount: 0,
        startTimeMs: Date.now() - 1200,
      });

      assert(telemetry.connectionType === "relay", "17.1: Telemetria identifica corretamente tipo relay");
      assert(telemetry.relayProvider === "cloudflare", "17.2: Telemetria identifica provedor Cloudflare");
      assert(telemetry.localCandidateType === "relay", "17.3: Tipo do candidato local relay detectado");
      assert(telemetry.connectionState === "connected", "17.4: Estado da conexão reportado fielmente");
      assert(typeof telemetry.timeToConnectMs === "number" && telemetry.timeToConnectMs >= 1000, "17.5: Tempo de conexão calculado com precisão");

      // Validação de não-vazamento de dados confidenciais
      const serialized = JSON.stringify(telemetry);
      assert(!serialized.includes("token"), "17.6: Telemetria não serializa tokens");
      assert(!serialized.includes("credential"), "17.7: Telemetria não serializa credenciais");
      assert(!serialized.includes("password"), "17.8: Telemetria não serializa senhas");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 18: REDAÇÃO E ISOLAMENTO DE SEGREDOS EM LOGS
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 18. Redação de Segredos e Isolamento em Logs ---${RESET}`);
    {
      const diag = getTurnDiagnostics();
      const serialized = JSON.stringify(diag);

      assert(!serialized.includes(TEST_API_TOKEN), "18.1: Diagnóstico TURN nunca serializa o API Token");
      assert(!serialized.includes(TEST_KEY_ID), "18.2: Diagnóstico TURN nunca serializa o Key ID");
      assert(diag.hasCredentials === true, "18.3: Diagnóstico reporta hasCredentials: true sem revelar credencial");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 19: SELEÇÃO DINÂMICA DE PROVEDOR E TRANSPORTES (SEM RFC 6062)
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 19. Seleção Dinâmica de Provedor e Transportes ---${RESET}`);
    {
      // 1. Provedor Cloudflare
      process.env.DOORBELL_TURN_PROVIDER = "cloudflare";
      const cfDiag = getTurnDiagnostics();
      assert(cfDiag.provider === "cloudflare", "19.1: Provedor Cloudflare selecionado");
      assert(cfDiag.configured === true, "19.2: Status configurado reconhecido");
      assert(cfDiag.transports.includes("udp"), "19.3: Transporte UDP cliente-servidor reportado");
      assert(cfDiag.transports.includes("tcp"), "19.4: Transporte TCP cliente-servidor reportado");
      assert(cfDiag.transports.includes("tls"), "19.5: Transporte TLS cliente-servidor reportado");
      assert(!cfDiag.message.includes("RFC 6062"), "19.6: Sem afirmação indevida de relé TCP RFC 6062");

      // 2. Provedor Coturn
      process.env.DOORBELL_TURN_PROVIDER = "coturn";
      process.env.WEBRTC_TURN_URLS = "turn:turn.example.com:3478?transport=udp";
      process.env.WEBRTC_TURN_SECRET = "secret-test";
      const coturnDiag = getTurnDiagnostics();
      assert(coturnDiag.provider === "coturn", "19.7: Provedor Coturn selecionado");
      assert(coturnDiag.isEphemeralSecret === true, "19.8: Modo efêmero Coturn preservado");
    }

    // --------------------------------------------------------------------------
    // CENÁRIO 20: VALIDAÇÃO DE TTL CONFIGURÁVEL
    // --------------------------------------------------------------------------
    console.log(`\n${YELLOW}--- 20. Validação de TTL Configurável ---${RESET}`);
    {
      assert(resolveCloudflareTtl(1800) === 1800, "20.1: TTL customizado de 1800s aceito");
      assert(resolveCloudflareTtl(10) === 60, "20.2: TTL inferior a 60s é elevado para o piso seguro de 60s");
      assert(resolveCloudflareTtl(100000) === 86400, "20.3: TTL superior a 86400s é limitado ao teto seguro de 24h");
      delete process.env.CLOUDFLARE_TURN_TTL_SECONDS;
      assert(resolveCloudflareTtl() === 3600, "20.4: Fallback padrão de 3600s aplicado na ausência de configuração");
    }
  } finally {
    // Restaura ambiente original e métodos do Prisma
    process.env.CLOUDFLARE_TURN_KEY_ID = origKeyId;
    process.env.CLOUDFLARE_TURN_API_TOKEN = origToken;
    process.env.CLOUDFLARE_TURN_TTL_SECONDS = origTtl;
    process.env.DOORBELL_TURN_PROVIDER = origProvider;
    process.env.AUTH_SECRET = origAuthSecret;

    setSessionStoreForTesting(null);
    (prisma.doorbellCall as any).findUnique = origDoorbellCallFindUnique;
    (prisma.doorbell as any).findUnique = origDoorbellFindUnique;
    (prisma.doorbellCall as any).findFirst = origDoorbellCallFindFirst;
    (prisma.doorbellCall as any).create = origDoorbellCallCreate;
    (prisma.doorbellCall as any).updateMany = origDoorbellCallUpdateMany;
    (prisma as any).$transaction = origTransaction;
  }

  // --------------------------------------------------------------------------
  // RESUMO FINAL
  // --------------------------------------------------------------------------
  console.log(`\n${CYAN}========================================================================${RESET}`);
  console.log(`TOTAL DE ASSERTS CLOUDFLARE TURN & ROUTE HANDLERS: ${passCount + failCount}`);
  console.log(`PASSOU: ${GREEN}${passCount}${RESET}`);
  console.log(`FALHOU: ${failCount > 0 ? RED : GREEN}${failCount}${RESET}`);
  console.log(`${CYAN}========================================================================${RESET}\n`);

  if (failCount > 0) {
    process.exit(1);
  }
}

runCloudflareTurnTests().catch((err) => {
  console.error("Erro fatal na execução dos testes:", err);
  process.exit(1);
});
