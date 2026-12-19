import { formatPrice } from "../lib/format";
import { rateWhen } from "../lib/rental";
import type { RentalRate } from "../lib/types";

/** "S/ 60 la hora", and under it each rate that changes it by day or hour (RN-107). */
export function RentalPrices({ service, className = "" }: {
  service: { reference_price: string | null; rates?: RentalRate[] };
  className?: string;
}) {
  const base = formatPrice(service.reference_price);
  const rates = service.rates ?? [];
  if (!base && rates.length === 0) return null;
  return (
    <span className={`grid text-sm ${className}`}>
      {base && <span>{base} la hora</span>}
      {rates.map((rate) => (
        <span key={`${rate.weekdays.join()}-${rate.starts_at}`} className="first-letter:uppercase">
          {rateWhen(rate)}: {formatPrice(rate.price_per_hour)} la hora
        </span>
      ))}
    </span>
  );
}
