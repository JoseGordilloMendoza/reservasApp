import { CalendarX, Gear, Repeat, Star, Users } from "@phosphor-icons/react";

import { MenuList } from "../../components/panel/MenuList";
import type { MenuEntry } from "../../components/panel/MenuList";

const SECTIONS: MenuEntry[] = [
  { to: "/panel/clientes", label: "Clientes", hint: "Quién reserva, su historial y bloqueos", icon: Users },
  { to: "/panel/fijos", label: "Clientes fijos", hint: "Los que vienen todas las semanas, con su pago y sus fechas", icon: Repeat },
  { to: "/panel/resenas", label: "Reseñas", hint: "Lo que dicen tus clientes, y tu respuesta", icon: Star },
  { to: "/panel/bloqueos", label: "Bloqueos", hint: "Cierra un día o un horario", icon: CalendarX },
  { to: "/panel/ajustes", label: "Ajustes", hint: "Tu página, reglas, servicios y horarios", icon: Gear },
];

/** The sections that do not fit in the phone's tab bar. */
export function MorePage() {
  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Más</h1>
      <MenuList entries={SECTIONS} />
    </div>
  );
}
