import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import {
  DoorbellInfraUnavailableError,
  getSignalsAfter,
  isCallSignalingActive,
  isSignalingStoreConfigured,
} from "@/lib/doorbell/signaling";
import {
  extractVisitorSessionToken,
  verifyDoorbellSessionToken,
} from "@/lib/doorbell/session-token";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SSE_MAX_LIFETIME_MS = 55_000;
const SSE_MIN_POLL_MS = 500;
const SSE_MAX_POLL_MS = 2000;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ callId: string }> }
) {
  try {
    const { callId } = await params;
    const { searchParams } = new URL(req.url);

    if (process.env.NODE_ENV === "production" && !isSignalingStoreConfigured()) {
      return NextResponse.json(
        { error: "Sinalização SSE indisponível: Upstash Redis ausente em produção." },
        { status: 503 }
      );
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

    const lifecycle = isCallSignalingActive(call);
    if (!lifecycle.active) {
      return NextResponse.json(
        { error: lifecycle.reason || "Chamada já encerrada." },
        { status: 410 }
      );
    }

    // Validação de autorização (cookie HttpOnly/header sem expor token na URL)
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

    const lastEventHeader = req.headers.get("last-event-id");
    const lastIdQuery = searchParams.get("lastId");
    let currentLastId = parseInt(lastEventHeader || lastIdQuery || "0", 10);
    if (isNaN(currentLastId) || currentLastId < 0) currentLastId = 0;

    const encoder = new TextEncoder();
    let isAborted = false;

    req.signal.addEventListener("abort", () => {
      isAborted = true;
    });

    const stream = new ReadableStream({
      async start(controller) {
        controller.enqueue(
          encoder.encode(`event: ready\ndata: ${JSON.stringify({ status: "connected", callId })}\n\n`)
        );

        let active = true;
        let idlePollDelayMs = SSE_MIN_POLL_MS;
        let idleElapsedMs = 0;
        let pollTimer: NodeJS.Timeout | null = null;

        const closeStream = () => {
          active = false;
          if (pollTimer) {
            clearTimeout(pollTimer);
            pollTimer = null;
          }
          try {
            controller.close();
          } catch {}
        };

        const lifetimeTimer = setTimeout(closeStream, SSE_MAX_LIFETIME_MS);

        const pollOnce = async () => {
          if (isAborted || !active) {
            clearTimeout(lifetimeTimer);
            closeStream();
            return;
          }

          try {
            const newSignals = await getSignalsAfter(callId, currentLastId);

            if (newSignals.length > 0) {
              idlePollDelayMs = SSE_MIN_POLL_MS;
              idleElapsedMs = 0;
              let callTerminated = false;

              for (const sig of newSignals) {
                if (sig.id > currentLastId) {
                  currentLastId = sig.id;
                }
                const sseData = `id: ${sig.id}\nevent: signal\ndata: ${JSON.stringify(sig)}\n\n`;
                controller.enqueue(encoder.encode(sseData));

                if (sig.type === "call:ended" || sig.type === "call:declined") {
                  callTerminated = true;
                }
              }

              if (callTerminated) {
                clearTimeout(lifetimeTimer);
                closeStream();
                return;
              }
            } else {
              idleElapsedMs += idlePollDelayMs;
              if (idleElapsedMs >= 15_000) {
                idleElapsedMs = 0;
                controller.enqueue(encoder.encode(`: keep-alive\n\n`));
              }
              idlePollDelayMs = Math.min(SSE_MAX_POLL_MS, idlePollDelayMs + 500);
            }
          } catch (err) {
            if (err instanceof DoorbellInfraUnavailableError) {
              controller.enqueue(
                encoder.encode(`event: error\ndata: ${JSON.stringify({ error: err.message })}\n\n`)
              );
              clearTimeout(lifetimeTimer);
              closeStream();
              return;
            }
            console.error("Erro no loop de streaming SSE da campainha:", err);
          }

          if (!isAborted && active) {
            pollTimer = setTimeout(pollOnce, idlePollDelayMs);
          }
        };

        pollTimer = setTimeout(pollOnce, SSE_MIN_POLL_MS);
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    if (error instanceof DoorbellInfraUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    console.error("Erro ao inicializar SSE da campainha:", error);
    return NextResponse.json({ error: "Erro interno no SSE." }, { status: 500 });
  }
}
