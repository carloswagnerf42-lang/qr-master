/**
 * Validação de Horário de Silêncio para Campainhas Inteligentes
 */

export function isInQuietHours(
  startStr?: string | null,
  endStr?: string | null,
  now: Date = new Date()
): boolean {
  if (!startStr || !endStr) return false;

  // Validação do formato HH:mm
  const timeRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;
  if (!timeRegex.test(startStr) || !timeRegex.test(endStr)) return false;

  const [startH, startM] = startStr.split(":").map(Number);
  const [endH, endM] = endStr.split(":").map(Number);

  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  if (startMinutes === endMinutes) {
    // Horários iguais: sem intervalo
    return false;
  }

  if (startMinutes < endMinutes) {
    // Intervalo dentro do mesmo dia (ex: 13:00 às 15:00)
    return currentMinutes >= startMinutes && currentMinutes < endMinutes;
  } else {
    // Intervalo atravessa a meia-noite (ex: 22:00 às 07:00)
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }
}
