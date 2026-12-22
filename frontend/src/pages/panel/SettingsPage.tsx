import { BellRinging, Check, Copy, Key, Palette, SlidersHorizontal, SquaresFour, Tag } from "@phosphor-icons/react";
import { useState } from "react";

import { Button } from "../../components/Button";
import { MenuList } from "../../components/panel/MenuList";
import type { MenuEntry } from "../../components/panel/MenuList";
import { usePanelBusiness } from "../../lib/panelQueries";

const SECTIONS: MenuEntry[] = [
  { to: "/panel/ajustes/negocio", label: "Mi página", hint: "Nombre, contacto y color", icon: Palette },
  { to: "/panel/ajustes/avisos", label: "Avisos", hint: "Que tu celular te avise cuando reserven", icon: BellRinging },
  { to: "/panel/ajustes/reglas", label: "Reglas de reserva", hint: "Confirmación, anticipación y cancelación", icon: SlidersHorizontal },
  { to: "/panel/ajustes/espacios", label: "Espacios y horarios", hint: "Dónde atiendes y en qué horario", icon: SquaresFour },
  { to: "/panel/ajustes/servicios", label: "Servicios", hint: "Qué reservan tus clientes, cuánto dura y cuánto cuesta", icon: Tag },
  { to: "/panel/cambiar-contrasena", label: "Mi contraseña", hint: "Cámbiala cuando quieras", icon: Key },
];

/** The link customers use to book. Copying it is the first thing a new business does. */
function PublicLink({ slug }: { slug: string }) {
  const [copied, setCopied] = useState(false);
  const link = `${window.location.origin}/${slug}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // Clipboard access can be refused; the link stays visible to copy by hand.
    }
  }

  return (
    <section aria-labelledby="enlace" className="grid gap-3 rounded-box border border-edge bg-surface p-4 text-text shadow-card">
      <h2 id="enlace" className="font-display text-xl font-bold">
        Tu enlace para reservar
      </h2>
      <p className="text-muted">Compártelo en WhatsApp o Instagram. Tus clientes reservan desde ahí.</p>
      <textarea
        readOnly
        rows={2}
        value={link}
        aria-label="Enlace de tu página"
        onFocus={(event) => event.currentTarget.select()}
        className="w-full resize-none break-all rounded-box border border-edge bg-paper px-4 py-3 font-mono text-sm text-text"
      />
      <Button variant="plain" onClick={() => void copy()}>
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copiado" : "Copiar enlace"}
      </Button>
      <p className="text-sm text-muted">
        ¿Tus clientes nunca reservaron en línea? Mándales también{" "}
        <a href={`${window.location.origin}/como-reservar`} target="_blank" rel="noreferrer" className="font-semibold text-text underline underline-offset-4">
          la guía de cómo reservar
        </a>
        .
      </p>
    </section>
  );
}

export function SettingsPage() {
  const business = usePanelBusiness();

  return (
    <div className="grid grid-cols-1 gap-6">
      <h1 className="font-display text-3xl font-bold leading-[1.15] tracking-[-0.02em] sm:text-4xl">Ajustes</h1>
      {business.data && <PublicLink slug={business.data.slug} />}
      <MenuList entries={SECTIONS} />
    </div>
  );
}
