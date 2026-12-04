# CI/CD y despliegue staging — propuesta

T4 de `odd/tasks/prisma-geo-index-audit.md` (S1, S2). **Este documento no crea infraestructura**:
es la propuesta que otra tarea implementa. Nada de lo que sigue está desplegado.

Fecha: 2026-12-02. Base: `dev` = `a79ffef`.

## Estado actual, con evidencia

| Pieza | Hoy |
|---|---|
| CI | **No existe.** No hay `.github/`, `.gitlab-ci.yml`, Jenkinsfile, CircleCI, Husky ni commitlint en el proyecto. Los dos workflows que aparecen en el repo viven dentro de `.agents/skills/nestjs-best-practices/`, que es una skill vendorizada, no el proyecto. |
| Docker | Solo `docker-compose.yml` con `postgres:16-alpine` (puerto 5433, healthcheck). **No hay Dockerfile** de backend ni de nextjs, ni servicios de aplicación en el compose. |
| Config de deploy | Nada: sin `vercel.json`, `Procfile`, `nixpacks.toml`, `fly.toml`, `render.yaml`, `railway.json`. |
| `engines` | `packages/nextjs/package.json` no declara `engines`, y el repo no fija versión de Node. Node 26.1.0 y pnpm 9.15.1 en esta máquina. |

Tests que existen y que un pipeline tendría que correr:

| Paquete | Runner | Volumen | ¿Script? |
|---|---|---|---|
| `backend` | Jest | **210 suites / 2010 tests** (99 s en esta máquina) | sí: `test`, `test:e2e`, `build`, `lint` |
| `backend` e2e | Jest + `test/jest-e2e.json` | 6 archivos `*.e2e-spec.ts` | sí: `test:e2e` |
| `backend` integración | scripts `.cjs` con base scratch propia | `indexes.integration.cjs`, `lot-delete.integration.cjs` | no, se invocan con `node` |
| `nextjs` | `node --test` (los `*.test.mjs`) | 7 archivos, **97 tests, verdes en <1 s** | **no** |
| `mobile` (Flutter) | `flutter test` | 76 archivos de test | n/a |
| `web` (Flutter) | `flutter test` | 1 test | n/a |

## El pipeline que la realidad actual permite

Un workflow de GitHub Actions con un job por paquete, todos dependiendo de un job de instalación.
El orden no es negociable: **`prisma generate` va antes de cualquier cosa que compile** (auditoría,
F2). Sin eso el build corre contra un cliente viejo y el typecheck pasa igual.

```
install  → pnpm install --frozen-lockfile           (cache: store de pnpm)
guards   → prisma validate
           prisma generate && git diff --exit-code -- prisma/generated
backend  → lint · build · test (2010) · test:e2e (con postgres) · node test/indexes.integration.cjs
nextjs   → lint · node --test · build
flutter  → (mobile) analyze · test    (web) analyze · test
```

Detalles que hacen la diferencia entre un pipeline que sirve y uno decorativo:

1. **Service container `postgres:16`** para `test:e2e`, `migrate deploy` y los scripts de
   integración. Los scripts de integración crean y destruyen su propia base scratch, así que
   conviven con el service container sin pisarse.
2. **La guarda del cliente generado usa `git diff --exit-code`, nunca `git status`.** Con
   `core.autocrlf` el árbol reporta 49 archivos modificados y cero líneas de contenido: una guarda
   con `git status` sería un falso positivo permanente (auditoría, F4).
3. **El script `test` de nextjs es `node --test`, sin argumentos.** Verificado: pasarle el
directorio (`node --test test/`) falla con `Cannot find module …/nextjs/test`, porque el argumento
posicional se interpreta como módulo. Sin argumentos, el runner autodescubre los `*.test.mjs` y
corre los 97 tests en menos de un segundo. Sin script, esos 97 tests existen y nadie los corre.
4. **`DATABASE_URL` del job** apunta al service container; el `prisma.config.ts` la toma del
   entorno, así que no hay que tocar configuración por entorno.
5. **`next build`** puede necesitar la URL de la API en build time. Hay que verificarlo antes de
   escribir el workflow: si la necesita, entra como variable del job, no como secreto.
6. **Flutter** no toca la base. `mobile` no se despliega como web; `web` es un front secundario.
   El pipeline los testea, no los publica.

Tiempo estimado del pipeline completo, medido en parte: backend 99 s de Jest + build + e2e
(~2-3 min realistas), nextjs build 1-2 min, Flutter 2-4 min. Con cache, del orden de **6 a 9
minutos**.

## Lo que falta antes de que esto sea implementable

