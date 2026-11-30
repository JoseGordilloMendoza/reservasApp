// What kind of place a business is, as customers look for it (D129). The same fixed list as the server.

import {
  Barbell,
  Brain,
  FlowerLotus,
  GraduationCap,
  HandPalm,
  MicrophoneStage,
  PawPrint,
  Scissors,
  SoccerBall,
  Sparkle,
  Stethoscope,
  Storefront,
  Tooth,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";

import type { Accent } from "./types";

export const CATEGORIES = [
  "canchas",
  "psicologia",
  "salud",
  "odontologia",
  "barberia",
  "belleza",
  "unas",
  "spa",
  "gimnasio",
  "veterinaria",
  "tutorias",
  "salas",
  "otros",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LOOK: Record<Category, { label: string; icon: Icon; accent: Accent }> = {
  canchas: { label: "Canchas deportivas", icon: SoccerBall, accent: "mint" },
  psicologia: { label: "Psicología", icon: Brain, accent: "sky" },
  salud: { label: "Salud y consultorios", icon: Stethoscope, accent: "sky" },
  odontologia: { label: "Odontología", icon: Tooth, accent: "sky" },
  barberia: { label: "Barbería", icon: Scissors, accent: "tangerine" },
  belleza: { label: "Salón de belleza", icon: Sparkle, accent: "rose" },
  unas: { label: "Uñas y pestañas", icon: HandPalm, accent: "rose" },
  spa: { label: "Spa y masajes", icon: FlowerLotus, accent: "mint" },
  gimnasio: { label: "Gimnasio y clases", icon: Barbell, accent: "tangerine" },
  veterinaria: { label: "Veterinaria", icon: PawPrint, accent: "sunflower" },
  tutorias: { label: "Clases y tutorías", icon: GraduationCap, accent: "sunflower" },
  salas: { label: "Salas y estudios", icon: MicrophoneStage, accent: "brand" },
  otros: { label: "Otros", icon: Storefront, accent: "sunflower" },
};

/** What the business type suggests, for answers that predate categories. */
const FROM_TYPE: Record<string, Category> = { court: "canchas", psychologist: "psicologia", generic: "otros" };

/** The category of a business, never empty. */
export function categoryOf(business: { category?: string; business_type: string }): Category {
  if (business.category && business.category in CATEGORY_LOOK) return business.category as Category;
  return FROM_TYPE[business.business_type] ?? "otros";
}

/** The label to show beside a business; "Otros" says nothing, so it is left out. */
export function categoryLabel(business: { category?: string; business_type: string }): string | null {
  const category = categoryOf(business);
  return category === "otros" ? null : CATEGORY_LOOK[category].label;
}
