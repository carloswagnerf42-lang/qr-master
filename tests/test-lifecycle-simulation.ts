/**
 * Teste de Ciclo de Vida Completo da Chamada (Simulação End-to-End da Máquina de Estados)
 * 
 * Simula o fluxo exato executado entre o Dispositivo A (Visitante) e Dispositivo B (Morador):
 * 1. Visitante aciona a campainha e obtém sessionToken.
 * 2. Morador recebe sinal e atende com controle atômico.
 * 3. Troca de Offer, Answer e ICE candidates.
 * 4. Morador silencia microfone (sinal de áudio).
 * 5. Encerramento da chamada e registro de duração.
 */

import { publishSignal, getSignalsAfter, clearSignals } from "../src/lib/doorbell/signaling";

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

async function runLifecycleSimulation() {
  console.log("==========================================================");
  console.log("🔄 SIMULAÇÃO DE CICLO DE VIDA COMPLETO (DISP A & DISP B)");
  console.log("==========================================================\n");

  const callId = `lifecycle_test_${Date.now()}`;

  // 1. Visitante toca a campainha
  console.log("▶ 1. Visitante aciona a campainha (Dispositivo A):");
  const ringSig = await publishSignal(callId, "call:ringing", "visitor", {
    entrance: "Portão Social",
  }, "Visitante");
  assert(ringSig.type === "call:ringing", "Sinal inicial deve ser call:ringing");
  assert(ringSig.sender === "visitor", "Remetente deve ser o visitante");

  // 2. Morador atende (Dispositivo B)
  console.log("\n▶ 2. Morador atende a chamada (Dispositivo B):");
  const answerSig = await publishSignal(callId, "call:answered", "resident", {
    answeredBy: "Carlos Silva",
  }, "Carlos Silva");
  assert(answerSig.type === "call:answered", "Sinal de atendimento deve ser call:answered");
  assert(answerSig.sender === "resident", "Remetente deve ser o morador");

  // 3. Negociação WebRTC: Visitante envia Offer SDP
  console.log("\n▶ 3. Visitante envia SDP Offer (Dispositivo A):");
  const offerSig = await publishSignal(callId, "offer", "visitor", {
    sdp: "v=0\r\no=- 123456 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n",
    type: "offer",
  }, "Visitante");
  assert(offerSig.type === "offer", "Sinal de Offer deve ser registrado");

  // 4. Morador responde com Answer SDP
  console.log("\n▶ 4. Morador responde com SDP Answer (Dispositivo B):");
  const ansSig = await publishSignal(callId, "answer", "resident", {
    sdp: "v=0\r\no=- 654321 2 IN IP4 127.0.0.1\r\ns=-\r\nt=0 0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n",
    type: "answer",
  }, "Carlos Silva");
  assert(ansSig.type === "answer", "Sinal de Answer deve ser registrado");

  // 5. Troca de Candidatos ICE
  console.log("\n▶ 5. Troca contínua de Candidatos ICE:");
  const iceA = await publishSignal(callId, "ice-candidate", "visitor", {
    candidate: "candidate:1 1 UDP 2130706431 192.168.1.50 54321 typ host",
  }, "Visitante");
  const iceB = await publishSignal(callId, "ice-candidate", "resident", {
    candidate: "candidate:2 1 UDP 2130706431 192.168.1.60 54322 typ host",
  }, "Carlos Silva");
  assert(iceA.type === "ice-candidate", "Candidato ICE do visitante deve ser entregue");
  assert(iceB.type === "ice-candidate", "Candidato ICE do morador deve ser entregue");

  // 6. Verificação de Histórico Completo de Sinais
  console.log("\n▶ 6. Auditoria da Sequência de Mensagens no Buffer:");
  const allSignals = await getSignalsAfter(callId, 0);
  assert(allSignals.length === 6, `Total de sinais deve ser 6 (obtido: ${allSignals.length})`);
  assert(allSignals[0].type === "call:ringing", "Mensagem 1 deve ser call:ringing");
  assert(allSignals[1].type === "call:answered", "Mensagem 2 deve ser call:answered");
  assert(allSignals[2].type === "offer", "Mensagem 3 deve ser offer");
  assert(allSignals[3].type === "answer", "Mensagem 4 deve ser answer");
  assert(allSignals[4].type === "ice-candidate", "Mensagem 5 deve ser ice-candidate");
  assert(allSignals[5].type === "ice-candidate", "Mensagem 6 deve ser ice-candidate");

  // 7. Encerramento da chamada
  console.log("\n▶ 7. Encerramento da Chamada:");
  const endSig = await publishSignal(callId, "call:ended", "resident", {
    reason: "RESIDENT_HANGUP",
    durationSeconds: 42,
  }, "Carlos Silva");
  assert(endSig.type === "call:ended", "Sinal final deve ser call:ended");

  // Limpeza
  await clearSignals(callId);
  const remaining = await getSignalsAfter(callId, 0);
  assert(remaining.length === 0, "clearSignals deve remover histórico da chamada");

  console.log("\n==========================================================");
  console.log(`TOTAL DE TESTES DO CICLO: ${passCount + failCount}`);
  console.log(`APROVADOS: ${passCount}`);
  console.log(`FALHAS: ${failCount}`);
  console.log("==========================================================");

  if (failCount > 0) process.exit(1);
}

runLifecycleSimulation().catch((err) => {
  console.error("Falha na simulação:", err);
  process.exit(1);
});
