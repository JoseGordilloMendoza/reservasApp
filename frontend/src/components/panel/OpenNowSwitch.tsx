import { Clock, Door, DoorOpen } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { Link } from "react-router-dom";

import type { OpenOverride } from "../../lib/types";
import { useSetOpenNow } from "../../lib/panelQueries";

type Mode = "auto" | OpenOverride;

const OPTIONS: { mode: Mode; label: string; icon: Icon }[] = [
  { mode: "auto", label: "Según mi horario", icon: Clock },
  { mode: "open", label: "Abierto", icon: DoorOpen },
  { mode: "closed", label: "Cerrado por hoy", icon: Door },
];

/** What customers see with each choice, and until when. */
const MEANING: Record<Mode, string> = {
  auto: "Tus clientes ven si está abierto o cerrado según tu horario.",
  open: "Tus clientes ven que está abierto. Mañana vuelve a tu horario.",
  closed: "Tus clientes ven que hoy está cerrado. Mañana vuelve a tu horario.",
};

/**
 * What the business page says about being open today (D127). The weekly hours decide unless the owner
 * says otherwise here, and what they say lasts only until the day ends, so nobody is left "closed" by mistake.
 */
export function OpenNowSwitch({ current }: { current: OpenOverride | null }) {
  const setOpenNow = useSetOpenNow();
  // The touch is answered at once; if the server refuses, it goes back to what it was and says so.
  const saved: Mode = current ?? "auto";
  const selected: Mode = setOpenNow.isPending ? setOpenNow.variables : saved;

  const choose = (mode: Mode) => {
    if (mode === selected || setOpenNow.isPending) return;
    setOpenNow.mutate(mode);
  };

  return (
    <fieldset className="grid gap-3 rounded-box border border-edge bg-surface p-4 shadow-card-sm sm:p-5">
      <legend className="float-left mb-1 font-display text-xl font-bold leading-tight">¿Cómo está tu local hoy?</legend>
      <div className="clear-both grid grid-cols-1 gap-2 sm:grid-cols-3">
        {OPTIONS.map(({ mode, label, icon: Glyph }) => {
          const checked = mode === selected;
          return (
            <label
              key={mode}
              className={
                "press flex min-h-[48px] cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 font-display font-semibold has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-line " +
                (checked ? "border-line bg-line text-paper" : "border-edge bg-paper text-text hover:bg-accent-soft")
              }
            >
              <input
                type="radio"
                name="open-now"
                value={mode}
                checked={checked}
                onChange={() => choose(mode)}
                disabled={setOpenNow.isPending}
                className="sr-only"
              />
              <Glyph aria-hidden="true" size={22} weight={checked ? "fill" : "regular"} />
              {label}
            </label>
          );
        })}
      </div>
      <p aria-live="polite" className="text-sm text-muted">
        {MEANING[selected]}
      </p>
      {selected === "closed" && (
        <p className="text-sm">
          Todavía pueden reservar para hoy.{" "}
          <Link to="/panel/bloqueos" className="font-semibold underline underline-offset-4">
            Bloquea el día
          </Link>{" "}
          si no quieres recibir reservas.
        </p>
      )}
      {setOpenNow.isError && (
        <p role="alert" className="text-sm font-semibold text-danger">
          No pudimos cambiarlo. {setOpenNow.error.message}
        </p>
      )}
    </fieldset>
  );
}
