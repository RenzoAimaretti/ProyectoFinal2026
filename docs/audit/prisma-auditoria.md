# Prisma audit — Sprint 5

Auditoría del esquema, las migraciones y el cliente generado de `packages/backend`.
Alcance y decisiones: `odd/tasks/prisma-geo-index-audit.md` (S1, S4).

**Fecha**: 2026-12-02. **Base**: `dev` = `a79ffef`. **Runtime**: Node 26.1.0, pnpm 9.15.1,
Prisma 7.8.0, PostgreSQL 16 (`postgres:16-alpine`, base efímera en un contenedor desechable).

> **Corrección.** La primera versión de este informe (commit `60435ec`) afirmaba que 8 migraciones
> estaban fechadas en el futuro y que eso rompía el orden de aplicación. **Era falso.** Tomé como
> fecha actual el `page_last_edited_at` que devolvió Notion (2026-10-08) en lugar del reloj del
> sistema, que marca 2026-12-02 y coincide con la fecha de los commits. Las carpetas de noviembre
> están en el pasado. El hallazgo se reemplazó por la verificación real, abajo, contrastada contra
> el historial de git. Lo dejo escrito porque un informe de auditoría que borra en silencio sus
> errores no sirve para auditar nada.

**Método**: lo que se ejecutó está en "Verificación ejecutada" con su salida. Lo que se leyó está
citado con `archivo:línea`.

Estado del esquema al auditar: 41 modelos, 25 migraciones, generator `prisma-client` con
`output = "./generated"`, datasource `postgresql` sin `url` (la URL se resuelve en
`prisma.config.ts` vía `process.env["DATABASE_URL"]` + `dotenv/config`).

## Resumen

| # | Hallazgo | Severidad | Costo |
|---|---|---|---|
| F1 | Sin `datasource.shadowDatabaseUrl`: la reproducibilidad no se puede verificar con el config del repo | Media-alta | Bajo |
| F2 | Cliente Prisma generado versionado (49 archivos) sin regeneración automática | Media-alta | Bajo |
| F3 | `db:reset` borra la base sin ninguna guarda | Media | Bajo |
| F4 | Regenerar cambia el fin de línea de los 49 archivos bajo `core.autocrlf=true` | Media | Bajo |
| F5 | Los comandos Prisma dependen del cwd por `dotenv/config` | Informativa | Nulo |
| F6 | **Aislamiento de tenant incompleto al resolver el cliente** (5 módulos) | Media-alta | Medio |
| V1 | Orden de migraciones | **Verde** | — |
| V2 | Reproducibilidad desde base vacía, drift y seed idempotente | **Verde** | — |

## Verificación ejecutada

Todo contra bases efímeras creadas para la auditoría, nunca contra la base de desarrollo.

| Chequeo | Comando | Resultado |
|---|---|---|
| Esquema válido | `prisma validate` | `The schema at prisma\schema.prisma is valid` |
| Aplicación desde cero | `prisma migrate deploy` (base vacía) | `All migrations have been successfully applied` — 25/25 |
| Drift migraciones ↔ esquema | `prisma migrate diff --from-migrations … --to-schema … --exit-code` | `No difference detected`, exit **0** |
| Drift tras la migración de índices | idem, con la migración `20261202153555_add_list_query_indexes` incluida | `No difference detected`, exit **0** |
| Seed idempotente | `prisma db seed` ×2 | Conteos idénticos tras la segunda corrida: `Tenant=1 Company=1 User=2 Farm=2 Lot=7`; demo `clients=2 inputs=5 laborTypes=6 farms=2 lots=7 tasks=12 dailyReports=5 stocks=10` |
| Determinismo del cliente | `prisma generate` + `git diff --numstat` | 1 archivo, 1 línea de contenido real (`internal/class.ts`, el datamodel embebido) — ver F4 |

**Conclusión de la verificación**: las migraciones describen el esquema exactamente, antes y
después de la migración de índices de esta tarea. No hay drift. El seed es idempotente en la
práctica, no solo en el comentario del archivo. La base está sana; los hallazgos son de proceso,
no de datos.

