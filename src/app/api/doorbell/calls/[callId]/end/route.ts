import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { publishSignal } from "@/lib/doorbell/signaling";
import { DoorbellCallEndReason } from "@/lib/doorbell/types";
import { resolveCallEndTransition } from "@/lib/doorbell/call-lifecycle";
import {
  extractVisitorSessionToken,
  verifyDoorbellSessionToken,
} from "@/lib/doorbell/session-token";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ callId: string }> }
) {
  try {
    const { callId } = await params;
    const body = await req.json().catch(() => ({}));
    const reason: DoorbellCallEndReason = body.reason || "VISITOR_HANGUP";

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

    // Autorização (token hash sem query string, ou sessão autenticada do morador)
    const token = extractVisitorSessionToken(req, callId, {
      bodyToken: body.sessionToken,
    });

    let isAuthorized = false;
    let sender: "visitor" | "resident" = "visitor";

    if (token && verifyDoorbellSessionToken(token, call.sessionToken)) {
      isAuthorized = true;
      sender = "visitor";
    } else {
      const session = await getSession(req);
      if (session) {
        const isOwner = call.doorbell.userId === session.id;
        const isResident = call.doorbell.residents.some(
          (r) => r.userId === session.id || r.email.toLowerCase() === session.email.toLowerCase()
        );
        if (isOwner || isResident) {
          isAuthorized = true;
          sender = "resident";
        }
      }
    }

    if (!isAuthorized) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
    }

    const now = new Date();
    const { finalStatus, finalReason } = resolveCallEndTransition({
      currentStatus: call.status,
      hasAnsweredAt: Boolean(call.answeredAt),
      requestedReason: reason,
      sender,
    });

    const durationSeconds = call.answeredAt
      ? Math.max(0, Math.round((now.getTime() - new Date(call.answeredAt).getTime()) / 1000))
      : 0;

    // Atualização atômica condicionada aos estados ativos (impede sobrescrever chamada já finalizada)
    const updated = await prisma.doorbellCall.updateMany({
      where: {
        id: callId,
        status: { in: ["RINGING", "ANSWERED"] },
      },
      data: {
        status: finalStatus,
        endedAt: now,
        durationSeconds,
        endReason: finalReason,
      },
    });

    if (updated.count === 0) {
      return NextResponse.json(
        {
          error: "CALL_ALREADY_ENDED",
          message: "Chamada já estava finalizada.",
          callId,
          status: call.status,
          endReason: call.endReason,
          durationSeconds: call.durationSeconds,
        },
        { status: 409 }
      );
    }

    // Emite sinal de encerramento para a outra ponta (não impede conclusão se sinalização offline)
    await publishSignal(callId, "call:ended", sender, {
      callId,
      reason: finalReason,
      durationSeconds,
      status: finalStatus,
    }).catch(() => {});

    return NextResponse.json({
      success: true,
      callId,
      status: finalStatus,
      endReason: finalReason,
      durationSeconds,
    });
  } catch (error) {
    console.error("Erro ao encerrar chamada da campainha:", error);
    return NextResponse.json({ error: "Erro interno ao encerrar chamada." }, { status: 500 });
  }
}