| Artefacto | Por qué | Estado |
|---|---|---|
| `Dockerfile` de backend | PaaS o VPS lo necesitan; el build requiere `prisma generate` + `nest build` | no existe |
| `Dockerfile` de nextjs | idem, con `next build` | no existe |
| Inventario de variables de entorno | sin esto el deploy falla a la mitad, en el peor momento | **desconocido**: `.env.example` existe en la raíz pero su contenido no se auditó |
| Endpoint de healthcheck | un deploy sin healthcheck se declara exitoso aunque la app no arranque | a verificar si existe |
| Estrategia de migración en deploy | `migrate deploy` antes de levantar el proceso nuevo | a definir |
| `engines` de Node | reproducibilidad entre local y CI | ausente |

Variables que sí se pueden nombrar con certeza, por lo que el código exige:
`DATABASE_URL` (Prisma), `POSTGRES_DB` / `POSTGRES_USER` / `POSTGRES_PASSWORD` (compose),
`SEED_ADMIN_PASSWORD` y `SEED_INGENIERO_PASSWORD` (el seed falla sin ellas, a propósito).
La lista completa es un entregable de la tarea que implemente esto, no de esta.

## Decisión de staging

Tres opciones, evaluadas contra lo que el repo es hoy.

| Criterio | VPS + Docker Compose | PaaS gestionado (Railway / Render) | Vercel (front) + PaaS (back) |
|---|---|---|---|
| Esfuerzo inicial | Alto: Dockerfiles, TLS, firewall, backups, monitoreo | Bajo: build desde repo, TLS y dominio incluidos | Medio: dos plataformas, dos configuraciones |
| Costo | Fijo bajo, con trabajo operativo no facturado | Bajo por servicio, escala con el uso | Bajo en Vercel, más el backend |
| PostGIS | Disponible (imagen propia) | Depende del plan del proveedor | Depende del proveedor del backend |
| Rollback | Manual (`git checkout` + compose up) | Botón, redeploy de versión anterior | Instantáneo |
| Ajuste a este repo | Choca con que hoy no hay Dockerfiles | Encaja: monorepo pnpm con build por servicio | nextjs en Vercel es casi gratis |
| Riesgo operativo | Alto para un equipo sin experiencia en infra | Bajo | Medio (dos lugares donde mirar) |

**Recomendación: PaaS gestionado único** (Railway o Render), backend Nest + PostgreSQL gestionado,
con nextjs como segundo servicio del mismo proveedor.

El argumento decisivo es geográfico, y viene de esta misma tarea: al elegir la estrategia **B**
(`box` nativo + GiST) en lugar de PostGIS, staging **dejó de necesitar una extensión de base de
datos**. Eso elimina el único criterio que habría forzado un VPS con control total. Hoy los tres
pilares del backend — Postgres 16, JSONB y un índice GiST nativo — corren en cualquier Postgres
gestionado.

Segunda razón: no hay Dockerfiles. Un PaaS moderno construye desde el repositorio con un comando de
build por servicio; un VPS obliga a escribirlos primero y a mantenerlos.

Vercel + PaaS queda como alternativa si el front pasa a ser el centro del producto. Hoy no lo es:
el front principal es `packages/nextjs`, que corre en el mismo PaaS sin sumar una plataforma.

### Secuencia de despliegue, con el rollback definido

1. `migrate deploy` contra la base de staging, **antes** de arrancar el proceso nuevo.
2. Arranque de la versión nueva; el healthcheck decide si el deploy es exitoso.
3. Si falla: redeploy de la versión anterior. Las migraciones son *forward-only*, así que la regla
   que lo hace posible es que **cada migración sea compatible con la versión anterior de la app**
   durante un release (agregar columnas nullable, no renombrar ni borrar en el mismo paso). Es la
   regla expand/contract, y es la única forma de que un rollback de aplicación no exija un rollback
   de datos.

Esto es riesgo **item 5** (delivery) cuando se implemente, no cuando se propone.

## Lo que la próxima tarea tiene que hacer

1. Escribir `.github/workflows/ci.yml` con los jobs de arriba y verlo verde.
2. Agregar `"test": "node --test"` a `packages/nextjs/package.json` (97 tests, verificados).
3. Agregar `"prisma:generate"` a `packages/backend/package.json` (auditoría, F2).
4. Fijar `engines` de Node en los `package.json` que correspondan.
5. Levantar el PaaS elegido, con `migrate deploy` en el arranque y el inventario de variables.
6. Escribir los Dockerfiles solo si el proveedor los exige; si no, no escribirlos.

## Riesgo de hacer esto mal

Un pipeline que corre verde porque no ejecuta los tests que existen (`nextjs`, integración) es peor
que no tener pipeline: da la señal de que algo se verificó. Los dos scripts sin invocación
(`nextjs` sin script `test`, integración invocada a mano) son exactamente esa trampa, y por eso
figuran en el punto 2 de la lista anterior.
