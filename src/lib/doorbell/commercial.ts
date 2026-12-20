import { isSubscriptionActive } from "@/lib/permissions";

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
    freeDynamicQrId?: string | null;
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
 * 3. Plano/assinatura do proprietário: recurso exclusivo dos planos pagos ativos PRO ou BUSINESS
 *    (ou ADMIN). Contas FREE, com assinatura vencida ou em downgrade têm as chamadas bloqueadas
 *    sem apagar dados e são reativadas automaticamente ao contratar/renovar PRO ou BUSINESS.
 */
export async function evaluateDoorbellPublicAvailability(
  doorbell: DoorbellCommercialRecord,
  _resolveFreeSlot?: (userId: string, preferredId: string | null) => Promise<string | null>
): Promise<DoorbellAvailabilityResult> {
  if (!doorbell.isActive) {
    return {
      allowed: false,
      status: 403,
      reason: "Esta campainha está temporariamente desativada pelo morador.",
    };
  }

  if (!doorbell.qrCode || doorbell.qrCode.deletedAt) {
    return {
      allowed: false,
      status: 404,
      reason: "Campainha não encontrada ou desativada.",
    };
  }

  if (doorbell.qrCode.status !== "ACTIVE") {
    return {
      allowed: false,
      status: 403,
      reason: "Esta campainha está temporariamente pausada no momento.",
    };
  }

  const owner = doorbell.user;
  if (!owner) {
    return {
      allowed: false,
      status: 403,
      reason: "Esta campainha está temporariamente indisponível no momento.",
    };
  }

  if (owner.role !== "ADMIN") {
    const activeSubscription = isSubscriptionActive(owner.subscription);
    const subPlanName = activeSubscription ? owner.subscription?.plan?.name : null;
    const effectivePlanName = activeSubscription
      ? subPlanName || owner.plan?.name || "FREE"
      : "FREE";
    const hasPaidDoorbellAccess =
      effectivePlanName === "PRO" || effectivePlanName === "BUSINESS";

    if (!hasPaidDoorbellAccess) {
      return {
        allowed: false,
        status: 403,
        reason: "Esta campainha está temporariamente indisponível no momento.",
      };
    }
  }

  return { allowed: true, status: 200 };
}
