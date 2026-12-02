# Prisma audit — Sprint 5

Auditoría del esquema, las migraciones y el cliente generado de `packages/backend`.
Alcance y decisiones: `odd/tasks/prisma-geo-index-audit.md` (S1, S4).

**Fecha**: 2026-10-08. **Base**: `dev` = `a79ffef`. **Runtime**: Node 26.1.0, pnpm 9.15.1,
Prisma 7.8.0, PostgreSQL 16 (`postgres:16-alpine`, base efímera en un contenedor desechable).

**Método**: lo que se ejecutó está en "Verificación ejecutada" con su salida. Lo que se leyó
está citado con `archivo:línea`. Ningún hallazgo se apoya en suposiciones sobre el
comportamiento de Prisma.

Estado del esquema al auditar: 41 modelos, 25 migraciones, generator `prisma-client` con
`output = "./generated"`, datasource `postgresql` sin `url` (la URL se resuelve en
`prisma.config.ts` vía `process.env["DATABASE_URL"]` + `dotenv/config`).

## Resumen

| # | Hallazgo | Severidad | Costo |
|---|---|---|---|
| F1 | 8 migraciones con fecha futura: el orden lexicográfico deja de reflejar el orden de escritura | Alta | Bajo |
| F2 | Sin `datasource.shadowDatabaseUrl`: la reproducibilidad no se puede verificar con el config del repo | Media-alta | Bajo |
| F3 | Cliente Prisma generado versionado (49 archivos, 4.2 MB) sin regeneración automática | Media-alta | Bajo |
| F4 | `db:reset` borra la base sin ninguna guarda | Media | Bajo |
| F5 | Regenerar cambia el fin de línea de los 49 archivos bajo `core.autocrlf=true` | Media | Bajo |
| F6 | Los comandos Prisma dependen del cwd por `dotenv/config` | Informativa | Nulo |
| — | Reproducibilidad desde base vacía, drift y seed idempotente | **Verde** | — |

## Verificación ejecutada

Todo contra una base efímera creada para la auditoría (`audit_scratch`), nunca contra la base
de desarrollo.

| Chequeo | Comando | Resultado |
|---|---|---|
| Esquema válido | `prisma validate` | `The schema at prisma\schema.prisma is valid` |
| Aplicación desde cero | `prisma migrate deploy` (base vacía) | `All migrations have been successfully applied` — 25/25 |
| Drift migraciones ↔ esquema | `prisma migrate diff --from-migrations … --to-schema … --exit-code` | `No difference detected`, exit **0** |
| Seed idempotente | `prisma db seed` ×2 | Conteos idénticos tras la segunda corrida: `Tenant=1 Company=1 User=2 Farm=2 Lot=7`; demo `clients=2 inputs=5 laborTypes=6 farms=2 lots=7 tasks=12 dailyReports=5 stocks=10` |
| Determinismo del cliente | `prisma generate` + `git diff --numstat` | Sin cambios de contenido (`numstat` vacío); 49 archivos cambian solo de fin de línea → F5 |

**Conclusión de la verificación**: las 25 migraciones describen el esquema exactamente. No hay
drift. El seed es idempotente en la práctica, no solo en el comentario del archivo. Regenerar el
cliente produce contenido idéntico. La base está sana; los hallazgos son de proceso, no de datos.

La verificación del `diff` **no corre con el config del repo**: `prisma migrate diff
--from-migrations` en Prisma 7 exige `datasource.shadowDatabaseUrl`, que `prisma.config.ts` no
declara (F2). Se ejecutó con un config temporal equivalente, borrado después.

## F1 — Migraciones fechadas en el futuro rompen el orden

**Severidad: alta.** No es cosmético: decide el orden de aplicación.

8 de las 25 carpetas tienen timestamp posterior a la fecha de esta auditoría:

```
20261117120000_add_finanzas_multifirma
20261118120000_add_echeq_debitado
20261119120000_add_payment_usd_rate
20261123090000_add_tariffs
20261123100000_add_daily_report_valuations
20261123110000_add_expenses
20261124120000_instrument_status_history_private_photos
20261124130000_instrument_invoice_intent
```

Prisma aplica las migraciones en el orden lexicográfico del nombre de carpeta. Los timestamps
existen para que ese orden coincida con el orden de escritura. Con fechas futuras la equivalencia
se rompe: una migración creada hoy (`20261008…`) ordena **antes** de las ocho de noviembre, así
que en una base limpia se aplica primero aunque se haya escrito después y pueda depender de
objetos que introdujeron ellas.

En una base ya migrada el síntoma no aparece, y por eso es peligroso: el problema estalla en el
próximo `migrate deploy` sobre un entorno limpio — staging, la máquina de un compañero, o el
service container de CI que propone T4 — nunca en la máquina de quien la escribió.

Los nombres aplicados **no se renombran**: `_prisma_migrations` guarda checksums y renombrar
convierte cada entorno migrado en drift.

**Remediación**: crear cada migración nueva con `prisma migrate dev --create-only` y renombrar la
carpeta a un timestamp mayor que `20261124130000`, hasta que la realidad alcance a esas fechas.
Dejar la regla escrita donde se lea antes de migrar. Verificar con el chequeo de drift de arriba.

## F2 — Sin `shadowDatabaseUrl`, la reproducibilidad no se puede verificar

**Severidad: media-alta.** Bloquea la herramienta que detecta migraciones que no describen el
esquema.

Evidencia (ejecutada). Con el config del repo:

```
$ prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma
Error: You must set `datasource.shadowDatabaseUrl` in your `prisma.config.ts`
       if you want to diff a migrations directory.
```

`prisma.config.ts` declara `datasource: { url }` y nada más. La consecuencia es doble:

