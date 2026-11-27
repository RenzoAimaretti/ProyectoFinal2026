# Finanzas — ordenar facturación y cobros, y completar cheques y eCheqs

La pestaña Facturación apila cuatro objetos distintos —facturas, cobros, cheques y eCheqs— con cuatro ciclos de carga independientes y tres formularios de alta (`packages/nextjs/src/app/dashboard/finanzas/facturacion-tab.tsx:108-162,229-235`). Además el eCheq no tiene formulario de alta en la UI: se puede conciliar y rechazar, pero no cargar.

Se trabaja en dos frentes, cada uno un PR.

Rama: `feat/dashboard-sections`. PR contra `dev`.

## Specs

### S1 — Facturación y cobros separados en secciones

> Ordenemos facturacion y cobros

La pestaña Facturación se divide en cuatro sub-secciones con su propia fila de pestañas: **Facturas**, **Cobros**, **Cheques**, **eCheqs**. Cada una muestra una sola tabla con sus acciones y su propio estado de carga. Las otras cinco pestañas de Finanzas (Tarifario, Gastos, Categorías, Sugerencias, Calculadora) no cambian.

### S2 — Situación de cobro a la vista

La sección Cobros abre con una franja de totales del período: **facturado**, **cobrado** y **pendiente**. Hoy el administrativo tiene que sumar a ojo entre dos tablas para saber cuánto falta cobrar.

### S3 — Los eCheqs conciliados no desaparecen

La sección eCheqs muestra la bandeja de **pendientes arriba** (ordenada por vencimiento, con marca de vencido) y los **ya conciliados abajo**. Un eCheq que desaparece al conciliarse no se puede auditar.

### S4 — Alta de eCheq en la UI

Existe un formulario de alta de eCheq, equivalente al de facturas y cheques, con los campos del backend: `code`, `issuer`, `amount`, `direction`, `dueDate` y notas opcionales. Hoy `create-forms.tsx` no exporta ningún `CreateEcheqForm` y la bandeja solo puede quedar vacía.

### S5 — Fotos privadas en cheques y eCheqs

> revisemos el funcionamiento de cheques y eCheqs permitiendo carga de fotos

Decisión del cliente (L2.1): las fotos se guardan **privadas** y se descargan por un endpoint autenticado que verifica la firma del usuario, igual que el comprobante de combustible (`packages/backend/src/entities/machine-activity/adapters/outbound/private-fuel-receipt.storage.ts:7-28`, `machine-activity.controller.ts:112-131`). No se usa la tabla `Photo`, que sirve sus archivos desde el estático público `/uploads` (`src/main.ts:18`).

Cantidad (L2.2): **dos fotos por cheque** (frente y dorso) y **una por eCheq**. Se valida el tipo real del archivo por firma binaria, no solo el MIME declarado (PNG, JPEG, WebP; PDF para eCheq).

### S6 — Auditoría completa de estados

> completa

Cada cambio de estado de un cheque o un eCheq queda registrado con: estado anterior, estado nuevo, usuario, fecha y motivo cuando corresponda. Hoy no queda rastro de cuándo ni quién movió un instrumento financiero.

### S7 — Motivo de rechazo en cheques

Rechazar un cheque exige y guarda un motivo, como ya hace el eCheq (`reject` con notas). Un rechazo sin motivo no es auditable.

### S8 — El cheque se vincula al cobro desde la UI

> si me parece bien que los cheques se reflejen en vinculos de pago

El alta de cheque y de eCheq permite referenciar un cobro de la misma firma, y el detalle del instrumento muestra el cobro vinculado. Cuando un cheque pasa a `COBRADO` sin cobro asociado, la app ofrece registrar el cobro **precargado** con sus datos, para confirmar. Nunca se crea un cobro automáticamente: eso duplicaría la liquidación de la factura.

Un eCheq `EMITIDO` no se vincula a un cobro, porque `Payment` modela solo dinero que entra. Decisión (L3): queda como registro propio hasta que exista el concepto de pago saliente.

