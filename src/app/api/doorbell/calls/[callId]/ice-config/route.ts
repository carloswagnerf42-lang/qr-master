import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getIceServersAsync } from "@/lib/doorbell/webrtc";
import { getClientIp, checkRateLimit } from "@/lib/rate-limit";
import { isCallSignalingActive } from "@/lib/doorbell/signaling";
import {
  extractVisitorSessionToken,
  verifyDoorbellSessionToken,
} from "@/lib/doorbell/session-token";

export const dynamic = "force-dynamic";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ callId: string }> }
) {
  try {
    const { callId } = await params;

    // 1. Rate-limiting estrito por IP contra abuso de emissão de credenciais (ação dedicada)
    const clientIp = getClientIp(req);
    const rateCheck = await checkRateLimit(clientIp, "ice-config");
    if (rateCheck.unavailable) {
      return NextResponse.json(
        { error: "Serviço temporariamente indisponível." },
        { status: 503 }
      );
    }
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

    // 3. Validação do ciclo de vida e expiração
    const lifecycle = isCallSignalingActive(call);
    if (!lifecycle.active) {
      return NextResponse.json(
        { error: `${lifecycle.reason || "Chamada já encerrada."} Não é possível obter credenciais ICE.` },
        { status: 410 }
      );
    }

    // 4. Validação estrita de autorização (token hash sem query string, ou sessão autenticada)
    const token = extractVisitorSessionToken(req, callId);
    let isAuthorized = false;

    if (token && verifyDoorbellSessionToken(token, call.sessionToken)) {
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

    // 5. Emissão de credenciais ICE (falha fechado se TURN ausente em produção)
    const iceConfig = await getIceServersAsync(call.id);
    if (iceConfig.unavailable) {
      return NextResponse.json(
        { error: "Serviço TURN indisponível em produção." },
        { status: 503 }
      );
    }

    const response = NextResponse.json(iceConfig);
    response.headers.set("x-turn-provider", iceConfig.provider || "stun");
    response.headers.set("x-turn-degraded", iceConfig.degraded ? "true" : "false");
    return response;
  } catch (error) {
    console.error("Erro ao obter configuração ICE:", error);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