1. **Nadie puede auditar el historial de migraciones** sin editar la configuración antes. El
   chequeo de drift queda fuera del alcance de cualquiera que no sepa este detalle.
2. Expone una restricción real para los entornos que elija T4: `migrate dev` crea una base shadow
   en el mismo servidor y necesita privilegio `CREATEDB`; `migrate deploy` no lo necesita. Con un
   rol restringido, `migrate dev` no funciona ahí — lo cual está bien, pero debe ser una decisión
   y no una sorpresa.

**Remediación**: declarar `shadowDatabaseUrl` en `prisma.config.ts` apuntando a una variable
propia (`SHADOW_DATABASE_URL`), con un valor por defecto local. Convierte el chequeo de drift en
un comando que cualquiera puede correr, y es el único cambio que hace verificable todo lo demás.

Hoy el efecto es que el chequeo **pasa** —`No difference detected`— solo porque se ejecutó con
un config temporal. Con el config del repo, el mismo chequeo falla por configuración, no por
drift. Esa diferencia entre "no hay diferencias" y "no pude preguntar" es exactamente el tipo de
agujero que una auditoría tiene que cerrar.

## F3 — El cliente generado está versionado y nada lo regenera

**Severidad: media-alta.** Afecta a cada cambio de esquema y a cada PR.

Evidencia (ejecutada): `git ls-files packages/backend/prisma/generated | wc -l` → **49** archivos
versionados; `du -sh` → **4.2 MB**; `git check-ignore` → no ignorado. Ningún `package.json` define
`postinstall`, `prepare` ni `prisma:*`; los únicos scripts de base son `db:seed` y `db:reset`.

Esto **no fue un accidente**: `odd/tasks/sprint4-rentabilidad-indexacion.md:54` lo registró como
decisión consciente (38 archivos entonces, 49 ahora). La auditoría no re-litiga la decisión;
señala su costo actual:

1. Un cambio de `schema.prisma` sin `prisma generate` deja el cliente viejo en el árbol: el código
   compila y ejecuta contra un cliente que no conoce el campo nuevo. Falla en runtime, no en el
   typecheck.
2. Cada PR que toca el esquema arrastra megabytes de código generado y el diff real queda escondido.
3. Con ~20 ramas de feature vivas, dos ramas que toquen el esquema generan conflictos en archivos
   que nadie debería editar a mano.

**Remediación** (mantiene la decisión, elimina el riesgo): script `prisma:generate` en
`packages/backend/package.json` para que el comando exista y sea descubrible, y en el pipeline de
T4 un chequeo `prisma generate && git diff --exit-code -- prisma/generated`, que es correcto porque
compara contenido, no sistema de archivos (ver F5).

## F4 — `db:reset` borra la base sin guarda

**Severidad: media.** Hoy es local; con staging (T4) deja de serlo.

`packages/backend/package.json`:

```
"db:reset": "prisma migrate reset --force && prisma db seed"
```

`--force` existe para saltear la confirmación interactiva. El script no mira a qué base apunta
`DATABASE_URL`: en una máquina donde esa variable apunte a staging, un `db:reset` lo vacía sin
preguntar.

**Remediación**: rechazar la ejecución cuando el host de `DATABASE_URL` no sea local
(`localhost`/`127.0.0.1`) o cuando `NODE_ENV=production`. Cinco líneas, elimina la clase entera
de accidente.

## F5 — Regenerar cambia el fin de línea de los 49 archivos

**Severidad: media.** Rompe cualquier guarda que use `git status` en vez de `git diff`.

Evidencia (ejecutada). Tras `prisma generate`, `git status --porcelain` reporta los 49 archivos
como modificados, mientras `git diff --numstat` no reporta ni una línea de cambio de contenido.
La causa: `core.autocrlf=true` en esta máquina y el generador escribiendo LF.

Consecuencias:

- Una guarda basada en `git status` da un falso positivo de 4.2 MB y es inusable.
- Una guarda basada en `git diff --exit-code` es correcta: git normaliza los fines de línea al
  comparar. Es la que hay que usar (F3).
- Cualquier `.gitattributes` futuro debería fijar `packages/backend/prisma/generated/** text eol=lf`
  para que el árbol no dependa de la configuración de cada máquina.

Esto también explica por qué `odd/tasks/backend-multifirma-technical-debt.md:131` pudo registrar
un `git status` vacío y aun así hoy no estarlo: el resultado depende del estado de fin de línea
del árbol en ese momento, no del contenido generado.

## F6 — Los comandos Prisma dependen del cwd

`prisma.config.ts` importa `dotenv/config`, que carga el `.env` del directorio de trabajo. El
config vive en `packages/backend/`, así que `prisma` debe ejecutarse desde ahí
(`pnpm --filter backend exec prisma …`). Desde la raíz del monorepo falla por `DATABASE_URL`
ausente, con un mensaje que no sugiere la causa.

Informativo, pero es una hora perdida para el próximo que entre al repo. Se resuelve solo cuando
T4 documente los comandos.

## Recomendaciones, en orden

1. **Declarar `shadowDatabaseUrl`** (F2). Es el cambio que habilita verificar todo lo demás y
   convierte el chequeo de drift en un comando de una línea.
2. **Agregar `prisma:generate`** a `packages/backend/package.json` (F3). Barato y descubrible.
3. **Guardar `db:reset`** contra hosts no locales (F4). Antes de que exista staging.
4. **Regla de timestamps** para migraciones nuevas (F1). Aplica ya, en esta misma tarea: T2 y T3
   crean migraciones y deben nacer después de `20261124130000`.
5. **`git diff --exit-code`** como guarda, nunca `git status` (F5).

Ninguna de estas recomendaciones se aplica en esta tarea: T1 solo audita. La única que condiciona
el trabajo posterior es la 4, porque T2 y T3 crean migraciones.
