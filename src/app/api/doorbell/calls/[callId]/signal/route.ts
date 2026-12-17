import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import {
  DoorbellInfraUnavailableError,
  isCallSignalingActive,
  MAX_SIGNAL_PAYLOAD_BYTES,
  publishSignal,
  SignalPayloadTooLargeError,
  SignalQuotaExceededError,
} from "@/lib/doorbell/signaling";
import { SignalType } from "@/lib/doorbell/types";
import { checkRateLimit, getClientIp, hashIpForRateLimit } from "@/lib/rate-limit";
import {
  extractVisitorSessionToken,
  verifyDoorbellSessionToken,
} from "@/lib/doorbell/session-token";

export const dynamic = "force-dynamic";

const ALLOWED_SIGNAL_TYPES: SignalType[] = [
  "offer",
  "answer",
  "ice-candidate",
  "call:ringing",
  "call:answered",
  "call:ended",
  "call:declined",
  "ping",
];

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ callId: string }> }
) {
  try {
    const { callId } = await params;
    const clientIp = getClientIp(req);

    // 1. Rate-limit dedicado por IP pseudonimizado (HMAC) + callId para impedir flood sem expor IP bruto
    const ipHash = hashIpForRateLimit(clientIp);
    const rateCheck = await checkRateLimit(`${ipHash}:${callId}`, "doorbell-signal");
    if (rateCheck.unavailable) {
      return NextResponse.json(
        { error: "Sinalização indisponível em produção (Redis offline)." },
        { status: 503 }
      );
    }
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Muitos sinais WebRTC enviados em curto intervalo." },
        { status: 429 }
      );
    }

    // 2. Proteção antecipada de tamanho bruto do corpo HTTP
    const contentLength = Number(req.headers.get("content-length") || "0");
    if (contentLength > MAX_SIGNAL_PAYLOAD_BYTES * 2) {
      return NextResponse.json(
        { error: "Tamanho máximo da mensagem de sinalização excedido." },
        { status: 413 }
      );
    }

    const rawText = await req.text();
    if (Buffer.byteLength(rawText, "utf8") > MAX_SIGNAL_PAYLOAD_BYTES * 2) {
      return NextResponse.json(
        { error: "Tamanho máximo da mensagem de sinalização excedido." },
        { status: 413 }
      );
    }

    let body: any;
    try {
      body = JSON.parse(rawText);
    } catch {
      return NextResponse.json({ error: "JSON inválido." }, { status: 400 });
    }

    const { type, payload } = body || {};

    if (!type || !ALLOWED_SIGNAL_TYPES.includes(type)) {
      return NextResponse.json({ error: "Tipo de sinal inválido." }, { status: 400 });
    }

    const call = await prisma.doorbellCall.findUnique({
      where: { id: callId },
      include: {
        doorbell: {
          include: {
            residents: true,
          },
        },
      },
    });

    if (!call) {
      return NextResponse.json({ error: "Chamada não encontrada." }, { status: 404 });
    }

    // 3. Rejeita sinalização em chamada encerrada ou expirada
    const lifecycle = isCallSignalingActive(call);
    if (!lifecycle.active) {
      return NextResponse.json(
        { error: lifecycle.reason || "Chamada já encerrada." },
        { status: 410 }
      );
    }

    // 4. Autorização (visitante via token hash sem query string, ou morador autenticado)
    let sender: "visitor" | "resident" | null = null;
    let senderName = "Participante";

    const visitorToken = extractVisitorSessionToken(req, callId, {
      bodyToken: body.sessionToken,
    });

    if (visitorToken && verifyDoorbellSessionToken(visitorToken, call.sessionToken)) {
      sender = "visitor";
      senderName = "Visitante";
    }

    if (!sender) {
      const session = await getSession(req);
      if (session) {
        const isOwner = call.doorbell.userId === session.id;
        const resident = call.doorbell.residents.find(
          (r) => r.userId === session.id || r.email.toLowerCase() === session.email.toLowerCase()
        );

        if (isOwner || resident) {
          sender = "resident";
          senderName = resident?.name || session.name || "Morador";
        }
      }
    }

    if (!sender) {
      return NextResponse.json(
        { error: "Não autorizado a enviar sinais para esta chamada." },
        { status: 403 }
      );
    }

    // 5. Publica o sinal com limite de bytes e teto Redis
    const message = await publishSignal(callId, type, sender, payload, senderName);

    return NextResponse.json({
      success: true,
      messageId: message.id,
      timestamp: message.timestamp,
    });
  } catch (error) {
    if (error instanceof SignalPayloadTooLargeError) {
      return NextResponse.json({ error: error.message }, { status: 413 });
    }
    if (error instanceof SignalQuotaExceededError) {
      return NextResponse.json({ error: error.message }, { status: 429 });
    }
    if (error instanceof DoorbellInfraUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Erro ao enviar sinal WebRTC:", error);
    return NextResponse.json({ error: "Erro interno ao processar sinal." }, { status: 500 });
  }
}
