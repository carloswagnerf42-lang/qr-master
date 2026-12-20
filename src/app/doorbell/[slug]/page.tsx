"use client";

import React, { useState, useEffect, useRef, use } from "react";
import {
  Bell,
  PhoneOff,
  Video,
  Mic,
  MicOff,
  Clock,
  ShieldAlert,
  Loader2,
  CheckCircle2,
  RefreshCw,
  Camera,
  AlertCircle,
} from "lucide-react";
import { DoorbellPublicData, SignalMessage } from "@/lib/doorbell/types";
import { extractWebRtcStats, logWebRtcTelemetry } from "@/lib/doorbell/telemetry";

interface PageProps {
  params: Promise<{ slug: string }>;
}

type CallStage =
  | "LOADING"
  | "READY"
  | "RINGING"
  | "IN_CALL"
  | "NO_ANSWER"
  | "ENDED"
  | "ERROR";

export default function VisitorDoorbellPage({ params }: PageProps) {
  const resolvedParams = use(params);
  const slug = resolvedParams.slug;

  const [doorbell, setDoorbell] = useState<DoorbellPublicData | null>(null);
  const [stage, setStage] = useState<CallStage>("LOADING");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [callId, setCallId] = useState<string | null>(null);
  const [sessionToken, setSessionToken] = useState<string | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [telemetryInfo, setTelemetryInfo] = useState<string | null>(null);
  const [isDegradedTurn, setIsDegradedTurn] = useState(false);

  // Mídia local e remota
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const isRestartingRef = useRef(false);
  const callStartTimeRef = useRef<number | null>(null);

  // 1. Carrega dados públicos da campainha
  useEffect(() => {
    async function loadDoorbell() {
      try {
        const res = await fetch(`/api/doorbell/public/${slug}`);
        if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          setErrorMessage(data.error || "Campainha não encontrada.");
          setStage("ERROR");
          return;
        }
        const data = await res.json();
        setDoorbell(data.doorbell);
        setStage("READY");
      } catch (err) {
        setErrorMessage("Erro ao conectar ao servidor da campainha.");
        setStage("ERROR");
      }
    }
    loadDoorbell();
  }, [slug]);

  // Limpeza de streams e conexões ao sair da página
  useEffect(() => {
    return () => {
      cleanupCall();
    };
  }, []);

  function cleanupCall() {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    if (peerConnectionRef.current) {
      peerConnectionRef.current.onconnectionstatechange = null;
      peerConnectionRef.current.oniceconnectionstatechange = null;
      peerConnectionRef.current.onicecandidate = null;
      peerConnectionRef.current.ontrack = null;
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    isRestartingRef.current = false;
    reconnectAttemptsRef.current = 0;
  }

  // 2. Visitante toca a campainha
  async function handleStartCall() {
    try {
      setErrorMessage("");
      // Solicita permissão de câmera e microfone
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: true,
      });

      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      setStage("RINGING");

      // Chama a API pública de início de chamada
      const res = await fetch(`/api/doorbell/public/${slug}/call`, {
        method: "POST",
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || "Não foi possível chamar o morador.");
      }

      const { callId: newCallId, sessionToken: newToken, iceServers } = await res.json();
      setCallId(newCallId);
      setSessionToken(newToken);
      if (iceServers?.degraded) {
        setIsDegradedTurn(true);
      }
      callStartTimeRef.current = Date.now();

      // Inicia WebRTC PeerConnection e escuta SSE
      setupWebRtc(newCallId, newToken, iceServers, stream);

      // Timeout de 45 segundos se ninguém atender
      let secondsLeft = 45;
      timerIntervalRef.current = setInterval(() => {
        secondsLeft--;
        if (secondsLeft <= 0) {
          handleTimeout(newCallId, newToken);
        }
      }, 1000);
    } catch (err: any) {
      console.error("Erro ao iniciar chamada:", err);
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setErrorMessage("Permissão de câmera e microfone é necessária para tocar a campainha.");
      } else {
        setErrorMessage(err.message || "Erro ao conectar com a campainha.");
      }
      setStage("READY");
    }
  }

  // 3. Configura WebRTC
  function setupWebRtc(
    activeCallId: string,
    token: string,
    iceConfig: any,
    stream: MediaStream
  ) {
    const pc = new RTCPeerConnection(iceConfig || { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    peerConnectionRef.current = pc;

    // Adiciona tracks locais
    stream.getTracks().forEach((track) => pc.addTrack(track, stream));

    // Candidatos ICE locais enviados para o morador via sinalização
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal(activeCallId, token, "ice-candidate", event.candidate);
      }
    };

    // Recepção da mídia remota do morador
    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
      }
    };

    // Monitoramento de conexão, telemetria e recuperação automática
    pc.onconnectionstatechange = async () => {
      const state = pc.connectionState;
      if (state === "connected") {
        reconnectAttemptsRef.current = 0;
        const stats = await extractWebRtcStats(pc, {
          callId: activeCallId,
          role: "visitor",
          provider: iceConfig?.provider,
          degraded: iceConfig?.degraded,
          reconnectCount: reconnectAttemptsRef.current,
          startTimeMs: callStartTimeRef.current || undefined,
        });
        logWebRtcTelemetry(stats);
        setTelemetryInfo(
          `${stats.connectionType === "relay" ? `Relay (${stats.relayProvider || "TURN"})` : "Direto (P2P)"}${stats.degraded ? " [Degradado STUN]" : ""}`
        );
      } else if (state === "disconnected") {
        // Desconexão temporária: aguarda 3s antes de disparar recuperação
        setTimeout(() => {
          if (pc.connectionState === "disconnected") {
            triggerIceRestart();
          }
        }, 3000);
      } else if (state === "failed") {
        triggerIceRestart();
      }
    };

    pc.oniceconnectionstatechange = () => {
      if (pc.iceConnectionState === "failed") {
        triggerIceRestart();
      }
    };

    async function triggerIceRestart() {
      if (isRestartingRef.current || reconnectAttemptsRef.current >= 3 || pc.signalingState === "closed") {
        return;
      }
      isRestartingRef.current = true;
      reconnectAttemptsRef.current++;
      const attempt = reconnectAttemptsRef.current;
      const backoffDelay = Math.min(attempt * 1500, 5000);

      setTimeout(async () => {
        try {
          if (pc.signalingState !== "closed" && peerConnectionRef.current === pc) {
            console.info(`[WebRTC] Executando ICE restart (tentativa ${attempt}/3)...`);
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            if (pc.localDescription) {
              await sendSignal(activeCallId, token, "offer", pc.localDescription);
            }
          }
        } catch (err) {
          console.warn("[WebRTC] Falha no ICE restart:", err);
        } finally {
          isRestartingRef.current = false;
        }
      }, backoffDelay);
    }

    // Cria Offer SDP
    pc.createOffer({ offerToReceiveAudio: true, offerToReceiveVideo: true })
      .then((offer) => pc.setLocalDescription(offer))
      .then(() => {
        if (pc.localDescription) {
          sendSignal(activeCallId, token, "offer", pc.localDescription);
        }
      })
      .catch((err) => console.error("Erro ao criar Offer:", err));

    // Conecta ao SSE de sinalização (autenticação por cookie HttpOnly, sem vazar token em query)
    const sse = new EventSource(`/api/doorbell/calls/${activeCallId}/events`, {
      withCredentials: true,
    });
    eventSourceRef.current = sse;

    sse.addEventListener("signal", async (e: MessageEvent) => {
      try {
        const sig: SignalMessage = JSON.parse(e.data);
        if (sig.sender === "resident") {
          if (sig.type === "answer" && sig.payload) {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.payload));
            if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
            setStage("IN_CALL");
            startCallDurationTimer();
          } else if (sig.type === "ice-candidate" && sig.payload) {
            await pc.addIceCandidate(new RTCIceCandidate(sig.payload)).catch(() => {});
          } else if (sig.type === "call:answered") {
            if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
            setStage("IN_CALL");
            startCallDurationTimer();
          } else if (sig.type === "call:ended" || sig.type === "call:declined") {
            setStage("ENDED");
            cleanupCall();
          }
        }
      } catch (err) {
        console.error("Erro ao processar sinal recebido:", err);
      }
    });

    sse.onerror = () => {
      // Reconexão automática em segundo plano
    };
  }

  function startCallDurationTimer() {
    setCallDuration(0);
    const start = Date.now();
    const interval = setInterval(() => {
      setCallDuration(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    timerIntervalRef.current = interval;
  }

  async function sendSignal(activeCallId: string, token: string, type: string, payload: any) {
    try {
      await fetch(`/api/doorbell/calls/${activeCallId}/signal`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-session-token": token,
        },
        body: JSON.stringify({ type, payload }),
      });
    } catch (err) {
      console.warn("Falha ao enviar sinal WebRTC:", err);
    }
  }

  async function handleTimeout(activeCallId: string, token: string) {
    cleanupCall();
    setStage("NO_ANSWER");
    try {
      await fetch(`/api/doorbell/calls/${activeCallId}/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-session-token": token },
        body: JSON.stringify({ reason: "TIMEOUT" }),
      });
    } catch {}
  }

  async function handleHangup() {
    if (callId && sessionToken) {
      try {
        await fetch(`/api/doorbell/calls/${callId}/end`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-session-token": sessionToken },
          body: JSON.stringify({ reason: "VISITOR_HANGUP" }),
        });
      } catch {}
    }
    cleanupCall();
    setStage("ENDED");
  }

  function toggleMute() {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = !track.enabled;
      });
      setMicMuted(!micMuted);
    }
  }

  function formatTime(seconds: number) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-between p-4 sm:p-6 font-sans">
      {/* Cabeçalho */}
      <div className="w-full max-w-md text-center pt-4">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-950/80 border border-indigo-800 text-indigo-300 text-xs font-semibold mb-2">
          <Bell className="w-3.5 h-3.5 text-indigo-400" />
          <span>Campainha Inteligente</span>
        </div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
          {doorbell?.name || "Campainha Residencial"}
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
          {doorbell?.entrance || "Entrada Principal"}
        </p>
      </div>

      {/* Área Central / Vídeo */}
      <div className="w-full max-w-md my-auto flex flex-col items-center">
        {stage === "LOADING" && (
          <div className="flex flex-col items-center gap-3 py-16">
            <Loader2 className="w-8 h-8 text-indigo-500 animate-spin" />
            <p className="text-sm text-slate-400">Localizando campainha...</p>
          </div>
        )}

        {stage === "ERROR" && (
          <div className="p-6 rounded-2xl bg-red-950/40 border border-red-900/60 text-center w-full">
            <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
            <h3 className="font-semibold text-red-200">Campainha Indisponível</h3>
            <p className="text-xs text-red-300/80 mt-1">{errorMessage}</p>
          </div>
        )}

        {doorbell && stage === "READY" && (
          <div className="w-full space-y-6 text-center">
            {doorbell.inQuietHours ? (
              <div className="p-6 rounded-2xl bg-amber-950/40 border border-amber-900/60">
                <Clock className="w-10 h-10 text-amber-400 mx-auto mb-3" />
                <h3 className="font-semibold text-amber-200">Horário de Silêncio</h3>
                <p className="text-xs text-amber-300/80 mt-1">
                  Esta campainha está programada para não incomodar no momento ({doorbell.quietHoursStart} às {doorbell.quietHoursEnd}).
                </p>
              </div>
            ) : !doorbell.isActive ? (
              <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800">
                <ShieldAlert className="w-10 h-10 text-slate-500 mx-auto mb-3" />
                <h3 className="font-semibold text-slate-300">Campainha Indisponível</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Esta campainha está temporariamente indisponível para chamados no momento.
                </p>
              </div>
            ) : (
              <>
                <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 text-slate-300 text-sm">
                  <p>{doorbell.welcomeMessage || "Toque a campainha para falar por vídeo com o morador."}</p>
                </div>

                {errorMessage && (
                  <div className="p-3 rounded-xl bg-red-950/40 border border-red-900/60 text-xs text-red-300">
                    {errorMessage}
                  </div>
                )}

                <button
                  onClick={handleStartCall}
                  className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-indigo-600 via-indigo-500 to-sky-600 text-white font-bold text-base shadow-lg shadow-indigo-600/30 hover:shadow-indigo-600/50 hover:scale-[1.02] active:scale-[0.98] transition-all flex items-center justify-center gap-3"
                >
                  <Bell className="w-5 h-5 animate-bounce" />
                  <span>TOCAR CAMPAINHA</span>
                </button>
                <p className="text-[11px] text-slate-500">
                  Câmera e microfone serão solicitados para você ver e falar com o morador.
                </p>
              </>
            )}
          </div>
        )}

        {stage === "RINGING" && (
          <div className="w-full flex flex-col items-center text-center space-y-6">
            <div className="relative w-36 h-36 rounded-full bg-indigo-950/40 border-2 border-indigo-500/40 flex items-center justify-center overflow-hidden shadow-2xl">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
              />
              <div className="absolute inset-0 bg-indigo-500/10 animate-pulse pointer-events-none" />
            </div>

            <div>
              <h2 className="text-lg font-bold text-white flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-indigo-400" />
                <span>Chamando morador...</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">Aguarde, os moradores estão sendo notificados no celular.</p>
            </div>

            <button
              onClick={handleHangup}
              className="px-6 py-2.5 rounded-full bg-slate-900 border border-slate-700 text-slate-300 text-xs font-semibold hover:bg-slate-800 transition-all flex items-center gap-2"
            >
              <PhoneOff className="w-3.5 h-3.5" />
              <span>Cancelar Chamada</span>
            </button>
          </div>
        )}

        {stage === "IN_CALL" && (
          <div className="relative w-full aspect-[3/4] max-h-[65vh] rounded-3xl overflow-hidden bg-black border border-slate-800 shadow-2xl flex items-center justify-center">
            {/* Vídeo do Morador (Remoto) */}
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />

            {/* Badge de Duração */}
            <div className="absolute top-4 left-4 px-3 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-mono flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>{formatTime(callDuration)}</span>
            </div>

            {/* Preview PiP do Visitante */}
            <div className="absolute top-4 right-4 w-24 h-32 rounded-2xl overflow-hidden border-2 border-white/20 shadow-lg bg-slate-900">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
              />
            </div>

            {/* Controles de Chamada */}
            <div className="absolute bottom-5 inset-x-0 flex items-center justify-center gap-4">
              <button
                onClick={toggleMute}
                className={`p-3.5 rounded-full backdrop-blur-md transition-all ${
                  micMuted ? "bg-red-500/80 text-white" : "bg-white/20 text-white hover:bg-white/30"
                }`}
              >
                {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              </button>

              <button
                onClick={handleHangup}
                className="p-4 rounded-full bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/40 transition-all"
              >
                <PhoneOff className="w-6 h-6" />
              </button>
            </div>
          </div>
        )}

        {stage === "NO_ANSWER" && (
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center w-full space-y-4">
            <Clock className="w-10 h-10 text-amber-400 mx-auto" />
            <div>
              <h3 className="font-semibold text-white">Nenhum morador atendeu</h3>
              <p className="text-xs text-slate-400 mt-1">
                A chamada foi registrada como perdida. Por favor, tente novamente mais tarde.
              </p>
            </div>
            <button
              onClick={() => setStage("READY")}
              className="px-6 py-2.5 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-all inline-flex items-center gap-2"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Tentar Novamente</span>
            </button>
          </div>
        )}

        {stage === "ENDED" && (
          <div className="p-6 rounded-2xl bg-slate-900 border border-slate-800 text-center w-full space-y-4">
            <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
            <div>
              <h3 className="font-semibold text-white">Chamada Finalizada</h3>
              <p className="text-xs text-slate-400 mt-1">Obrigado pela visita!</p>
            </div>
            <button
              onClick={() => setStage("READY")}
              className="px-6 py-2.5 rounded-full bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-all"
            >
              Voltar ao Início
            </button>
          </div>
        )}
      </div>

      {/* Rodapé Seguro */}
      <div className="w-full max-w-md text-center py-2 text-[11px] text-slate-600">
        QR MASTER &bull; Proteção e Identificação Segura
      </div>
    </div>
  );
}
