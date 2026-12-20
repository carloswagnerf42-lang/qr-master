import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * POST /api/qr/free-dynamic
 * Permite que um usuário no plano FREE (ou após downgrade) escolha qual QR Code dinâmico
 * permanecerá ativo como o 1 dinâmico gratuito da conta.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const qrCodeId = typeof body?.qrCodeId === "string" ? body.qrCodeId.trim() : "";

    if (!qrCodeId) {
      return NextResponse.json(
        { error: "Informe o identificador do QR Code dinâmico." },
        { status: 400 }
      );
    }

    const targetQr = await prisma.qRCode.findFirst({
      where: {
        id: qrCodeId,
        userId: session.id,
        isDynamic: true,
        deletedAt: null,
      },
      select: { id: true, name: true, status: true, type: true },
    });

    if (!targetQr) {
      return NextResponse.json(
        { error: "QR Code dinâmico não encontrado ou não pertence à sua conta." },
        { status: 404 }
      );
    }

    if (targetQr.type === "doorbell") {
      return NextResponse.json(
        {
          error: "A Campainha Inteligente é exclusiva dos planos PRO e BUSINESS e não pode ocupar a vaga dinâmica do plano FREE.",
          code: "UPGRADE_REQUIRED",
          requiredPlan: "PRO",
        },
        { status: 403 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: session.id },
        data: { freeDynamicQrId: targetQr.id },
      });

      if (targetQr.status !== "ACTIVE") {
        await tx.qRCode.update({
          where: { id: targetQr.id },
          data: { status: "ACTIVE" },
        });
      }

      await tx.activityLog.create({
        data: {
          userId: session.id,
          action: "SET_FREE_DYNAMIC_QR",
          entityId: targetQr.id,
          description: `QR dinâmico "${targetQr.name}" definido como ativo no plano FREE.`,
        },
      });
    });

    return NextResponse.json({
      success: true,
      freeDynamicQrId: targetQr.id,
      message: `QR Code "${targetQr.name}" agora é o seu QR dinâmico gratuito ativo.`,
    });
  } catch (error) {
    console.error("Erro ao selecionar QR dinâmico gratuito:", error);
    return NextResponse.json(
      { error: "Erro interno ao atualizar escolha do QR dinâmico gratuito." },
      { status: 500 }
    );
  }
}
