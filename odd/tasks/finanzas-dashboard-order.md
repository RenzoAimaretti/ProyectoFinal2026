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

### S10 — Un cobro registrado se puede corregir

> Los cobros una vez registrados no pueden corregirse

`PATCH /payments/:id` permite corregir importe, fecha, medio, notas y la factura imputada. El tipo (facturado/informal) y el cliente no se editan: cambiarlos no es corregir un cobro, es un nuevo hecho económico.

La liquidación se recalcula en una transacción que bloquea **todas** las facturas afectadas —la anterior y la nueva— en orden determinístico para que dos ediciones concurrentes no se traben.

Decisión del cliente (L8): si al corregir el cobro la factura deja de estar cubierta, **vuelve a `EMITIDA`**. Y ese cambio de estado de factura se registra en `InstrumentStatusChange` con `instrument = 'INVOICE'`, actor y motivo, porque una factura que se destilda sola y sin rastro es peor que una mal cobrada.

### S11 — El monto se autocompleta con el saldo de la factura

> ademas el monto deberia autocompletarse con el de la factura (con la posibilidad de ser corregido)

Al elegir una factura, el importe se precarga con su **saldo pendiente** (total menos los cobros ya imputados) y sigue siendo editable. Al editar un cobro, el saldo excluye ese mismo cobro, para no ofrecer un importe que se incluya a sí mismo.

Decisión del cliente (L8): saldo pendiente, no total de la factura.

### S12 — Un cheque o eCheq se carga contra una factura

> echeqs no se esta vinculando a las facturas que tenemos ni se autocompleta el monto

El alta de cheque y de eCheq acepta una **factura** opcional (`invoiceId`), que expresa **a qué factura va destinado** el instrumento. Al elegirla, el importe se autocompleta con su saldo pendiente y queda editable.

**Corrección de diseño (L10):** cargar un cheque o un eCheq **no crea un cobro ni marca la factura como cobrada**. Entregar un cheque no es que la plata haya entrado: el cobro se registra cuando el instrumento efectivamente se cobra o acredita, que es el flujo que ya existe al pasar a `COBRADO`/`ACREDITADO`. Crear el cobro al cargarlo adelantaría un hecho económico que todavía no ocurrió.

Por eso el instrumento guarda dos referencias distintas: la **factura** que pretende cubrir (`invoiceId`, intención) y el **cobro** con el que efectivamente entró la plata (`paymentId`, hecho). `invoiceId` y `paymentId` son independientes.

### S13 — El detalle del instrumento es descubrible

> echeqs y cheqs no estan permitiendo la carga de imagenes

La carga de fotos existe en el drawer, pero llegar a ella depende de que el usuario adivine que la fila es clickeable. Cada fila de cheques y eCheqs expone una acción explícita **Ver detalle** además del click en la fila. Antes de tocar el flujo de archivos, hay que reproducir si la carga falla o si el problema es solo el acceso al drawer, y reportar cuál de las dos cosas es.

### S14 — Factura de destino y cobro vinculado son excluyentes en la UI

> si se alterna entre factura de destino/cobro vinculado se deseleccione la otra opcion para que se limpie el importe y se actualice con el nuevo

Elegir una factura de destino limpia el cobro vinculado y recalcula el importe con el saldo de esa factura. Elegir un cobro limpia la factura de destino y recalcula el importe con el del cobro. Nunca quedan los dos seleccionados a la vez.

### S15 — El cobro que nace de un cheque no puede cambiar de cliente

> cuando el cheque se marca como cobrado, que permite cambiar la firma correspondiente, lo cual no deberia ser posible

Al marcar un cheque `COBRADO` se ofrece registrar el cobro. Ese formulario hoy es el de cobro completo, con selector de cliente y de factura editables: se puede reasignar el cobro a otro cliente y con eso cambiar de qué firma responde la plata.

El cobro originado en un cheque debe nacer **fijado** al cliente del cheque (resuelto por su factura de destino) y a su importe, sin selectores que permitan desviarlo. La única decisión del usuario es confirmar o no.

Además, el backend rechaza vincular un cobro cuyo cliente no coincida con el de la factura de destino del instrumento: la restricción no puede vivir solo en la interfaz.

### S16 — Los selectores solo ofrecen lo que sigue vivo

> El desplegable de facturas de destino o cobros vinculados, muestra opciones que ya fueron cobradas/cerradas

El selector de **factura de destino** ofrece solo facturas no anuladas y con saldo pendiente: una factura ya `COBRADA` o `ANULADA` no es un destino válido. El selector de **cobro vinculado** ofrece solo cobros que todavía no están vinculados a otro instrumento, porque un cobro no puede pagar dos cosas.

### S17 — Las fotos se cargan al dar de alta

> el form no tiene ningun campo para subir los archivos de las fotos con la camara o importandolos

Los formularios de alta de cheque y de eCheq permiten adjuntar las fotos en el momento de la carga, no solo después desde el drawer: dos casilleros para cheque (frente y dorso) y uno para eCheq (comprobante). El campo acepta **cámara** en dispositivos móviles (`capture`) además de importar un archivo existente. Si el instrumento se crea pero una foto falla, el instrumento queda y el error de la foto se muestra: no se pierde el alta.

