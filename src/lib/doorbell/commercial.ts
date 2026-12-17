import { isSubscriptionActive, resolveActiveFreeDynamicQrId } from "@/lib/permissions";

export interface DoorbellCommercialRecord {
  id: string;
  isActive: boolean;
  qrCode?: {
    id: string;
    status: string;
    deletedAt: Date | null;
  } | null;
  user?: {
    id: string;
    role: string;
    freeDynamicQrId: string | null;
    plan?: { name: string } | null;
    subscription?: {
      status: string;
      currentPeriodEnd: Date;
      cancelAtPeriodEnd?: boolean;
      plan?: { name: string } | null;
    } | null;
  } | null;
}

export interface DoorbellAvailabilityResult {
  allowed: boolean;
  status: number;
  reason?: string;
}

/**
 * Avalia se uma Campainha Inteligente pode receber chamadas públicas respeitando:
 * 1. Flag isActive da campainha.
 * 2. QR Code vinculado existente, não excluído e com status ACTIVE (não pausado).
 * 3. Plano/assinatura do proprietário (FREE mantém 1 QR dinâmico ativo via freeDynamicQrId;
 *    planos vencidos/downgrade pausam dinâmicos excedentes de forma neutra sem vazar PII).
 */
export async function evaluateDoorbellPublicAvailability(
  doorbell: DoorbellCommercialRecord,
  resolveFreeSlot: (userId: string, preferredId: string | null) => Promise<string | null> = resolveActiveFreeDynamicQrId
): Promise<DoorbellAvailabilityResult> {
  if (!doorbell.isActive) {
    return {
      allowed: false,
      status: 403,
      reason: "Esta campainha está temporariamente desativada pelo morador.",
    };
  }

  if (doorbell.qrCode) {
    if (doorbell.qrCode.deletedAt) {
      return {
        allowed: false,
        status: 404,
        reason: "Campainha não encontrada.",
      };
    }

    if (doorbell.qrCode.status !== "ACTIVE") {
      return {
        allowed: false,
        status: 403,
        reason: "Esta campainha está temporariamente pausada no momento.",
      };
    }
  }

  const owner = doorbell.user;
  if (owner && owner.role !== "ADMIN" && doorbell.qrCode) {
    const activeSubscription = isSubscriptionActive(owner.subscription);
    const subPlanName = activeSubscription ? owner.subscription?.plan?.name : null;
    const hasPaidDynamicAccess =
      activeSubscription &&
      (subPlanName === "PRO" ||
        subPlanName === "BUSINESS" ||
        (!subPlanName && owner.plan?.name !== "FREE"));

    if (!hasPaidDynamicAccess) {
      const allowedFreeDynamicId = await resolveFreeSlot(owner.id, owner.freeDynamicQrId);
      if (doorbell.qrCode.id !== allowedFreeDynamicId) {
        return {
          allowed: false,
          status: 403,
          reason: "Esta campainha está temporariamente indisponível no plano atual do responsável.",
        };
      }
    }
  }

  return { allowed: true, status: 200 };
}
