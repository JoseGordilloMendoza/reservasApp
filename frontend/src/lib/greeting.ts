/** Hora local (0-23) en la zona horaria indicada, o la del dispositivo si no se pasa. */
function localHour(now: Date, timeZone?: string): number {
  if (!timeZone) return now.getHours();
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now);
    return Number(formatted);
  } catch {
    return now.getHours();
  }
}

/** "¡Buenos días!", "¡Buenas tardes!" o "¡Buenas noches!", con nombre opcional. */
export function greetingForHour(hour: number, name?: string): string {
  const base =
    hour >= 5 && hour < 12
      ? "Buenos días"
      : hour >= 12 && hour < 19
        ? "Buenas tardes"
        : "Buenas noches";
  const cleanName = name?.trim();
  return cleanName ? `¡${base}, ${cleanName}!` : `¡${base}!`;
}

/** Saludo actual según el reloj local o la zona horaria indicada. */
export function greetingNow(name?: string, now: Date = new Date(), timeZone?: string): string {
  return greetingForHour(localHour(now, timeZone), name);
}
