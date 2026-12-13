import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { publishSignal } from "@/lib/doorbell/signaling";

export const dynamic = "force-dynamic";

/**
 * Endpoint de Atendimento com Controle Atômico de Concorrência (Fase 1 - Ajuste 5)
 * 
 * Garante em nível de banco de dados (PostgreSQL atomic conditional update) que apenas
 * um morador conseguirá atender a chamada. Os demais receberão 409 Conflict com o nome
 * de quem atendeu.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ callId: string }> }
) {
  try {
    const { callId } = await params;
    const session = await getSession(req);

    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    // 1. Busca a chamada e valida vínculo com a campainha e moradores autorizados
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

    // 2. Validação rigorosa de autorização:
    // O usuário precisa ser o proprietário da campainha ou um morador registrado nela.
    const isOwner = call.doorbell.userId === session.id;
    let resident = call.doorbell.residents.find(
      (r) =>
        r.userId === session.id ||
        r.email.toLowerCase() === session.email.toLowerCase()
    );

    if (!isOwner && !resident) {
      return NextResponse.json(
        { error: "Você não possui autorização para atender chamadas desta campainha." },
        { status: 403 }
      );
    }

    // Se for o dono e ainda não tiver registro de morador, localiza ou associa
    const residentName = resident?.name || session.name || "Morador Principal";
    const residentId = resident?.id || null;

    // 3. Atualização Atômica Condicional (Single SQL Statement)
    // Só atualiza se o status for exatamente 'RINGING' e o doorbellId bater.
    const updateResult = await prisma.doorbellCall.updateMany({
      where: {
        id: callId,
        doorbellId: call.doorbellId,
        status: "RINGING",
      },
      data: {
        status: "ANSWERED",
        answeredById: residentId,
        answeredAt: new Date(),
      },
    });

    // 4. Se count === 0, outro morador atendeu primeiro ou a chamada foi encerrada
    if (updateResult.count === 0) {
      const current = await prisma.doorbellCall.findUnique({
        where: { id: callId },
        include: { answeredBy: { select: { name: true } } },
      });

      if (current?.status === "ANSWERED") {
        return NextResponse.json(
          {
            error: "CALL_ALREADY_ANSWERED",
            message: `A chamada já foi atendida por ${current.answeredBy?.name || "outro morador"}.`,
            answeredBy: current.answeredBy?.name || "Outro morador",
          },
          { status: 409 }
        );
      }

      return NextResponse.json(
        {
          error: "CALL_NOT_AVAILABLE",
          message: "Esta chamada não está mais disponível para atendimento.",
          status: current?.status || "ENDED",
        },
        { status: 410 }
      );
    }

    // 5. Atendimento garantido com sucesso! Emite evento para os outros dispositivos fecharem o modal.
    await publishSignal(
      callId,
      "call:answered",
      "resident",
      {
        callId,
        answeredBy: residentName,
      },
      residentName
    );

    return NextResponse.json({
      success: true,
      callId,
      status: "ANSWERED",
      answeredBy: residentName,
    });
  } catch (error) {
    console.error("Erro atômico ao atender chamada:", error);
    return NextResponse.json({ error: "Erro interno ao atender chamada." }, { status: 500 });
  }
}
