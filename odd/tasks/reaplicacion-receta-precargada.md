# Reaplicación: plan sin redundancia y receta original precargada

## Objetivo
- Evitar que el plan de reaplicación pida intervalo y fecha a la vez.
- Adjuntar la receta original a la tarea de reaplicación para que el ingeniero la tenga precargada al escribir la nueva receta, pudiendo confirmar o editar cada dato.

## Alcance
- `packages/backend/prisma/schema.prisma` + migración: `Task.sourceRecipeId` opcional hacia `Recipe`.
- `packages/backend/src/entities/task`: aceptar `sourceRecipeId` al crear tarea, validar tenant/lote y persistirlo.
- `packages/backend/src/entities/recipe`: incluir `sourceRecipe` en `GET /prescriptions/pending`; permitir limpiar plan de reaplicación en update.
- `packages/nextjs`: modal de alerta envía `sourceRecipeId`; editor precarga datos y lo indica; selector de reaplicación `Sin reaplicación / Por intervalo / Por fecha`.

## Tareas
- [x] 1. [backend] Schema Task.sourceRecipeId, relación con Recipe, migración y regenerar cliente Prisma.
- [x] 2. [backend] CreateTaskUseCase/Controller/Repository validan y guardan sourceRecipeId (tenant + mismo lote).
- [x] 3. [backend] PendingPrescriptionTask expone sourceRecipe (items ordenados); UpdateRecipe permite null para limpiar plan.
- [x] 4. [frontend] CreateTaskFromAlertModal envía sourceRecipeId; tipos API actualizados.
- [x] 5. [frontend] PrescriptionEditor precarga desde sourceRecipe, muestra banner y selector de reaplicación no redundante.
- [x] 6. [checks] Migración aplicada, tests backend relevantes, tsc backend/frontend, verificación API.

## Criterios de aceptación
- El plan de reaplicación se elige por una sola vía (ninguna, intervalo o fecha); al guardar no quedan ambos campos cargados.
- Una tarea creada desde una alerta de doble golpe conserva el vínculo a la receta original.
- Al abrir la receta pendiente de esa tarea, el editor muestra los datos de la receta original precargados y permite editarlos antes de crear la nueva receta.

## Hechos
- Migración `20261216194500_add_task_source_recipe` aplicada en la DB local.
- Backend: 22 suites / 345 tests de task+recipe pasan; verificación API real creó tarea con `sourceRecipeId`, `GET /prescriptions/pending` devolvió `sourceRecipe` con items y se limpió la tarea de prueba.
- Frontend: `tsc --noEmit` OK; eslint sin errores en archivos tocados; `/dashboard/recetas` responde 200.
- Manual 04 actualizado (sección 4.5).
