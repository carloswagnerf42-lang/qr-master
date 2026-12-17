/**
 * Módulo de Telemetria e Diagnóstico WebRTC para Homologação
 * 
 * Coleta métricas operacionais e diagnósticos de conectividade (direta vs relay),
 * sem coletar áudio, vídeo, credenciais TURN, tokens ou PII.
 */

export interface WebRtcTelemetryData {
  callId: string;
  role: "visitor" | "resident";
  connectionState: string;
  iceConnectionState: string;
  signalingState: string;
  connectionType: "direct" | "relay" | "unknown";
  relayProvider?: "cloudflare" | "coturn" | "unknown";
  localCandidateType?: string;
  remoteCandidateType?: string;
  localCandidateProtocol?: string;
  remoteCandidateProtocol?: string;
  timeToConnectMs?: number;
  reconnectCount: number;
  provider?: "cloudflare" | "coturn" | "stun";
  degraded?: boolean;
  timestamp: number;
}

/**
 * Inspeciona as estatísticas do RTCPeerConnection para identificar o par de candidatos ICE selecionado
 * e diagnosticar se a conexão estabelecida é direta (host/srflx) ou intermediada por relay TURN.
 */
export async function extractWebRtcStats(
  pc: RTCPeerConnection,
  metadata: {
    callId: string;
    role: "visitor" | "resident";
    provider?: "cloudflare" | "coturn" | "stun";
    degraded?: boolean;
    reconnectCount: number;
    startTimeMs?: number;
  }
): Promise<WebRtcTelemetryData> {
  const result: WebRtcTelemetryData = {
    callId: metadata.callId,
    role: metadata.role,
    connectionState: pc.connectionState || "unknown",
    iceConnectionState: pc.iceConnectionState || "unknown",
    signalingState: pc.signalingState || "unknown",
    connectionType: "unknown",
    reconnectCount: metadata.reconnectCount,
    provider: metadata.provider,
    degraded: metadata.degraded,
    timestamp: Date.now(),
  };

  if (metadata.startTimeMs && pc.connectionState === "connected") {
    result.timeToConnectMs = Math.max(0, Date.now() - metadata.startTimeMs);
  }

  try {
    const stats = await pc.getStats();
    let selectedPair: any = null;
    const candidates = new Map<string, any>();

    stats.forEach((report: any) => {
      if (report.type === "candidate-pair") {
        if (report.selected === true || report.nominated === true || report.state === "succeeded") {
          selectedPair = report;
        }
      } else if (report.type === "local-candidate" || report.type === "remote-candidate") {
        candidates.set(report.id, report);
      }
    });

    if (selectedPair) {
      const localCand = candidates.get(selectedPair.localCandidateId);
      const remoteCand = candidates.get(selectedPair.remoteCandidateId);

      if (localCand) {
        result.localCandidateType = localCand.candidateType;
        result.localCandidateProtocol = localCand.protocol;
      }

      if (remoteCand) {
        result.remoteCandidateType = remoteCand.candidateType;
        result.remoteCandidateProtocol = remoteCand.protocol;
      }

      const isLocalRelay = localCand?.candidateType === "relay";
      const isRemoteRelay = remoteCand?.candidateType === "relay";

      if (isLocalRelay || isRemoteRelay) {
        result.connectionType = "relay";

        // Identifica provedor relay a partir de URLs ou heurística de configuração
        const relayUrl = (localCand?.url || remoteCand?.url || "").toLowerCase();
        if (relayUrl.includes("cloudflare") || metadata.provider === "cloudflare") {
          result.relayProvider = "cloudflare";
        } else if (relayUrl.includes("turn") || metadata.provider === "coturn") {
          result.relayProvider = "coturn";
        } else {
          result.relayProvider = "unknown";
        }
      } else if (localCand && remoteCand) {
        result.connectionType = "direct";
      }
    }
  } catch (err) {
    // Falha silenciosa para não impactar a chamada
  }

  return result;
}

/**
 * Registra diagnóstico de telemetria estritamente sanitizado no console do desenvolvedor
 */
export function logWebRtcTelemetry(telemetry: WebRtcTelemetryData): void {
  try {
    const summary = {
      callId: telemetry.callId,
      role: telemetry.role,
      type: telemetry.connectionType,
      relay: telemetry.relayProvider || "n/a",
      connState: telemetry.connectionState,
      iceState: telemetry.iceConnectionState,
      timeMs: telemetry.timeToConnectMs ?? "n/a",
      reconnects: telemetry.reconnectCount,
      degraded: telemetry.degraded ? "SIM (STUN fallback)" : "NÃO (TURN ativo)",
    };
    console.info("[WebRTC Telemetria]", JSON.stringify(summary));
  } catch {
    // Ignora erro de formatação
  }
}
