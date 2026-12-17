import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getIceServersAsync } from "@/lib/doorbell/webrtc";
import { getClientIp, checkRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ callId: string }> }
) {
  try {
    const { callId } = await params;
    const { searchParams } = new URL(req.url);

    // 1. Rate-limiting estrito por IP contra abuso de emissão de credenciais (ação dedicada)
    const clientIp = getClientIp(req);
    const rateCheck = await checkRateLimit(clientIp, "ice-config");
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Muitas requisições de configuração ICE. Por favor, aguarde alguns instantes." },
        { status: 429 }
      );
    }

    // 2. Busca chamada e valida existência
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

    // 3. Validação do ciclo de vida: bloqueia emissão de credenciais para chamadas finalizadas
    if (call.status === "ENDED" || call.status === "DECLINED" || call.status === "MISSED") {
      return NextResponse.json(
        { error: "Chamada já encerrada. Não é possível obter credenciais ICE." },
        { status: 410 }
      );
    }

    // 4. Validação estrita de autorização:
    // - Visitante: sessionToken emitido na criação da chamada
    // - Morador: sessão autenticada com vínculo de morador ou proprietário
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

    // 5. Emissão de credenciais ICE para a chamada com cabeçalhos transparentes de degradação
    const iceConfig = await getIceServersAsync(call.id);
    const response = NextResponse.json(iceConfig);
    response.headers.set("x-turn-provider", iceConfig.provider || "stun");
    response.headers.set("x-turn-degraded", iceConfig.degraded ? "true" : "false");
    return response;
  } catch (error) {
    console.error("Erro ao obter configuração ICE:", error);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
