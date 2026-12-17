"use client";

/**
 * Searchable select with a magnifier filter. Used where a plain `<select>`
 * becomes unwieldy (many farms) and the user needs to find an option by name.
 *
 * The control itself is a search input: pointing at it or focusing it opens the
 * option list, and typing filters `label` + optional `hint` (for example the
 * client that owns a farm). It closes on select, outside click, or Escape.
 */

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CheckIcon, SearchIcon } from "./icons";

export type SearchableOption = {
  value: string;
  label: string;
  hint?: string | null;
};

export type SearchableSelectProps = {
  label: string;
  value: string;
  options: SearchableOption[];
  onSelect: (value: string) => void;
  placeholder?: string;
  emptyLabel?: string;
  hint?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
};

const inputBase =
  "w-full rounded-lg border border-agro-border bg-card px-3 py-2.5 text-sm text-ink transition-colors placeholder:text-ink-faint focus:outline-none focus:ring-2 focus:ring-agro-green/40 disabled:cursor-not-allowed disabled:opacity-60";

export function SearchableSelect({
  label,
  value,
  options,
  onSelect,
  placeholder = "Buscar…",
  emptyLabel = "Sin resultados.",
  hint,
  disabled = false,
  required = false,
  className = "",
}: SearchableSelectProps) {
  const fieldId = useId();
  const listId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const selected = useMemo(
    () => options.find((option) => option.value === value) ?? null,
    [options, value],
  );

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (option) =>
        option.label.toLowerCase().includes(q) ||
        (option.hint ?? "").toLowerCase().includes(q),
    );
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: MouseEvent | TouchEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", closeOnOutside);
    document.addEventListener("touchstart", closeOnOutside);
    return () => {
      document.removeEventListener("mousedown", closeOnOutside);
      document.removeEventListener("touchstart", closeOnOutside);
    };
  }, [open]);

  const openList = () => {
    if (disabled) return;
    if (!open) setQuery("");
    setOpen(true);
  };

  const pick = (nextValue: string) => {
    onSelect(nextValue);
    setOpen(false);
    setQuery("");
  };

  return (
    <div className={className}>
      <label htmlFor={fieldId} className="mb-1.5 block text-xs font-semibold text-ink-faint">
        {label}
        {required && <span className="ml-0.5 text-agro-earth">*</span>}
      </label>

      <div
        ref={containerRef}
        className="relative"
        onBlur={(event) => {
          if (!containerRef.current?.contains(event.relatedTarget as Node)) {
            setOpen(false);
            setQuery("");
          }
        }}
      >
        <span
          className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
          aria-hidden="true"
        >
          <SearchIcon className="h-4 w-4" />
        </span>

        <input
          id={fieldId}
          type="search"
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-haspopup="listbox"
          autoComplete="off"
          value={open ? query : selected?.label ?? ""}
          placeholder={placeholder}
          disabled={disabled}
          onFocus={openList}
          onClick={openList}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              setQuery("");
              event.currentTarget.blur();
            }
          }}
          className={`${inputBase} pl-9`}
        />

        {open ? (
          <div className="absolute left-0 top-full z-[1000] mt-1 w-full min-w-[18rem] rounded-lg border border-agro-border bg-card shadow-xl">
            <ul id={listId} role="listbox" aria-label={label} className="max-h-64 overflow-y-auto p-1">
              {matches.length === 0 ? (
                <li className="px-3 py-2 text-sm text-ink-soft">{emptyLabel}</li>
              ) : (
                matches.map((option) => {
                  const active = option.value === value;
                  return (
                    <li key={option.value} role="presentation">
                      <button
                        type="button"
                        role="option"
                        aria-selected={active}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => pick(option.value)}
                        className={`flex w-full items-center justify-between gap-3 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-base-subtle focus-visible:bg-base-subtle focus-visible:outline-none ${
                          active ? "text-ink" : "text-ink-soft"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{option.label}</span>
                          {option.hint ? (
                            <span className="block truncate text-xs text-ink-faint">
                              {option.hint}
                            </span>
                          ) : null}
                        </span>
                        {active ? (
                          <CheckIcon className="h-4 w-4 shrink-0 text-agro-green" />
                        ) : null}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          </div>
        ) : null}
      </div>

      {!open && selected?.hint ? (
        <p className="mt-1 text-xs text-ink-faint">{selected.hint}</p>
      ) : null}
      {hint ? <p className="mt-1.5 text-xs text-ink-soft">{hint}</p> : null}
    </div>
  );
}