La verificación del `diff` **no corre con el config del repo**: `prisma migrate diff
--from-migrations` en Prisma 7 exige `datasource.shadowDatabaseUrl`, que `prisma.config.ts` no
declara (F1). Se ejecutó con un config temporal equivalente, borrado después.

## V1 — Orden de migraciones: sin problemas

Prueba: para cada una de las 25 carpetas, la fecha en que se agregó al repositorio
(`git log --diff-filter=A`), contrastada contra el timestamp del nombre.

La secuencia es monotónica. El orden lexicográfico de las carpetas coincide con el orden real de
autoría, de `20260922…` (agregada el 2026-09-22) a `20261124130000…` (agregada el 2026-11-30).
No hay ninguna migración agregada después con un timestamp anterior a una ya aplicada.

Dos anomalías menores, sin consecuencia sobre el orden:

1. `20261018240000_add_machine_usage_work_date` usa la hora `24:00:00`, que no es un instante
   válido. Ordena bien porque el orden es lexicográfico, pero el nombre no es un timestamp.
2. Varias carpetas llevan un timestamp anterior a la fecha del commit que las agregó:
   `20260925120000…` se agregó el 09-24, `20261017170500…` el 10-18, `20261124120000…` el 11-27 y
   `20261124130000…` el 11-30. Los timestamps son escritos a mano, no generados por la herramienta.

De (2) se sigue lo único que importa operativamente: **el nombre de la carpeta no prueba el orden
de autoría; el historial de git sí.** Quien escriba una migración a mano puede equivocarse en el
timestamp y no notarlo hasta que alguien aplique desde cero. La guarda barata es no renombrar
nunca una migración y dejar que `migrate dev` estampe la fecha.

## F1 — Sin `shadowDatabaseUrl`, la reproducibilidad no se puede verificar

**Severidad: media-alta.** Bloquea la herramienta que detecta migraciones que no describen el
esquema.

Evidencia (ejecutada), con el config del repo:

```
$ prisma migrate diff --from-migrations prisma/migrations --to-schema prisma/schema.prisma
Error: You must set `datasource.shadowDatabaseUrl` in your `prisma.config.ts`
       if you want to diff a migrations directory.
```

`prisma.config.ts` declara `datasource: { url }` y nada más. Consecuencias:

1. **Nadie puede auditar el historial de migraciones** sin editar la configuración antes. El
   chequeo de drift queda fuera del alcance de quien no conozca este detalle.
2. Expone una restricción real para el entorno que elija T4: `migrate dev` crea una base shadow en
   el mismo servidor y necesita privilegio `CREATEDB`; `migrate deploy` no lo necesita. Con un rol
   restringido, `migrate dev` no funciona ahí — lo cual está bien, pero debe ser una decisión y no
   una sorpresa.

**Remediación**: declarar `shadowDatabaseUrl` en `prisma.config.ts` apuntando a una variable
propia (`SHADOW_DATABASE_URL`), con un valor por defecto local. Convierte el chequeo de drift en un
comando que cualquiera puede correr y hace verificable todo lo demás.

La distinción importa: hoy el chequeo **pasa** (`No difference detected`) solo porque se ejecutó
con un config temporal. Con el config del repo falla por configuración, no por drift. "No hay
diferencias" y "no pude preguntar" no son lo mismo, y confundirlos es precisamente lo que una
auditoría tiene que impedir.

## F2 — El cliente generado está versionado y nada lo regenera

**Severidad: media-alta.** Afecta a cada cambio de esquema y a cada PR.

Evidencia (ejecutada): `git ls-files packages/backend/prisma/generated | wc -l` → **49** archivos
versionados; `git check-ignore` → no ignorado. Ningún `package.json` define `postinstall`,
`prepare` ni `prisma:*`; los únicos scripts de base son `db:seed` y `db:reset`.

