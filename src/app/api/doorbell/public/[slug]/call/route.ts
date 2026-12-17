import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { isInQuietHours } from "@/lib/doorbell/quiet-hours";
import { getIceServersAsync } from "@/lib/doorbell/webrtc";
import { publishSignal } from "@/lib/doorbell/signaling";
import { notifyDoorbellResidents } from "@/lib/doorbell/push";
import { getClientIp, checkRateLimit, hashIpForRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const clientIp = getClientIp(req);
    const ipHash = hashIpForRateLimit(clientIp);

    // 1. Rate-limiting anti-trote por IP com ação dedicada para chamadas
    const rateCheck = await checkRateLimit(clientIp, "doorbell-call");

    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Muitas chamadas iniciadas recentemente. Por favor, aguarde alguns instantes antes de tentar novamente." },
        { status: 429 }
      );
    }

    // 2. Busca campainha
    const doorbell = await prisma.doorbell.findUnique({
      where: { slug },
      include: {
        residents: {
          where: { isNotifyEnabled: true },
          include: { devices: true },
        },
      },
    });

    if (!doorbell) {
      return NextResponse.json({ error: "Campainha não encontrada." }, { status: 404 });
    }

    if (!doorbell.isActive) {
      return NextResponse.json(
        { error: "Esta campainha está temporariamente desativada pelo morador." },
        { status: 403 }
      );
    }

    if (isInQuietHours(doorbell.quietHoursStart, doorbell.quietHoursEnd)) {
      return NextResponse.json(
        { error: "Campainha no horário de silêncio. Por favor, tente em outro horário." },
        { status: 403 }
      );
    }

    // 3. Previne chamadas simultâneas duplicadas para a mesma campainha (se já estiver tocando)
    const activeCall = await prisma.doorbellCall.findFirst({
      where: {
        doorbellId: doorbell.id,
        status: "RINGING",
        startedAt: { gte: new Date(Date.now() - 60000) }, // últimos 60 segundos
      },
    });

    if (activeCall) {
      return NextResponse.json(
        { error: "Já existe uma chamada em andamento para esta campainha. Por favor, aguarde um instante." },
        { status: 409 }
      );
    }

    // 4. Criação da chamada com identificador UUID v4 e sessionToken criptográfico
    const sessionToken = crypto.randomBytes(32).toString("hex");
    const userAgent = req.headers.get("user-agent") || "Desconhecido";

    const call = await prisma.doorbellCall.create({
      data: {
        doorbellId: doorbell.id,
        sessionToken,
        status: "RINGING",
        visitorIpHash: ipHash,
        visitorUserAgent: userAgent.slice(0, 200),
      },
    });

    // 5. Emissão do sinal inicial no Redis
    await publishSignal(call.id, "call:ringing", "visitor", {
      doorbellName: doorbell.name,
      entrance: doorbell.entrance,
    });

    // 6. Disparo de Web Push em paralelo com obtenção ICE (garante entrega antes de encerrar a função serverless)
    const [pushOutcome, iceResult] = await Promise.allSettled([
      notifyDoorbellResidents(doorbell.id, {
        title: "🔔 Campainha Tocando!",
        body: `Visitante chamando na entrada: ${doorbell.entrance || "Principal"}.`,
        url: `/doorbell?callId=${call.id}`,
        callId: call.id,
      }),
      getIceServersAsync(call.id),
    ]);

    if (pushOutcome.status === "rejected") {
      console.warn("Falha no disparo de Web Push:", pushOutcome.reason);
    }

    // 7. Retorno seguro para o visitante com telemetria transparente
    const iceConfig =
      iceResult.status === "fulfilled" ? iceResult.value : await getIceServersAsync(call.id);
    const response = NextResponse.json({
      callId: call.id,
      sessionToken,
      iceServers: iceConfig,
    });
    response.headers.set("x-turn-provider", iceConfig.provider || "stun");
    response.headers.set("x-turn-degraded", iceConfig.degraded ? "true" : "false");
    return response;
  } catch (error) {
    console.error("Erro ao iniciar chamada da campainha:", error);
    return NextResponse.json({ error: "Erro interno ao iniciar chamada." }, { status: 500 });
  }
}
