import { Plus, Trash, WarningCircle } from "@phosphor-icons/react";

import { WEEKDAYS } from "../../lib/schedule";
import { MAX_RATES, NEW_RATE } from "../../lib/services";
import type { RateValues } from "../../lib/services";
import { Button } from "../Button";
import { Field } from "../Field";

interface Props {
  rates: RateValues[];
  error?: string;
  onChange: (rates: RateValues[]) => void;
}

/** The prices per hour that change by day or hour (RN-107): nights, weekends. Outside them, the base price. */
export function RateEditor({ rates, error, onChange }: Props) {
  const change = (index: number, changes: Partial<RateValues>) =>
    onChange(rates.map((rate, at) => (at === index ? { ...rate, ...changes } : rate)));

  return (
    <div className="grid gap-3">
      <div>
        <p className="font-display text-base font-bold">Otros precios por día u hora (opcional)</p>
        <p className="text-sm text-muted">
          Por ejemplo, más caro de noche o en fin de semana. Fuera de estas horas vale el precio de arriba.
        </p>
      </div>

      {rates.map((rate, index) => (
        <div
          key={index}
          role="group"
          aria-label={`Tarifa ${index + 1}`}
          className="grid gap-3 rounded-box border border-edge bg-paper p-3"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="font-display font-bold">Tarifa {index + 1}</p>
            <button
              type="button"
              aria-label={`Quitar la tarifa ${index + 1}`}
              onClick={() => onChange(rates.filter((_, at) => at !== index))}
              className="press grid size-11 place-items-center rounded-box border border-edge bg-surface shadow-card-sm"
            >
              <Trash aria-hidden="true" />
            </button>
          </div>
          <div role="group" aria-label="Días" className="grid grid-cols-7 gap-1.5">
            {WEEKDAYS.map((name, weekday) => {
              const on = rate.weekdays.includes(weekday);
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={on}
                  aria-label={name}
                  onClick={() =>
                    change(index, {
                      weekdays: on ? rate.weekdays.filter((day) => day !== weekday) : [...rate.weekdays, weekday],
                    })
                  }
                  className={
                    "press min-h-[44px] rounded-xl border text-sm font-bold " +
                    (on ? "border-accent bg-accent text-on-accent" : "border-edge-strong bg-surface text-text")
                  }
                >
                  {name.slice(0, 2)}
                </button>
              );
            })}
          </div>
          <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 sm:grid-cols-3">
            <Field
              label="Desde"
              type="time"
              step={300}
              value={rate.from}
              onChange={(event) => change(index, { from: event.target.value })}
            />
            <Field
              label="Hasta"
              type="time"
              step={300}
              value={rate.to}
              hint={rate.to === "00:00" ? "Medianoche" : undefined}
              onChange={(event) => change(index, { to: event.target.value })}
            />
            <Field
              label="S/ la hora"
              inputMode="decimal"
              autoComplete="off"
              placeholder="80"
              value={rate.price}
              onChange={(event) => change(index, { price: event.target.value })}
            />
          </div>
        </div>
      ))}

      {error && (
        <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-danger">
          <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
          {error}
        </p>
      )}

      {rates.length < MAX_RATES && (
        <Button
          variant="plain"
          className="justify-self-start"
          onClick={() => onChange([...rates, rates.length === 0 ? NEW_RATE : { weekdays: [], from: "", to: "", price: "" }])}
        >
          <Plus aria-hidden="true" />
          Agregar otro precio
        </Button>
      )}
    </div>
  );
}
