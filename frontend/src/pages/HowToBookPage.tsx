import { ArrowRight, Check, WhatsappLogo } from "@phosphor-icons/react";
import { Link } from "react-router-dom";

import { ButtonLink, buttonClass } from "../components/Button";
import { STEPS, StepPicture } from "../components/HowToBook";
import { BRAND } from "../lib/brand";

const GOOD_TO_KNOW = [
  "No necesitas crear una cuenta ni descargar nada.",
  "Tu hora queda separada apenas reservas. El negocio la confirma y te avisa.",
  `Le pagas directo al negocio, por Yape, Plin, transferencia o efectivo. ${BRAND} no te cobra.`,
  "Puedes cancelar desde tu boleto, dentro del plazo que pone el negocio.",
];

/**
 * How to book, with real pictures, at an address of its own (D148): a business sends it to its customers with
 * its link, and anyone can open it without looking for a button.
 */
export function HowToBookPage() {
  const share = `https://wa.me/?text=${encodeURIComponent(`Así se reserva en ${BRAND}, en 4 pasos: ${window.location.origin}/como-reservar`)}`;

  return (
    <div className="mx-auto grid max-w-3xl gap-10 pt-4">
      <header className="grid gap-3">
        <h1 className="font-display text-4xl font-bold leading-[1.1] tracking-[-0.02em] sm:text-5xl">Cómo reservar</h1>
        <p className="max-w-[46ch] text-lg text-muted">En cuatro pasos y en menos de un minuto, desde tu celular.</p>
      </header>

      <ol className="grid gap-10">
        {STEPS.map((step, index) => (
          <li key={step.title} className="grid items-center gap-5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-8">
            <StepPicture step={step} className={`mx-auto w-full max-w-[360px] ${index % 2 ? "sm:order-last" : ""}`} />
            <div className="grid gap-2">
              <span aria-hidden="true" className="grid size-11 place-items-center rounded-2xl bg-accent font-display text-xl font-bold text-on-accent">
                {index + 1}
              </span>
              <h2 className="font-display text-2xl font-bold leading-tight">
                <span className="sr-only">Paso {index + 1}: </span>
                {step.title}
              </h2>
              <p className="text-lg text-muted">{step.text}</p>
            </div>
          </li>
        ))}
      </ol>

      <section aria-labelledby="bueno-saber" className="grid gap-3 rounded-box border border-edge bg-surface p-6 shadow-card-sm">
        <h2 id="bueno-saber" className="font-display text-2xl font-bold">Bueno saber</h2>
        <ul className="grid gap-2">
          {GOOD_TO_KNOW.map((line) => (
            <li key={line} className="flex items-start gap-2.5">
              <Check aria-hidden="true" className="mt-1 shrink-0 text-success" />
              {line}
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link to="/" className={buttonClass("primary")}>
          Buscar un negocio
          <ArrowRight aria-hidden="true" />
        </Link>
        <ButtonLink href={share} target="_blank" rel="noreferrer" variant="plain">
          <WhatsappLogo aria-hidden="true" />
          Compartir esta guía
        </ButtonLink>
      </div>
    </div>
  );
}
