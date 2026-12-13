import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getSignalsAfter } from "@/lib/doorbell/signaling";

export const dynamic = "force-dynamic";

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

    // Validação de autorização (Visitante ou Morador)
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

    // Suporte a reconexão via cabeçalho Last-Event-ID ou query param ?lastId=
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
        // Envia mensagem de boas-vindas / handshake
        controller.enqueue(
          encoder.encode(`event: ready\ndata: ${JSON.stringify({ status: "connected", callId })}\n\n`)
        );

        let active = true;
        let emptyIterations = 0;

        const interval = setInterval(async () => {
          if (isAborted || !active) {
            clearInterval(interval);
            try {
              controller.close();
            } catch {}
            return;
          }

          try {
            const newSignals = await getSignalsAfter(callId, currentLastId);

            if (newSignals.length > 0) {
              emptyIterations = 0;
              for (const sig of newSignals) {
                if (sig.id > currentLastId) {
                  currentLastId = sig.id;
                }
                const sseData = `id: ${sig.id}\nevent: signal\ndata: ${JSON.stringify(sig)}\n\n`;
                controller.enqueue(encoder.encode(sseData));
              }
            } else {
              emptyIterations++;
              // Keep-alive a cada 15 segundos (30 iterações de 500ms)
              if (emptyIterations % 30 === 0) {
                controller.enqueue(encoder.encode(`: keep-alive\n\n`));
              }
            }
          } catch (err) {
            console.error("Erro no loop de streaming SSE da campainha:", err);
          }
        }, 500);

        // Encerra stream após 5 minutos para conformidade com arquiteturas serverless
        setTimeout(() => {
          active = false;
          clearInterval(interval);
          try {
            controller.close();
          } catch {}
        }, 300000);
      },
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        "Connection": "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error) {
    console.error("Erro ao inicializar SSE da campainha:", error);
    return NextResponse.json({ error: "Erro interno no SSE." }, { status: 500 });
  }
}
