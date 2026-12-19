import { Check, MapPin } from "@phosphor-icons/react";

import { formatDuration, formatPrice } from "../lib/format";
import { isRental } from "../lib/rental";
import type { PublicResource, PublicService } from "../lib/types";
import { RentalPrices } from "./RentalPrices";
import { Picture } from "./Picture";

export interface BookableOption {
  resource: PublicResource;
  service: PublicService;
}

export const optionId = (option: BookableOption) => `${option.resource.id}:${option.service.id}`;

export function bookableOptions(resources: PublicResource[]): BookableOption[] {
  return resources.flatMap((resource) => resource.services.map((service) => ({ resource, service })));
}

/**
 * What an option is called. By time the space is what is booked ("Cancha 1"), unless it is booked in more than
 * one way; otherwise the space goes with the service when there are several spaces.
 */
export function optionTitle(option: BookableOption, options: BookableOption[]): string {
  const { resource, service } = option;
  const alone = options.filter((other) => other.resource.id === resource.id).length === 1;
  if (isRental(service) && alone) return resource.name;
  const severalSpaces = new Set(options.map((other) => other.resource.id)).size > 1;
  return severalSpaces ? `${resource.name} · ${service.name}` : service.name;
}

/** The space, when the title does not say it already: nobody should book without knowing where (D143). */
export const placeOf = (option: BookableOption, options: BookableOption[]): string | null =>
  optionTitle(option, options).startsWith(option.resource.name) ? null : option.resource.name;

/** "En Cancha 1", under what is booked. */
export function Place({ name, className = "" }: { name: string | null; className?: string }) {
  if (!name) return null;
  return (
    <span className={`flex items-center gap-1 text-sm ${className}`}>
      <MapPin aria-hidden="true" size={14} className="shrink-0" />
      En {name}
    </span>
  );
}

interface Props {
  options: BookableOption[];
  selected: string;
  onSelect: (id: string) => void;
}

/** Organized service rows with their photo when there is one, title, duration/price metadata and selection indicator. */
export function ServicePicker({ options, selected, onSelect }: Props) {
  return (
    <div role="radiogroup" aria-label="Qué quieres reservar" className="grid gap-3">
      {options.map((option) => {
        const id = optionId(option);
        const active = id === selected;
        const price = formatPrice(option.service.reference_price);
        const title = optionTitle(option, options);

        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onSelect(id)}
            className={
              "press flex min-h-[76px] items-center gap-3.5 rounded-box border border-edge p-3 text-left " +
              (active ? "bg-accent text-on-accent shadow-card" : "bg-surface text-text shadow-card-sm")
            }
          >
            {option.service.image_url && (
              <Picture src={option.service.image_url} className="size-16 shrink-0 rounded-xl border border-edge object-cover" />
            )}

            <span className="min-w-0 flex-1">
              <span className="block break-words font-display text-lg font-bold leading-tight">{title}</span>
              <Place name={placeOf(option, options)} className={`mt-0.5 ${active ? "" : "text-muted"}`} />
              {isRental(option.service) ? (
                <RentalPrices service={option.service} className={`mt-0.5 ${active ? "" : "text-muted"}`} />
              ) : (
                <span className={`mt-0.5 block text-sm ${active ? "" : "text-muted"}`}>
                  {formatDuration(option.service.duration_minutes)}
                  {price ? ` · ${price}` : ""}
                </span>
              )}
              {option.service.description && (
                <span className={`mt-0.5 line-clamp-2 text-sm ${active ? "" : "text-muted"}`}>
                  {option.service.description}
                </span>
              )}
            </span>

            <span className="flex shrink-0 items-center gap-1.5 font-display text-sm font-bold">
              {active ? (
                <span className="inline-flex items-center gap-1">
                  <Check aria-hidden="true" size={16} />
                  Elegido
                </span>
              ) : (
                <span className="rounded-xl border border-edge bg-paper px-3 py-1.5 text-text">Elegir</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
