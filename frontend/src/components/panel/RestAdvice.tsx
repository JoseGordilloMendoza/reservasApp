import { Coffee } from "@phosphor-icons/react";
import { useState } from "react";
import { Link } from "react-router-dom";

import { useUpdateBusiness } from "../../lib/panelQueries";
import { Button } from "../Button";

const CHOICES = [5, 10, 15];
const keyFor = (slug: string) => `mireserva.descanso.${slug}`;

function wasDismissed(slug: string): boolean {
  try {
    return localStorage.getItem(keyFor(slug)) === "no";
  } catch {
    return false;
  }
}

/**
 * A recommendation, not a requirement: without a rest set, appointments are offered one right after the other
 * (RN-112), and a new owner may not think of the minutes it takes to clean or get ready. One touch sets it, one
 * touch says it is not needed, and then it is not shown again on this device.
 */
export function RestAdvice({ slug, rest }: { slug: string; rest: unknown }) {
  const update = useUpdateBusiness();
  const [hidden, setHidden] = useState(() => wasDismissed(slug));
  const [chosen, setChosen] = useState<number | null>(null);

  if (chosen !== null && update.isSuccess) {
    return (
      <p role="status" className="rounded-box border border-edge bg-surface p-4 font-semibold">
        Listo: tus horarios ahora dejan {chosen} minutos libres entre citas. Lo cambias cuando quieras en{" "}
        <Link to="/panel/ajustes/reglas" className="underline underline-offset-4">
          Reglas de reserva
        </Link>
        .
      </p>
    );
  }
  if (hidden || rest !== 0) return null;

  function dismiss() {
    try {
      localStorage.setItem(keyFor(slug), "no");
    } catch {
      // Without storage it is asked again next time, nothing worse.
    }
    setHidden(true);
  }

  return (
    <section aria-labelledby="descanso" className="flex items-start gap-3 rounded-box border border-edge bg-tint p-4 sm:gap-4">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-on-accent">
        <Coffee size={22} weight="bold" />
      </span>
      <div className="grid min-w-0 gap-3">
        <div>
          <h2 id="descanso" className="font-display text-lg font-bold leading-tight">
            ¿Necesitas un respiro entre citas?
          </h2>
          <p className="mt-1 max-w-[60ch] text-sm">
            Ahora una cita empieza apenas termina la otra. Si sueles demorarte un poco, limpiar o preparar algo, te
            recomendamos dejar unos minutos libres. Vale para todos tus servicios.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {CHOICES.map((minutes) => (
            <Button
              key={minutes}
              variant="plain"
              className="min-h-[44px] px-4 text-base"
              disabled={update.isPending}
              onClick={() => {
                setChosen(minutes);
                update.mutate({ settings: { buffer_minutes: minutes } });
              }}
            >
              {minutes} min
            </Button>
          ))}
          <button type="button" onClick={dismiss} className="min-h-[44px] px-2 text-sm font-semibold underline underline-offset-4">
            No lo necesito
          </button>
        </div>
        {update.isError && (
          <p role="alert" className="text-sm font-semibold text-danger">
            No pudimos guardarlo. {update.error.message}
          </p>
        )}
      </div>
    </section>
  );
}
