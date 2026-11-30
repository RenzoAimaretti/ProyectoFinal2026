"use client";

import { useState } from "react";
import { Button } from "@/components/ui/primitives";

// Keep the same page size and navigation pattern as Maquinaria.
export const FINANZAS_PAGE_SIZE = 10;

type PaginationState = {
  page: number;
  pageCount: number;
  start: number;
  end: number;
  total: number;
  setPage: (page: number) => void;
};

export function useFinanzasPagination<T>(items: T[]) {
  const [page, setPage] = useState(1);
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / FINANZAS_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const start = total === 0 ? 0 : (currentPage - 1) * FINANZAS_PAGE_SIZE + 1;
  const end = Math.min(currentPage * FINANZAS_PAGE_SIZE, total);
  const rows = items.slice((currentPage - 1) * FINANZAS_PAGE_SIZE, currentPage * FINANZAS_PAGE_SIZE);
  return { rows, page: currentPage, pageCount, start, end, total, setPage };
}

export function FinanzasPager({ page, pageCount, start, end, total, setPage, loading }: PaginationState & { loading: boolean }) {
  if (loading || total <= FINANZAS_PAGE_SIZE) return null;
  return <div className="flex flex-wrap items-center justify-between gap-3 px-5 pb-5 text-sm text-ink-soft">
    <span>Mostrando {start}–{end} de {total}</span>
    <div className="flex items-center gap-3">
      <Button variant="secondary" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</Button>
      <span>Página {page} de {pageCount}</span>
      <Button variant="secondary" disabled={page === pageCount} onClick={() => setPage(page + 1)}>Siguiente</Button>
    </div>
  </div>;
}
