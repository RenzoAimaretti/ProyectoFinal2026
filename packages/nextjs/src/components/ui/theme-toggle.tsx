"use client";

import { toggleTheme } from "@/lib/theme";
import { MoonIcon, SunIcon } from "./icons";

/**
 * Manual light/dark switch shared across the web app. Uses CSS-driven icon
 * swapping driven by `:root[data-theme]` so SSR/hydration stays deterministic.
 */
export function ThemeToggle({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => toggleTheme()}
      aria-label="Cambiar entre tema claro y oscuro"
      title="Cambiar tema"
      className={`op-btn op-btn--quiet h-11 w-11 shrink-0 p-0 ${className}`.trim()}
    >
      <SunIcon className="theme-icon--sun h-[18px] w-[18px]" />
      <MoonIcon className="theme-icon--moon h-[18px] w-[18px]" />
    </button>
  );
}
