"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/primitives";
import { SearchIcon } from "./icons";

// Keep the same page size and navigation pattern as Maquinaria.
export const PAGE_SIZE = 10;

type PaginationState = {
  page: number;
  pageCount: number;
  start: number;
  end: number;
  total: number;
  setPage: (page: number) => void;
};

export function usePagination<T>(items: T[]) {
  const [page, setPage] = useState(1);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const end = Math.min(currentPage * PAGE_SIZE, total);
  const rows = items.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  return { rows, page: currentPage, pageCount, start, end, total, setPage };
}

/**
 * Client-side search + pagination in one hook. Filters `items` by a
 * case-insensitive substring of `getText(item)` and slices the result into
 * pages of `PAGE_SIZE`, resetting to page 1 whenever the query changes.
 *
 * `getText` is read through a ref so callers may pass an inline mapper without
 * forcing the memo to recompute on every unrelated render.
 */
export function useFilteredPagination<T>(
  items: T[],
  getText: (item: T) => string,
) {
  const [query, setQueryState] = useState("");
  const [page, setPage] = useState(1);

  const getTextRef = useRef(getText);
  getTextRef.current = getText;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) =>
      getTextRef.current(item).toLowerCase().includes(q),
    );
  }, [items, query]);

  const total = filtered.length;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const end = Math.min(currentPage * PAGE_SIZE, total);
  const rows = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const setQuery = useCallback((next: string) => {
    setQueryState(next);
    setPage(1);
  }, []);

  return {
    query,
    setQuery,
    filtered,
    rows,
    page: currentPage,
    pageCount,
    start,
    end,
    total,
    setPage,
  };
}

/**
 * Search input with a magnifier icon, matching the dashboard's
 * `op-input` search pattern (used by Insumos, Mi Campo and Métricas).
 */
export function SearchField({
  value,
  onChange,
  placeholder = "Buscar…",
  label,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  label?: string;
  className?: string;
}) {
  return (
    <label className={`relative block w-full sm:max-w-sm ${className}`}>
      <span className="sr-only">{label ?? placeholder}</span>
      <span
        className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-faint"
        aria-hidden="true"
      >
        <SearchIcon className="h-4 w-4" />
      </span>
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="op-input w-full pl-9"
      />
    </label>
  );
}

export function Pager({
  page,
  pageCount,
  start,
  end,
  total,
  setPage,
  loading,
}: PaginationState & { loading: boolean }) {
  if (loading || total <= PAGE_SIZE) return null;
  return <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-5 text-sm text-ink-soft">
    <span>Mostrando {start}–{end} de {total}</span>
    <div className="flex items-center gap-3">
      <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</Button>
      <span>Página {page} de {pageCount}</span>
      <Button variant="secondary" disabled={page === pageCount} onClick={() => setPage(page + 1)}>Siguiente</Button>
    </div>
  </div>;
}