### S18 — El eCheq también ofrece el cobro al acreditarse

> en los echeqs, no se esta completando el formulario de cobros igual que pasaba con los cheques normales a la hora de registrar el cobro

Al acreditar un eCheq `RECIBIDO` se ofrece registrar el cobro con la misma confirmación fija que el cheque: cliente resuelto por la factura de destino, importe del eCheq y método `ECHEQ`, todo de solo lectura. La asimetría entre cheques y eCheqs fue un defecto de implementación, no una decisión.

### S19 — Paginación en todos los listados de facturación y cobros

> Agregale paginaciona a todos los listados de facturacion y cobros

Las cuatro secciones —Facturas, Cobros, Cheques y eCheqs, incluida la tabla de conciliados— paginan **en el cliente**, con el mismo tamaño de página que Maquinaria y un paginador que indica el rango visible y el total. La paginación se implementa como una pieza reutilizable dentro de Finanzas: no se modifica `components/ui/table.tsx`, que comparten otras pantallas.

Al filtrar o buscar, la paginación vuelve a la primera página: quedarse en la página 4 de un resultado que ahora tiene una sola página muestra una tabla vacía sin explicación.

Un listado vacío por filtro se distingue de uno vacío por falta de datos, como ya ocurre en el resto del módulo.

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
| T9 | Editar cobro con recálculo de liquidación, reversión a EMITIDA y auditoría; precarga del saldo pendiente | S10, S11 | B | — |
| T10 | Alta de cheque/eCheq contra una factura (`invoiceId`), con autocompletado del saldo; sin crear cobro | S12 | C | df0e47d |
| T11 | Acción explícita Ver detalle por fila y diagnóstico de la carga de fotos | S13 | C | · df0e47d |
| T12 | Exclusión mutua factura/cobro con recálculo del importe | S14 | D | — |
| T13 | Cobro originado en un cheque con cliente fijo, y rechazo del vínculo incoherente en el backend | S15 | D | 6986ca7 |
| T14 | Selectores de factura y cobro limitados a lo que sigue vivo | S16 | E | 7987474 |
| T15 | Fotos en el alta, con cámara o archivo | S17 | E | 7987474 |
| T16 | Oferta de cobro al acreditar un eCheq, igual que el cheque | S18 | E | 7987474 |
| T17 | Paginación reutilizable en los cuatro listados de facturación y cobros | S19 | F | — |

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

**L8 — Requisitos nuevos del cliente (verbatim).**

> Los cobros una vez registrados no pueden corregirse, y ademas el monto deberia autocompletarse con el de la factura (con la posibilidad de ser corregido)

Decisiones tomadas por el cliente sobre las dos consecuencias contables:
1. Si la corrección deja la factura sin cubrir: **que vuelva a EMITIDA**.
2. El autocompletado usa el **saldo pendiente** de la factura, no su total.

**L9 — Defectos reportados por el cliente (verbatim).**

> echeqs no se esta vinculando a las facturas que tenemos ni se autocompleta el monto
> echeqs y cheqs no estan permitiendo la carga de imagenes

Diagnóstico del padre antes de tocar código: el alta de eCheq ofrece un selector de **cobro**, no de factura, y el importe es un campo libre; el autocompletado que existe es el del formulario de cobro (L8). Y la carga de fotos existe en el drawer, al que se llega solo clickeando la fila, sin acción visible que lo anuncie.

**L10 — Corrección del padre sobre S12.** El spec original de T10 creaba el cobro al cargar el instrumento. Es un error contable: un cheque entregado no es plata cobrada, y la factura quedaría `COBRADA` antes de que el dinero exista. Corregido: el instrumento referencia la factura como intención y el cobro se sigue creando al cobrarse. Además el worker detectó que las respuestas de detalle **omiten las claves de fotos**, por lo que al reabrir el drawer una foto existente no aparece: eso explica el reporte del cliente sobre las imágenes.

**L11 — Defectos reportados por el cliente (verbatim).**

> Necesitamos que si se alterna entre factura de destino/cobro vinculado se deseleccione la otra opcion para que se limpie el importe y se actualice con el nuevo
> El problema de la vinculacion que marque antes es respecto a cuando el cheque se marca como cobrado, que permite cambiar la firma correspondiente, lo cual no deberia ser posible

El padre aclaró el segundo: al marcar un cheque como cobrado se abre el formulario de cobro completo, con selector de cliente y de factura editables, lo que permite reasignar el cobro a otro cliente y con eso cambiar de firma.

**L12 — Defectos reportados por el cliente (verbatim).**

> El desplegable de facturas de destino o cobros vinculados, muestra opciones que ya fueron cobradas/cerradas, ademas el form no tiene ningun campo para subir los archivos de las fotos con la camara o importandolos.
> en los echeqs, no se esta completando el formulario de cobros igual que pasaba con los cheques normales a la hora de registrar el cobro

El tercero es una asimetría del padre: la confirmación fija de S15 se implementó solo para cheques.

**L13 — Pedido del cliente (verbatim).**

> Agregale paginaciona a todos los listados de facturacion y cobros
