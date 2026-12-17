import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { isInQuietHours } from "@/lib/doorbell/quiet-hours";
import { getIceServersAsync } from "@/lib/doorbell/webrtc";
import {
  DoorbellInfraUnavailableError,
  publishSignal,
} from "@/lib/doorbell/signaling";
import { notifyDoorbellResidents } from "@/lib/doorbell/push";
import { getClientIp, checkRateLimit, hashIpForRateLimit } from "@/lib/rate-limit";
import { evaluateDoorbellPublicAvailability } from "@/lib/doorbell/commercial";
import {
  hashDoorbellSessionToken,
  VISITOR_CALL_COOKIE_NAME,
} from "@/lib/doorbell/session-token";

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
    if (rateCheck.unavailable) {
      return NextResponse.json(
        { error: "Serviço temporariamente indisponível. Tente novamente em instantes." },
        { status: 503 }
      );
    }
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: "Muitas chamadas iniciadas recentemente. Por favor, aguarde alguns instantes antes de tentar novamente." },
        { status: 429 }
      );
    }

    // 2. Busca campainha com contexto comercial (QR Code e assinatura do proprietário)
    const doorbell = await prisma.doorbell.findUnique({
      where: { slug },
      include: {
        qrCode: {
          select: {
            id: true,
            status: true,
            deletedAt: true,
          },
        },
        user: {
          select: {
            id: true,
            role: true,
            freeDynamicQrId: true,
            plan: { select: { name: true } },
            subscription: {
              select: {
                status: true,
                currentPeriodEnd: true,
                cancelAtPeriodEnd: true,
                plan: { select: { name: true } },
              },
            },
          },
        },
        residents: {
          where: { isNotifyEnabled: true },
          include: { devices: true },
        },
      },
    });

    if (!doorbell) {
      return NextResponse.json({ error: "Campainha não encontrada." }, { status: 404 });
    }

    // 3. Regra comercial / disponibilidade (QR pausado, plano expirado ou vaga dinâmica FREE)
    const availability = await evaluateDoorbellPublicAvailability(doorbell);
    if (!availability.allowed) {
      return NextResponse.json(
        { error: availability.reason || "Campainha indisponível." },
        { status: availability.status }
      );
    }

    if (isInQuietHours(doorbell.quietHoursStart, doorbell.quietHoursEnd)) {
      return NextResponse.json(
        { error: "Campainha no horário de silêncio. Por favor, tente em outro horário." },
        { status: 403 }
      );
    }

    // 4. Criação atômica com advisory lock + expiração de RINGING órfã + índice parcial único
    // (executada ANTES de gerar credenciais TURN para não consumir cota em 409/rejeições)
    const callId = crypto.randomUUID();
    const rawSessionToken = crypto.randomBytes(32).toString("hex");
    const sessionTokenHash = hashDoorbellSessionToken(rawSessionToken);
    const userAgent = req.headers.get("user-agent") || "Desconhecido";

    const call = await prisma.$transaction(async (tx) => {
      try {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${doorbell.id}))`;
      } catch {}

      // Libera eventuais chamadas RINGING expiradas (> 60s) para não travar o índice parcial único
      if (typeof tx.doorbellCall.updateMany === "function") {
        await tx.doorbellCall.updateMany({
          where: {
            doorbellId: doorbell.id,
            status: "RINGING",
            startedAt: { lt: new Date(Date.now() - 60000) },
          },
          data: {
            status: "MISSED",
            endedAt: new Date(),
            endReason: "TIMEOUT",
          },
        });
      }

      const activeCall = await tx.doorbellCall.findFirst({
        where: {
          doorbellId: doorbell.id,
          status: "RINGING",
          startedAt: { gte: new Date(Date.now() - 60000) },
        },
      });

      if (activeCall) {
        const err: any = new Error(
          "Já existe uma chamada em andamento para esta campainha. Por favor, aguarde um instante."
        );
        err.status = 409;
        throw err;
      }

      return tx.doorbellCall.create({
        data: {
          id: callId,
          doorbellId: doorbell.id,
          sessionToken: sessionTokenHash,
          status: "RINGING",
          visitorIpHash: ipHash,
          visitorUserAgent: userAgent.slice(0, 200),
        },
      });
    });

    // 5. Emissão de credenciais ICE/TURN apenas após criação bem-sucedida da chamada
    const iceConfig = await getIceServersAsync(call.id);
    if (iceConfig.unavailable) {
      await prisma.doorbellCall
        .updateMany({
          where: { id: call.id, status: "RINGING" },
          data: { status: "MISSED", endedAt: new Date(), endReason: "NETWORK_ERROR" },
        })
        .catch(() => {});
      return NextResponse.json(
        { error: "Serviço de mídia WebRTC/TURN indisponível em produção." },
        { status: 503 }
      );
    }

    // 6. Emissão do sinal inicial no Redis (fail-closed em produção se Redis ausente/offline)
    try {
      await publishSignal(call.id, "call:ringing", "visitor", {
        doorbellName: doorbell.name,
        entrance: doorbell.entrance,
      });
    } catch (sigErr) {
      if (sigErr instanceof DoorbellInfraUnavailableError) {
        // Reverte chamada criada se sinalização crítica falhou fechado
        await prisma.doorbellCall
          .updateMany({
            where: { id: call.id, status: "RINGING" },
            data: { status: "MISSED", endedAt: new Date(), endReason: "NETWORK_ERROR" },
          })
          .catch(() => {});
        return NextResponse.json({ error: sigErr.message }, { status: 503 });
      }
      throw sigErr;
    }

    // 7. Disparo de Web Push em paralelo (garantido antes do término serverless)
    await notifyDoorbellResidents(doorbell.id, {
      title: "🔔 Campainha Tocando!",
      body: `Visitante chamando na entrada: ${doorbell.entrance || "Principal"}.`,
      url: `/doorbell?callId=${call.id}`,
      callId: call.id,
    }).catch((err) => console.warn("Falha no disparo de push:", err));

    // 8. Resposta JSON com token em memória do cliente + cookie HttpOnly para SSE sem vazar ?token= na URL
    const response = NextResponse.json({
      callId: call.id,
      sessionToken: rawSessionToken,
      iceServers: iceConfig,
    });
    response.headers.set("x-turn-provider", iceConfig.provider || "stun");
    response.headers.set("x-turn-degraded", iceConfig.degraded ? "true" : "false");
    response.cookies.set(VISITOR_CALL_COOKIE_NAME, `${call.id}:${rawSessionToken}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/doorbell/calls",
      maxAge: 3600,
    });
    return response;
  } catch (error: any) {
    if (error?.status === 409 || error?.code === "P2002") {
      return NextResponse.json(
        { error: "Já existe uma chamada em andamento para esta campainha. Por favor, aguarde um instante." },
        { status: 409 }
      );
    }
    if (error instanceof DoorbellInfraUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Erro ao iniciar chamada da campainha:", error);
    return NextResponse.json({ error: "Erro interno ao iniciar chamada." }, { status: 500 });
  }
}
