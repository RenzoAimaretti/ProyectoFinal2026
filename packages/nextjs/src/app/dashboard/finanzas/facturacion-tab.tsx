"use client";

import { useState } from "react";
import { useAuth } from "@/components/ui/auth";
import { Alert } from "@/components/ui/feedback";
import { isApproverRole } from "@/components/ui/nav";
import { TabButton } from "@/components/ui/primitives";
import { FacturasSection } from "./facturas-section";
import { CobrosSection } from "./cobros-section";
import { ChequesSection } from "./cheques-section";
import { EcheqsSection } from "./echeqs-section";

type BillingSection = "facturas" | "cobros" | "cheques" | "echeqs";
const sections: { id: BillingSection; label: string }[] = [
  { id: "facturas", label: "Facturas" }, { id: "cobros", label: "Cobros" },
  { id: "cheques", label: "Cheques" }, { id: "echeqs", label: "eCheqs" },
];

export function FacturacionTab() {
  const { user, ready } = useAuth();
  const [active, setActive] = useState<BillingSection>("facturas");
  if (!ready) return <p className="text-sm text-ink-soft">Cargando sesión…</p>;
  if (!isApproverRole(user?.role)) return <Alert tone="error">No tenés permisos para consultar las finanzas.</Alert>;
  return <div className="space-y-5">
    <div className="-mx-1 overflow-x-auto px-1 pb-1" role="tablist" aria-label="Secciones de facturación">
      <div className="flex w-max min-w-full gap-1">
        {sections.map(({ id, label }) => <TabButton key={id} active={active === id} onClick={() => setActive(id)}>{label}</TabButton>)}
      </div>
    </div>
    {active === "facturas" && <FacturasSection />}
    {active === "cobros" && <CobrosSection />}
    {active === "cheques" && <ChequesSection />}
    {active === "echeqs" && <EcheqsSection />}
  </div>;
}
