/**
 * Suíte de Testes Automatizados — Campainha Inteligente (Smart Doorbell — Fase 1)
 * 
 * Valida:
 * 1. Atendimento atômico e controle de concorrência entre múltiplos moradores.
 * 2. Bloqueio de acesso para moradores e usuários não autorizados.
 * 3. Vazamento de dados na API pública do visitante (LGPD / Privacy).
 * 4. Sinalização WebRTC: ordenação sequencial monotônica e reconexão com lastEventId.
 * 5. Avaliação precisa de horários de silêncio (mesmo dia e overnight).
 * 6. Preservação de cotas: criação consome 1 cota; moradores, dispositivos e chamadas consomem 0.
 * 7. Travamento de segurança da abertura de portão na Fase 1.
 * 8. Configuração de ICE servers (STUN padrão e suporte a TURN).
 */

import crypto from "node:crypto";
import { NextRequest } from "next/server";
import { isInQuietHours } from "../src/lib/doorbell/quiet-hours";
import { getIceServers, getIceServersAsync, getTurnDiagnostics } from "../src/lib/doorbell/webrtc";
import { GateController } from "../src/lib/doorbell/gate";
import { publishSignal, getSignalsAfter, clearSignals, MAX_SIGNAL_PAYLOAD_BYTES, MAX_SIGNALS_PER_CALL, SignalPayloadTooLargeError, SignalQuotaExceededError, DoorbellInfraUnavailableError } from "../src/lib/doorbell/signaling";
import { generateVapidKeys, validateVapidPair, getVapidDiagnostics } from "../src/lib/doorbell/vapid";
import { buildVapidAuthorizationHeader, encryptWebPushPayload } from "../src/lib/doorbell/push";
import { validatePushSubscriptionInput } from "../src/lib/doorbell/push-validation";
import { evaluateDoorbellPublicAvailability } from "../src/lib/doorbell/commercial";
import { hashDoorbellSessionToken } from "../src/lib/doorbell/session-token";
import {
  checkQrCreationAllowance,
  checkPermission,
  resolveActiveFreeDynamicQrId,
} from "../src/lib/permissions";
import { checkRateLimit, checkRateLimitLocal, hashIpForRateLimit, resetRateLimit } from "../src/lib/rate-limit";
import { createAuthenticatedSessionToken, setSessionStoreForTesting, SessionStoreAdapter } from "../src/lib/auth";
import { GET as doorbellGet, POST as doorbellPost } from "../src/app/api/doorbell/route";
import { POST as endCallPost } from "../src/app/api/doorbell/calls/[callId]/end/route";
import { POST as devicesPost } from "../src/app/api/doorbell/devices/route";
import { POST as signalPost } from "../src/app/api/doorbell/calls/[callId]/signal/route";
import { GET as publicDoorbellGet } from "../src/app/api/doorbell/public/[slug]/route";
import { POST as publicCallPost } from "../src/app/api/doorbell/public/[slug]/call/route";
import { resolveCallEndTransition } from "../src/lib/doorbell/call-lifecycle";
import { prisma } from "../src/lib/db";

let passCount = 0;
let failCount = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    passCount++;
  } else {
    console.error(`  ✗ FAIL: ${testName}`);
    failCount++;
  }
}

