# Delta Spec — Sprint 2: Motor de Sincronización Offline & API de Partes

**Change:** `sprint2-sync-offline-partes`
**Alcance:** conectar la base local drift (Sprint 1) con el backend: motor de sync offline-first sobre la outbox, endpoint `DailyReport` y persistencia del `refreshToken`. Originalmente solo `DAILY_REPORT` quedaba cableado end-to-end; hoy también `MACHINE_USAGE`, `RECEPTION` y `MACHINE_ACTIVITY` (ver Pendientes).

## Propósito

Drenar la `SyncQueue` local hacia la API con un motor **genérico** (dispatcher por `entity`, sin conocer entidades), estados `PENDING → PROCESSING → DONE | FAILED`, retry con backoff y gate de conectividad. El backend deriva lote/labor/operario/firma; el móvil mapea enums EN↔ES y refresca el token ante 401.

## ADDED Requirements

### Área A — Motor de sync offline (móvil)

#### Requirement: Drenado FIFO genérico por entidad
El motor MUST drenar la outbox en orden FIFO: lee filas `PENDING` vía `SyncQueueRepository`, las marca `PROCESSING` y despacha por `entity` a un registry de handlers. El engine NO conoce entidades concretas (dispatcher por string `SyncEntity`).

- **GIVEN** dos filas PENDING de entidades distintas
- **WHEN** el motor corre un ciclo de sync
- **THEN** procesa la más antigua primero y la despacha al handler registrado para su `entity`.
- **WHEN** una entidad no tiene handler registrado
- **THEN** queda PENDING sin procesarse (habilitación futura sin tocar el engine).

#### Requirement: Ciclo de vida de la cola
Una fila de outbox MUST transicionar `PENDING → PROCESSING → DONE | FAILED`. Las filas `DONE` se **borran** (sin retención de auditoría). Las filas `FAILED` se **conservan** con `attempts+1` y `lastError`. El badge de pendientes cuenta las filas `PENDING` y `PROCESSING` (las que todavía se van a enviar); las `FAILED` se muestran aparte (ver "Rechazos del servidor visibles y resolubles").

- **GIVEN** una fila PENDING enviada con éxito
- **WHEN** el backend confirma la creación
- **THEN** la fila se elimina y no aparece en el badge.
- **GIVEN** una fila con error permanente (4xx)
- **WHEN** el motor la marca FAILED
- **THEN** se conserva con `attempts+1` y `lastError` descriptivo, y no cuenta en el badge de pendientes.

#### Requirement: Retry con backoff y poison message
El motor MUST distinguir errores retriables de permanentes: **5xx/red** reintenta con backoff exponencial (máx. 5 intentos por ciclo; agotados, la fila queda `PENDING` y el ciclo termina hasta el próximo disparo, nunca `FAILED`); **4xx** marca `FAILED` inmediato (poison message: no reintenta ni bloquea la cola).

- **GIVEN** una fila cuyo POST devuelve 500 o falla por red
- **WHEN** el motor procesa
- **THEN** reintenta con backoff exponencial hasta 5 intentos; si siguen fallando, la fila queda `PENDING` y el ciclo termina.
- **GIVEN** una fila cuyo POST devuelve 4xx
- **WHEN** el motor procesa
- **THEN** la marca FAILED sin reintentar y continúa con la siguiente PENDING.

#### Requirement: Push idempotente por id cliente
El push MUST ser idempotente: el uuid local del registro viaja como `id`; una violación de unicidad (P2002) en el backend se trata como éxito.

- **GIVEN** una fila ya confirmada que se reenvía (retry tras respuesta perdida)
- **WHEN** el backend recibe un `id` duplicado
- **THEN** devuelve éxito (el registro existente) y el móvil marca DONE sin duplicar.

#### Requirement: Gate de conectividad
El motor MUST gatear el sync por conectividad (`connectivity_plus`) y disparar sync al recuperar señal; un fallo de red deja la fila PENDING.

- **GIVEN** el dispositivo pierde la señal durante el envío
- **WHEN** el envío falla por red
- **THEN** la fila queda PENDING y el sync se dispara automáticamente al recuperar conexión.

### Área B — Endpoint DailyReport (backend)

#### Requirement: Contrato wire del POST
`POST /daily-reports` MUST aceptar solo `{ id, taskId, date, hectares, hours, items[] }`. El backend MUST derivar `lotId` y `taskTypeId` de la task referenciada, `operatorId` de `req.user.id` y `companyId` de `req.user.firmaId`, y MUST NOT aceptar esos campos desde el cliente.

- **GIVEN** un parte enviado con `id`, `taskId`, fecha, hectáreas, horas e ítems
- **WHEN** el backend lo recibe
- **THEN** deriva lote, tipo de labor, operario y firma desde la task y el JWT, ignorando cualquier valor del cliente.

