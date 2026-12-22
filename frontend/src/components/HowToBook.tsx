import { ArrowLeft, ArrowRight, Question, X } from "@phosphor-icons/react";
import type { ComponentType } from "react";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { BookScene, FindScene, HeroScene, ShopScene, TicketScene } from "./IsoArt";

interface Slide {
  scene: ComponentType<{ className?: string }>;
  title: string;
  text: string;
}

/** How a booking is made, from the customer's side, in the order it happens (D148). */
export const SLIDES: Slide[] = [
  {
    scene: FindScene,
    title: "Busca el negocio",
    text: "Escribe su nombre o lo que buscas en el inicio, o abre el link que el negocio te compartió.",
  },
  {
    scene: BookScene,
    title: "Elige qué y cuándo",
    text: "Toca el servicio, el día y la hora que te quedan. Lo que ya está ocupado no se puede elegir.",
  },
  {
    scene: HeroScene,
    title: "Deja tu nombre y celular",
    text: "No necesitas crear una cuenta. Si quieres, tu celular recuerda tus datos para la próxima vez.",
  },
  {
    scene: TicketScene,
    title: "Recibe tu boleto",
    text: "Te llega al instante, con un código. Tu hora ya queda separada mientras el negocio la confirma.",
  },
  {
    scene: ShopScene,
    title: "Paga y llega",
    text: "Le pagas directo al negocio, por Yape, Plin, transferencia o efectivo. Al llegar, muestra tu código o di tu nombre.",
  },
];

/** The steps, one at a time, over the page. Closes with Esc, the X or the last button; arrows and a swipe move. */
function Tutorial({ onClose }: { onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const titleId = useId();
  const card = useRef<HTMLDivElement>(null);
  const touch = useRef<number | null>(null);
  const last = index === SLIDES.length - 1;
  const { scene: Scene, title, text } = SLIDES[index]!;

  const go = (next: number) => setIndex(Math.min(SLIDES.length - 1, Math.max(0, next)));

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
        className="relative grid w-full max-w-md gap-5 overflow-hidden rounded-box bg-surface p-6 text-text shadow-card outline-none"
      >
        <div className="flex items-center justify-between gap-3">
          <p className="font-display text-sm font-bold text-muted">
            Cómo reservar · {index + 1} de {SLIDES.length}
          </p>
          <button type="button" aria-label="Cerrar" onClick={onClose} className="press -mr-2 grid size-11 place-items-center rounded-xl text-text">
            <X aria-hidden="true" size={22} />
          </button>
        </div>

        <div key={index} className="slide-in grid gap-4">
          <div aria-hidden="true" className="grid h-48 place-items-center rounded-box bg-[linear-gradient(135deg,#1238c9_0%,#052ff7_100%)] p-4">
            <Scene className="h-full max-h-40 w-full" />
          </div>
          <div aria-live="polite" className="min-h-[9.5rem]">
            <h2 id={titleId} className="font-display text-2xl font-bold leading-tight">
              {title}
            </h2>
            <p className="mt-2 text-lg leading-snug text-muted">{text}</p>
          </div>
        </div>

        <div className="flex justify-center gap-2" aria-label="Pasos">
          {SLIDES.map((slide, at) => (
            <button
              key={slide.title}
              type="button"
              aria-label={`Paso ${at + 1}: ${slide.title}`}
              aria-current={at === index ? "step" : undefined}
              onClick={() => go(at)}
              className="grid size-6 place-items-center"
            >
              <span className={`block h-2.5 rounded-full transition-all ${at === index ? "w-6 bg-accent" : "w-2.5 bg-edge-strong"}`} />
            </button>
          ))}
        </div>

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
