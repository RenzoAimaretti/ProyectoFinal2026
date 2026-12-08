# Índice geoespacial del lote — decisión y evidencia

T3 de `odd/tasks/prisma-geo-index-audit.md` (S1, S3). Estrategia **B**: `box` nativo de PostgreSQL
con índice GiST, y una consulta real que lo usa. **Sin PostGIS.**

Fecha: 2026-12-02.

## Por qué `box` y no PostGIS

`Lot.polygon` es `JSONB` y sigue siéndolo. No se migró ningún dato: la columna nueva es derivada y
se puede reconstruir desde `polygon` en cualquier momento, así que el peor caso de esta decisión es
un `DROP` de dos objetos, no una pérdida de datos.

Lo que el índice resuelve es el **filtro grueso**: descartar por rectángulo envolvente antes de
mirar la geometría. El **test exacto** ya existía y ya estaba testeado en el dominio
(`LotPolygon`: GeoJSON `Polygon`, ≥3 posiciones distintas, anillo cerrado, sin auto-intersección,
rango lng/lat, área derivada). Agregar PostGIS habría duplicado esa lógica en SQL, con SRID,
conversión y una segunda fuente de verdad para el mismo dato.

## Cómo está hecho

1. **Columna derivada.** `"polygonBBox" box`, declarada en el modelo Prisma como
   `Unsupported("box")?` para que el esquema sepa que existe y el chequeo de drift siga en cero.
   Prisma no la expone en el cliente: se escribe por trigger y se lee por SQL crudo.
2. **Trigger.** `BEFORE INSERT OR UPDATE OF "polygon"`, calcula el bbox del anillo exterior
   (`"polygon"->'coordinates'->0`); `polygon` NULL guarda NULL. Está en la base, no en la
   aplicación, porque el bbox es dato derivado y ningún escritor puede olvidarse de mantenerlo:
   seed, scripts, SQL directo, futuros servicios.
3. **Índice.** `CREATE INDEX "Lot_polygonBBox_idx" ON "Lot" USING GIST ("polygonBBox")`.
4. **Backfill.** La migración refresca los polígonos existentes antes de crear el índice
   (`UPDATE "Lot" SET "polygon" = "polygon" WHERE "polygon" IS NOT NULL`, que dispara el trigger).
5. **Consulta.** `GET /lots?bbox=minLng,minLat,maxLng,maxLat`, opcional sobre la ruta existente.
   El adaptador resuelve ids con `$queryRaw` parametrizado (`Prisma.sql`, sin interpolación de
   texto) y luego relee con `findMany` **reaplicando el scope**, de modo que un error en la primera
   consulta no puede filtrar lotes de otra empresa ni de otro cliente.

## Evidencia medida

Base scratch con **6004 lotes**, consulta de viewport devolviendo 2 lotes:

| | Sin índice | Con índice |
|---|---|---|
| Plan | `Seq Scan` | `Bitmap Index Scan on Lot_polygonBBox_idx` + `Bitmap Heap Scan` |
| Filas descartadas por filtro | 6002 | 0 (el índice ya filtró) |
| Buffers compartidos | **299** | **3** |
| Tiempo de ejecución | 0.999 ms | 0.131 ms |

Los dos planes completos quedan capturados por `packages/backend/test/lot-bbox.integration.cjs`, que
los imprime en cada corrida. Ese script verifica además: el trigger llena el bbox al insertar, lo
refresca al cambiar el polígono, lo limpia al poner el polígono en NULL, el viewport devuelve
exactamente los lotes que solapan (incluido uno que solo toca el borde) y excluye el disjunto.

## Límites, dichos sin adorno

1. **La UI todavía no consume el parámetro.** El endpoint existe, está testeado y el índice se usa
   en las pruebas con volumen real, pero `packages/nextjs` sigue pidiendo todos los lotes de la
   finca para dibujar el mapa. Hasta que el mapa pida su viewport, la ganancia está **disponible,
   no realizada**. Es el trabajo inmediato siguiente, y es de front.
2. **El índice filtra por rectángulo, no por geometría exacta.** La consulta devuelve los lotes
   cuyo bbox solapa el viewport; un lote cuyo rectángulo solapa pero cuyo polígono no toca el área
   también aparece. Para un mapa eso es correcto (el cliente recorta al dibujar); para un cálculo
   de superficie no lo sería, y ahí sí haría falta el test exacto.
3. **Lotes sin polígono no aparecen en un viewport.** Es la semántica correcta: sin geometría no hay
   dónde dibujarlos.
4. **Sin `LIMIT`.** Un viewport que abarque todo el país devuelve todo. Hoy no es un problema; con
   volumen habría que paginar.
5. **`box` no maneja el antimeridiano.** Irrelevante para Argentina, no para una operación que
   cruce los 180°. Queda escrito para que nadie lo descubra con datos de otro país.