#### Requirement: Idempotencia y lecturas de reconciliación
El POST MUST ser idempotente por `id` (P2002 → 200 con el existente). MUST existir `GET /daily-reports` y `GET /daily-reports/:id` para reconciliar.

- **GIVEN** un `id` ya persistido
- **WHEN** se reenvía el POST
- **THEN** el backend responde 200 con el parte existente, sin crear duplicado.
- **GIVEN** el móvil quiere reconciliar
- **WHEN** consulta `GET /daily-reports` o `/:id`
- **THEN** obtiene los partes de la firma del caller.

#### Requirement: Errores claros ante catálogos faltantes
Si la task, el lote o un insumo referenciado por el parte NO existe en el backend, el POST MUST responder un 4xx con mensaje claro (404), y el sync debe reflejarlo como FAILED con `lastError` descriptivo sin reintentar.

- **GIVEN** un parte cuya `taskId` no existe en el backend
- **WHEN** el móvil hace POST
- **THEN** el backend responde 404 con mensaje claro; la fila queda FAILED con `lastError` descriptivo y no reintenta.

#### Requirement: Derivación con tests de unidad
La lógica de derivación (task → lot/taskType; operario/company desde JWT) MUST estar cubierta por tests de unidad que verifiquen: task existente deriva correctamente; task inexistente → 4xx claro; operario/company desde JWT; ítems inválidos o vacíos rechazados.

- **GIVEN** una suite de tests de la derivación
- **WHEN** corre con task existente, task faltante, JWT sin datos e ítems vacíos
- **THEN** cada caso valida la derivación correcta o el error 4xx correspondiente.

### Área C — Sesión y refreshToken (móvil)

#### Requirement: Persistencia del refreshToken
El móvil MUST persistir el `refreshToken` en la tabla `Session` (migración drift aditiva) al hacer login.

- **GIVEN** un login exitoso que devuelve `refreshToken`
- **WHEN** el móvil guarda la sesión
- **THEN** el refreshToken queda persistido junto al token en SQLite.

#### Requirement: Refresh-on-401 con un retry
Ante un HTTP 401 durante el sync, el móvil MUST refrescar el token una vez y reintentar la petición; si el servidor rechaza el refresh (4xx), la fila queda FAILED y la sesión se limpia forzando re-login; si el refresh falla por red o 5xx, la sesión se conserva y la fila queda PENDING (error retriable).

- **GIVEN** una fila cuyo POST recibe 401
- **WHEN** el motor refresca el token
- **THEN** reintenta la petición una vez con el token nuevo.
- **GIVEN** un refresh que falla (token inválido)
- **WHEN** el móvil procesa
- **THEN** marca la fila FAILED y limpia la sesión para que el operario re-inicie sesión.
- **GIVEN** un refresh que falla por red o 5xx
- **WHEN** el móvil procesa
- **THEN** conserva la sesión y la fila queda PENDING para el próximo ciclo.
- **GIVEN** que no hay sesión activa (un refresh rechazado ya la limpió)
- **WHEN** el motor procesa las filas restantes
- **THEN** quedan PENDING y el ciclo termina, para sincronizarse cuando el operario vuelva a iniciar sesión.

### Área D — Boundary mapper de enums

#### Requirement: Mapeo EN ↔ ES en el boundary
El móvil MUST mapear enums **EN→ES al enviar** y **ES→EN al recibir** en un boundary mapper de la capa `data`. Los enums del backend permanecen en español y **nunca** se migran. Cubre: `DailyReportStatus`, `ReceptionStatus`, `MachineActivityType`, `MachineStatus`, `PhotoEntityType`.

- **GIVEN** un parte con estado `PENDING_APPROVAL` (EN)
- **WHEN** se serializa para enviar
- **THEN** viaja como `PENDIENTE_APROBACION` (ES).
- **GIVEN** una respuesta del backend con `PENDIENTE_APROBACION`
- **WHEN** se deserializa en el móvil
- **THEN** se lee como `PENDING_APPROVAL`.
- **AND** `PhotoEntityType` del backend tiene `ACTIVIDAD_MAQUINARIA`, valor extra que el móvil no modela y debe ignorar en el mapeo.

### Área E — Down-sync del catálogo de campo (móvil + backend)

*Agregada por `fix/mobile-catalog-down-sync` (2026-11-19).*

#### Requirement: Foto completa del catálogo
`GET /catalog/field` (JWT; ADMIN, SUPERVISOR, OPERARIO) MUST devolver en una sola lectura la firma del usuario, los clientes, campos, lotes, labores, categorías de insumo, insumos, vínculos labor↔categoría, máquinas de la firma, tareas con sus operarios y las recetas `ACTIVA` con sus ítems. Todo queda acotado al tenant del usuario (máquinas y firma: a su firma) y MUST excluir filas borradas y filas cuyo padre está borrado. El móvil MUST rechazar una respuesta a la que le falte alguna colección (no la interpreta como vacía).