### S9 — Detalle por instrumento

Cheques y eCheqs tienen un drawer de detalle donde viven la foto, el historial de estados y el cobro vinculado. Sin ese lugar no hay dónde mostrar S5, S6 ni S8.

## Tasks

| ID | Tarea | Specs | Frente |
|----|-------|-------|--------|
| T1 | Sub-pestañas en Facturación y cobros; una tabla por sección con su carga | S1 | A · 38e4020 |
| T2 | Franja de totales facturado / cobrado / pendiente | S2 | A · 38e4020 |
| T3 | eCheqs: pendientes arriba, conciliados abajo | S3 | A · 38e4020 |
| T4 | Formulario de alta de eCheq | S4 | A · 38e4020 |
| T5 | Auditoría: tabla de cambios de estado, servicio y exposición en el detalle | S6, S7 | B · 2bf0f0c |
| T6 | Fotos privadas: storage, validación por firma, endpoint autenticado, 2 por cheque y 1 por eCheq | S5 | B · 2bf0f0c |
| T7 | Drawer de detalle del instrumento con foto, historial y cobro | S9, S8 | B · 016d8b9 |
| T8 | Vínculo a cobro en el alta y oferta de cobro precargado al pasar a COBRADO | S8 | B · 874e727 |

## Fuera de alcance

Pagos salientes a proveedores; la tabla `Photo` y su estático público; Maquinaria; cambios en Maquinaria; backend de facturas, cobros y cheques salvo lo que exijan S5 a S8.

## Log

**L1 — Pedido original del usuario (verbatim).**

> En cuanto al modoulo de finanzas:
> - Ordenemos facturacion y cobros
> - revisemos el funcionamiento de cheques y eCheqs permitiendo carga de fotos

**L2 — Decisiones del usuario (verbatim, numeradas por el padre).**

1. Fotos privadas con descarga autenticada: **Sí**
2. Cantidad de fotos: **"Me parece correcta la cantidad que sugeris"** — dos por cheque, una por eCheq
3. Auditoría: **completa**
4. **PR por frente**

**L3 — Decisión del padre, declarada al cliente.** Un eCheq `EMITIDO` no se vincula a ningún cobro porque `Payment` modela solo entradas de dinero; queda como registro propio hasta que exista el concepto de pago saliente. Si el cliente prefiere ocultar la opción `EMITIDO` hasta entonces, se cambia en un punto.

**L4 — Cierre del frente A.** Sub-pestañas, franja de totales, eCheqs conciliados y alta de eCheq (`38e4020`). El padre corrigió el cálculo antes de commitear: "cobrado" sumaba también los cobros informales, lo que hacía bajar el pendiente de facturas impagas. Ahora el pendiente descuenta solo lo imputado a facturas.

**L5 — Cierre del frente B.** Auditoría transaccional y fotos privadas (`2bf0f0c`), drawer con foto, historial y cobro (`016d8b9`), y vínculo del cobro creado desde el cheque (`874e727`). Migración aditiva: dos columnas, una tabla, dos índices, cero `DROP`.

**L6 — Verificación por HTTP, no solo unitaria.** Contra el backend levantado: vincular cobro 200, subir foto 201, bajar foto con token 200, **bajar foto sin token 401**, rechazar sin motivo 400, rechazar con motivo 200, e historial devolviendo `EN_CARTERA → RECHAZADO` con motivo y actor. Esto cierra el hueco de "ningún endpoint financiero se ejercitó por HTTP" que quedó anotado en el cierre del módulo anterior.

**L7 — Fuera de alcance, pendiente de decisión.** Un eCheq `EMITIDO` es dinero que sale y hoy no tiene contraparte contable: `Payment` solo modela entradas y no existe el concepto de proveedor. Para cerrarlo hace falta decidir si se agrega pago saliente con entidad de proveedor, o si el `EMITIDO` queda como registro propio.
