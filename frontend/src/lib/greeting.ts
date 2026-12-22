/**
 * The greeting at the top of the home screens (D146): by the hour of whoever reads it, on their own phone or
 * computer. Morning until noon, afternoon until seven, night after that and until five.
 */
export function greeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return "Buenos días";
  if (hour >= 12 && hour < 19) return "Buenas tardes";
  return "Buenas noches";
}

/** "Buenas tardes, Rosa", or the greeting alone when there is no name. */
export function greet(name?: string | null, now?: Date): string {
  const words = greeting(now);
  return name ? `${words}, ${name}` : words;
}

/** What tests look for, whatever the hour they run at. */
export const GREETING = /^(Buenos días|Buenas tardes|Buenas noches)/;
