import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { publishSignal } from "@/lib/doorbell/signaling";
import { SignalType } from "@/lib/doorbell/types";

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
    const body = await req.json();
    const { type, payload } = body;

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

    // Identificação de papel e autorização
    let sender: "visitor" | "resident" | null = null;
    let senderName = "Participante";

    // 1. Verifica token de visitante
    const visitorToken =
      req.headers.get("x-session-token") || body.sessionToken;

    if (visitorToken && visitorToken === call.sessionToken) {
      sender = "visitor";
      senderName = "Visitante";
    }

    // 2. Se não for visitante, verifica sessão de morador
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

    // Publica o sinal para o destinatário
    const message = await publishSignal(callId, type, sender, payload, senderName);

    return NextResponse.json({
      success: true,
      messageId: message.id,
      timestamp: message.timestamp,
    });
  } catch (error) {
    console.error("Erro ao enviar sinal WebRTC:", error);
    return NextResponse.json({ error: "Erro interno ao processar sinal." }, { status: 500 });
  }
}
