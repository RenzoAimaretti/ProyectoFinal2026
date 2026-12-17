# Manuales de usuario del prototipo web

Manuales de usuario en Markdown, uno por rol de la visión, para el dashboard web del prototipo. Se escriben los cinco de una vez y se itera sobre ellos con el usuario.

Rama: `dev` (sin rama propia ni commits hasta que el usuario lo indique). Entrega: `doc/manuales/`. Verificación: revisión estructural del Markdown y capturas tomadas del sistema real en local.

## Specs

### S1 — Un manual por rol de la visión

> Quiero que me elabores para el prototipo del sistema que esta creado lo que vendrian a ser los manuales de usuario.

> Para realizar los manuales quiero que seas claro y que tengan el formato de manuales de usuario.

Cinco manuales, uno por rol de `doc/vision.md` §2.2, cada uno mapeado al rol real con el que el usuario inicia sesión:

| Manual | Rol del sistema | Módulos web visibles (`packages/nextjs/src/components/ui/nav.ts:185`) |
|---|---|---|
| Administrador / Dueño | `ADMIN` | Todos los módulos de personal |
| Operativo Administrativo / Data Entry | `SUPERVISOR` | Todos, sin Tarifario ni Calculadora en Finanzas; el manual se enfoca en la carga administrativa |
| Operario a Campo | `OPERARIO` | Mi Campo, Producción, Labores, Insumos, Maquinaria |
| Ingeniero Agrónomo | `INGENIERO` | Recetas |
| Cliente / Productor | `PRODUCTOR` | Panel principal, Métricas, Insumos |

Decisiones del usuario: un manual por rol; los 5 roles de la visión (no los 7 del sistema); Data Entry se mapea a Supervisor.

### S2 — Solo el dashboard web, solo lo implementado

> la parte mobile por ahora no vamos a hacerle manual ya que no esta terminada

Se documenta únicamente lo que existe y funciona hoy en el dashboard web. La app móvil queda fuera. Nada planificado ("Próximamente") aparece en los manuales.

### S3 — Formato

Markdown en `doc/manuales/`, en español neutro y profesional. Estructura clásica por tareas: introducción, requisitos y acceso, pantalla principal, un capítulo por módulo con "para qué sirve" y "cómo hacer <tarea>" en pasos numerados, mensajes de error frecuentes, preguntas frecuentes y glosario.

### S4 — Capturas reales

> Vamos a agregarles capturas de pantalla

Las capturas se toman del dashboard corriendo en local con los usuarios de prueba del seed, se guardan en `doc/manuales/img/` y se insertan en los pasos clave.

### S5 — Usuarios de prueba para todos los roles

El seed (`packages/backend/prisma/seed.ts`) incluye usuarios de prueba para Supervisor y Operario, con el mismo patrón que Productor: email y usuario configurables por entorno, contraseña opcional por entorno con fallback a la del administrador.

## Tasks

| ID | Specs | Ruta | Estado | Evidencia |
|---|---|---|---|---|
| T1 | S5 | inline | hecho | `tsc --noEmit` OK; `npm run db:seed` crea supervisor@ y operario@agrolify.local |
| T2 | S4 | inline | hecho | 86 capturas en `doc/manuales/img/` (tema claro, 1440×900), revisadas en hojas de miniaturas |
| T3 | S1-S4 | inline | hecho (borrador 0.1) | 5 manuales + índice; sin enlaces de imagen ni anclas rotas |

- T1: agregar Supervisor y Operario al seed.
- T2: levantar base, backend y web; recorrer cada rol y sacar capturas.
- T3: redactar los cinco manuales.

## Log

- L1 (2026-12-15, pedido original): "Quiero que me elabores para el prototipo del sistema que esta creado lo que vendrian a ser los manuales de usuario. Para esto quiero que me consultes cualquier cuestion o duda que tengas y luego vamos a ir iterando sobre los manuales. Para realizar los manuales quiero que seas claro y que tengan el formato de manuales de usuario."
- L2 (2026-12-15): decisiones por pregunta: un manual por rol; los 5 roles de la visión; Data Entry = Supervisor; Markdown; solo lo implementado; los 5 manuales de una; los usuarios faltantes se agregan al seed; estructura clásica por tareas.
- L3 (2026-12-15, aclaración): "Vamos a agregarles capturas de pantalla y la parte mobile por ahora no vamos a hacerle manual ya que no esta terminada." Las capturas las saca el agente.
- L4 (2026-12-15): capturas con `playwright-core` + Edge headless desde un script fuera del repo; solo se abren formularios, ninguno se envía. Contraseñas por variable de entorno, no guardadas.
- L5 (2026-12-15, hallazgos del prototipo, excluidos de los manuales por S2):
  - OPERARIO ve **Nueva labor** y **Registrar máquina**, pero el backend solo permite ADMIN/SUPERVISOR (`labor-type.controller.ts:47-48`, `machine.controller.ts:41-42`).
  - OPERARIO en Insumos: error 403 al cargar clientes (`client.controller.ts:65` es ADMIN/SUPERVISOR).
  - SUPERVISOR en Insumos: aviso "Seleccioná un cliente" sin selector y **Registrar ingreso** deshabilitado.
  - **Nuevo pago** deshabilitado en la demo porque el seed no tiene proveedores.
  - Onboarding del productor sin captura (requiere un cliente recién creado).
- L6: siguiente paso, revisión del usuario e iteración sobre los manuales.
