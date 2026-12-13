import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * GET /api/doorbell/residents
 * Lista os moradores da campainha do usuário
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const doorbell = await prisma.doorbell.findFirst({
      where: { userId: session.id },
      include: {
        residents: {
          include: { devices: true },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    if (!doorbell) {
      return NextResponse.json({ error: "Campainha não encontrada." }, { status: 404 });
    }

    return NextResponse.json({ residents: doorbell.residents });
  } catch (error) {
    console.error("Erro ao listar moradores:", error);
    return NextResponse.json({ error: "Erro interno ao listar moradores." }, { status: 500 });
  }
}

/**
 * POST /api/doorbell/residents
 * Cadastra um novo morador na campainha.
 * 
 * PRESERVAÇÃO DE COTAS (Ajuste 4):
 * O cadastro de moradores é ilimitado e NÃO consome cotas de criação de QR Code.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const doorbell = await prisma.doorbell.findFirst({
      where: { userId: session.id },
    });

    if (!doorbell) {
      return NextResponse.json({ error: "Campainha não encontrada." }, { status: 404 });
    }

    const body = await req.json();
    const name = (body.name || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const phone = body.phone ? body.phone.trim() : null;
    const role = body.role === "OWNER" ? "OWNER" : "RESIDENT";

    if (!name || name.length < 2) {
      return NextResponse.json({ error: "Nome do morador é obrigatório." }, { status: 400 });
    }

    if (!email || !email.includes("@")) {
      return NextResponse.json({ error: "E-mail válido é obrigatório." }, { status: 400 });
    }

    // Verifica se já existe morador com esse e-mail na mesma campainha
    const existing = await prisma.doorbellResident.findFirst({
      where: {
        doorbellId: doorbell.id,
        email,
      },
    });

    if (existing) {
      return NextResponse.json(
        { error: "Já existe um morador cadastrado com este e-mail nesta campainha." },
        { status: 409 }
      );
    }

    // Se houver um usuário no sistema com este e-mail, vincula o userId
    const matchedUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });

    const resident = await prisma.doorbellResident.create({
      data: {
        doorbellId: doorbell.id,
        userId: matchedUser?.id || null,
        name,
        email,
        phone,
        role,
        isNotifyEnabled: true,
      },
      include: {
        devices: true,
      },
    });

    return NextResponse.json({ success: true, resident }, { status: 201 });
  } catch (error) {
    console.error("Erro ao cadastrar morador:", error);
    return NextResponse.json({ error: "Erro interno ao cadastrar morador." }, { status: 500 });
  }
}

/**
 * DELETE /api/doorbell/residents
 * Remove um morador da campainha.
 */
export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const residentId = searchParams.get("id");

    if (!residentId) {
      return NextResponse.json({ error: "ID do morador é obrigatório." }, { status: 400 });
    }

    const doorbell = await prisma.doorbell.findFirst({
      where: { userId: session.id },
    });

    if (!doorbell) {
      return NextResponse.json({ error: "Campainha não encontrada." }, { status: 404 });
    }

    const resident = await prisma.doorbellResident.findFirst({
      where: { id: residentId, doorbellId: doorbell.id },
    });

    if (!resident) {
      return NextResponse.json({ error: "Morador não encontrado." }, { status: 404 });
    }

    // Impede excluir o único OWNER se for o próprio criador
    if (resident.role === "OWNER" && resident.userId === session.id) {
      const ownerCount = await prisma.doorbellResident.count({
        where: { doorbellId: doorbell.id, role: "OWNER" },
      });
      if (ownerCount <= 1) {
        return NextResponse.json(
          { error: "Você não pode remover o proprietário principal da campainha." },
          { status: 400 }
        );
      }
    }

    await prisma.doorbellResident.delete({
      where: { id: resident.id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erro ao remover morador:", error);
    return NextResponse.json({ error: "Erro ao remover morador." }, { status: 500 });
  }
}
