import { DoorbellCallEndReason, DoorbellCallStatus } from "./types";

/**
 * Resolve o estado final e o motivo normalizado de encerramento da chamada.
 * Regra invariável: uma chamada já atendida (ANSWERED ou com answeredAt preenchido)
 * jamais deve persistir endReason = DECLINED; conversões de encerramento pós-atendimento
 * são normalizadas para RESIDENT_HANGUP (ou VISITOR_HANGUP conforme remetente).
 */
export function resolveCallEndTransition(params: {
  currentStatus: string;
  hasAnsweredAt: boolean;
  requestedReason: DoorbellCallEndReason;
  sender: "visitor" | "resident";
}): { finalStatus: DoorbellCallStatus; finalReason: DoorbellCallEndReason } {
  const { currentStatus, hasAnsweredAt, requestedReason, sender } = params;
  const wasAnswered = currentStatus === "ANSWERED" || hasAnsweredAt;

  if (wasAnswered) {
    let finalReason: DoorbellCallEndReason = requestedReason;
    if (requestedReason === "DECLINED") {
      finalReason = "RESIDENT_HANGUP";
    } else if (requestedReason === "TIMEOUT") {
      finalReason = sender === "resident" ? "RESIDENT_HANGUP" : "VISITOR_HANGUP";
    }
    return { finalStatus: "ENDED", finalReason };
  }

  if (currentStatus === "RINGING") {
    if (requestedReason === "DECLINED") {
      return { finalStatus: "DECLINED", finalReason: "DECLINED" };
    }
    return { finalStatus: "MISSED", finalReason: requestedReason };
  }

  return {
    finalStatus: (currentStatus as DoorbellCallStatus) || "ENDED",
    finalReason: requestedReason,
  };
}
