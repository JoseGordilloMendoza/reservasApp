import { BellRinging } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";

import { panelApi } from "../../lib/panelApi";
import { panelPushIsOn, pushSupport, turnOffPanelPush, turnOnPanelPush } from "../../lib/push";
import { Button } from "../Button";

const LATER_KEY = "mireserva.avisos.luego";

const saidLater = () => {
  try {
    return localStorage.getItem(LATER_KEY) === "si";
  } catch {
    return false;
  }
};

/** How to get there on an iPhone, where a page in Safari cannot notify. */
export function InstallSteps() {
  return (
    <ol className="grid list-decimal gap-1.5 pl-5 text-sm">
      <li>En Safari, toca el botón Compartir (el cuadrado con una flecha).</li>
      <li>Elige “Agregar a pantalla de inicio”.</li>
      <li>Abre MiReserva desde el nuevo ícono, entra a tu panel y activa los avisos ahí.</li>
    </ol>
  );
}

/** Turning the notices of this device on and off, shared by the panel's home and its settings. */
export function usePanelPush() {
  const [on, setOn] = useState(panelPushIsOn);
  const enable = useMutation({
    networkMode: "always",
    mutationFn: () => turnOnPanelPush(panelApi.savePush),
    onSuccess: () => setOn(true),
  });
  const disable = useMutation({
    networkMode: "always",
    mutationFn: () => turnOffPanelPush(panelApi.forgetPush),
    onSuccess: () => {
      enable.reset();
      setOn(false);
    },
  });
  return { on, enable, disable, support: pushSupport() };
}

/**
 * On the panel's home until the owner decides: without it a booking can wait, and be lost, with nobody knowing.
 * It goes away once the notices are on or with "Ahora no"; the settings always have it.
 */
export function PushCard() {
  const { on, enable, support } = usePanelPush();
  const [later, setLater] = useState(saidLater);

  if (enable.isSuccess) {
    return (
      <p role="status" className="rounded-box border border-edge bg-surface p-4 font-semibold">
        Listo. Te avisaremos en este dispositivo cuando alguien reserve o cancele. Puedes probarlo en{" "}
        <Link to="/panel/ajustes/avisos" className="underline underline-offset-4">
          Avisos
        </Link>
        .
      </p>
    );
  }
  // Just after saying no, the reason stays on screen; on the next visit it is not insisted on.
  if (on || later || support === "none" || (support === "blocked" && !enable.isError)) return null;

  return (
    <section aria-labelledby="avisos" className="flex items-start gap-3 rounded-box border border-edge bg-tint p-4 sm:gap-4">
      <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-accent text-on-accent">
        <BellRinging size={22} weight="bold" />
      </span>
      <div className="grid min-w-0 gap-3">
        <div>
          <h2 id="avisos" className="font-display text-lg font-bold leading-tight">
            Entérate al instante cuando reserven
          </h2>
          <p className="mt-1 max-w-[60ch] text-sm">
            Te llega un aviso a este dispositivo, aunque tengas la página cerrada. Así respondes antes de que el horario se
            libere.
          </p>
        </div>
        {support === "install" && <InstallSteps />}
        <div className="flex flex-wrap items-center gap-2">
          {support === "ok" && (
            <Button className="min-h-[44px] px-4 text-base" disabled={enable.isPending} onClick={() => enable.mutate()}>
              {enable.isPending ? "Activando" : "Activar avisos"}
            </Button>
          )}
          <button
            type="button"
            onClick={() => {
              try {
                localStorage.setItem(LATER_KEY, "si");
              } catch {
                // Asked again next time.
              }
              setLater(true);
            }}
            className="min-h-[44px] px-2 text-sm font-semibold underline underline-offset-4"
          >
            Ahora no
          </button>
        </div>
        {enable.isError && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {enable.error.message}
          </p>
        )}
      </div>
    </section>
  );
}
