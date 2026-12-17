import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { isInQuietHours } from "@/lib/doorbell/quiet-hours";
import { evaluateDoorbellPublicAvailability } from "@/lib/doorbell/commercial";

export const dynamic = "force-dynamic";

/**
 * Endpoint PÚBLICO para o visitante que escaneou o QR Code da Campainha.
 *
 * DIRETRIZ ESTRITA DE PRIVACIDADE E SEGURANÇA:
 * Jamais expor nomes de moradores, e-mails, telefones, IDs de usuário ou planos.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;

    if (!slug || typeof slug !== "string" || slug.length > 80) {
      return NextResponse.json({ error: "Identificador inválido." }, { status: 400 });
    }

    const doorbell = await prisma.doorbell.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        entrance: true,
        welcomeMessage: true,
        isActive: true,
        quietHoursStart: true,
        quietHoursEnd: true,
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
      },
    });

    if (!doorbell) {
      return NextResponse.json(
        { error: "Campainha não encontrada ou desativada." },
        { status: 404 }
      );
    }

    const commercialCheck = await evaluateDoorbellPublicAvailability(doorbell);
    if (!commercialCheck.allowed && commercialCheck.status === 404) {
      return NextResponse.json(
        { error: "Campainha não encontrada ou desativada." },
        { status: 404 }
      );
    }

    const inQuietHours = isInQuietHours(
      doorbell.quietHoursStart,
      doorbell.quietHoursEnd
    );

    return NextResponse.json({
      doorbell: {
        id: doorbell.id,
        slug: doorbell.slug,
        name: doorbell.name,
        entrance: doorbell.entrance,
        welcomeMessage: doorbell.welcomeMessage,
        isActive: commercialCheck.allowed && doorbell.isActive,
        inQuietHours,
        quietHoursStart: doorbell.quietHoursStart,
        quietHoursEnd: doorbell.quietHoursEnd,
      },
    });
  } catch (error) {
    console.error("Erro ao consultar campainha pública:", error);
    return NextResponse.json({ error: "Erro interno do servidor." }, { status: 500 });
  }
}
