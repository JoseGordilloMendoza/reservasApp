import { CalendarCheck, MagnifyingGlass, Ticket } from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { motion } from "motion/react";
import type { ComponentType } from "react";

import type { Accent } from "../lib/types";
import { BookScene, FindScene, TicketScene } from "./IsoArt";

interface Step {
  number: string;
  icon: Icon;
  accent: Accent;
  scene: ComponentType<{ className?: string }>;
  /** How long its picture takes to float up and back, so the three never move in step. */
  float: string;
  title: string;
  text: string;
}

const STEPS: Step[] = [
  {
    number: "1",
    icon: MagnifyingGlass,
    accent: "sky",
    scene: FindScene,
    float: "motion-safe:animate-[float_6s_ease-in-out_infinite]",
    title: "Busca dónde reservar",
    text: "Escribe el nombre del lugar o lo que buscas, como cancha o masaje. También puedes abrir el link que te mandaron.",
  },
  {
    number: "2",
    icon: CalendarCheck,
    accent: "mint",
    scene: BookScene,
    float: "motion-safe:animate-[float_7s_ease-in-out_0.8s_infinite]",
    title: "Reserva sin llamar",
    text: "Elige el día y la hora, y deja tu celular. No necesitas cuenta.",
  },
  {
    number: "3",
    icon: Ticket,
    accent: "sunflower",
    scene: TicketScene,
    float: "motion-safe:animate-[float_6.5s_ease-in-out_1.6s_infinite]",
    title: "Recibe tu boleto",
    text: "Te llega al instante. Muestra tu boleto en el local y listo.",
  },
];

/**
 * What a welcome screen would tell, as three big cards on the home page (D125): each with its own color and
 * picture, which float gently and come in one after the other. Both stop for whoever asks for less motion.
 */
export function HowItWorks() {
  return (
    <section aria-labelledby="how-title" className="mt-20">
      <h2 id="how-title" className="font-display text-3xl font-bold leading-tight tracking-[-0.02em] md:text-4xl">
        Así de fácil
      </h2>
      <p className="mt-3 max-w-[40ch] text-lg text-muted">Tres pasos y tu hora queda separada.</p>
      <ol className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
        {STEPS.map(({ number, icon: Glyph, accent, scene: Scene, float, title, text }, index) => (
          <motion.li
            key={number}
            data-accent={accent}
            initial={{ opacity: 0, y: 28 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: "-60px" }}
            transition={{ type: "spring", stiffness: 140, damping: 20, delay: index * 0.12 }}
            className="grid grid-rows-[auto_1fr] overflow-hidden rounded-box border border-edge bg-surface shadow-card"
          >
            <span className="grid place-items-center bg-accent-soft px-6 py-5">
              <Scene className={`h-40 w-full max-w-[260px] drop-shadow-[0_10px_14px_rgba(23,43,77,0.18)] ${float}`} />
            </span>
            <span className="grid content-start gap-2 p-6">
              <span className="flex items-center gap-3">
                <span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-accent text-on-accent shadow-card-sm">
                  <Glyph size={24} weight="bold" />
                </span>
                <span className="font-mono text-sm font-bold text-muted">Paso {number}</span>
              </span>
              <h3 className="mt-2 font-display text-2xl font-bold leading-tight">{title}</h3>
              <p className="text-muted">{text}</p>
            </span>
          </motion.li>
        ))}
      </ol>
    </section>
  );
}