Esto **no fue un accidente**: `odd/tasks/sprint4-rentabilidad-indexacion.md:54` lo registró como
decisión consciente (38 archivos entonces, 49 ahora). La auditoría no re-litiga la decisión;
señala su costo:

1. Un cambio de `schema.prisma` sin `prisma generate` deja el cliente viejo en el árbol: el código
   compila y ejecuta contra un cliente que no conoce el campo nuevo. Falla en runtime, no en el
   typecheck.
2. Con ~20 ramas de feature vivas, dos ramas que toquen el esquema generan conflictos en archivos
   que nadie debería editar a mano.
3. El costo de diff es menor de lo que sugiere el conteo de archivos: agregar tres índices movió
   **un archivo y una línea** (F4 lo explica). El problema no es el volumen, es que el archivo
   generado entra en conflicto y que nadie garantiza que se regeneró.

**Remediación** (mantiene la decisión, elimina el riesgo): script `prisma:generate` en
`packages/backend/package.json` para que el comando exista y sea descubrible, y en el pipeline de
T4 un chequeo `prisma generate && git diff --exit-code -- prisma/generated`, que es correcto porque
compara contenido, no sistema de archivos (F4).

## F3 — `db:reset` borra la base sin guarda

**Severidad: media.** Hoy es local; con staging (T4) deja de serlo.

`packages/backend/package.json`:

```
"db:reset": "prisma migrate reset --force && prisma db seed"
```

`--force` existe para saltear la confirmación interactiva. El script no mira a qué base apunta
`DATABASE_URL`: en una máquina donde esa variable apunte a staging, un `db:reset` lo vacía sin
preguntar.

**Remediación**: rechazar la ejecución cuando el host de `DATABASE_URL` no sea local
(`localhost`/`127.0.0.1`) o cuando `NODE_ENV=production`. Cinco líneas, elimina la clase entera de
accidente.

## F4 — Regenerar cambia el fin de línea de los 49 archivos

**Severidad: media.** Rompe cualquier guarda que use `git status` en vez de `git diff`.

Evidencia (ejecutada). Tras `prisma generate`, `git status --porcelain` reporta los 49 archivos
como modificados, mientras `git diff --numstat` reporta **un** archivo y **una** línea de cambio de
contenido. La causa: `core.autocrlf=true` en esta máquina y el generador escribiendo LF.

Consecuencias:

- Una guarda basada en `git status` da un falso positivo de 49 archivos y es inusable.
- Una guarda basada en `git diff --exit-code` es correcta: git normaliza los fines de línea al
  comparar. Es la que hay que usar (F2).
- Un `.gitattributes` con `packages/backend/prisma/generated/** text eol=lf` haría que el árbol no
  dependa de la configuración de cada máquina.

También explica por qué `odd/tasks/backend-multifirma-technical-debt.md:131` pudo registrar un
`git status` vacío y hoy no estarlo: el resultado depende del estado de fin de línea del árbol en
ese momento, no del contenido generado.

## F5 — Los comandos Prisma dependen del cwd

`prisma.config.ts` importa `dotenv/config`, que carga el `.env` del directorio de trabajo. El
config vive en `packages/backend/`, así que `prisma` debe ejecutarse desde ahí
(`pnpm --filter backend exec prisma …`). Desde la raíz del monorepo falla por `DATABASE_URL`
ausente, con un mensaje que no sugiere la causa.

Informativo, pero es una hora perdida para el próximo que entre al repo.

## F6 — El aislamiento de tenant no se aplica al resolver el cliente

**Severidad: media-alta.** Riesgo item 2. No lo introduce esta tarea: lo encontró la verificación
independiente de T3, revisando el camino que T3 reutiliza. Baja de "alta" a "media-alta" después de
verificar la alcanzabilidad, que es lo que sigue.

Evidencia: `PrismaClientRepository.findClientIdByUserId` filtra solo por usuario
(`packages/backend/src/entities/client/adapters/outbound/prisma-client.repository.ts:57-64`):

```ts
const client = await this.prisma.client.findFirst({
  where: { userId },
  select: { id: true },
});
```

