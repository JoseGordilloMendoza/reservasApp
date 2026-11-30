import {
  ArrowRight,
  CheckCircle,
  Circle,
  Clock,
  SquaresFour,
  Tag,
  WarningCircle,
} from "@phosphor-icons/react";
import type { Icon } from "@phosphor-icons/react";
import { Link } from "react-router-dom";

import {
  usePanelBusiness,
  useResources,
  useServices,
} from "../../lib/panelQueries";
import { examplesFor, setupProgress } from "../../lib/setupGuide";
import type { StepState } from "../../lib/setupGuide";

type StepKey = "spaces" | "hours" | "services";

interface Step {
  key: StepKey;
  number: number;
  icon: Icon;
  title: string;
  text: string;
  example: string;
  to: string;
  go: string;
}

function StepCard({
  step,
  state,
  here,
}: {
  step: Step;
  state: StepState;
  here: boolean;
}) {
  const { icon: Glyph } = step;
  return (
    <li
      aria-current={here ? "step" : undefined}
      className={`grid content-start gap-2 rounded-box p-4 ${here ? "border-2 border-line bg-surface shadow-card-sm" : "border border-edge bg-paper"}`}
    >
      <span className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          <span
            aria-hidden="true"
            className="grid size-9 place-items-center rounded-xl bg-accent text-on-accent"
          >
            <Glyph size={20} weight="bold" />
          </span>
          <span className="font-mono text-sm font-bold text-muted">
            Paso {step.number}
          </span>
        </span>
        <span className="inline-flex items-center gap-1 text-sm font-bold">
          {state === "done" ? (
            <CheckCircle aria-hidden="true" weight="fill" size={20} />
          ) : (
            <Circle aria-hidden="true" size={20} />
          )}
          {state === "done" ? "Listo" : "Falta"}
        </span>
      </span>
      <h3 className="font-display text-lg font-bold leading-tight">
        {step.title}
      </h3>
      <p className="text-sm">{step.text}</p>
      <p className="text-sm text-muted">{step.example}</p>
      {!here && (
        <Link
          to={step.to}
          className="mt-1 inline-flex min-h-[44px] w-fit items-center gap-1.5 font-display font-bold underline decoration-2 underline-offset-4"
        >
          {step.go}
          <ArrowRight aria-hidden="true" />
        </Link>
      )}
    </li>
  );
}

/**
 * How what can be booked fits together (D128): a space has its hours, and the services offered in it. The customer
 * picks a service and sees the free hours of its space. It shows how far the owner is and what is missing.
 */
export function SetupGuide({ current }: { current?: "spaces" | "services" }) {
  const business = usePanelBusiness();
  const resources = useResources();
  const services = useServices();
  if (!business.data || !resources.data || !services.data) return null;

  const examples = examplesFor(business.data.business_type);
  const progress = setupProgress(resources.data.results, services.data.results);
  const firstService = examples.services[0]!;

  const steps: Step[] = [
    {
      key: "spaces",
      number: 1,
      icon: SquaresFour,
      title: "Tus espacios",
      text: `Dónde atiendes: ${examples.space}. Cada uno recibe una reserva a la vez.`,
      example: `Por ejemplo: ${examples.spaces.join(", ")}.`,
      to: "/panel/ajustes/espacios",
      go: "Ir a espacios",
    },
    {
      key: "hours",
      number: 2,
      icon: Clock,
      title: "El horario de cada espacio",
      text: "Qué días y a qué horas se puede reservar. Se pone dentro de cada espacio.",
      example: "Por ejemplo: de lunes a sábado, de 8:00 a 22:00.",
      to: "/panel/ajustes/espacios",
      go: "Poner horarios",
    },
    {
      key: "services",
      number: 3,
      icon: Tag,
      title: "Los servicios",
      text: "Qué reserva tu cliente, en qué espacio, cuánto dura y cuánto cuesta.",
      example: `Por ejemplo: ${firstService.name}, ${firstService.minutes} minutos${firstService.price ? `, S/ ${firstService.price}` : ""}.`,
      to: "/panel/ajustes/servicios",
      go: "Ir a servicios",
    },
  ];
  const here = (key: StepKey) =>
    current === "spaces"
      ? key === "spaces" || key === "hours"
      : key === current;
  // Once everything is set up the guide folds away, so it does not push the lists down; it can still be opened.
  const complete = progress.ready && progress.gaps.length === 0;

  const explanation = (
    <>
      <p className="text-muted">
        Tu cliente elige un <strong className="text-text">servicio</strong> y ve
        las horas libres del <strong className="text-text">espacio</strong>{" "}
        donde se atiende, según su{" "}
        <strong className="text-text">horario</strong>.
      </p>
      <ol className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 sm:[&>li:last-child]:col-span-2 xl:[&>li:last-child]:col-span-1">
        {steps.map((step) => (
          <StepCard
            key={step.key}
            step={step}
            state={progress[step.key]}
            here={here(step.key)}
          />
        ))}
      </ol>
    </>
  );

  return (
    <section
      aria-labelledby="setup-guide"
      className="grid gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card-sm sm:p-5"
    >
      <h2
        id="setup-guide"
        className="font-display text-xl font-bold leading-tight"
      >
        Cómo se arma lo que tus clientes reservan
      </h2>
      {complete ? (
        <>
          <p className="flex items-center gap-2 font-semibold">
            <CheckCircle aria-hidden="true" weight="fill" />
            Todo listo: tus clientes ya pueden reservar.
          </p>
          <details className="group">
            <summary className="flex min-h-[44px] cursor-pointer items-center font-display font-bold underline decoration-2 underline-offset-4">
              Ver cómo funciona
            </summary>
            <div className="mt-3 grid gap-4">{explanation}</div>
          </details>
        </>
      ) : (
        explanation
      )}
      {progress.gaps.length > 0 && (
        <div className="grid gap-1 rounded-box border border-dashed border-edge-strong p-3">
          <p className="flex items-center gap-2 font-display font-bold">
            <WarningCircle aria-hidden="true" />
            Todavía no se puede reservar aquí:
          </p>
          <ul className="grid list-disc gap-0.5 pl-6 text-sm">
            {progress.gaps.map((gap) => (
              <li key={gap}>{gap}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
