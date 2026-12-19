import { ArrowLeft, BellRinging, BellSlash, WarningCircle } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { Link } from "react-router-dom";

import { Button } from "../../components/Button";
import { InstallSteps, usePanelPush } from "../../components/panel/PushCard";
import { StatusMark } from "../../components/StatusMark";
import { panelApi } from "../../lib/panelApi";

/** The notices of this device (D139): what they are, turning them on or off, and trying one. */
export function NoticesPage() {
  const { on, enable, disable, support } = usePanelPush();
  const test = useMutation({ networkMode: "always", mutationFn: panelApi.testPush });
  const problem = enable.error ?? disable.error ?? test.error;

  return (
    <div className="grid grid-cols-1 gap-6">
      <Link
        to="/panel/ajustes"
        className="inline-flex min-h-[44px] w-fit items-center gap-2 font-display font-bold underline decoration-[3px] underline-offset-4"
      >
        <ArrowLeft aria-hidden="true" />
        Ajustes
      </Link>
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Avisos</h1>
      <p className="max-w-[65ch] text-muted">
        Te llegan a este dispositivo aunque tengas la página cerrada: cuando alguien reserva, cuando un cliente cancela y
        cuando una reserva está por liberarse porque nadie la confirmó.
        Actívalos en cada celular o computadora donde los quieras.
      </p>

      <section aria-labelledby="este" className="grid gap-4 rounded-box border border-edge bg-surface p-4 text-text shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="este" className="font-display text-xl font-bold">
            En este dispositivo
          </h2>
          <StatusMark icon={on ? BellRinging : BellSlash} tone={on ? "success" : "muted"}>
            {on ? "Activados" : "Apagados"}
          </StatusMark>
        </div>

        {support === "none" && <p>Este navegador no puede recibir avisos. Entra desde Chrome en tu celular.</p>}
        {support === "blocked" && (
          <p>
            Los avisos están bloqueados para esta página. Toca el ícono junto a la dirección web, busca Notificaciones y elige
            Permitir. Luego recarga.
          </p>
        )}
        {support === "install" && (
          <>
            <p>En iPhone y iPad funcionan con la página agregada a tu pantalla de inicio:</p>
            <InstallSteps />
          </>
        )}

        {support === "ok" && !on && (
          <Button disabled={enable.isPending} onClick={() => enable.mutate()}>
            {enable.isPending ? "Activando" : "Activar avisos"}
          </Button>
        )}
        {on && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Button disabled={test.isPending} onClick={() => test.mutate()}>
              {test.isPending ? "Enviando" : "Enviar uno de prueba"}
            </Button>
            <Button variant="plain" disabled={disable.isPending} onClick={() => disable.mutate()}>
              Apagar en este dispositivo
            </Button>
          </div>
        )}

        {test.isSuccess && (
          <p role="status" className="text-sm font-semibold">
            {test.data.sent > 0
              ? "Enviado. Si no lo ves en unos segundos, revisa que el celular no esté en silencio o en ahorro de batería."
              : "No pudimos entregarlo. Apaga los avisos, vuelve a activarlos y prueba otra vez."}
          </p>
        )}
        {problem && (
          <p role="alert" className="flex items-start gap-2 text-sm font-semibold text-danger">
            <WarningCircle aria-hidden="true" className="mt-0.5 shrink-0" />
            {problem.message}
          </p>
        )}
      </section>
    </div>
  );
}
