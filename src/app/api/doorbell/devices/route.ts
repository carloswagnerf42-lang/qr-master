import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { validatePushSubscriptionInput } from "@/lib/doorbell/push-validation";
import { getVapidDiagnostics } from "@/lib/doorbell/vapid";

export const dynamic = "force-dynamic";

/**
 * POST /api/doorbell/devices
 * Registra a subscrição Web Push do dispositivo do morador
 * 
 * PRESERVAÇÃO DE COTAS (Ajuste 4):
 * Cadastro de dispositivos é ilimitado e NÃO consome cotas de criação de QR Code.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    if (process.env.NODE_ENV === "production" && !getVapidDiagnostics().configured) {
      return NextResponse.json(
        { error: "Serviço Web Push indisponível: chaves VAPID ausentes em produção." },
        { status: 503 }
      );
    }

    const body = await req.json();
    const { endpoint, p256dh, auth, deviceType } = body;

    const validation = validatePushSubscriptionInput({ endpoint, p256dh, auth });
    if (!validation.valid) {
      return NextResponse.json(
        { error: validation.error || "Subscrição Web Push inválida." },
        { status: 400 }
      );
    }

    // Localiza o morador correspondente à sessão
    const resident = await prisma.doorbellResident.findFirst({
      where: {
        OR: [
          { userId: session.id },
          { email: session.email.toLowerCase() },
        ],
      },
      include: { doorbell: true },
    });

    if (!resident) {
      return NextResponse.json(
        { error: "Você ainda não está cadastrado como morador de uma campainha." },
        { status: 404 }
      );
    }

    const userAgent = req.headers.get("user-agent") || undefined;

    // Upsert do dispositivo pelo endpoint único do navegador
    const device = await prisma.doorbellDevice.upsert({
      where: { endpoint },
      update: {
        residentId: resident.id,
        p256dh,
        auth,
        userAgent,
        deviceType: deviceType || "Mobile",
        lastSeenAt: new Date(),
      },
      create: {
        residentId: resident.id,
        endpoint,
        p256dh,
        auth,
        userAgent,
        deviceType: deviceType || "Mobile",
      },
    });

    return NextResponse.json({ success: true, device });
  } catch (error) {
    console.error("Erro ao registrar dispositivo:", error);
    return NextResponse.json({ error: "Erro interno ao registrar dispositivo." }, { status: 500 });
  }
}

/**
 * DELETE /api/doorbell/devices
 * Remove um dispositivo registrado
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const deviceId = searchParams.get("id");

    if (!deviceId) {
      return NextResponse.json({ error: "ID do dispositivo é obrigatório." }, { status: 400 });
    }

    // Valida que o dispositivo pertence a um morador do usuário logado
    const device = await prisma.doorbellDevice.findUnique({
      where: { id: deviceId },
      include: {
        resident: {
          include: { doorbell: true },
        },
      },
    });

    if (!device) {
      return NextResponse.json({ error: "Dispositivo não encontrado." }, { status: 404 });
    }

    const isOwner = device.resident.doorbell.userId === session.id;
    const isResidentSelf = device.resident.userId === session.id;

    if (!isOwner && !isResidentSelf) {
      return NextResponse.json({ error: "Não autorizado." }, { status: 403 });
    }

    await prisma.doorbellDevice.delete({
      where: { id: device.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erro ao remover dispositivo:", error);
    return NextResponse.json({ error: "Erro ao remover dispositivo." }, { status: 500 });
  }
}
