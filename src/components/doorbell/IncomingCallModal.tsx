"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Bell,
  Phone,
  PhoneOff,
  Video,
  Mic,
  MicOff,
  Lock,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { SignalMessage } from "@/lib/doorbell/types";
import { extractWebRtcStats, logWebRtcTelemetry } from "@/lib/doorbell/telemetry";

interface IncomingCallModalProps {
  callId: string;
  doorbellName: string;
  entrance: string;
  autoAnswer?: boolean;
  onClose: () => void;
}

export function IncomingCallModal({
  callId,
  doorbellName,
  entrance,
  autoAnswer = false,
  onClose,
}: IncomingCallModalProps) {
  const [stage, setStage] = useState<"RINGING" | "ANSWERING" | "IN_CALL" | "REJECTED" | "CONFLICT">("RINGING");
  const [conflictMessage, setConflictMessage] = useState<string>("");
  const [micMuted, setMicMuted] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [telemetryInfo, setTelemetryInfo] = useState<string | null>(null);
  const [isDegradedTurn, setIsDegradedTurn] = useState(false);

  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const eventSourceRef = useRef<EventSource | null>(null);
  const timerIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const chimeIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const callStartTimeRef = useRef<number | null>(null);

  // 1. Inicia som de campainha sintetizado via Web Audio API (Ding-Dong) e atende se veio da ação direta
  useEffect(() => {
    if (autoAnswer) {
      handleAnswerCall();
    } else {
      playDingDongChime();
      chimeIntervalRef.current = setInterval(playDingDongChime, 3000);
    }

    return () => {
      stopChime();
      cleanupMedia();
    };
  }, []);

  function playDingDongChime() {
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioContextRef.current) {
        audioContextRef.current = new AudioCtx();
      }
      const ctx = audioContextRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }

      // Tom 1: "Ding" (587.33 Hz - D5)
      const osc1 = ctx.createOscillator();
      const gain1 = ctx.createGain();
      osc1.type = "sine";
      osc1.frequency.setValueAtTime(587.33, ctx.currentTime);
      gain1.gain.setValueAtTime(0.3, ctx.currentTime);
      gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 1.2);
      osc1.connect(gain1);
      gain1.connect(ctx.destination);
      osc1.start(ctx.currentTime);
      osc1.stop(ctx.currentTime + 1.2);

      // Tom 2: "Dong" (440 Hz - A4)
      const osc2 = ctx.createOscillator();
      const gain2 = ctx.createGain();
      osc2.type = "sine";
      osc2.frequency.setValueAtTime(440, ctx.currentTime + 0.4);
      gain2.gain.setValueAtTime(0.25, ctx.currentTime + 0.4);
      gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 2.0);
      osc2.connect(gain2);
      gain2.connect(ctx.destination);
      osc2.start(ctx.currentTime + 0.4);
      osc2.stop(ctx.currentTime + 2.0);
    } catch (e) {
      // Ignora falha de áudio no navegador
    }
  }

  function stopChime() {
    if (chimeIntervalRef.current) {
      clearInterval(chimeIntervalRef.current);
      chimeIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  }

  function cleanupMedia() {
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
  }

  // 2. Ação de Atendimento Atômico
  async function handleAnswerCall() {
    stopChime();
    setStage("ANSWERING");

    try {
      // Requisita permissão de câmera/microfone do morador
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 } },
        audio: true,
      });

      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }

      // Executa chamada atômica condicional no servidor
      const res = await fetch(`/api/doorbell/calls/${callId}/answer`, {
        method: "POST",
      });

      if (res.status === 409) {
        // Conflito: Outro morador atendeu primeiro!
        const data = await res.json();
        setConflictMessage(data.message || "A chamada já foi atendida por outro morador.");
        setStage("CONFLICT");
        cleanupMedia();
        setTimeout(onClose, 4000);
        return;
      }

      if (!res.ok) {
        throw new Error("Não foi possível atender a chamada.");
      }

      // Busca configuração ICE protegida
      const iceRes = await fetch(`/api/doorbell/calls/${callId}/ice-config`);
      const iceConfig = iceRes.ok ? await iceRes.json() : null;
      if (iceConfig?.degraded) {
        setIsDegradedTurn(true);
      }
      callStartTimeRef.current = Date.now();

      // Inicia WebRTC
      setupWebRtc(iceConfig, stream);
      setStage("IN_CALL");
      startCallTimer();
    } catch (err: any) {
      console.error("Erro ao atender chamada:", err);
      setStage("RINGING");
    }
  }

  function setupWebRtc(iceConfig: any, stream: MediaStream) {
    const pc = new RTCPeerConnection(iceConfig || { iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    peerConnectionRef.current = pc;

    stream.getTracks().forEach((t) => pc.addTrack(t, stream));

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal("ice-candidate", event.candidate);
      }
    };

    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
      }
    };

    // Monitoramento de conexão e telemetria para o morador
    pc.onconnectionstatechange = async () => {
      if (pc.connectionState === "connected") {
        const stats = await extractWebRtcStats(pc, {
          callId,
          role: "resident",
          provider: iceConfig?.provider,
          degraded: iceConfig?.degraded,
          reconnectCount: 0,
          startTimeMs: callStartTimeRef.current || undefined,
        });
        logWebRtcTelemetry(stats);
        setTelemetryInfo(
          `${stats.connectionType === "relay" ? `Relay (${stats.relayProvider || "TURN"})` : "Direto (P2P)"}${stats.degraded ? " [Degradado STUN]" : ""}`
        );
      }
    };

    // Escuta sinais do visitante via SSE
    const sse = new EventSource(`/api/doorbell/calls/${callId}/events`);
    eventSourceRef.current = sse;

    sse.addEventListener("signal", async (e: MessageEvent) => {
      try {
        const sig: SignalMessage = JSON.parse(e.data);
        if (sig.sender === "visitor") {
          if (sig.type === "offer" && sig.payload) {
            await pc.setRemoteDescription(new RTCSessionDescription(sig.payload));
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            sendSignal("answer", answer);
          } else if (sig.type === "ice-candidate" && sig.payload) {
            await pc.addIceCandidate(new RTCIceCandidate(sig.payload)).catch(() => {});
          } else if (sig.type === "call:ended") {
            cleanupMedia();
            onClose();
          }
        }
      } catch (err) {
        console.error("Erro no sinal recebido do visitante:", err);
      }
    });
  }

  async function sendSignal(type: string, payload: any) {
    try {
      await fetch(`/api/doorbell/calls/${callId}/signal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, payload }),
      });
    } catch {}
  }

  function startCallTimer() {
    setCallDuration(0);
    const start = Date.now();
    timerIntervalRef.current = setInterval(() => {
      setCallDuration(Math.floor((Date.now() - start) / 1000));
    }, 1000);
  }

  async function endCallWithReason(reason: "DECLINED" | "RESIDENT_HANGUP") {
    stopChime();
    cleanupMedia();
    try {
      await fetch(`/api/doorbell/calls/${callId}/end`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
    } catch {}
    onClose();
  }

  async function handleDecline() {
    await endCallWithReason("DECLINED");
  }

  async function handleHangup() {
    await endCallWithReason("RESIDENT_HANGUP");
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 shadow-2xl overflow-hidden p-6 text-slate-100 flex flex-col items-center">
        {stage === "RINGING" && (
          <div className="w-full flex flex-col items-center text-center space-y-6">
            <div className="relative">
              <div className="w-20 h-20 rounded-full bg-indigo-600/20 border-2 border-indigo-500 flex items-center justify-center animate-bounce shadow-xl shadow-indigo-600/30">
                <Bell className="w-10 h-10 text-indigo-400" />
              </div>
              <div className="absolute inset-0 rounded-full bg-indigo-500/20 animate-ping pointer-events-none" />
            </div>

            <div>
              <span className="px-3 py-1 rounded-full bg-indigo-950 text-indigo-400 text-xs font-bold uppercase tracking-wider">
                Visitante na Entrada
              </span>
              <h2 className="text-xl font-bold text-white mt-2">{doorbellName}</h2>
              <p className="text-xs text-slate-400 mt-0.5">{entrance}</p>
            </div>

            <div className="w-full grid grid-cols-2 gap-3 pt-2">
              <button
                onClick={handleDecline}
                className="py-3.5 px-4 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-sm transition-all flex items-center justify-center gap-2 border border-slate-700"
              >
                <PhoneOff className="w-4 h-4 text-red-400" />
                <span>Recusar</span>
              </button>

              <button
                onClick={handleAnswerCall}
                className="py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2"
              >
                <Phone className="w-4 h-4 animate-pulse" />
                <span>Atender</span>
              </button>
            </div>
          </div>
        )}

        {stage === "ANSWERING" && (
          <div className="flex flex-col items-center gap-3 py-10">
            <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            <p className="text-sm text-slate-300 font-semibold">Conectando ao visitante...</p>
          </div>
        )}

        {stage === "CONFLICT" && (
          <div className="w-full text-center py-6 space-y-3">
            <CheckCircle2 className="w-12 h-12 text-indigo-400 mx-auto" />
            <h3 className="font-bold text-white text-base">Chamada Atendida</h3>
            <p className="text-xs text-slate-400">{conflictMessage}</p>
          </div>
        )}

        {stage === "IN_CALL" && (
          <div className="w-full space-y-4">
            <div className="relative w-full aspect-[4/3] rounded-2xl overflow-hidden bg-black border border-slate-800">
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="w-full h-full object-cover"
              />

              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md text-white text-xs font-mono flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>{formatTime(callDuration)}</span>
              </div>

              {/* Preview PiP do Morador */}
              <div className="absolute top-3 right-3 w-20 h-24 rounded-xl overflow-hidden border border-white/20 bg-slate-900">
                <video
                  ref={localVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
              </div>
            </div>

            {/* Controles de Chamada e Portão */}
            <div className="space-y-3">
              <div className="flex items-center justify-center gap-3">
                <button
                  onClick={toggleMute}
                  className={`p-3 rounded-full transition-all ${
                    micMuted ? "bg-red-500 text-white" : "bg-slate-800 text-white hover:bg-slate-700"
                  }`}
                >
                  {micMuted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>

                <button
                  onClick={handleHangup}
                  className="p-3.5 rounded-full bg-red-600 hover:bg-red-500 text-white shadow-lg shadow-red-600/30 transition-all"
                >
                  <PhoneOff className="w-5 h-5" />
                </button>
              </div>

              {/* Botão de Portão Desabilitado (Fase 1 - Regra 9) */}
              <div className="pt-1">
                <button
                  disabled
                  title="Abertura de portão eletrônico estará disponível na Fase 2"
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-800/60 border border-slate-700/60 text-slate-500 text-xs font-semibold flex items-center justify-center gap-2 cursor-not-allowed"
                >
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  <span>Abrir Portão (Disponível na Fase 2)</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
