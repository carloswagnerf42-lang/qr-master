const TARGET_REMINDER_DAYS = [7, 3, 1, 0] as const;

function getSaoPauloDateParts(date: Date): number {
  const formatted = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
  const [y, m, d] = formatted.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/**
 * Resolve o estágio de lembrete (7, 3, 1 ou 0 dias antes do vencimento em America/Sao_Paulo).
 */
export function resolveExpirationReminderStage(now: Date, periodEnd: Date): number | null {
  const todayUtc = getSaoPauloDateParts(now);
  const endUtc = getSaoPauloDateParts(periodEnd);
  const diffDays = Math.round((endUtc - todayUtc) / (24 * 60 * 60 * 1000));

  for (const stage of TARGET_REMINDER_DAYS) {
    if (diffDays === stage) {
      return stage;
    }
  }
  return null;
}
