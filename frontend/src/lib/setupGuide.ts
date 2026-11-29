// How an owner sets up what can be booked (D128): spaces, the hours of each one, and the services offered in
// each one. The examples speak the owner's language, by kind of business.

import type { BusinessKind } from "./platformTypes";
import type { PanelResource, PanelService } from "./panelTypes";

export interface KindExamples {
  /** What a space is, for this kind of business. */
  space: string;
  spaces: string[];
  services: { name: string; minutes: number; price?: number; description?: string; includes?: string[] }[];
}

export const EXAMPLES: Record<BusinessKind, KindExamples> = {
  court: {
    space: "cada cancha",
    spaces: ["Cancha 1", "Cancha 2"],
    services: [
      { name: "Alquiler 1 hora", minutes: 60, price: 60, includes: ["Pelota", "Chalecos", "Luces de noche"] },
      { name: "Alquiler 90 minutos", minutes: 90, price: 85 },
    ],
  },
  psychologist: {
    space: "tu consultorio, o cada profesional si son varios",
    spaces: ["Consultorio", "Lic. Lucía Quispe"],
    services: [
      { name: "Sesión individual", minutes: 50, price: 120, description: "Un espacio para hablar de lo que te preocupa." },
      { name: "Terapia de pareja", minutes: 60, price: 150 },
    ],
  },
  generic: {
    space: "cada sillón, mesa, sala o persona que atiende",
    spaces: ["Sillón 1", "Sala de masajes"],
    services: [
      { name: "Corte de cabello", minutes: 30, price: 25 },
      { name: "Masaje relajante", minutes: 60, price: 80, includes: ["Aceites", "Toalla caliente"] },
    ],
  },
};

export const examplesFor = (kind: string | undefined): KindExamples =>
  kind && kind in EXAMPLES ? EXAMPLES[kind as BusinessKind] : EXAMPLES.generic;

export interface SpaceStatus {
  space: PanelResource;
  services: PanelService[];
  /** False only when the server said so: unknown counts as fine, so nobody is warned for nothing. */
  missingHours: boolean;
  missingServices: boolean;
}

/** Each active space, with its active services and what it lacks to be bookable. */
export function spaceStatuses(spaces: PanelResource[], services: PanelService[]): SpaceStatus[] {
  return spaces
    .filter((space) => space.is_active)
    .map((space) => {
      const own = services.filter((service) => service.resource.id === space.id && service.is_active);
      return { space, services: own, missingHours: space.has_hours === false, missingServices: own.length === 0 };
    });
}

export type StepState = "done" | "todo";

export interface SetupProgress {
  spaces: StepState;
  hours: StepState;
  services: StepState;
  /** The spaces that cannot be booked yet, and why, in plain words. */
  gaps: string[];
  ready: boolean;
}

/** How far the owner is: a page can be booked once a space has hours and at least one service. */
export function setupProgress(spaces: PanelResource[], services: PanelService[]): SetupProgress {
  const statuses = spaceStatuses(spaces, services);
  const gaps = statuses.flatMap(({ space, missingHours, missingServices }) => {
    if (missingHours && missingServices) return [`${space.name} no tiene horario ni servicios.`];
    if (missingHours) return [`${space.name} no tiene horario.`];
    if (missingServices) return [`${space.name} no tiene servicios.`];
    return [];
  });
  const spacesDone = statuses.length > 0;
  return {
    spaces: spacesDone ? "done" : "todo",
    hours: spacesDone && statuses.every((status) => !status.missingHours) ? "done" : "todo",
    services: spacesDone && statuses.every((status) => !status.missingServices) ? "done" : "todo",
    gaps,
    ready: statuses.some((status) => !status.missingHours && !status.missingServices),
  };
}
