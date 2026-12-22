import { ArrowLeft, ArrowRight, Question, X } from "@phosphor-icons/react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";

export interface Step {
  /** A picture of that screen on a phone, with a ring on what to touch (tools/tutorial-shots makes them). */
  image: string;
  title: string;
  text: string;
}

/** How a booking is made, from the customer's side, in the order it happens (D148). */
export const STEPS: Step[] = [
  {
    image: "/tutorial/paso-1.jpg",
    title: "Elige qué reservas",
    text: "En la página del negocio, toca Reservar junto al servicio que quieres. El negocio te comparte su link, o lo encuentras en el inicio.",
  },
  {
    image: "/tutorial/paso-2.jpg",
    title: "Toca el día y la hora",
    text: "Elige el día arriba y luego la hora en que empiezas. Solo puedes tocar las horas libres.",
  },
  {
    image: "/tutorial/paso-3.jpg",
    title: "Deja tu nombre y celular",
    text: "No necesitas crear una cuenta. Revisa lo que elegiste y toca Reservar.",
  },
  {
    image: "/tutorial/paso-4.jpg",
    title: "Guarda tu boleto",
    text: "Te llega al instante, con un código. Le pagas directo al negocio, y al llegar muestras el código o dices tu nombre.",
  },
];

/** The picture of a step, as it looks on a phone. Its words are in the step, so the picture says nothing more. */
export function StepPicture({ step, className = "" }: { step: Step; className?: string }) {
  return (
    <img
      src={step.image}
      alt=""
      width={390}
      height={420}
      className={`block rounded-box border border-edge bg-paper object-cover object-top shadow-card-sm ${className}`}
    />
  );
}

/** The steps, one at a time, over the page. Closes with Esc, the X or the last button; arrows and a swipe move. */
function Tutorial({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const titleId = useId();
  const card = useRef<HTMLDivElement>(null);
  const touch = useRef<number | null>(null);
  const last = index === STEPS.length - 1;
  const step = STEPS[index]!;
  const { title, text } = step;

  const go = (next: number) => setIndex(Math.min(STEPS.length - 1, Math.max(0, next)));

  useEffect(() => {
    card.current?.focus();
    const scroll = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = scroll;
    };
  }, []);

  function keys(event: React.KeyboardEvent) {
    if (event.key === "Escape") onClose();
    else if (event.key === "ArrowRight") go(index + 1);
    else if (event.key === "ArrowLeft") go(index - 1);
    else if (event.key === "Tab") {
      // Focus stays inside while it is open.
      const items = card.current?.querySelectorAll<HTMLElement>("button");
      if (!items?.length) return;
      const first = items[0]!;
      const end = items[items.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === card.current)) {
        event.preventDefault();
        end.focus();
      } else if (!event.shiftKey && document.activeElement === end) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-[#0b1530]/60 p-4" onClick={onClose}>
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onKeyDown={keys}
        onClick={(event) => event.stopPropagation()}
        onTouchStart={(event) => (touch.current = event.touches[0]?.clientX ?? null)}
        onTouchEnd={(event) => {
          const start = touch.current;
          const end = event.changedTouches[0]?.clientX;
          touch.current = null;
          if (start === null || end === undefined || Math.abs(end - start) < 50) return;
          go(end < start ? index + 1 : index - 1);
        }}
        className="relative grid max-h-[calc(100dvh-2rem)] w-full max-w-md gap-4 overflow-y-auto rounded-box bg-surface p-5 text-text shadow-card outline-none sm:p-6"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="font-display text-sm font-bold text-muted">
            Cómo reservar · {index + 1} de {STEPS.length}
          </p>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="press -mr-2 grid size-11 place-items-center rounded-xl text-text">
            <X aria-hidden="true" size={22} />
          </button>
        </div>

        <div key={index} className="slide-in grid gap-4">
          <StepPicture step={step} className="mx-auto h-[min(42vh,320px)] w-auto max-w-full" />
          <div aria-live="polite" className="min-h-[7.5rem]">
            <h2 id={titleId} className="font-display text-2xl font-bold leading-tight">
              {title}
            </h2>
            <p className="mt-2 text-lg leading-snug text-muted">{text}</p>
          </div>
        </div>

        <div className="flex justify-center gap-2" aria-label="Pasos">
          {STEPS.map((each, at) => (
            <button
              key={each.title}
              type="button"
              aria-label={`Paso ${at + 1}: ${each.title}`}
              aria-current={at === index ? "step" : undefined}
              onClick={() => go(at)}
              className="grid size-6 place-items-center"
            >
              <span className={`block h-2.5 rounded-full transition-all ${at === index ? "w-6 bg-accent" : "w-2.5 bg-edge-strong"}`} />
            </button>
          ))}
        </div>

        <Link to="/como-reservar" onClick={onClose} className="-mt-2 text-center text-sm font-semibold underline underline-offset-4">
          Ver la guía completa para compartir
        </Link>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => go(index - 1)}
            disabled={index === 0}
            className="press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-edge-strong font-display font-semibold disabled:invisible"
          >
            <ArrowLeft aria-hidden="true" />
            Anterior
          </button>
          <button
            type="button"
            onClick={() => (last ? onClose() : go(index + 1))}
            className="press inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-accent font-display font-semibold text-on-accent"
          >
            {last ? "Entendido" : "Siguiente"}
            {!last && <ArrowRight aria-hidden="true" />}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * The "?" beside the theme button (D148): opens the steps of a booking. Focus comes back to it on closing, so a
 * keyboard or screen reader user is where they were.
 */
export function HowToBookButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label="Cómo reservar"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
        className={className ?? "grid size-12 shrink-0 place-items-center rounded-xl border border-edge bg-surface text-text"}
      >
        <Question aria-hidden="true" size={22} />
      </button>
      {open && createPortal(<Tutorial onClose={close} />, document.body)}
    </>
  );
}
