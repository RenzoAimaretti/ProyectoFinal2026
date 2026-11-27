# Maquinaria — reorganización en pestañas

La vista de maquinaria apila 9 bloques en una sola página (`packages/nextjs/src/app/dashboard/maquinaria/page.tsx:279-547`) y crece de forma incremental con cada máquina, porque la flota se renderiza como grilla de tarjetas. Se reorganiza en cuatro pestañas, con la flota como tabla y el detalle en un drawer.

Rama: `feat/dashboard-sections` (cortada de `dev` @ `2acc65c`). PR contra `dev`.

## Specs

### S1 — Gestión de máquinas en forma de tabla

> Pestaña de gestion de maquinarias en forma de tabla

La flota deja de ser una grilla de tarjetas y pasa a una tabla con búsqueda y paginación en el cliente (ver S7), de modo que el alto de la página no dependa de la cantidad de máquinas. El detalle completo de una máquina —hoy contenido en su tarjeta— se abre en un drawer al seleccionar la fila.

### S2 — Uso por tarea

> Pestaña de uso por tarea

Agrupa el uso de maquinaria atado a tareas (`MachineUsage`), con filtros por tarea, máquina y rango de fechas.

### S3 — Historial, alertas y umbrales

> pestaña de historial de uso y alertas de mantenimiento, con configuracion de umbrales

Una pestaña con dos zonas: arriba lo accionable (alertas de mantenimiento por umbral superado) y abajo lo consultable (historial de uso con filtros y paginación). La configuración de umbrales vive en la misma pestaña como panel visible solo para ADMIN y SUPERVISOR.

### S4 — Consolidación por firma

> pestaña de consolidacion por cada firma.

Reporte agregado **por firma** (R019), visible solo para ADMIN y SUPERVISOR, igual que hoy.

### S5 — El combustible vive en *Uso*

Decisión del cliente (L2, punto 1): el combustible va en la pestaña de uso, junto al consumo por tarea. Deja de mostrarse duplicado —hoy aparece dentro de cada tarjeta de máquina (`page.tsx:388-406`) y otra vez como total aparte (`:480-499`).

### S6 — El uso de campo legado se elimina

Decisión del cliente (L2, punto 2): la tarjeta de "uso de campo legado" (`page.tsx:424-433`) se elimina. No se reubica.

### S7 — Paginación en el cliente

Decisión del cliente (L2, punto 3): la paginación de la tabla de máquinas y del historial se resuelve en el cliente sobre los datos ya cargados, sin cambios de contrato con el backend.

## Tasks

| ID | Tarea | Specs | Ruta | Commit |
|----|-------|-------|------|--------|
| T1 | Esqueleto de pestañas con visibilidad por rol; tabla de máquinas con búsqueda, paginación y drawer de detalle; alta de máquina y de tipo | S1, S7 | inline | 9e97da8 |
| T2 | Pestaña Uso: uso por tarea con filtros y el bloque de combustible, sin duplicar cifras | S2, S5 | inline | b7c73a4 |
| T3 | Pestaña Historial: alertas de mantenimiento arriba, historial filtrado abajo, umbrales admin en panel propio | S3, S7 | inline | 2658fca |
| T4 | Pestaña Consolidación por firma, solo ADMIN y SUPERVISOR | S4 | inline | f1aaa20 |
| T5 | Limpieza: eliminar la tarjeta de uso de campo legado y el estado asociado | S6 | inline | f1aaa20 |

## Fuera de alcance

Finanzas (tiene su propia ficha y sus propias decisiones pendientes); paginación del lado del servidor; cambios de contrato en la API; tipos de máquina nuevos más allá de lo que ya existe.

## Log

**L1 — Pedido original del usuario (verbatim).**

> La vista de maquinaria esta saturada de informacion y crece de manera incremental en base al numero de maquinarias
> Propongo:
> - Pestaña de gestion de maquinarias en forma de tabla
> - Pestaña de uso por tarea
> - pestaña de historial de uso y alertas de mantenimiento, con configuracion de umbrales
> - pestaña de consolidacion por cada firma.
>
> decime que te parece y depuramos un poco mas la idea de cada pestaña que propongo

**L2 — Depuración y decisiones del usuario.**

1. Combustible: **opción A** — va dentro de la pestaña *Uso*, junto al consumo por tarea.
2. Uso de campo legado: **se quita**.
3. Paginación: **en el cliente**.

**L3 — Aprobación.** El usuario aprobó la estructura y la depuración propuesta; el trabajo queda autorizado con las tres decisiones de L2 como restricciones.

**L4 — Cierre.** T1 a T5 implementadas y commiteadas en `feat/dashboard-sections`. Verificación por slice: build de Next.js con `/dashboard/maquinaria` prerenderizada, eslint limpio en la carpeta y 97 tests de `node --test` en verde (antes y después del borrado del legado, porque la aserción compartía caso con otras de uso que siguen intactas). Nada renderiza ya fuera de la pestaña activa.
