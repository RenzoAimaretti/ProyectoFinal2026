# Producción: editar y eliminar tareas + validación de horario por operario

## Objetivo
- El administrador debe poder editar y eliminar tareas desde la sección Producción.
- No se debe permitir crear/editar/asignar una tarea a un operario que ya tiene otra tarea superpuesta en el mismo horario.

## Alcance
- Backend task module: update de `lotId`, `laborTypeId`, `startedAt`, `finishedAt`, `status`, `operatorId`; creación atómica con `operatorId`; validación de conflicto de horario en create/update/addOperator; delete con error claro si tiene registros asociados.
- Frontend Producción: botones Editar / Eliminar (admin), modal de edición y confirmación de borrado; mostrar errores del backend.

## Tareas
- [x] 1. Dominio/aplicación: error de conflicto y de tarea en uso; helper de solapamiento de horarios; nuevos campos en tipos/validación.
- [x] 2. Repositorio Prisma: crear con operario, actualizar campos nuevos, buscar candidatos de horario por operario, borrar con manejo de FK.
- [x] 3. Casos de uso: CreateTask (operatorId + conflicto), UpdateTask (campos nuevos + conflicto), AddTaskOperator (conflicto).
- [x] 4. Controller/módulo/servicio: exposición de campos y traducción de errores a 4xx.
- [x] 5. Frontend: API updateTask/deleteTask; botones editar/eliminar; modal edición; confirmación borrado; envío atómico de operario al crear.
- [x] 6. Checks: tests backend task, tsc frontend/backend, lint, prueba API de conflicto y borrado.

## Criterios de aceptación
- Admin puede editar datos de una tarea desde Producción y ver los cambios.
- Admin puede eliminar una tarea desde Producción con confirmación; si tiene partes/maquinaria asociados recibe un error claro.
- Crear/asignar/editar una tarea para un operario en un horario solapado con otra tarea no cancelada devuelve 409 y no persiste el cambio.

## Hechos
- Backend task tests: 6 suites / 51 tests OK; backend y frontend `tsc --noEmit` OK; eslint sin errores en archivos tocados.
- API real verificada: crear tarea con operario OK; mismo operario/mismo horario devuelve 409; editar tarea cambia lote/labor/hora/operario y estado de receta; edición solapada devuelve 409; eliminar tarea con partes/maquinaria devuelve 409 con mensaje claro; tareas de prueba limpiadas.
- UI verificada con Chrome headless: Producción muestra Editar/Eliminar (admin), modal de edición y confirmación de borrado.
