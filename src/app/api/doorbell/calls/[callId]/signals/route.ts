import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getSignalsAfter } from "@/lib/doorbell/signaling";

export const dynamic = "force-dynamic";

/**
 * Fallback resiliente para busca de sinais via requisição HTTP GET simples.
 * Usado quando WebSockets ou SSE são bloqueados por redes restritas.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ callId: string }> }
) {
  try {
    const { callId } = await params;
    const { searchParams } = new URL(req.url);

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

    const token =
      req.headers.get("x-session-token") || searchParams.get("token");

    let isAuthorized = false;

    if (token && token === call.sessionToken) {
      isAuthorized = true;
    } else {
      const session = await getSession(req);
      if (session) {
        const isOwner = call.doorbell.userId === session.id;
        const isResident = call.doorbell.residents.some(
          (r) => r.userId === session.id || r.email.toLowerCase() === session.email.toLowerCase()
        );
        if (isOwner || isResident) {
          isAuthorized = true;
        }
      }
    }

    if (!isAuthorized) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
    }

    const afterId = parseInt(searchParams.get("after") || "0", 10) || 0;
    const signals = await getSignalsAfter(callId, afterId);

    return NextResponse.json({
      signals,
      callStatus: call.status,
    });
  } catch (error) {
    console.error("Erro ao buscar sinais da chamada:", error);
    return NextResponse.json({ error: "Erro interno ao buscar sinais." }, { status: 500 });
  }
}
