import type { BusinessKind } from "./platformTypes";

/** What to call a saved business, of which only the type is known (favorites). Elsewhere, the category. */
export const KIND_LABEL: Record<BusinessKind, string> = {
  court: "Deportes",
  psychologist: "Psicología",
  generic: "Negocio",
};

export const KINDS = Object.keys(KIND_LABEL) as BusinessKind[];