- **GIVEN** un operario con login real y conectividad
- **WHEN** el móvil descarga el catálogo
- **THEN** guarda insumos y recetas reales y puede cargar un parte de una tarea asignada sin `LotWithoutRecipeException` y con ids de insumo del backend.

#### Requirement: Reconciliación autoritativa
El móvil MUST aplicar el catálogo como foto autoritativa en una transacción: inserta o actualiza lo que viene y retira lo que ya no viene, salvo filas que un registro local todavía referencia (parte, recepción, stock, uso o actividad de máquina). Una tarea que ya no viene pierde sus operarios aunque se conserve, así deja de figurar como asignada.

- **GIVEN** una tarea reasignada a otro operario en el backend
- **WHEN** el móvil vuelve a descargar el catálogo
- **THEN** la tarea desaparece de la lista del operario.
- **GIVEN** un lote borrado en el backend que tiene un parte local
- **WHEN** el móvil reconcilia
- **THEN** el lote se conserva localmente para no romper el parte.

#### Requirement: Disparadores y refresh del pull
El móvil MUST descargar el catálogo al restaurar la sesión, al iniciar sesión, al volver la app a primer plano y al recuperar conectividad. Sin token (modo demo) no descarga nada. Ante un 401 MUST renovar el token una vez y reintentar; si vuelve a fallar, conserva la caché.

#### Requirement: Datos demo solo en modo demo
El catálogo ficticio MUST cargarse únicamente al entrar en modo demo, nunca al arrancar la app ni con una sesión real.

#### Requirement: Cierre de sesión con datos sin sincronizar
Al cerrar sesión, el móvil MUST borrar los datos de negocio locales (catálogo, registros y outbox) además de la sesión, para que el próximo usuario no herede datos ni envíos pendientes de otro. Si quedan registros sin sincronizar, MUST avisar cuántos hay, separando los pendientes (el mismo número que el badge de pendientes) de los rechazados con error, y ofrecer "Descartar y salir"; sin esa confirmación no cierra la sesión.

- **GIVEN** un operario con 3 registros sin sincronizar
- **WHEN** toca "Cerrar sesión"
- **THEN** ve el aviso "Hay 3 registros sin sincronizar" con "Cancelar" y "Descartar y salir".
- **WHEN** elige "Descartar y salir"
- **THEN** se borran los pendientes y el catálogo local, y la sesión se cierra.
- **GIVEN** un operario con 2 registros pendientes y 1 rechazado por el servidor
- **WHEN** toca "Cerrar sesión"
- **THEN** ve el aviso "Hay 2 registros pendientes y 1 con error sin sincronizar".

#### Requirement: Rechazos del servidor visibles y resolubles
Un registro que el servidor rechaza (fila `FAILED`) MUST quedar visible y resoluble: junto al badge de pendientes, un indicador rojo "N con error" (sin rechazos no se muestra nada). Al tocarlo se abre "Envíos con error", que lista cada registro rechazado con su tipo ("Parte diario", "Uso de maquinaria", "Recepción", "Actividad de maquinaria"), su fecha cuando la tiene y el motivo del servidor (`lastError`). Cada registro ofrece dos acciones; el registro no se edita.

- **GIVEN** un uso de maquinaria rechazado con "La máquina está en mantenimiento o inactiva"
- **WHEN** el operario abre "Envíos con error"
- **THEN** ve "Uso de maquinaria", la fecha del uso y ese motivo.
- **WHEN** toca "Reintentar"
- **THEN** la fila vuelve a `PENDING` con `attempts` en 0 y sin `lastError`, se dispara un ciclo de sync y el registro sale de la lista.
- **WHEN** toca "Descartar" y confirma
- **THEN** en una sola transacción se borran el registro local, sus ítems, sus fotos (filas y sus filas `PHOTO` de la cola) y su fila de la cola; los archivos de las fotos se borran después, best-effort. El registro desaparece de su lista y de "Envíos con error".

## Pendientes / Fuera de alcance

- `DAILY_REPORT`, `MACHINE_USAGE`, `RECEPTION` y `MACHINE_ACTIVITY` se sincronizan end-to-end. `PHOTO` y `STOCK` existen en la cola sin handler: el motor solo lee filas de entidades con handler, así que no bloquean la cola.
- Down-sync de catálogos: resuelto en el Área E. Las filas retiradas que siguen referenciadas quedan en el dispositivo (no se marcan `deleted`), y no hay pull incremental (`since`/`version`): cada pull es una foto completa.
- No hay migración de enums del backend.
