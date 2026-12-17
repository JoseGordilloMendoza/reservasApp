import { Check, ImageSquare } from "@phosphor-icons/react";

import { formatDuration, formatPrice } from "../lib/format";
import type { PublicResource, PublicService } from "../lib/types";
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
 * Clean display title for an option:
 * - In blocks/rental mode (or when a resource has only one generic service like "Alquiler"),
 *   lead with the space name ("Cancha 1", "Cancha 2") without repeating "Alquiler 1 hora".
 */
export function optionTitle(
  option: BookableOption,
  allOptions: BookableOption[],
  isBlocksMode: boolean,
): string {
  const severalResources = new Set(allOptions.map((o) => o.resource.id)).size > 1;
  const servicesInResource = allOptions.filter((o) => o.resource.id === option.resource.id).length;
  const isRental = isBlocksMode || option.service.kind === "rental";

  if (isRental && servicesInResource === 1) {
    return severalResources ? option.resource.name : option.resource.name || option.service.name;
  }
  if (severalResources) {
    return `${option.resource.name} · ${option.service.name}`;
  }
  return option.service.name;
}

interface Props {
  options: BookableOption[];
  selected: string;
  onSelect: (id: string) => void;
  isBlocksMode?: boolean;
}

/** Organized service rows with rounded thumbnail, title, duration/price metadata and selection indicator. */
export function ServicePicker({ options, selected, onSelect, isBlocksMode = false }: Props) {
  return (
    <div role="radiogroup" aria-label="Qué quieres reservar" className="grid gap-3">
      {options.map((option) => {
        const id = optionId(option);
        const active = id === selected;
        const isRental = isBlocksMode || option.service.kind === "rental";
        const price = formatPrice(option.service.reference_price);
        const title = optionTitle(option, options, isBlocksMode);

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
            <div
              className={
                "grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border " +
                (active ? "border-on-accent/25 bg-surface/15" : "border-edge bg-tint")
              }
            >
              <Picture
                src={option.service.image_url}
                className="size-full object-cover"
                fallback={<ImageSquare aria-hidden="true" size={24} className={active ? "text-on-accent/70" : "text-muted"} />}
              />
            </div>

            <span className="min-w-0 flex-1">
              <span className="block truncate font-display text-lg font-bold leading-tight">{title}</span>
              {!isRental && (
                <span className={`mt-0.5 block text-sm ${active ? "text-on-accent/90" : "text-muted"}`}>
                  {formatDuration(option.service.duration_minutes)}
                  {price ? ` · ${price}` : ""}
                </span>
              )}
              {isRental && price && (
                <span className={`mt-0.5 block text-sm ${active ? "text-on-accent/90" : "text-muted"}`}>
                  {price} / h
                </span>
              )}
              {option.service.description && (
                <span className={`mt-0.5 line-clamp-1 block text-xs ${active ? "text-on-accent/85" : "text-muted"}`}>
                  {option.service.description}
                </span>
              )}
            </span>

            <span className="flex shrink-0 items-center gap-1.5 font-display text-sm font-bold">
              {active ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface/20 px-2.5 py-1">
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