El `tenantId` del llamador viaja hasta `LotService.findAllForUser` y **ahí se descarta** para el rol
`PRODUCTOR`: `readLotsForClientUser` recibe solo `userId` y resuelve el cliente por esa única columna
(`lot.service.ts:53-76`). Si una fila `Client` de un tenant quedara apuntando a un usuario de otro,
ese usuario leería lotes ajenos. Las relaciones del esquema permiten esa inconsistencia.

No está en un solo lugar. Son cinco llamadores del mismo port:

| Módulo | Línea |
|---|---|
| `farm` | `farm.service.ts:51` |
| `lot` | `lot.service.ts:72` |
| `photo` | `photo.controller.ts:118` |
| `reception` | `reception.controller.ts:193` |
| `stock` | `stock.controller.ts:98` |

**Por qué no se arregla acá.** El arreglo correcto es cambiar la firma del port a
`findClientIdByUserId({ userId, tenantId })` y filtrar por ambos. Eso toca cinco módulos y sus cinco
specs, y exige un test de integración por módulo que hoy no existe. Arreglar solo `lot` dejaría el
sistema con cuatro endpoints inseguros y uno seguro: peor que el estado actual, porque sugiere una
garantía que no existe. Es una tarea propia, con su propio PR y su propia verificación.

**Remediación sugerida**: una migración de código, no de datos. Cambiar el port, filtrar por
`{ userId, tenantId }` en los cinco llamadores, y agregar a cada uno un test que inserte un cliente
del tenant B apuntando a un usuario del tenant A y afirme que la lectura devuelve vacío. Ese test
falla hoy: es la prueba del agujero y la garantía de que queda cerrado.

**Alcanzabilidad: no hay camino en el código que produzca la inconsistencia.** Verificado:

- `Client.userId` es `String? @unique` (`schema.prisma:157`): un usuario apunta a lo sumo a un
  cliente, sin ambigüedad.
- `createWithAccess` crea el `Client` y el `User` con **el mismo** `data.tenantId`, dentro de una
  transacción, y recién después los vincula (`prisma-client.repository.ts:78-121`).
- Es la **única** escritura que setea `Client.userId` en todo el backend: las demás apariciones de
  `userId` en ese repositorio son lecturas (`findByUserId`, `findClientIdByUserId`,
  `findProfileByUserId`), y el otro `client.create` (`:67`) no toca `userId`.

O sea: hoy la inconsistencia no se puede provocar desde la aplicación. La guarda falta, la condición
no existe. Eso deja el hallazgo en defensa en profundidad, no en agujero explotable.

**Por qué igual hay que cerrarlo**: el día que algo escriba ese vínculo fuera de
`createWithAccess` —un seed ampliado, un script de corrección de datos, una migración, una pantalla de
admin que reasigne un cliente, un `UPDATE` manual en staging— el agujero aparece sin que nadie lo note,
porque el único filtro que lo impediría no está escrito. La distancia entre "no pasa" y "no puede
pasar" es exactamente una condición en un `where`.

## Recomendaciones, en orden

0. **Cerrar el aislamiento de tenant** (F6). No hay camino alcanzable hoy, y por eso se puede
   arreglar sin apuro — pero mientras la guarda no exista, cualquier escritura futura sobre
   `Client.userId` la convierte en un agujero real. Es una tarea propia: port, cinco llamadores,
   cinco tests.

1. **Declarar `shadowDatabaseUrl`** (F1). Habilita verificar todo lo demás y convierte el chequeo de
   drift en un comando de una línea.
2. **Agregar `prisma:generate`** a `packages/backend/package.json` (F2). Barato y descubrible.
3. **Guardar `db:reset`** contra hosts no locales (F3). Antes de que exista staging.
4. **`git diff --exit-code`** como guarda, nunca `git status` (F4).

Ninguna se aplica en esta tarea: T1 solo audita. La cobertura de índices y la migración que salió
de ella están en `docs/audit/indices-btree.md`.