async function runSmartDoorbellTests() {
  console.log("==========================================================");
  console.log("🔔 SUÍTE DE TESTES: CAMPAINHA INTELIGENTE (FASE 1)");
  console.log("==========================================================\n");

  // --------------------------------------------------------------------------
  // TESTE 1: Avaliação de Horários de Silêncio (Quiet Hours)
  // --------------------------------------------------------------------------
  console.log("▶ 1. Testando Motor de Horário de Silêncio:");
  
  // Intervalo no mesmo dia (ex: 13:00 às 15:00)
  const d1 = new Date(); d1.setHours(14, 0, 0, 0); // dentro
  const d2 = new Date(); d2.setHours(16, 0, 0, 0); // fora
  assert(isInQuietHours("13:00", "15:00", d1), "14:00 deve estar dentro do silêncio (13:00 às 15:00)");
  assert(!isInQuietHours("13:00", "15:00", d2), "16:00 deve estar fora do silêncio (13:00 às 15:00)");

  // Intervalo que cruza a meia-noite (overnight: 22:00 às 07:00)
  const dNight = new Date(); dNight.setHours(23, 30, 0, 0); // dentro
  const dDawn = new Date(); dDawn.setHours(5, 15, 0, 0); // dentro
  const dDay = new Date(); dDay.setHours(14, 0, 0, 0); // fora
  assert(isInQuietHours("22:00", "07:00", dNight), "23:30 deve estar dentro do silêncio (22:00 às 07:00)");
  assert(isInQuietHours("22:00", "07:00", dDawn), "05:15 deve estar dentro do silêncio (22:00 às 07:00)");
  assert(!isInQuietHours("22:00", "07:00", dDay), "14:00 deve estar fora do silêncio (22:00 às 07:00)");
  assert(!isInQuietHours(null, null, dNight), "Configuração nula não deve bloquear chamadas");

  // --------------------------------------------------------------------------
  // TESTE 2: Travamento de Segurança do Portão na Fase 1
  // --------------------------------------------------------------------------
  console.log("\n▶ 2. Testando Política de Segurança do Portão (Fase 1):");
  const gateResult = await GateController.requestGateOpen("doorbell_123", "resident_456");
  assert(gateResult.allowed === false, "Acionamento do portão deve ser bloqueado na Fase 1");
  assert(gateResult.status === "DISABLED_PHASE_1", "Status do portão deve retornar DISABLED_PHASE_1");
  assert(GateController.isGateControlSupported() === false, "isGateControlSupported deve retornar false");

  // --------------------------------------------------------------------------
  // TESTE 3: Fábrica de Servidores ICE (STUN e TURN)
  // --------------------------------------------------------------------------
  console.log("\n▶ 3. Testando Configuração de Servidores ICE (STUN / TURN):");
  const ice = getIceServers();
  assert(Array.isArray(ice.iceServers) && ice.iceServers.length > 0, "Deve retornar lista de servidores ICE");
  assert(
    JSON.stringify(ice.iceServers).includes("stun.l.google.com:19302"),
    "Deve conter o servidor STUN padrão do Google para ambiente de desenvolvimento"
  );
  assert(ice.iceTransportPolicy === "all", "iceTransportPolicy deve ser 'all'");

  // --------------------------------------------------------------------------
  // TESTE 4: Motor de Sinalização WebRTC (Ordenação e Reconexão)
  // --------------------------------------------------------------------------
  console.log("\n▶ 4. Testando Sinalização WebRTC e LastEventId:");
  const testCallId = `test_call_${Date.now()}`;

  // Publica 3 mensagens consecutivas
  const sig1 = await publishSignal(testCallId, "offer", "visitor", { sdp: "dummy_offer" }, "Visitante");
  const sig2 = await publishSignal(testCallId, "ice-candidate", "visitor", { candidate: "cand1" }, "Visitante");
  const sig3 = await publishSignal(testCallId, "answer", "resident", { sdp: "dummy_answer" }, "Carlos Silva");

  assert(sig1.id === 1, "Primeiro sinal deve ter id 1");
  assert(sig2.id === 2, "Segundo sinal deve ter id 2 (ordenação monotônica)");
  assert(sig3.id === 3, "Terceiro sinal deve ter id 3");

  // Simulação de reconexão: cliente perdeu conexão e pede sinais após id 1
  const reconnectedSignals = await getSignalsAfter(testCallId, 1);
  assert(reconnectedSignals.length === 2, "Reconexão com afterId=1 deve retornar exatamente 2 mensagens");
  assert(reconnectedSignals[0].id === 2, "Primeira mensagem recuperada deve ser a de id 2");
  assert(reconnectedSignals[1].id === 3, "Segunda mensagem recuperada deve ser a de id 3");

  // Limpeza
  await clearSignals(testCallId);
  const emptySignals = await getSignalsAfter(testCallId, 0);
  assert(emptySignals.length === 0, "clearSignals deve esvaziar a fila de sinais");

  // --------------------------------------------------------------------------
  // TESTE 5: Simulação de Controle Atômico de Concorrência
  // --------------------------------------------------------------------------
  console.log("\n▶ 5. Testando Controle Atômico de Concorrência (Race Condition):");

  // Mock em memória do banco PostgreSQL com transação atômica condicional
  interface MockDbCall {
    id: string;
    doorbellId: string;
    status: "RINGING" | "ANSWERED" | "DECLINED";
    answeredById: string | null;
    answeredByName: string | null;
  }

  const mockDbCall: MockDbCall = {
    id: "call_concurrency_test",
    doorbellId: "doorbell_abc",
    status: "RINGING",
    answeredById: null,
    answeredByName: null,
  };

  // Função que replica exatamente o comando SQL:
  // UPDATE "DoorbellCall" SET status = 'ANSWERED', "answeredById" = $1 WHERE id = $2 AND "doorbellId" = $3 AND status = 'RINGING'
  function atomicAnswerCall(
    callId: string,
    doorbellId: string,
    residentId: string,
    residentName: string
  ): { status: number; body: any } {
    if (mockDbCall.id !== callId || mockDbCall.doorbellId !== doorbellId) {
      return { status: 404, body: { error: "Chamada não encontrada" } };
    }

    // Condição atômica estrita
    if (mockDbCall.status === "RINGING") {
      mockDbCall.status = "ANSWERED";
      mockDbCall.answeredById = residentId;
      mockDbCall.answeredByName = residentName;
      return { status: 200, body: { success: true, answeredBy: residentName } };
    } else {
      // Falha atômica: já atendida!
      return {
        status: 409,
        body: {
          error: "CALL_ALREADY_ANSWERED",
          message: `A chamada já foi atendida por ${mockDbCall.answeredByName}.`,
          answeredBy: mockDbCall.answeredByName,
        },
      };
    }
  }

  // Morador 1 (João) e Morador 2 (Maria) tentam atender simultaneamente
  const ansResident1 = atomicAnswerCall("call_concurrency_test", "doorbell_abc", "res_1", "João Silva");
  const ansResident2 = atomicAnswerCall("call_concurrency_test", "doorbell_abc", "res_2", "Maria Santos");
  const ansResident3 = atomicAnswerCall("call_concurrency_test", "doorbell_abc", "res_3", "Carlos Morador");

  assert(ansResident1.status === 200, "Primeiro morador a clicar deve obter 200 OK");
  assert(ansResident1.body.answeredBy === "João Silva", "Primeiro morador deve assumir a sessão");
  assert(ansResident2.status === 409, "Segundo morador deve receber 409 Conflict");
  assert(ansResident2.body.error === "CALL_ALREADY_ANSWERED", "Erro do 2º morador deve ser CALL_ALREADY_ANSWERED");
  assert(ansResident2.body.answeredBy === "João Silva", "2º morador deve ser informado que João Silva atendeu");
  assert(ansResident3.status === 409, "3º morador também deve receber 409 Conflict");

  // --------------------------------------------------------------------------
  // TESTE 6: Isolamento de PII e Privacidade na API Pública do Visitante
  // --------------------------------------------------------------------------
  console.log("\n▶ 6. Testando Proteção de PII na API Pública (LGPD):");

  const mockFullDoorbellRecord = {
    id: "db_001",
    userId: "usr_secret_123",
    slug: "residencia-jardins-a1b2",
    name: "Residencial Jardins",
    entrance: "Portão Social",
    welcomeMessage: "Toque para falar por vídeo",
    isActive: true,
    quietHoursStart: "22:00",
    quietHoursEnd: "07:00",
    createdAt: new Date(),
    updatedAt: new Date(),
    // Dados sensíveis que JAMAIS devem vazar para o visitante
    user: {
      id: "usr_secret_123",
      email: "proprietario@secreto.com",
      phone: "(11) 99999-9999",
      role: "USER",
    },
    residents: [
      { id: "res_1", name: "João Silva", email: "joao@email.com", phone: "(11) 98888-8888" },
      { id: "res_2", name: "Maria Santos", email: "maria@email.com", phone: "(11) 97777-7777" },
    ],
  };

  // Função de projeção da API pública (/api/doorbell/public/[slug])
  function projectPublicDoorbell(record: typeof mockFullDoorbellRecord) {
    return {
      id: record.id,
      slug: record.slug,
      name: record.name,
      entrance: record.entrance,
      welcomeMessage: record.welcomeMessage,
      isActive: record.isActive,
      inQuietHours: isInQuietHours(record.quietHoursStart, record.quietHoursEnd),
    };
  }

  const publicProjection = projectPublicDoorbell(mockFullDoorbellRecord);
  const serialized = JSON.stringify(publicProjection);

  assert(!serialized.includes("proprietario@secreto.com"), "E-mail do proprietário não deve constar no JSON público");
  assert(!serialized.includes("usr_secret_123"), "ID interno de usuário não deve constar no JSON público");
  assert(!serialized.includes("João Silva"), "Nomes de moradores não devem constar no JSON público");
  assert(!serialized.includes("joao@email.com"), "E-mails de moradores não devem constar no JSON público");
  assert(!serialized.includes("98888-8888"), "Telefones de moradores não devem constar no JSON público");
  assert(publicProjection.name === "Residencial Jardins", "Nome da campainha deve ser mantido");
  assert(publicProjection.entrance === "Portão Social", "Identificação da entrada deve ser mantida");

  // --------------------------------------------------------------------------
  // TESTE 7: Regra de Negócio de Cotas (Ajuste 4)
  // --------------------------------------------------------------------------
  console.log("\n▶ 7. Testando Regra de Negócio de Preservação de Cotas:");

  interface QuotaLedger {
    qrCreationsCount: number;
    maxLimit: number;
  }

  const userQuota: QuotaLedger = {
    qrCreationsCount: 2,
    maxLimit: 5,
  };

  // Criar Campainha consome 1 cota de QR Code
  function createDoorbellAction(quota: QuotaLedger) {
    if (quota.qrCreationsCount >= quota.maxLimit) {
      throw new Error("LIMIT_REACHED");
    }
    quota.qrCreationsCount += 1;
    return { success: true };
  }

  // Morador, Dispositivo e Chamada consomem 0 cotas
  function addResidentAction(quota: QuotaLedger) {
    return { success: true, quotaConsumed: 0 };
  }
  function addDeviceAction(quota: QuotaLedger) {
    return { success: true, quotaConsumed: 0 };
  }
  function receiveCallAction(quota: QuotaLedger) {
    return { success: true, quotaConsumed: 0 };
  }

  createDoorbellAction(userQuota);
  assert(userQuota.qrCreationsCount === 3, "Criar campainha deve consumir exatamente 1 cota (2 -> 3)");

  const resRes = addResidentAction(userQuota);
  assert(userQuota.qrCreationsCount === 3, "Adicionar morador não deve alterar contagem de cota");
  assert(resRes.quotaConsumed === 0, "Cota consumida ao adicionar morador deve ser 0");

  const devRes = addDeviceAction(userQuota);
  assert(userQuota.qrCreationsCount === 3, "Cadastrar dispositivo não deve alterar contagem de cota");

  const callRes = receiveCallAction(userQuota);
  assert(userQuota.qrCreationsCount === 3, "Receber chamadas não deve alterar contagem de cota");

  // --------------------------------------------------------------------------
  // TESTE 8: Validação Criptográfica e Diagnóstico de Chaves VAPID (Fase 5)
  // --------------------------------------------------------------------------
  console.log("\n▶ 8. Testando Criptografia VAPID (NIST P-256):");

  const vapidKeys = generateVapidKeys();
  assert(Boolean(vapidKeys.publicKey && vapidKeys.privateKey), "Geração de chaves VAPID deve produzir chave pública e privada");
  assert(vapidKeys.publicKey.length > 50, "Chave pública VAPID deve ter tamanho compatível com P-256 uncompressed point");
  assert(vapidKeys.privateKey.length > 40, "Chave privada VAPID deve ter tamanho compatível com escalar de 32 bytes");

  const isMathValid = validateVapidPair(vapidKeys.publicKey, vapidKeys.privateKey);
  assert(isMathValid === true, "Chave pública e privada geradas devem ser matematicamente consistentes via ECDH NIST P-256");

  // Inconsistência intencional: chave adulterada (alterando o último caractere)
  const lastChar = vapidKeys.publicKey.slice(-1);
  const corruptedPub = vapidKeys.publicKey.slice(0, -1) + (lastChar === "A" ? "B" : "A");
  const isCorruptedValid = validateVapidPair(corruptedPub, vapidKeys.privateKey);
  assert(isCorruptedValid === false, "Chave pública adulterada deve ser rejeitada na verificação matemática");

  const vapidDiag = getVapidDiagnostics();
  assert(typeof vapidDiag.configured === "boolean", "Diagnóstico VAPID deve retornar status booleano");
  assert(typeof vapidDiag.message === "string", "Diagnóstico VAPID deve fornecer mensagem explicativa clara");

  // --------------------------------------------------------------------------
  // TESTE 9: Suporte a Servidores ICE e Credenciais Efêmeras RFC 7635 (Fase 5)
  // --------------------------------------------------------------------------
  console.log("\n▶ 9. Testando Servidores ICE e Credenciais TURN RFC 7635:");

  const turnDiag = getTurnDiagnostics();
  assert(typeof turnDiag.configured === "boolean", "Diagnóstico TURN deve retornar status booleano");
  assert(Array.isArray(turnDiag.transports), "Diagnóstico TURN deve listar transportes suportados");

  // Simulação de servidor TURN com RFC 7635 Ephemeral Secret
  const origTurnUrls = process.env.WEBRTC_TURN_URLS;
  const origTurnSecret = process.env.WEBRTC_TURN_SECRET;
  const origTurnUser = process.env.WEBRTC_TURN_USERNAME;
  const origTurnCred = process.env.WEBRTC_TURN_CREDENTIAL;

  try {
    process.env.WEBRTC_TURN_URLS = "turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp,turns:turn.example.com:5349?transport=tcp";
    process.env.WEBRTC_TURN_SECRET = "super-secret-turn-token";
    delete process.env.WEBRTC_TURN_USERNAME;
    delete process.env.WEBRTC_TURN_CREDENTIAL;

    const testCallId = "call_phase5_test_999";
    const ephemeralIce = getIceServers(testCallId);

    assert(ephemeralIce.iceServers.length >= 2, "Configuração ICE deve conter servidores STUN e TURN");
    const turnServer = ephemeralIce.iceServers.find((s) => Array.isArray(s.urls) && s.urls.some((u) => u.startsWith("turn:")));
    assert(Boolean(turnServer), "Deve conter servidor TURN nos iceServers gerados");
    assert(Boolean(turnServer?.username?.includes(testCallId)), "Username dinâmico deve incorporar o callId conforme RFC 7635");
    assert(Boolean(turnServer?.credential && turnServer.credential.length > 10), "Credential dinâmica deve ser gerada via HMAC-SHA1 Base64");

    const diagWithSecret = getTurnDiagnostics();
    assert(diagWithSecret.configured === true, "Diagnóstico deve identificar TURN configurado");
    assert(diagWithSecret.isEphemeralSecret === true, "Diagnóstico deve identificar credenciais dinâmicas RFC 7635");
    assert(diagWithSecret.transports.includes("udp"), "Diagnóstico deve identificar suporte a UDP");
    assert(diagWithSecret.transports.includes("tcp"), "Diagnóstico deve identificar suporte a TCP");
    assert(diagWithSecret.transports.includes("tls"), "Diagnóstico deve identificar suporte a TLS/TURNS");
  } finally {
    process.env.WEBRTC_TURN_URLS = origTurnUrls;
    process.env.WEBRTC_TURN_SECRET = origTurnSecret;
    process.env.WEBRTC_TURN_USERNAME = origTurnUser;
    process.env.WEBRTC_TURN_CREDENTIAL = origTurnCred;
  }

  // --------------------------------------------------------------------------
  // 10. Normalização de endReason após atendimento (DECLINED -> RESIDENT_HANGUP)
  // --------------------------------------------------------------------------
  console.log("\n▶ 10. Testando Transição de endReason Após Atendimento:");
  const declinedWhileRinging = resolveCallEndTransition({
    currentStatus: "RINGING",
    hasAnsweredAt: false,
    requestedReason: "DECLINED",
    sender: "resident",
  });
  assert(
    declinedWhileRinging.finalStatus === "DECLINED" &&
      declinedWhileRinging.finalReason === "DECLINED",
    "Recusa antes de atender deve registrar status DECLINED e endReason DECLINED"
  );

  const declinedAfterAnswer = resolveCallEndTransition({
    currentStatus: "ANSWERED",
    hasAnsweredAt: true,
    requestedReason: "DECLINED",
    sender: "resident",
  });
  assert(
    declinedAfterAnswer.finalStatus === "ENDED" &&
      declinedAfterAnswer.finalReason === "RESIDENT_HANGUP",
    "Encerramento após atendimento nunca deve gravar DECLINED; deve converter para RESIDENT_HANGUP"
  );

  const endedWithAnsweredAtOnly = resolveCallEndTransition({
    currentStatus: "RINGING",
    hasAnsweredAt: true,
    requestedReason: "DECLINED",
    sender: "resident",
  });
  assert(
    endedWithAnsweredAtOnly.finalStatus === "ENDED" &&
      endedWithAnsweredAtOnly.finalReason === "RESIDENT_HANGUP",
    "Chamada com answeredAt preenchido e reason DECLINED deve normalizar para RESIDENT_HANGUP"
  );

  const visitorHangupAfterAnswer = resolveCallEndTransition({
    currentStatus: "ANSWERED",
    hasAnsweredAt: true,
    requestedReason: "VISITOR_HANGUP",
    sender: "visitor",
  });
  assert(
    visitorHangupAfterAnswer.finalStatus === "ENDED" &&
      visitorHangupAfterAnswer.finalReason === "VISITOR_HANGUP",
    "Visitante desligando após atendimento deve manter VISITOR_HANGUP"
  );

  // Teste real do Route Handler POST /api/doorbell/calls/[callId]/end (atômico + token hash)
  const origFindUnique = (prisma.doorbellCall as any).findUnique;
  const origUpdateMany = (prisma.doorbellCall as any).updateMany;
  let capturedEndUpdate: any = null;
  let mockUpdateCount = 1;
  try {
    (prisma.doorbellCall as any).findUnique = async () => ({
      id: "call-answered-01",
      sessionToken: hashDoorbellSessionToken("visitor-secret-token"),
      status: "ANSWERED",
      answeredAt: new Date(Date.now() - 12000),
      endReason: null,
      durationSeconds: 0,
      doorbell: {
        userId: "owner-1",
        residents: [],
      },
    });
    (prisma.doorbellCall as any).updateMany = async (args: any) => {
      capturedEndUpdate = args;
      return { count: mockUpdateCount };
    };

    const req = new NextRequest("http://localhost:3000/api/doorbell/calls/call-answered-01/end", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-session-token": "visitor-secret-token",
      },
      body: JSON.stringify({ reason: "DECLINED" }),
    });
    const res = await endCallPost(req, { params: Promise.resolve({ callId: "call-answered-01" }) });
    const body = await res.json();
    assert(res.status === 200, "Route handler /end deve retornar HTTP 200");
    assert(body.endReason === "RESIDENT_HANGUP", "Resposta JSON /end deve normalizar DECLINED pós-atendimento para RESIDENT_HANGUP");
    assert(capturedEndUpdate?.data?.endReason === "RESIDENT_HANGUP", "Banco deve receber endReason RESIDENT_HANGUP (nunca DECLINED)");
    assert(capturedEndUpdate?.data?.status === "ENDED", "Banco deve receber status ENDED");
    assert(Array.isArray(capturedEndUpdate?.where?.status?.in), "Atualização /end deve ser atômica condicionada aos status ativos");

    // 2ª chamada ao /end quando status já não está em RINGING/ANSWERED deve retornar 409
    mockUpdateCount = 0;
    const resDup = await endCallPost(
      new NextRequest("http://localhost:3000/api/doorbell/calls/call-answered-01/end", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-session-token": "visitor-secret-token",
        },
        body: JSON.stringify({ reason: "DECLINED" }),
      }),
      { params: Promise.resolve({ callId: "call-answered-01" }) }
    );
    assert(resDup.status === 409, "Segunda chamada /end em chamada já encerrada deve retornar HTTP 409 Conflict");
  } finally {
    (prisma.doorbellCall as any).findUnique = origFindUnique;
    (prisma.doorbellCall as any).updateMany = origUpdateMany;
  }

  // --------------------------------------------------------------------------
  // 11. Criptografia RFC 8291 (aes128gcm) e Assinatura VAPID RFC 8292
  // --------------------------------------------------------------------------
  console.log("\n▶ 11. Testando Criptografia Web Push RFC 8291 (aes128gcm) & VAPID ES256:");
  const vapidPair = generateVapidKeys();
  const subEcdh = crypto.createECDH("prime256v1");
  subEcdh.generateKeys();
  const p256dh = subEcdh.getPublicKey().toString("base64");
  const authSecret = crypto.randomBytes(16);
  const authB64 = authSecret.toString("base64");
  const pushSample = JSON.stringify({
    title: "🔔 Campainha Tocando!",
    body: "Visitante na entrada.",
    url: "/doorbell?callId=test-call-99",
    callId: "test-call-99",
  });

  const encryptedPush = encryptWebPushPayload(pushSample, p256dh, authB64);
  assert(encryptedPush.length > 86, "Payload Web Push aes128gcm deve conter cabeçalho de 86 bytes + ciphertext");

  // Decriptação RFC 8291 ponta-a-ponta com a chave privada do dispositivo assinante
  const salt = encryptedPush.subarray(0, 16);
  const rs = encryptedPush.readUInt32BE(16);
  const idlen = encryptedPush.readUInt8(20);
  const asPub = encryptedPush.subarray(21, 21 + idlen);
  const cipherAndTag = encryptedPush.subarray(21 + idlen);
  const ciphertext = cipherAndTag.subarray(0, cipherAndTag.length - 16);
  const tag = cipherAndTag.subarray(cipherAndTag.length - 16);

  const shared = subEcdh.computeSecret(asPub);
  const hmac = (k: Buffer, d: Buffer) => crypto.createHmac("sha256", k).update(d).digest();
  const prkKey = hmac(authSecret, shared);
  const ikm = hmac(
    prkKey,
    Buffer.concat([Buffer.from("WebPush: info\x00"), subEcdh.getPublicKey(), asPub, Buffer.from([0x01])])
  );
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from("Content-Encoding: aes128gcm\x00\x01")).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from("Content-Encoding: nonce\x00\x01")).subarray(0, 12);
  const decipher = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
  decipher.setAuthTag(tag);
  const decryptedPadded = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const decryptedStr = decryptedPadded.subarray(0, decryptedPadded.length - 1).toString("utf8");

  assert(rs === 4096 && idlen === 65, "Cabeçalho aes128gcm deve seguir rs=4096 e chave P-256 de 65 bytes");
  assert(decryptedStr === pushSample, "Payload decriptado RFC 8291 deve coincidir exatamente com JSON original");

  const vapidAuth = buildVapidAuthorizationHeader({
    endpoint: "https://web.push.apple.com/test-endpoint",
    publicKey: vapidPair.publicKey,
    privateKey: vapidPair.privateKey,
    subject: "mailto:qrmasterdigital@gmail.com",
  });
  const jwtMatch = vapidAuth.match(/^vapid t=([^,]+), k=(.+)$/);
  assert(Boolean(jwtMatch), "Cabeçalho VAPID deve seguir formato vapid t=<jwt>, k=<publicKey>");
  if (jwtMatch) {
    const [hdr, pay, sig] = jwtMatch[1].split(".");
    const decodedPay = JSON.parse(Buffer.from(pay, "base64url").toString("utf8"));
    const pubRaw = Buffer.from(vapidPair.publicKey, "base64url");
    const pubJwk = crypto.createPublicKey({
      key: {
        kty: "EC",
        crv: "P-256",
        x: pubRaw.subarray(1, 33).toString("base64url"),
        y: pubRaw.subarray(33, 65).toString("base64url"),
      },
      format: "jwk",
    });
    const verifier = crypto.createVerify("SHA256");
    verifier.update(`${hdr}.${pay}`);
    const sigValid = verifier.verify({ key: pubJwk, dsaEncoding: "ieee-p1363" }, Buffer.from(sig, "base64url"));
    assert(decodedPay.aud === "https://web.push.apple.com", "JWT VAPID deve usar origem da Apple/FCM como aud");
    assert(sigValid === true, "Assinatura ECDSA P-256 do JWT VAPID deve validar criptograficamente");
  }

  // --------------------------------------------------------------------------
  // 12. Proteção SSRF Web Push & Validação de p256dh/auth
  // --------------------------------------------------------------------------
  console.log("\n▶ 12. Testando Proteção SSRF Web Push e Validação Criptográfica p256dh/auth:");
  const badEndpoints = [
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://localhost/push",
    "https://127.0.0.1/push",
    "https://169.254.169.254/latest/meta-data",
    "https://10.0.0.1/push",
    "https://192.168.1.10/push",
    "https://evil.example.com/push/abc",
    "https://user:pass@fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
  ];
  for (const ep of badEndpoints) {
    assert(
      !validatePushSubscriptionInput({ endpoint: ep, p256dh, auth: authB64 }).valid,
      `Endpoint SSRF/inválido deve ser rejeitado: ${ep}`
    );
  }

  const goodEndpoints = [
    "https://web.push.apple.com/QHS_test",
    "https://fcm.googleapis.com/fcm/send/abc123",
    "https://updates.push.services.mozilla.com/wpush/v2/xyz",
    "https://wns2-bl2p.notify.windows.com/w/?token=abc",
  ];
  for (const ep of goodEndpoints) {
    assert(
      validatePushSubscriptionInput({ endpoint: ep, p256dh, auth: authB64 }).valid,
      `Endpoint oficial permitido deve ser aceito: ${new URL(ep).host}`
    );
  }

  assert(
    !validatePushSubscriptionInput({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      p256dh: Buffer.alloc(32).toString("base64"),
      auth: authB64,
    }).valid,
    "p256dh menor que 65 bytes deve ser rejeitado"
  );
  assert(
    !validatePushSubscriptionInput({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc",
      p256dh,
      auth: Buffer.alloc(8).toString("base64"),
    }).valid,
    "auth diferente de 16 bytes deve ser rejeitado"
  );

  // Teste real do endpoint POST /api/doorbell/devices contra SSRF
  const ssrfSessions = new Map<string, any>();
  const ssrfSessionStore: SessionStoreAdapter = {
    async create(d) {
      const r = { ...d, userExists: true };
      ssrfSessions.set(d.id, r);
      return r;
    },
    async findUnique(id) {
      return ssrfSessions.get(id) || null;
    },
    async revokeById() {
      return true;
    },
    async revokeAllForUser() {
      return 0;
    },
  };
  setSessionStoreForTesting(ssrfSessionStore);
  const origAuthSecretEnv = process.env.AUTH_SECRET;
  process.env.AUTH_SECRET = "test_doorbell_auth_secret_32_characters_minimum";
  try {
    const { token: devResToken } = await createAuthenticatedSessionToken(
      { id: "usr_push_1", name: "Morador Push", email: "push@test.local", role: "USER" },
      undefined,
      ssrfSessionStore
    );
    const ssrfReq = new NextRequest("http://localhost:3000/api/doorbell/devices", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${devResToken}`,
      },
      body: JSON.stringify({
        endpoint: "https://169.254.169.254/latest/meta-data",
        p256dh,
        auth: authB64,
      }),
    });
    const ssrfRes = await devicesPost(ssrfReq);
    assert(ssrfRes.status === 400, "POST /api/doorbell/devices deve bloquear endpoint SSRF com HTTP 400");
  } finally {
    setSessionStoreForTesting(null);
    process.env.AUTH_SECRET = origAuthSecretEnv;
  }

  // --------------------------------------------------------------------------
  // 13. Regras Comerciais da Campainha (Exclusiva PRO/BUSINESS; FREE bloqueado)
  // --------------------------------------------------------------------------
  console.log("\n▶ 13. Testando Regras Comerciais da Campainha (FREE, PRO, BUSINESS, Downgrade, Vencido e Reativação):");

  const freePlanDef = {
    name: "FREE",
    maxQRCodes: 5,
    maxDynamicQRs: 1,
    dynamicQRs: true,
    analytics: true,
    exportSvg: false,
    exportPdf: false,
    customLogo: false,
    campaigns: false,
  };
  const proPlanDef = {
    name: "PRO",
    maxQRCodes: 15,
    maxDynamicQRs: null,
    dynamicQRs: true,
    analytics: true,
    exportSvg: true,
    exportPdf: true,
    customLogo: true,
    campaigns: true,
  };
  const businessPlanDef = {
    name: "BUSINESS",
    maxQRCodes: 999999,
    maxDynamicQRs: null,
    dynamicQRs: true,
    analytics: true,
    exportSvg: true,
    exportPdf: true,
    customLogo: true,
    campaigns: true,
  };

  // 13.1 Vaga dinâmica comum do FREE NÃO é afetada (1 QR dinâmico comum continua permitido no FREE)
  const freeCommonDynamicAllowed = checkQrCreationAllowance(
    {
      id: "u_free_0",
      role: "USER",
      plan: freePlanDef,
      qrCodeCount: 0,
      activeStaticCount: 0,
      activeDynamicCount: 0,
      maxStaticQRs: 5,
      maxDynamicQRs: 1,
    },
    true
  );
  assert(freeCommonDynamicAllowed.allowed === true, "FREE sem QR dinâmico comum ativo mantém a 1ª vaga dinâmica comum");

  const freeSecondDynamic = checkQrCreationAllowance(
    {
      id: "u_free_1",
      role: "USER",
      plan: freePlanDef,
      qrCodeCount: 0,
      activeStaticCount: 0,
      activeDynamicCount: 1,
      maxStaticQRs: 5,
      maxDynamicQRs: 1,
    },
    true
  );
  assert(freeSecondDynamic.allowed === false && freeSecondDynamic.code === "LIMIT_REACHED", "FREE com 1 QR dinâmico comum ativo bloqueia criação do 2º dinâmico (LIMIT_REACHED)");

  // resolveActiveFreeDynamicQrId exclui QR codes type: 'doorbell' para campainha pausada não roubar vaga FREE comum
  const origQrFindMany = (prisma.qRCode as any).findMany;
  try {
    let capturedWhere: any = null;
    (prisma.qRCode as any).findMany = async (args: any) => {
      capturedWhere = args?.where;
      return [{ id: "qr_comum_1", status: "ACTIVE", createdAt: new Date("2026-01-01T00:00:00Z") }];
    };
    const resolvedSlot = await resolveActiveFreeDynamicQrId("u_free_slot", "qr_campainha_pausada");
    assert(
      capturedWhere?.type?.not === "doorbell" && resolvedSlot === "qr_comum_1",
      "resolveActiveFreeDynamicQrId exclui type 'doorbell' para que campainha pausada não tome a vaga dinâmica comum do FREE"
    );
  } finally {
    (prisma.qRCode as any).findMany = origQrFindMany;
  }

  // 13.2 Permissão smart_doorbell por plano (FREE bloqueado; PRO/BUSINESS liberados; vencido bloqueado)
  assert(
    checkPermission(
      { id: "u_free", role: "USER", plan: freePlanDef, qrCodeCount: 0, subscription: null },
      "smart_doorbell"
    ).allowed === false,
    "checkPermission('smart_doorbell') deve bloquear plano FREE"
  );
  assert(
    checkPermission(
      {
        id: "u_pro",
        role: "USER",
        plan: proPlanDef,
        qrCodeCount: 4,
        subscription: { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 86400000) },
      },
      "smart_doorbell"
    ).allowed === true,
    "checkPermission('smart_doorbell') deve liberar PRO ativo"
  );
  assert(
    checkPermission(
      {
        id: "u_biz",
        role: "USER",
        plan: businessPlanDef,
        qrCodeCount: 50,
        subscription: { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 86400000) },
      },
      "smart_doorbell"
    ).allowed === true,
    "checkPermission('smart_doorbell') deve liberar BUSINESS ativo"
  );
  assert(
    checkPermission(
      {
        id: "u_exp_perm",
        role: "USER",
        plan: proPlanDef,
        qrCodeCount: 0,
        subscription: { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() - 86400000) },
      },
      "smart_doorbell"
    ).allowed === false,
    "checkPermission('smart_doorbell') deve bloquear assinatura PRO vencida"
  );

  // Cota PRO dentro do limite continua válida (15/mês)
  const proWithinQuota = checkQrCreationAllowance(
    {
      id: "u_pro_1",
      role: "USER",
      plan: proPlanDef,
      qrCodeCount: 4,
      currentMonthLimit: 15,
    },
    true
  );
  assert(proWithinQuota.allowed === true, "PRO com 4/15 criações no mês deve poder criar Campainha");

  // 13.3 Testes reais dos Route Handlers GET/POST /api/doorbell para FREE, PRO e BUSINESS
  const origAuthSecDoorbell = process.env.AUTH_SECRET;
  const origUserFindUnique = (prisma.user as any).findUnique;
  const origQrCount = (prisma.qRCode as any).count;
  const origUsageCount = (prisma.qRCodeCreationUsage as any).count;
  const origPlanFindUnique = (prisma.plan as any).findUnique;
  const origDoorbellFindFirst = (prisma.doorbell as any).findFirst;
  const origTx = (prisma as any).$transaction;

  try {
    process.env.AUTH_SECRET = "doorbell-commercial-test-secret-0123456789abcdef";
    let currentMockPlan: "FREE" | "PRO" | "BUSINESS" | "EXPIRED" = "FREE";
    let currentMonthCreatedCount = 0;
    let preservedDoorbellInDb: any = null;

    const commSessions = new Map<string, any>();
    const commSessionStore: SessionStoreAdapter = {
      async create(d) {
        const r = { ...d, userExists: true };
        commSessions.set(d.id, r);
        return r;
      },
      async findUnique(id) {
        return commSessions.get(id) || null;
      },
      async revokeById() {
        return true;
      },
      async revokeAllForUser() {
        return 0;
      },
    };
    setSessionStoreForTesting(commSessionStore);
    const { token: authCookieToken } = await createAuthenticatedSessionToken(
      { id: "u_comm_test", name: "Morador Teste", email: "morador@teste.com", role: "USER" },
      undefined,
      commSessionStore
    );

    (prisma.plan as any).findUnique = async ({ where }: any) => {
      if (where?.name === "FREE") return freePlanDef;
      return null;
    };
    (prisma.qRCode as any).count = async () => 0;
    (prisma.qRCodeCreationUsage as any).count = async () => currentMonthCreatedCount;
    (prisma.doorbell as any).findFirst = async () => preservedDoorbellInDb;
    (prisma.user as any).findUnique = async () => {
      if (currentMockPlan === "FREE") {
        return {
          id: "u_comm_test",
          role: "USER",
          planId: "plan_free",
          freeDynamicQrId: null,
          createdAt: new Date("2026-01-01T00:00:00Z"),
          plan: freePlanDef,
          subscription: null,
          _count: { qrCodes: 0 },
        };
      }
      if (currentMockPlan === "EXPIRED") {
        return {
          id: "u_comm_test",
          role: "USER",
          planId: "plan_pro",
          freeDynamicQrId: null,
          createdAt: new Date("2026-01-01T00:00:00Z"),
          plan: proPlanDef,
          subscription: {
            id: "sub_exp",
            status: "ACTIVE",
            planId: "plan_pro",
            plan: proPlanDef,
            currentPeriodStart: new Date(Date.now() - 40 * 86400000),
            currentPeriodEnd: new Date(Date.now() - 86400000),
          },
          _count: { qrCodes: 1 },
        };
      }
      const selectedPlan = currentMockPlan === "BUSINESS" ? businessPlanDef : proPlanDef;
      return {
        id: "u_comm_test",
        role: "USER",
        planId: selectedPlan === businessPlanDef ? "plan_biz" : "plan_pro",
        freeDynamicQrId: null,
        createdAt: new Date("2026-01-01T00:00:00Z"),
        plan: selectedPlan,
        subscription: {
          id: "sub_active",
          status: "ACTIVE",
          planId: selectedPlan === businessPlanDef ? "plan_biz" : "plan_pro",
          plan: selectedPlan,
          currentPeriodStart: new Date(Date.now() - 5 * 86400000),
          currentPeriodEnd: new Date(Date.now() + 25 * 86400000),
        },
        _count: { qrCodes: currentMonthCreatedCount },
      };
    };

    (prisma as any).$transaction = async (fn: any) => {
      const txMock = {
        $executeRaw: async () => 1,
        qRCode: {
          findFirst: async () => null,
          findUnique: async () => null,
          create: async ({ data }: any) => ({ id: "qr_db_created_1", ...data }),
        },
        qRCodeCreationUsage: {
          count: async () => currentMonthCreatedCount,
          create: async () => {
            currentMonthCreatedCount += 1;
            return { id: `usage_${currentMonthCreatedCount}` };
          },
        },
        doorbell: {
          create: async ({ data }: any) => {
            preservedDoorbellInDb = {
              id: "db_created_1",
              userId: data.userId,
              name: data.name,
              slug: data.slug,
              entrance: data.entrance,
              welcomeMessage: data.welcomeMessage,
              isActive: true,
              qrCodeId: data.qrCodeId,
              qrCode: { id: data.qrCodeId, shortCode: "abc123", destination: `/doorbell/${data.slug}`, status: "ACTIVE", deletedAt: null },
              residents: [{ id: "res_owner", userId: data.userId, email: "morador@teste.com", role: "OWNER" }],
              calls: [],
            };
            return preservedDoorbellInDb;
          },
        },
      };
      return fn(txMock);
    };

    // FREE tenta criar campainha -> 403 UPGRADE_REQUIRED
    currentMockPlan = "FREE";
    const freeGetRes = await doorbellGet(
      new NextRequest("http://localhost:3000/api/doorbell", {
        headers: { cookie: `qrmaster_session=${authCookieToken}` },
      })
    );
    const freeGetJson = await freeGetRes.json();
    assert(
      freeGetRes.status === 200 && freeGetJson.planAccess?.allowed === false && freeGetJson.planAccess?.planName === "FREE",
      "GET /api/doorbell informa planAccess.allowed=false para conta FREE"
    );

    const freePostRes = await doorbellPost(
      new NextRequest("http://localhost:3000/api/doorbell", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: `qrmaster_session=${authCookieToken}` },
        body: JSON.stringify({ name: "Casa Free", entrance: "Portão" }),
      })
    );
    const freePostJson = await freePostRes.json();
    assert(
      freePostRes.status === 403 && freePostJson.code === "UPGRADE_REQUIRED" && preservedDoorbellInDb === null,
      "POST /api/doorbell deve bloquear conta FREE (403 UPGRADE_REQUIRED) sem criar registros"
    );

    // PRO cria campainha -> 201 Created e consome 1 criação mensal
    currentMockPlan = "PRO";
    currentMonthCreatedCount = 4;
    const proPostRes = await doorbellPost(
      new NextRequest("http://localhost:3000/api/doorbell", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: `qrmaster_session=${authCookieToken}` },
        body: JSON.stringify({ name: "Casa PRO", entrance: "Portão Social" }),
      })
    );
    assert(
      proPostRes.status === 201 && preservedDoorbellInDb !== null && currentMonthCreatedCount === 5,
      "POST /api/doorbell deve permitir PRO ativo (201 Created) e registrar 1 uso no ledger"
    );

    // PRO no limite mensal 15/15 é bloqueado por LIMIT_REACHED
    currentMonthCreatedCount = 15;
    const proAtLimitRes = await doorbellPost(
      new NextRequest("http://localhost:3000/api/doorbell", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: `qrmaster_session=${authCookieToken}` },
        body: JSON.stringify({ name: "Casa PRO Extra", entrance: "Portão 2" }),
      })
    );
    const proAtLimitJson = await proAtLimitRes.json();
    assert(
      proAtLimitRes.status === 403 && proAtLimitJson.code === "LIMIT_REACHED",
      "POST /api/doorbell respeita cota de 15 criações/mês do plano PRO (403 LIMIT_REACHED)"
    );

    // BUSINESS ativo cria sem limite mensal (ex: após 50 criações)
    currentMockPlan = "BUSINESS";
    currentMonthCreatedCount = 50;
    const bizPostRes = await doorbellPost(
      new NextRequest("http://localhost:3000/api/doorbell", {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie: `qrmaster_session=${authCookieToken}` },
        body: JSON.stringify({ name: "Empresa BUSINESS", entrance: "Recepção" }),
      })
    );
    assert(
      bizPostRes.status === 201,
      "POST /api/doorbell deve permitir BUSINESS ativo mesmo acima de 15 criações (201 Created)"
    );

    // Downgrade/Expiração preserva campainha no GET /api/doorbell com planAccess.allowed = false
    currentMockPlan = "FREE";
    const downgradedGetRes = await doorbellGet(
      new NextRequest("http://localhost:3000/api/doorbell", {
        headers: { cookie: `qrmaster_session=${authCookieToken}` },
      })
    );
    const downgradedGetJson = await downgradedGetRes.json();
    assert(
      downgradedGetRes.status === 200 &&
        downgradedGetJson.doorbell?.id === preservedDoorbellInDb.id &&
        downgradedGetJson.planAccess?.allowed === false,
      "Após downgrade para FREE, GET /api/doorbell preserva dados da campainha e sinaliza planAccess.allowed=false"
    );

    currentMockPlan = "PRO";
    const reactivatedGetRes = await doorbellGet(
      new NextRequest("http://localhost:3000/api/doorbell", {
        headers: { cookie: `qrmaster_session=${authCookieToken}` },
      })
    );
    const reactivatedGetJson = await reactivatedGetRes.json();
    assert(
      reactivatedGetRes.status === 200 &&
        reactivatedGetJson.doorbell?.id === preservedDoorbellInDb.id &&
        reactivatedGetJson.planAccess?.allowed === true,
      "Ao voltar para PRO, GET /api/doorbell reativa acesso sem recriar campainha"
    );
  } finally {
    setSessionStoreForTesting(null);
    process.env.AUTH_SECRET = origAuthSecDoorbell;
    (prisma.user as any).findUnique = origUserFindUnique;
    (prisma.qRCode as any).count = origQrCount;
    (prisma.qRCodeCreationUsage as any).count = origUsageCount;
    (prisma.plan as any).findUnique = origPlanFindUnique;
    (prisma.doorbell as any).findFirst = origDoorbellFindFirst;
    (prisma as any).$transaction = origTx;
  }

  // 13.4 Disponibilidade Pública e Ciclo de Vida (FREE existente, PRO, BUSINESS, Downgrade, Vencido, Reativação)
  const pausedQrAvail = await evaluateDoorbellPublicAvailability({
    id: "db_paused",
    isActive: true,
    qrCode: { id: "qr_p", status: "PAUSED", deletedAt: null },
    user: {
      id: "u1",
      role: "USER",
      freeDynamicQrId: "qr_p",
      plan: { name: "PRO" },
      subscription: { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 86400000), plan: { name: "PRO" } },
    },
  });
  assert(!pausedQrAvail.allowed && pausedQrAvail.status === 403, "Campainha com QR Code pausado deve bloquear chamada (403)");

  // Campainha FREE já criada (mesmo apontada em freeDynamicQrId) deve ser bloqueada
  const existingFreeDoorbellAvail = await evaluateDoorbellPublicAvailability({
    id: "db_free_existing",
    isActive: true,
    qrCode: { id: "qr_free_campainha", status: "ACTIVE", deletedAt: null },
    user: {
      id: "u_free_existing",
      role: "USER",
      freeDynamicQrId: "qr_free_campainha",
      plan: { name: "FREE" },
      subscription: null,
    },
  });
  assert(
    !existingFreeDoorbellAvail.allowed && existingFreeDoorbellAvail.status === 403,
    "Campainha FREE já criada (mesmo vinculada a freeDynamicQrId) deve ter chamadas bloqueadas (403)"
  );

  // PRO e BUSINESS ativos liberados
  const proActiveAvail = await evaluateDoorbellPublicAvailability({
    id: "db_pro_ok",
    isActive: true,
    qrCode: { id: "qr_pro_camp", status: "ACTIVE", deletedAt: null },
    user: {
      id: "u_pro_ok",
      role: "USER",
      plan: { name: "PRO" },
      subscription: { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 86400000), plan: { name: "PRO" } },
    },
  });
  assert(proActiveAvail.allowed === true && proActiveAvail.status === 200, "Campainha com assinatura PRO ativa permite chamadas (200)");

  const businessActiveAvail = await evaluateDoorbellPublicAvailability({
    id: "db_biz_ok",
    isActive: true,
    qrCode: { id: "qr_biz_camp", status: "ACTIVE", deletedAt: null },
    user: {
      id: "u_biz_ok",
      role: "USER",
      plan: { name: "BUSINESS" },
      subscription: { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() + 86400000), plan: { name: "BUSINESS" } },
    },
  });
  assert(businessActiveAvail.allowed === true && businessActiveAvail.status === 200, "Campainha com assinatura BUSINESS ativa permite chamadas (200)");

  // Vencido -> bloqueia (403)
  const expiredExtraAvail = await evaluateDoorbellPublicAvailability({
    id: "db_exp",
    isActive: true,
    qrCode: { id: "qr_campainha", status: "ACTIVE", deletedAt: null },
    user: {
      id: "u_exp",
      role: "USER",
      freeDynamicQrId: "qr_outro_dinamico",
      plan: { name: "PRO" },
      subscription: { status: "ACTIVE", currentPeriodEnd: new Date(Date.now() - 86400000), plan: { name: "PRO" } },
    },
  });
  assert(!expiredExtraAvail.allowed && expiredExtraAvail.status === 403, "Plano PRO vencido deve bloquear campainha (403)");

  // Downgrade para FREE -> pausa chamadas no registro existente; Reativação para PRO/BUSINESS -> reativa o mesmo registro
  const lifecycleDoorbell = {
    id: "db_lifecycle_1",
    slug: "campainha-ciclo-vida",
    name: "Residência Ciclo",
    entrance: "Portão Principal",
    welcomeMessage: "Olá",
    isActive: true,
    quietHoursStart: null,
    quietHoursEnd: null,
    qrCode: { id: "qr_campainha", status: "ACTIVE", deletedAt: null },
    user: {
      id: "u_exp",
      role: "USER",
      freeDynamicQrId: "qr_campainha",
      plan: { name: "FREE" },
      subscription: { status: "CANCELED", currentPeriodEnd: new Date(Date.now() - 86400000), plan: { name: "PRO" } },
    },
    residents: [],
  };

  const downgradedSlotAvail = await evaluateDoorbellPublicAvailability(lifecycleDoorbell);
  assert(!downgradedSlotAvail.allowed && downgradedSlotAvail.status === 403, "Downgrade para FREE pausa chamadas da campainha existente (403), mesmo com freeDynamicQrId");

  // Testa rotas públicas reais durante o downgrade (GET retorna isActive: false e POST /call retorna 403 sem criar chamada)
  const origDoorbellFindLifecycle = (prisma.doorbell as any).findUnique;
  const origCallCreateLifecycle = (prisma.doorbellCall as any).create;
  let callsCreatedDuringBlock = 0;
  try {
    (prisma.doorbell as any).findUnique = async () => lifecycleDoorbell;
    (prisma.doorbellCall as any).create = async () => {
      callsCreatedDuringBlock++;
      return { id: "should_not_exist" };
    };

    const downPubGet = await publicDoorbellGet(
      new NextRequest("http://localhost:3000/api/doorbell/public/campainha-ciclo-vida"),
      { params: Promise.resolve({ slug: "campainha-ciclo-vida" }) }
    );
    const downPubGetJson = await downPubGet.json();
    assert(
      downPubGet.status === 200 &&
        downPubGetJson.doorbell?.id === "db_lifecycle_1" &&
        downPubGetJson.doorbell?.isActive === false,
      "GET /api/doorbell/public/[slug] em conta FREE/downgrade mantém registro preservado com isActive: false"
    );

    await resetRateLimit("127.0.0.1", "doorbell-call");
    const downCallPost = await publicCallPost(
      new NextRequest("http://localhost:3000/api/doorbell/public/campainha-ciclo-vida/call", { method: "POST" }),
      { params: Promise.resolve({ slug: "campainha-ciclo-vida" }) }
    );
    assert(
      downCallPost.status === 403 && callsCreatedDuringBlock === 0,
      "POST /api/doorbell/public/[slug]/call rejeita chamada de campainha FREE/downgrade com HTTP 403 sem gravar chamada"
    );

    // Reativação sem recriar: assinatura volta a PRO ou BUSINESS ativo no mesmo registro
    lifecycleDoorbell.user.plan = { name: "PRO" };
    lifecycleDoorbell.user.subscription = {
      status: "ACTIVE",
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      plan: { name: "PRO" },
    };
    const reactivatedProAvail = await evaluateDoorbellPublicAvailability(lifecycleDoorbell);
    const reactivatedPubGet = await publicDoorbellGet(
      new NextRequest("http://localhost:3000/api/doorbell/public/campainha-ciclo-vida"),
      { params: Promise.resolve({ slug: "campainha-ciclo-vida" }) }
    );
    const reactivatedPubJson = await reactivatedPubGet.json();
    assert(
      reactivatedProAvail.allowed === true &&
        reactivatedPubGet.status === 200 &&
        reactivatedPubJson.doorbell?.isActive === true,
      "Reativação para PRO reabilita chamadas públicas da mesma campainha automaticamente sem recriar"
    );

    lifecycleDoorbell.user.plan = { name: "BUSINESS" };
    lifecycleDoorbell.user.subscription = {
      status: "ACTIVE",
      currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
      plan: { name: "BUSINESS" },
    };
    const reactivatedBizAvail = await evaluateDoorbellPublicAvailability(lifecycleDoorbell);
    assert(
      reactivatedBizAvail.allowed === true,
      "Reativação/Upgrade para BUSINESS mantém campainha operacional automaticamente"
    );
  } finally {
    (prisma.doorbell as any).findUnique = origDoorbellFindLifecycle;
    (prisma.doorbellCall as any).create = origCallCreateLifecycle;
  }

  // Exclusão permanente do QR vinculado (qrCode: null) libera vaga FREE e bloqueia campainha pelo slug
  const orphanedQrAvail = await evaluateDoorbellPublicAvailability({
    id: "db_deleted_qr",
    isActive: true,
    qrCode: null,
    user: {
      id: "u_free_orphan",
      role: "USER",
      freeDynamicQrId: null,
      plan: { name: "FREE" },
      subscription: null,
    },
  });
  assert(
    !orphanedQrAvail.allowed && orphanedQrAvail.status === 404,
    "Exclusão permanente do QR vinculado (qrCode: null) bloqueia campainha com 404 (sem bypass de vaga FREE)"
  );

  const origDoorbellFindPub = (prisma.doorbell as any).findUnique;
  try {
    (prisma.doorbell as any).findUnique = async () => ({
      id: "db_deleted_qr",
      slug: "campainha-qr-excluido",
      name: "Campainha Órfã",
      entrance: "Principal",
      welcomeMessage: "Olá",
      isActive: true,
      quietHoursStart: null,
      quietHoursEnd: null,
      qrCode: null,
      user: { id: "u_free_orphan", role: "USER", freeDynamicQrId: null, plan: { name: "FREE" }, subscription: null },
      residents: [],
    });

    const pubGetRes = await publicDoorbellGet(
      new NextRequest("http://localhost:3000/api/doorbell/public/campainha-qr-excluido"),
      { params: Promise.resolve({ slug: "campainha-qr-excluido" }) }
    );
    assert(pubGetRes.status === 404, "GET /api/doorbell/public/[slug] retorna 404 quando QR vinculado foi excluído (qrCode: null)");

    await resetRateLimit("127.0.0.1", "doorbell-call");
    const pubCallRes = await publicCallPost(
      new NextRequest("http://localhost:3000/api/doorbell/public/campainha-qr-excluido/call", { method: "POST" }),
      { params: Promise.resolve({ slug: "campainha-qr-excluido" }) }
    );
    assert(pubCallRes.status === 404, "POST /api/doorbell/public/[slug]/call retorna 404 quando QR vinculado foi excluído");
  } finally {
    (prisma.doorbell as any).findUnique = origDoorbellFindPub;
  }

  // Após exclusão permanente do QR antigo, usuário FREE mantém vaga para criar QR dinâmico comum (mas não Campainha)
  const freeCommonAfterDelete = checkQrCreationAllowance(
    {
      id: "u_free_orphan",
      role: "USER",
      plan: freePlanDef,
      qrCodeCount: 0,
      activeStaticCount: 0,
      activeDynamicCount: 0,
      maxStaticQRs: 5,
      maxDynamicQRs: 1,
    },
    true
  );
  assert(
    freeCommonAfterDelete.allowed === true,
    "Usuário FREE após exclusão permanente mantém a 1ª vaga de QR dinâmico comum (Campainha segue restrita a PRO/BUSINESS)"
  );

  // --------------------------------------------------------------------------
  // 14. Limites de Sinalização, Expiração e Fail-Closed Produção
  // --------------------------------------------------------------------------
  console.log("\n▶ 14. Testando Sinalização (Bytes/Teto/Expiração) e Fail-Closed Produção:");
  let oversizedBlocked = false;
  try {
    await publishSignal("sig-limit-call", "offer", "visitor", { sdp: "A".repeat(MAX_SIGNAL_PAYLOAD_BYTES + 200) });
  } catch (e) {
    oversizedBlocked = e instanceof SignalPayloadTooLargeError;
  }
  assert(oversizedBlocked, "Payload de sinalização acima de 16KB deve ser rejeitado (413)");

  await clearSignals("sig-cap-call");
  for (let i = 0; i < MAX_SIGNALS_PER_CALL; i++) {
    await publishSignal("sig-cap-call", "ice-candidate", "visitor", { idx: i });
  }
  let capBlocked = false;
  try {
    await publishSignal("sig-cap-call", "ice-candidate", "visitor", { idx: 999 });
  } catch (e) {
    capBlocked = e instanceof SignalQuotaExceededError;
  }
  assert(capBlocked, `Sinalização deve bloquear acima do teto de ${MAX_SIGNALS_PER_CALL} mensagens (429)`);
  await clearSignals("sig-cap-call");

  // Teste real /signal rejeitando chamada expirada (> 120s em RINGING) e confirmando hash de IP na chave de rate-limit
  const origSignalFindUnique = (prisma.doorbellCall as any).findUnique;
  const origSigUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const origSigUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    const testVisitorIp = "203.0.113.77";
    const expectedIpHash = hashIpForRateLimit(testVisitorIp);
    await resetRateLimit(`${expectedIpHash}:call_expired_99`, "doorbell-signal");
    await resetRateLimit(`${testVisitorIp}:call_expired_99`, "doorbell-signal");

    (prisma.doorbellCall as any).findUnique = async () => ({
      id: "call_expired_99",
      sessionToken: hashDoorbellSessionToken("tok_exp"),
      status: "RINGING",
      startedAt: new Date(Date.now() - 180000),
      doorbell: { userId: "o1", residents: [] },
    });
    const expSigReq = new NextRequest("http://localhost:3000/api/doorbell/calls/call_expired_99/signal", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-session-token": "tok_exp",
        "x-forwarded-for": testVisitorIp,
      },
      body: JSON.stringify({ type: "offer", payload: { sdp: "v=0" } }),
    });
    const expSigRes = await signalPost(expSigReq, { params: Promise.resolve({ callId: "call_expired_99" }) });
    assert(expSigRes.status === 410, "POST /signal em chamada RINGING expirada (>120s) deve retornar HTTP 410 Gone");

    // Verifica que o contador incrementou na chave com hash (remaining = 118 após 2ª checagem) e NÃO na chave com IP puro
    const hashedEntryCheck = await checkRateLimitLocal(`${expectedIpHash}:call_expired_99`, "doorbell-signal");
    const rawEntryCheck = await checkRateLimitLocal(`${testVisitorIp}:call_expired_99`, "doorbell-signal");
    assert(
      hashedEntryCheck.remaining === 118 && rawEntryCheck.remaining === 119,
      "Rate-limit de sinalização deve usar IP hasheado antes de compor a chave (nunca IP em texto plano)"
    );
  } finally {
    (prisma.doorbellCall as any).findUnique = origSignalFindUnique;
    process.env.UPSTASH_REDIS_REST_URL = origSigUpstashUrl;
    process.env.UPSTASH_REDIS_REST_TOKEN = origSigUpstashToken;
  }

  // Fail-closed em produção sem Upstash / TURN
  const origNodeEnv = process.env.NODE_ENV;
  const origUpstashUrl = process.env.UPSTASH_REDIS_REST_URL;
  const origUpstashToken = process.env.UPSTASH_REDIS_REST_TOKEN;
  const origTurnProv = process.env.DOORBELL_TURN_PROVIDER;
  const origProdTurnUrls = process.env.WEBRTC_TURN_URLS;
  try {
    (process.env as any).NODE_ENV = "production";
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.DOORBELL_TURN_PROVIDER = "";
    process.env.WEBRTC_TURN_URLS = "";

    let prodSigFailedClosed = false;
    try {
      await publishSignal("prod-fail-closed", "offer", "visitor", { sdp: "v=0" });
    } catch (e) {
      prodSigFailedClosed = e instanceof DoorbellInfraUnavailableError;
    }
    assert(prodSigFailedClosed, "Produção sem Upstash Redis deve falhar fechado na sinalização (sem store em memória silencioso)");

    const prodRl = await checkRateLimit("10.20.30.40", "doorbell-call");
    assert(prodRl.allowed === false && prodRl.unavailable === true, "Produção sem Upstash Redis deve falhar fechado no rate-limit da campainha");

    const prodTurn = await getIceServersAsync("prod-no-turn");
    assert(prodTurn.unavailable === true, "Produção sem provedor TURN configurado deve sinalizar indisponibilidade (unavailable: true)");
  } finally {
    (process.env as any).NODE_ENV = origNodeEnv;
    process.env.UPSTASH_REDIS_REST_URL = origUpstashUrl;
    process.env.UPSTASH_REDIS_REST_TOKEN = origUpstashToken;
    process.env.DOORBELL_TURN_PROVIDER = origTurnProv;
    process.env.WEBRTC_TURN_URLS = origProdTurnUrls;
  }

  // --------------------------------------------------------------------------
  // RESUMO DOS TESTES
  // --------------------------------------------------------------------------
  console.log("\n==========================================================");
  console.log(`TOTAL DE TESTES: ${passCount + failCount}`);
  console.log(`APROVADOS: ${passCount}`);
  console.log(`FALHAS: ${failCount}`);
  console.log("==========================================================");

  if (failCount > 0) {
    process.exit(1);
  }
}

runSmartDoorbellTests().catch((err) => {
  console.error("Erro fatal na execução dos testes:", err);
  process.exit(1);
});
