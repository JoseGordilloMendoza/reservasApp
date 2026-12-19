// How an owner sets up what can be booked (D128): spaces, the hours of each one, and the services offered in
// each one. The examples speak the owner's language, by category (D137).

import { categoryOf } from "./categories";
import type { Category } from "./categories";
import type { PanelResource, PanelService } from "./panelTypes";

export interface KindExamples {
  /** What a space is, for this category. */
  space: string;
  spaces: string[];
  /** `byTime`: rented by the hour (D135). */
  services: { name: string; minutes: number; price?: number; byTime?: boolean; description?: string; includes?: string[] }[];
}

export const EXAMPLES: Record<Category, KindExamples> = {
  canchas: {
    space: "cada cancha",
    spaces: ["Cancha 1", "Cancha 2"],
    services: [
      { name: "Alquiler", minutes: 60, price: 60, byTime: true, includes: ["Pelota", "Chalecos", "Luces de noche"] },
      { name: "Clase de fútbol", minutes: 60, price: 40 },
    ],
  },
  psicologia: {
    space: "tu consultorio, o cada profesional si son varios",
    spaces: ["Consultorio", "Lic. Lucía Quispe"],
    services: [
      { name: "Sesión individual", minutes: 50, price: 120, description: "Un espacio para hablar de lo que te preocupa." },
      { name: "Terapia de pareja", minutes: 60, price: 150 },
    ],
  },
  salud: {
    space: "cada consultorio o profesional",
    spaces: ["Consultorio 1", "Dra. Ana Torres"],
    services: [{ name: "Consulta general", minutes: 30, price: 80, includes: ["Evaluación", "Receta"] }],
  },
  odontologia: {
    space: "cada sillón dental u odontólogo",
    spaces: ["Sillón 1", "Dr. Luis Vargas"],
    services: [{ name: "Limpieza dental", minutes: 45, price: 100, includes: ["Revisión", "Limpieza", "Flúor"] }],
  },
  barberia: {
    space: "cada sillón o barbero",
    spaces: ["Sillón 1", "Barbero Luis"],
    services: [{ name: "Corte de cabello", minutes: 30, price: 25, includes: ["Lavado", "Corte", "Peinado"] }],
  },
  belleza: {
    space: "cada silla o estilista",
    spaces: ["Silla 1", "Estilista Carla"],
    services: [{ name: "Corte y peinado", minutes: 60, price: 50, includes: ["Lavado", "Corte", "Peinado"] }],
  },
  unas: {
    space: "cada mesa o persona que atiende",
    spaces: ["Mesa 1", "Mesa 2"],
    services: [{ name: "Uñas en gel", minutes: 60, price: 60, includes: ["Limado", "Esmaltado", "Diseño simple"] }],
  },
  spa: {
    space: "cada sala o cabina",
    spaces: ["Sala 1", "Cabina 2"],
    services: [{ name: "Masaje relajante", minutes: 60, price: 80, includes: ["Aceites", "Toalla caliente"] }],
  },
  gimnasio: {
    space: "cada sala o entrenador",
    spaces: ["Sala 1", "Entrenador Diego"],
    services: [{ name: "Entrenamiento personal", minutes: 60, price: 50, includes: ["Rutina", "Seguimiento"] }],
  },
  veterinaria: {
    space: "cada consultorio o mesa de baño",
    spaces: ["Consultorio", "Mesa de baño"],
    services: [{ name: "Consulta veterinaria", minutes: 30, price: 50, includes: ["Revisión", "Receta"] }],
  },
  tutorias: {
    space: "cada profesor o aula",
    spaces: ["Prof. Rosa Díaz", "Aula 1"],
    services: [{ name: "Clase de matemática", minutes: 60, price: 40, includes: ["Material de práctica"] }],
  },
  salas: {
    space: "cada sala",
    spaces: ["Sala A", "Sala B"],
    services: [
      { name: "Ensayo", minutes: 60, price: 30, byTime: true, includes: ["Batería", "Amplificadores", "Micrófonos"] },
      { name: "Grabación de una canción", minutes: 120, price: 150 },
    ],
  },
  otros: {
    space: "cada lugar o persona que atiende",
    spaces: ["Puesto 1", "Puesto 2"],
    services: [{ name: "Atención", minutes: 30, price: 30, includes: ["Lo primero", "Lo segundo"] }],
  },
};

/** The examples of the business's category, so a barber never reads about courts. */
export const examplesFor = (business: { category?: string; business_type: string } | undefined): KindExamples =>
  EXAMPLES[business ? categoryOf(business) : "otros"];

/** "Corte de cabello, 30 minutos, S/ 25", or "Alquiler, desde 60 minutos, S/ 60 la hora". */
export function serviceExample({ services }: KindExamples): string {
  const { name, minutes, price, byTime } = services[0]!;
  const cost = price ? `, S/ ${price}${byTime ? " la hora" : ""}` : "";
  return `${name}, ${byTime ? "desde " : ""}${minutes} minutos${cost}`;
}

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
