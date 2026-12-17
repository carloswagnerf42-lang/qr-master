import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { prisma } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getUserPlanAndUsage, checkQrCreationAllowance } from "@/lib/permissions";
import { generateUniqueShortCode } from "@/lib/short-code";
import { getAppUrl } from "@/lib/app-url";

export const dynamic = "force-dynamic";

/**
 * GET /api/doorbell
 * Retorna os dados da campainha do usuário autenticado com moradores, QR vinculado
 * e histórico das últimas 20 chamadas.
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
        qrCode: {
          select: {
            id: true,
            shortCode: true,
            destination: true,
            scanCount: true,
            styleConfig: true,
          },
        },
        calls: {
          take: 20,
          orderBy: { createdAt: "desc" },
          include: {
            answeredBy: { select: { name: true, email: true } },
          },
        },
      },
    });

    return NextResponse.json({ doorbell });
  } catch (error) {
    console.error("Erro ao carregar dados da campainha:", error);
    return NextResponse.json({ error: "Erro interno do servidor." }, { status: 500 });
  }
}

/**
 * POST /api/doorbell
 * Cria uma nova Campainha Inteligente.
 * 
 * PRESERVAÇÃO DE COTAS (Ajuste 4):
 * Consome EXATAMENTE 1 cota de criação de QR Code através do ledger
 * imutável QRCodeCreationUsage.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = await req.json();
    const name = (body.name || "Minha Residência").trim();
    const entrance = (body.entrance || "Entrada Principal").trim();
    const welcomeMessage = body.welcomeMessage ? body.welcomeMessage.trim() : "Toque a campainha para ser atendido por vídeo.";
    const quietHoursStart = body.quietHoursStart || null;
    const quietHoursEnd = body.quietHoursEnd || null;

    // 1. Validação central de limites e plano do usuário (Consome 1 cota de criação)
    const userContext = await getUserPlanAndUsage(session.id);
    if (!userContext) {
      return NextResponse.json({ error: "Usuário não encontrado." }, { status: 404 });
    }

    const canCreate = checkQrCreationAllowance(userContext, true);
    if (!canCreate.allowed) {
      return NextResponse.json(
        {
          error: canCreate.reason,
          code: canCreate.code,
          requiredPlan: canCreate.requiredPlan,
          limit: canCreate.limit,
          current: canCreate.current,
        },
        { status: 403 }
      );
    }

    // 2. Slug seguro e único para a campainha
    const randomSuffix = crypto.randomBytes(4).toString("hex");
    const baseSlug = name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]/g, "-")
      .replace(/-+/g, "-")
      .slice(0, 30);
    const slug = `${baseSlug || "campainha"}-${randomSuffix}`;

    const appUrl = getAppUrl();
    const destinationUrl = `${appUrl}/doorbell/${slug}`;

    // 3. Criação transacional atômica com advisory lock e ledger de cota
    const result = await prisma.$transaction(async (tx) => {
      // Lock transacional contra race conditions simultâneas de criação
      try {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${session.id}))`;
      } catch {}

      // Re-avaliação estrita da regra comercial (FREE = 1 dinâmico ativo; PRO/BUSINESS = ledger mensal)
      const isFreePlan = userContext.plan?.name === "FREE";
      if (userContext.role !== "ADMIN") {
        if (isFreePlan) {
          const maxDyn = userContext.maxDynamicQRs ?? userContext.plan?.maxDynamicQRs ?? 1;
          const activeDynamicCount = await tx.qRCode.count({
            where: {
              userId: session.id,
              deletedAt: null,
              isDynamic: true,
            },
          });
          if (activeDynamicCount >= maxDyn) {
            const limitErr: any = new Error(
              `O plano FREE inclui ${maxDyn} QR Code dinâmico ativo. Exclua o atual para liberar a vaga ou faça upgrade para o plano PRO.`
            );
            limitErr.code = "LIMIT_REACHED";
            limitErr.status = 403;
            throw limitErr;
          }
        } else {
          const currentMonthStart = userContext.currentMonthStart || new Date();
          const currentCount = await tx.qRCodeCreationUsage.count({
            where: {
              userId: session.id,
              createdAt: { gte: currentMonthStart },
            },
          });

          const effectiveLimit = userContext.currentMonthLimit ?? userContext.plan?.maxQRCodes ?? 15;
          if (currentCount >= effectiveLimit) {
            const resetDateStr = userContext.currentMonthEnd
              ? new Date(userContext.currentMonthEnd).toLocaleDateString("pt-BR")
              : "o próximo ciclo";

            const reason = `Você atingiu o limite de ${effectiveLimit} criações do plano ${userContext.plan?.name || "PRO"} neste ciclo. Sua cota renova em ${resetDateStr}.`;
            const limitErr: any = new Error(reason);
            limitErr.code = "LIMIT_REACHED";
            limitErr.status = 403;
            throw limitErr;
          }
        }
      }

      // Gera shortCode único para o QR Code dinâmico
      const shortCode = await generateUniqueShortCode(tx as any);

      // Estilo padrão profissional de alta visibilidade
      const defaultStyleConfig = JSON.stringify({
        dotsColor: "#0284c7",
        dotsType: "rounded",
        cornerSquareColor: "#0369a1",
        cornerDotColor: "#38bdf8",
        bgColor: "#ffffff",
        frame: "scan-me",
        frameText: "TOCAR CAMPAINHA",
        frameColor: "#0369a1",
        errorCorrectionLevel: "H",
      });

      // Cria o registro QRCode vinculado
      const qrCode = await tx.qRCode.create({
        data: {
          userId: session.id,
          name: `Campainha: ${name}`,
          description: `QR Code da Campainha Inteligente (${entrance})`,
          type: "doorbell",
          isDynamic: true,
          shortCode,
          destination: destinationUrl,
          content: JSON.stringify({ slug, entrance, name }),
          status: "ACTIVE",
          styleConfig: defaultStyleConfig,
        },
      });

      // Vincula a vaga dinâmica gratuita no FREE se ainda não definida
      if (isFreePlan && userContext.role !== "ADMIN") {
        await tx.user.updateMany({
          where: {
            id: session.id,
            freeDynamicQrId: null,
          },
          data: {
            freeDynamicQrId: qrCode.id,
          },
        });
      }

      // Registra no ledger de cotas (1 criação consumida)
      await tx.qRCodeCreationUsage.create({
        data: {
          userId: session.id,
          qrCodeId: qrCode.id,
        },
      });

      // Cria a Campainha Inteligente vinculada
      const doorbell = await tx.doorbell.create({
        data: {
          userId: session.id,
          name,
          slug,
          entrance,
          welcomeMessage,
          quietHoursStart,
          quietHoursEnd,
          qrCodeId: qrCode.id,
          residents: {
            create: {
              userId: session.id,
              name: session.name || "Proprietário",
              email: session.email,
              role: "OWNER",
              isNotifyEnabled: true,
            },
          },
        },
        include: {
          residents: true,
          qrCode: true,
        },
      });

      return doorbell;
    });

    return NextResponse.json({ success: true, doorbell: result }, { status: 201 });
  } catch (error: any) {
    if (error.code === "LIMIT_REACHED") {
      return NextResponse.json({ error: error.message, code: error.code }, { status: 403 });
    }
    console.error("Erro ao criar campainha inteligente:", error);
    return NextResponse.json({ error: "Erro interno ao criar campainha." }, { status: 500 });
  }
}

/**
 * PATCH /api/doorbell
 * Atualiza configurações da Campainha existente (Nome, entrada, horários, mensagem).
 * 
 * PRESERVAÇÃO DE COTAS (Ajuste 4):
 * Atualizações NÃO consomem nenhuma cota adicional de criação.
 */
export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = await req.json();
    const { id, name, entrance, welcomeMessage, isActive, quietHoursStart, quietHoursEnd } = body;

    const doorbell = await prisma.doorbell.findFirst({
      where: { id, userId: session.id },
    });

    if (!doorbell) {
      return NextResponse.json({ error: "Campainha não encontrada." }, { status: 404 });
    }

    const updated = await prisma.doorbell.update({
      where: { id: doorbell.id },
      data: {
        ...(name !== undefined ? { name: name.trim() } : {}),
        ...(entrance !== undefined ? { entrance: entrance.trim() } : {}),
        ...(welcomeMessage !== undefined ? { welcomeMessage: welcomeMessage.trim() } : {}),
        ...(isActive !== undefined ? { isActive: Boolean(isActive) } : {}),
        ...(quietHoursStart !== undefined ? { quietHoursStart } : {}),
        ...(quietHoursEnd !== undefined ? { quietHoursEnd } : {}),
      },
    });

    return NextResponse.json({ success: true, doorbell: updated });
  } catch (error) {
    console.error("Erro ao atualizar campainha:", error);
    return NextResponse.json({ error: "Erro ao atualizar campainha." }, { status: 500 });
  }
}
