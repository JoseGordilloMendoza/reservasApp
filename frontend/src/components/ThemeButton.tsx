import { Moon, Sun } from "@phosphor-icons/react";
import { useState } from "react";

export function ThemeButton() {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === "dark");

  function toggle() {
    const theme = dark ? "light" : "dark";
    document.documentElement.dataset.theme = theme;
    setDark(!dark);
    try {
      localStorage.setItem("mireserva.theme", theme);
    } catch {
      // The current page can still use the selected theme.
    }
  }

  return (
    <button type="button" aria-label="Tema oscuro" aria-pressed={dark} onClick={toggle} className="grid size-12 shrink-0 place-items-center rounded-xl border border-edge bg-surface text-text">
      {dark ? <Sun aria-hidden="true" size={20} /> : <Moon aria-hidden="true" size={20} />}
    </button>
  );
}
