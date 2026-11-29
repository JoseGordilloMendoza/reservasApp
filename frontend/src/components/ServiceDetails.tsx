import { Check } from "@phosphor-icons/react";

import type { PublicService } from "../lib/types";

/** Whether the business said anything about the service beyond its name, time and price. */
export const hasDetails = (service: PublicService) => Boolean(service.description) || (service.includes?.length ?? 0) > 0;

/** A few words about the service and what it includes (D128). Nothing when the business said nothing. */
export function ServiceDetails({ service, className = "" }: { service: PublicService; className?: string }) {
  if (!hasDetails(service)) return null;
  const includes = service.includes ?? [];

  return (
    <div className={`grid gap-2 text-sm ${className}`}>
      {service.description && <p>{service.description}</p>}
      {includes.length > 0 && (
        <div>
          <p className="font-display font-bold">Incluye</p>
          <ul className="mt-1 grid gap-1">
            {includes.map((item) => (
              <li key={item} className="flex items-start gap-1.5">
                <Check aria-hidden="true" weight="bold" className="mt-0.5 shrink-0" />
                {item}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
