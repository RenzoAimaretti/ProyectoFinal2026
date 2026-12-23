# Manual de Usuario — Administrador / Dueño

**Plataforma SaaS Agro-Trazabilidad · Dashboard web**

| Campo | Valor |
|---|---|
| Perfil | Administrador / Dueño (contratista) |
| Perfil en el sistema | Administrador |
| Versión del manual | 0.1 (borrador para revisión) |
| Fecha | 15/12/2026 |

---

## Índice

1. [Introducción](#1-introducción)
2. [Requisitos y acceso al sistema](#2-requisitos-y-acceso-al-sistema)
3. [Conociendo la pantalla principal](#3-conociendo-la-pantalla-principal)
4. [Panel principal](#4-panel-principal)
5. [Bandeja de Aprobación](#5-bandeja-de-aprobación)
6. [Recetas](#6-recetas)
7. [Campos de clientes](#7-campos-de-clientes)
8. [Producción](#8-producción)
9. [Labores](#9-labores)
10. [Insumos](#10-insumos)
11. [Categorías de insumos](#11-categorías-de-insumos)
12. [Maquinaria](#12-maquinaria)
13. [Ganadería](#13-ganadería)
14. [Finanzas](#14-finanzas)
15. [Personal](#15-personal)
16. [Clientes](#16-clientes)
17. [Mensajes frecuentes](#17-mensajes-frecuentes)
18. [Preguntas frecuentes](#18-preguntas-frecuentes)
19. [Glosario](#19-glosario)

---

## 1. Introducción

### 1.1. Propósito del manual

Este manual explica cómo utilizar el dashboard web de la Plataforma SaaS Agro-Trazabilidad con el perfil **Administrador**. Describe, paso a paso, las tareas que el administrador realiza en cada módulo.

### 1.2. A quién va dirigido

Al dueño o administrador de la empresa contratista. Este perfil tiene **acceso total**: aprueba los partes de trabajo, asigna tareas, valida insumos, gestiona las finanzas, el personal y los clientes, y consulta la rentabilidad de cada firma.

### 1.3. Qué puede hacer el Administrador

| Área | Tareas principales |
|---|---|
| Decisiones | Aprobar o rechazar partes de trabajo. Crear tareas a partir de alertas de recetas. |
| Campo | Cargar lotes y dibujar su delimitación en el mapa. |
| Operación | Planificar tareas, administrar labores, validar insumos, registrar maquinaria y eventos sanitarios. |
| Administración | Facturar, cobrar, controlar cheques y gastos, definir tarifas, calcular rentabilidad, dar de alta personal y clientes. |

---

## 2. Requisitos y acceso al sistema

### 2.1. Requisitos

- Una computadora con un navegador web actualizado (Google Chrome, Microsoft Edge o Mozilla Firefox).
- Conexión a internet.
- Un usuario con perfil **Administrador**, entregado por el proveedor del sistema.

### 2.2. Cómo iniciar sesión

1. Abra el navegador e ingrese a la dirección del sistema.
2. En la pantalla **Iniciar sesión**, complete el campo **Email** con su correo electrónico.
3. Complete el campo **Contraseña**.
4. Haga clic en **Ingresar**.

![Pantalla de inicio de sesión](img/comun/login.png)

Si los datos son correctos, el sistema muestra el **Panel principal**.

> **Nota.** Si el sistema muestra *"Email o contraseña incorrectos."*, revise que el correo esté bien escrito y que la tecla Bloq Mayús esté desactivada.

### 2.3. Cómo cerrar sesión

1. En la esquina superior derecha, haga clic en **Salir**.
2. El sistema cierra la sesión y vuelve a la pantalla **Iniciar sesión**.

> **Importante.** Cierre siempre la sesión al terminar de trabajar en una computadora compartida.

---

## 3. Conociendo la pantalla principal

La pantalla se divide en tres zonas: el **menú lateral** a la izquierda, el **encabezado** arriba y el **área de trabajo** en el centro.

![Panel principal del Administrador](img/administrador/panel-principal.png)

### 3.1. Menú lateral

El menú agrupa los módulos en cuatro categorías:

| Grupo | Módulos |
|---|---|
| — | **Panel principal** |
| Decisiones | **Bandeja de Aprobación**, **Recetas** |
| Campo | **Campos de clientes** |
| Operación | **Producción**, **Labores**, **Insumos**, **Categorías**, **Maquinaria**, **Ganadería** |
| Administración | **Finanzas**, **Personal**, **Clientes** |

El módulo **Recetas** muestra un número rojo con la cantidad de tareas que esperan una receta del ingeniero agrónomo.

### 3.2. Encabezado

![Encabezado de la pantalla](img/comun/encabezado.png)

| Elemento | Función |
|---|---|
| Título | Nombre de la pantalla actual y su ubicación. |
| Ícono de sol / luna | Cambia entre el tema claro y el tema oscuro. El sistema recuerda su elección. |
| Recuadro de usuario | Muestra su email y su perfil (**Administrador**). |
| **Salir** | Cierra la sesión. |

### 3.3. Elementos comunes a todas las pantallas

- **Paginación.** Las tablas muestran 10 filas por página. Use **Anterior** y **Siguiente** para recorrer las páginas. El texto *"Mostrando X–Y de N"* indica qué registros está viendo.
- **Búsqueda.** La mayoría de las listas tienen un campo de búsqueda que filtra la tabla mientras escribe.
- **Actualizar.** El botón **Actualizar** vuelve a cargar los datos de la pantalla.
- **Confirmaciones.** Antes de una acción importante, el sistema pide confirmación con los botones **Cancelar** y **Confirmar**.

---

## 4. Panel principal

### 4.1. Para qué sirve

El **Panel principal** (título **Vista general**) resume el estado de la operación del día: alertas, actividades, partes y recepciones pendientes, indicadores semanales y condiciones de campo y mercado.

### 4.2. Secciones del panel

| Sección | Qué muestra |
|---|---|
| **Alertas de doble golpe por vencer** | Recetas cuya fecha de re-aplicación se acerca y que todavía no tienen una tarea asignada. Estados: **Vencida**, **Vence hoy**, **Por vencer**. |
| **Actividades del día** | Línea de tiempo con las labores del día y su estado: **Finalizada**, **En curso**, **Pendiente**, **Cancelada**. Los botones **Hoy** y **Activas** cambian el filtro. |
| **Partes por aprobar** | Partes de trabajo enviados por los operarios que esperan su decisión. |
| **Recepciones por validar** | Ingresos de insumos que esperan validación. |
| **Actividad diaria** | Gráfico de partes y recepciones de los últimos 14 días. |
| **Hectáreas esta semana** / **Horas esta semana** | Totales de la semana y comparación con la semana anterior. |
| **Condiciones de campo y mercado** | Clima, viento y radar de lluvia del lote elegido, cotización del dólar oficial y pizarra de cereales. |

### 4.3. Cómo crear una tarea desde una alerta de doble golpe

1. En **Alertas de doble golpe por vencer**, ubique la alerta.
2. Haga clic en **Crear tarea**.
3. En la ventana **Crear tarea desde alerta de doble golpe**, elija el **Tipo de labor**.
4. Opcionalmente, elija el **Operario** (o deje **Sin asignar**).
5. Indique la **Fecha programada** y la **Hora** (por defecto, 08:00).
6. Haga clic en **Crear tarea**.

![Crear tarea desde una alerta](img/administrador/panel-crear-tarea-alerta.png)

El sistema confirma con el mensaje *"Tarea creada desde la alerta"*.

### 4.4. Cómo revisar un parte o una recepción desde el panel

1. En **Partes por aprobar** o en **Recepciones por validar**, haga clic en **Revisar** junto al registro.
2. Se abre el panel de revisión. Continúe como se indica en [5.3](#53-cómo-aprobar-un-parte-de-trabajo) (partes) o en [10.3](#103-cómo-validar-una-recepción-de-insumos) (recepciones).

### 4.5. Cómo ver el clima de un lote

1. En **Condiciones de campo y mercado**, elija el **Campo** y luego el **Lote**.
2. El sistema muestra el radar de lluvia, la temperatura, la precipitación y el viento de ese lote.

> **Nota.** Si aparece *"Delimitá un lote en Mi Campo para ver clima, viento y radar."*, el lote todavía no tiene dibujada su delimitación. Vea [7.6](#76-cómo-dibujar-la-delimitación-de-un-lote).

---

## 5. Bandeja de Aprobación

### 5.1. Para qué sirve

Permite revisar los **partes de trabajo** que cargan los operarios y decidir si se aprueban o se rechazan. Un parte aprobado descuenta del stock los insumos aplicados.

![Bandeja de Aprobación](img/administrador/bandeja.png)

### 5.2. Cómo buscar un parte

1. Elija una pestaña: **Pendientes**, **Aprobados**, **Rechazados** o **Todos**. Cada una muestra la cantidad de partes entre paréntesis.
2. Opcionalmente, filtre por fecha.
3. Opcionalmente, escriba en el buscador (*"Buscar operario, lote, labor…"*).

Estados de un parte:

| Estado | Significado |
|---|---|
| **Pendiente** | Espera una decisión. |
| **Aprobado** | Fue aceptado y sus insumos se descontaron del stock. |
| **Rechazado** | Fue rechazado con un motivo. |

### 5.3. Cómo aprobar un parte de trabajo

1. Haga clic sobre el parte en la lista. Se abre el panel **Parte de trabajo · cuaderno digital**.
2. Revise los datos: fecha, campo, lote, labor, operario, **Hectáreas trabajadas**, **Horas de labor**, **Insumos aplicados** y **Fotos del parte**.

   ![Detalle de un parte de trabajo](img/administrador/bandeja-detalle.png)

3. Desplácese hasta la sección **Resolver parte**.
4. Haga clic en **Aprobar**.

   ![Sección Resolver parte](img/administrador/bandeja-resolver.png)

El sistema confirma con el mensaje *"Parte aprobado"*.

### 5.4. Cómo rechazar un parte de trabajo

1. Abra el parte como en el paso 1 de [5.3](#53-cómo-aprobar-un-parte-de-trabajo).
2. En **Resolver parte**, escriba el **Motivo de rechazo** (por ejemplo: *"las hectáreas no coinciden con la orden de trabajo"*).
3. Haga clic en **Rechazar**.

El sistema confirma con el mensaje *"Parte rechazado"*.

> **Importante.** El motivo de rechazo es obligatorio. Si lo deja vacío, el sistema muestra *"Ingresá un motivo para rechazar el parte."*

> **Nota.** Si aparece *"Stock insuficiente: se requieren X y hay Y disponibles."*, el cliente no tiene stock suficiente del insumo aplicado. Valide primero las recepciones pendientes de ese cliente (sección [10](#10-insumos)).

---

## 6. Recetas

### 6.1. Para qué sirve

Muestra las tareas que esperan una **receta fitosanitaria** del ingeniero agrónomo y las **alertas de doble golpe y re-aplicación**. El administrador consulta las recetas y crea las tareas de re-aplicación; la receta la escribe el ingeniero agrónomo.

![Recetas](img/administrador/recetas.png)

### 6.2. Cómo leer la pantalla

| Sección | Contenido |
|---|---|
| Contadores | **Sin receta** (tareas sin receta) y **Doble golpe** (alertas activas). |
| **Alertas de Doble Golpe y Re-aplicación** | Lotes que necesitan una nueva aplicación. Estados: **Vencida**, **Vence hoy**, **Próxima**. |
| Lista de pendientes | Tareas con la marca **Sin receta**. Use el buscador *"Buscar labor, campo o lote…"*. |

### 6.3. Cómo crear una tarea de re-aplicación

1. En **Alertas de Doble Golpe y Re-aplicación**, haga clic en **Crear tarea**.
2. Complete la ventana como se describe en [4.3](#43-cómo-crear-una-tarea-desde-una-alerta-de-doble-golpe).

---

## 7. Campos de clientes

### 7.1. Para qué sirve

Permite consultar los establecimientos de los clientes, cargar sus **lotes** y dibujar la **delimitación** (polígono) de cada lote sobre el mapa satelital.

![Campos de clientes](img/administrador/mi-campo.png)

### 7.2. Cómo elegir un establecimiento

1. Haga clic en **Cambiar establecimiento**.
2. Escriba en *"Buscar campo o cliente…"* y elija el establecimiento.

El sistema compara la **Superficie declarada del establecimiento** con el **Total de los lotes cargados** y muestra la **Diferencia**.

### 7.3. Cómo agregar un lote

1. Haga clic en **Agregar lote**.
2. Complete **Nombre del lote** y **Superficie declarada (ha)** (obligatorios).
3. Opcionalmente, complete **Cultivo (opcional)** y **Campaña (opcional)**.
4. Confirme con el botón de la ventana.

![Agregar lote](img/administrador/mi-campo-agregar-lote.png)

> **Nota.** Si falta el nombre o la superficie es cero, el sistema muestra *"Ingresá un nombre y una superficie declarada mayor a cero."*

### 7.4. Cómo editar un lote

1. En la lista de lotes, haga clic en **Editar** junto al lote.
2. Modifique el nombre, la superficie o la casilla **Activo**.
3. Guarde los cambios.

Para cambiar solo el cultivo y la campaña, use **Editar cultivo y campaña** y luego **Guardar**.

### 7.5. Cómo eliminar un lote

1. Seleccione el lote y haga clic en **Eliminar lote**.
2. En la ventana **Eliminar lote físicamente**, haga clic en **Confirmar eliminación**.

> **Importante.** La eliminación no se puede deshacer. Si el lote ya no se trabaja pero tiene historial, prefiera desmarcar la casilla **Activo** (ver [7.4](#74-cómo-editar-un-lote)).

### 7.6. Cómo dibujar la delimitación de un lote

1. Seleccione el lote.
2. Haga clic en **Dibujar delimitación** (o **Editar delimitación** si ya tiene una).
3. Haga clic sobre el mapa para marcar cada vértice del contorno del lote.
4. Para ajustar un vértice, arrástrelo. Para borrarlo, use **Quitar** junto a **Vértice N**.
5. Cuando haya marcado al menos tres puntos, haga clic en **Guardar polígono**.

![Dibujar la delimitación de un lote](img/administrador/mi-campo-dibujar.png)

> **Nota.** Se necesitan al menos tres puntos distintos. Si no, el sistema muestra *"Marcá al menos tres puntos distintos para guardar."*

### 7.7. Cómo buscar y ordenar lotes

- Escriba en *"Buscar por nombre…"*.
- En **Ordenar por**, elija: **Nombre (A–Z)**, **Superficie (mayor a menor)**, **Superficie (menor a mayor)** o **Activos primero**.

---

## 8. Producción

### 8.1. Para qué sirve

Muestra las **Tareas del día** ordenadas por hora y permite planificar nuevas tareas para los operarios.

![Producción](img/administrador/produccion.png)

### 8.2. Cómo consultar las tareas de una fecha

1. En el campo **Fecha**, elija el día.
2. Opcionalmente, escriba en *"Buscar labor, campo o lote…"*.

Estados de una tarea: **No iniciada**, **En progreso**, **Finalizada**, **Cancelada**. Cada tarea indica además si está **Sin receta** o **Con receta**.

### 8.3. Cómo crear una tarea

1. Haga clic en **Nueva tarea**.
2. Elija el **Campo**, el **Lote** y la **Labor**.
3. Indique la **Fecha** y la **Hora**.
4. Opcionalmente, elija el **Operario**.
5. Haga clic en **Crear tarea**.

![Nueva tarea](img/administrador/produccion-nueva-tarea.png)

El sistema confirma con *"Tarea creada y operario asignado."* o *"Tarea creada sin operario asignado."*

### 8.4. Cómo ver la receta de una tarea

1. En una tarea **Con receta**, haga clic en **Ver receta**.
2. Se abre la ventana **Receta fitosanitaria** con los productos, las dosis, el caldo por hectárea y el plan de re-aplicación.

![Receta fitosanitaria](img/administrador/produccion-ver-receta.png)

---

## 9. Labores

### 9.1. Para qué sirve

Administra el catálogo de **labores** (siembra, pulverización, cosecha, etc.) y define qué categorías de insumos puede usar cada una.

![Labores](img/administrador/labores.png)

### 9.2. Cómo crear una labor

1. Haga clic en **Nueva labor**.
2. Complete el **Nombre** (obligatorio).
3. Elija el **Tipo**: **Siembra**, **Pulverización**, **Fertilización**, **Cosecha** o **Sin clasificar**. El tipo define el color del lote en el mapa.
4. Opcionalmente, escriba una **Descripción**.
5. Haga clic en **Guardar**.

![Nueva labor](img/administrador/labores-nueva.png)

El sistema confirma con *"Labor creada"*.

### 9.3. Cómo editar una labor

1. Haga clic en **Editar** junto a la labor.
2. Modifique los datos y haga clic en **Guardar**.

### 9.4. Cómo definir las categorías de insumos de una labor

1. Haga clic en **Categorías** junto a la labor.
2. Marque las **Categorías permitidas**.
3. Haga clic en **Guardar categorías**.

---

## 10. Insumos

### 10.1. Para qué sirve

Controla los insumos que los clientes entregan al contratista: registra los ingresos, valida las recepciones y muestra el balance de stock de cada cliente.

![Insumos](img/administrador/insumos.png)

La pantalla tiene tres pestañas: **Pendientes de validar**, **Balance por cliente** y **Recepciones resueltas**.

### 10.2. Cómo registrar un ingreso de insumos

1. Haga clic en **Registrar ingreso**.
2. Elija el **Cliente** e indique la **Fecha**.
3. En cada fila, elija el **Insumo** y escriba la **Cantidad**. Use **Agregar** para sumar filas.
4. Opcionalmente, haga clic en **Adjuntar fotos** (hasta 5 imágenes del remito).
5. Confirme con el botón de la ventana.

![Registrar ingreso de insumos](img/administrador/insumos-registrar.png)

Cuando lo registra el administrador, el ingreso queda **validado en el mismo paso**: *"Ingreso registrado y validado"*.

> **Nota.** No se puede repetir el mismo insumo en un ingreso. Si lo hace, el sistema muestra *"No repitas el mismo insumo en una recepción."*

### 10.3. Cómo validar una recepción de insumos

1. En la pestaña **Pendientes de validar**, haga clic sobre la recepción.
2. Revise cada insumo. En el campo **Validado**, ajuste la cantidad si lo recibido difiere de lo declarado. El sistema muestra la diferencia.
3. Haga clic en **Validar**.

![Validar una recepción](img/administrador/insumos-validar.png)

El sistema confirma con *"Recepción validada"* y actualiza el stock del cliente.

### 10.4. Cómo rechazar una recepción

1. Abra la recepción como en el paso 1 de [10.3](#103-cómo-validar-una-recepción-de-insumos).
2. Haga clic en **Rechazar**.
3. Escriba el **Motivo** y confirme con **Rechazar recepción**.

Estados de una recepción: **Pendiente de validación**, **Validada**, **Rechazada**.

### 10.5. Cómo consultar el balance de un cliente

1. Abra la pestaña **Balance por cliente**.
2. Elija el **Cliente**.

![Balance por cliente](img/administrador/insumos-balance.png)

| Columna | Significado |
|---|---|
| Ingresado | Cantidad recibida y validada. |
| Consumido | Cantidad usada en partes aprobados. |
| Disponible | Ingresado menos consumido. |
| Planificado (recetas) | Cantidad que requieren las recetas pendientes. |
| Balance vs. recetas | Disponible menos planificado: **Faltante**, **OK** o **Sobrante**. |

---

## 11. Categorías de insumos

### 11.1. Para qué sirve

Organiza los insumos por categoría (herbicidas, semillas, fertilizantes, etc.).

![Categorías de insumos](img/administrador/categorias.png)

### 11.2. Tareas disponibles

| Tarea | Pasos |
|---|---|
| Crear | Haga clic en **Nueva categoría**, escriba el nombre y confirme. |
| Renombrar | Haga clic en **Renombrar**, cambie el nombre y confirme. |
| Desactivar / activar | Haga clic en **Desactivar** o **Activar**. Estados: **Activa**, **Inactiva**. |
| Eliminar | Haga clic en **Eliminar** y confirme. |

> **Importante.** La eliminación no se puede deshacer. Una categoría en uso no se puede eliminar: desactívela.

---

## 12. Maquinaria

### 12.1. Para qué sirve

Registra las máquinas de la flota, su uso por tarea, el consumo de combustible y las alertas de mantenimiento.

![Maquinaria](img/administrador/maquinaria.png)

La pantalla tiene cuatro pestañas: **Máquinas**, **Uso**, **Historial** y **Consolidación**.

### 12.2. Cómo registrar una máquina

1. Haga clic en **Registrar máquina**.
2. Complete **Nombre** y **Marca** (obligatorios).
3. Elija el **Tipo de máquina**. Si no existe, elija **Otro tipo…** y escriba el **Nuevo tipo**.
4. Indique la **Fecha de ingreso**.
5. Confirme con el botón de la ventana.

![Registrar máquina](img/administrador/maquinaria-registrar.png)

El sistema confirma con *"Máquina registrada."* La máquina se crea en estado **Activa**.

### 12.3. Cómo consultar el uso y el combustible

1. Abra la pestaña **Uso**.
2. Filtre por **Tarea**, **Máquina**, **Desde** y **Hasta**. Use **Limpiar filtros** para volver a ver todo.

![Uso de maquinaria](img/administrador/maquinaria-uso.png)

La tarjeta **Combustible** muestra los litros ingresados y consumidos por máquina.

### 12.4. Cómo configurar las alertas de mantenimiento

1. Abra la pestaña **Historial**.
2. En **Configuración · Umbrales por tipo de máquina**, indique el **Límite de horas** y/o el **Límite de hectáreas**.
3. Haga clic en **Guardar umbral**.

![Historial y alertas de mantenimiento](img/administrador/maquinaria-historial.png)

Cuando una máquina se acerca o supera el límite, aparece en **Alertas de mantenimiento** como **Próximo** o **Alcanzado**. El límite se compara con el uso desde el último mantenimiento, no con el total de la máquina.

### 12.5. Cómo registrar un mantenimiento preventivo o correctivo

1. Haga clic en **Registrar mantenimiento**, arriba en la pantalla o en el detalle de una máquina.
2. Elija la **Máquina** y el **Tipo de mantenimiento**: **Mantenimiento preventivo** o **Mantenimiento correctivo** (el arreglo de una rotura). En un correctivo, indique también **Cómo queda la máquina**.
3. Indique la **Fecha**, el **Costo ($)** y los **Repuestos o trabajo realizado** (obligatorios). Las **Observaciones** son opcionales.
4. Haga clic en **Registrar**.

El sistema confirma con *"Mantenimiento preventivo registrado."* o *"Mantenimiento correctivo registrado."* El registro queda en la pestaña **Historial**.

> **Importante.** Un **Mantenimiento preventivo** pone en cero el contador de horas y hectáreas de la máquina y apaga su alerta. Un **Mantenimiento correctivo** no lo modifica. El total histórico se conserva en los dos casos.

**Para cambiar el estado de una máquina:** abra su detalle, haga clic en **Cambiar estado**, elija **Activa**, **En mantenimiento** o **Fuera de servicio** y haga clic en **Guardar estado**. En la app móvil, solo las máquinas activas se pueden elegir para cargar un uso.

### 12.6. Cómo ver el consolidado por firma

Abra la pestaña **Consolidación** para ver el combustible, las horas, las hectáreas y el costo de mantenimiento agrupados por firma.

![Consolidación por firma](img/administrador/maquinaria-consolidacion.png)

---

## 14. Finanzas

### 14.1. Para qué sirve

Concentra la facturación, los cobros, los cheques, los pagos a proveedores, los gastos y la rentabilidad por lote.

| Pestaña | Contenido |
|---|---|
| **Facturación y cobros** | Facturas, cobros, cheques y eCheqs. |
| **Egresos** | Pagos y proveedores. |
| **Tarifario** | Precio y costo estándar de cada labor. |
| **Gastos** | Gastos por lote. |
| **Categorías** | Categorías de gastos. |
| **Sugerencias** | Cambios de gastos propuestos por los supervisores. |
| **Calculadora** | Rentabilidad por lote. |

### 14.2. Cómo emitir una factura

1. En **Facturación y cobros**, abra **Facturas**.
2. Haga clic en **Nueva factura**.
3. Elija el **Cliente** y complete el **Número** y la **Fecha de emisión**.
4. Opcionalmente, indique **Vencimiento (opcional)** y **Notas (opcional)**.
5. En cada concepto, complete **Descripción**, **Cantidad** y **Precio unitario**. Opcionalmente, asocie un **Lote** y una **Tarea**. Use **Agregar concepto** para sumar conceptos.
6. Haga clic en **Crear factura**.

![Facturas](img/administrador/finanzas-facturas.png)

![Nueva factura](img/administrador/finanzas-nueva-factura.png)

Estados de una factura: **Emitida**, **Cobrada**, **Anulada**.

### 14.3. Cómo registrar un cobro

1. En **Facturación y cobros**, abra **Cobros**.
2. Haga clic en **Nuevo cobro**.
3. Elija el **Cliente** y el **Tipo**: **Facturado** (asociado a una factura) o **Informal**.
4. Elija el **Medio**: Efectivo, Transferencia, Cheque o eCheq.
5. Complete el **Importe (ARS)** y la **Fecha**. Si el cobro es facturado, elija la **Factura**.
6. Haga clic en **Registrar cobro**.

![Cobros](img/administrador/finanzas-cobros.png)

![Nuevo cobro](img/administrador/finanzas-nuevo-cobro.png)

Arriba de la tabla, los totales muestran lo **Facturado**, lo **Cobrado (facturado)**, lo **Pendiente** y lo **Cobrado informal**.

### 14.4. Cómo cargar y seguir un cheque

**Para cargar un cheque:**

1. En **Facturación y cobros**, abra **Cheques**.
2. Haga clic en **Nuevo cheque**.
3. Complete **Número**, **Emisor**, **Importe** y **Vencimiento**.
4. Opcionalmente, complete **Banco**, **Factura de destino**, **Cobro vinculado**, **Notas** y las fotos del **Frente** y el **Dorso** (PNG, JPEG o WebP de hasta 6 MB).
5. Confirme con el botón de la ventana.

![Nuevo cheque](img/administrador/finanzas-nuevo-cheque.png)

**Para actualizar su estado:** use los botones de la fila del cheque.

![Cheques](img/administrador/finanzas-cheques.png)

| Estado actual | Acciones disponibles |
|---|---|
| **En cartera** | **Depositar**, **Endosar**, **Rechazar** |
| **Depositado** | **Marcar cobrado**, **Rechazar** |

Para rechazar un cheque debe indicar el motivo y confirmar con **Confirmar rechazo**. Si un cheque cobrado tiene una factura de destino, el sistema ofrece **Registrar cobro del cheque**: haga clic en **Preparar cobro** o en **Ahora no**.

### 14.5. Cómo cargar y conciliar un eCheq

**Para cargar un eCheq:**

1. En **Facturación y cobros**, abra **eCheqs**.
2. Haga clic en **Nuevo eCheq**.
3. Complete **Código**, **Emisor**, **Importe**, **Tipo** (Recibido o Emitido) y **Vencimiento**.
4. Opcionalmente, adjunte el **Comprobante**.
5. Confirme con el botón de la ventana.

![Nuevo eCheq](img/administrador/finanzas-nuevo-echeq.png)

**Para conciliarlo:** en **eCheqs pendientes**, haga clic en **Acreditar** (eCheq recibido) o **Debitar** (eCheq emitido). Para anularlo, use **Rechazar**.

![eCheqs](img/administrador/finanzas-echeqs.png)

Los eCheqs conciliados pasan a la tabla **eCheqs conciliados**. Estados: **Pendiente**, **Acreditado**, **Debitado**, **Rechazado**.

### 14.6. Cómo registrar un proveedor y un pago

**Para dar de alta un proveedor:**

1. En **Egresos**, abra **Proveedores**.
2. Haga clic en **Nuevo proveedor**.
3. Complete el **Nombre** (obligatorio) y, opcionalmente, CUIT, Teléfono y Email.
4. Confirme con el botón de la ventana.

![Nuevo proveedor](img/administrador/finanzas-nuevo-proveedor.png)

**Para registrar un pago:**

1. En **Egresos**, abra **Pagos**.
2. Haga clic en **Nuevo pago**.
3. Elija el **Proveedor** y complete **Fecha**, **Importe (ARS)** y **Medio**.
4. Haga clic en **Registrar pago**.

![Egresos](img/administrador/finanzas-egresos.png)

> **Nota.** El botón **Nuevo pago** se habilita cuando existe al menos un proveedor activo.

### 14.7. Cómo cargar una tarifa

1. Abra la pestaña **Tarifario**.
2. Elija el **Grano de referencia**.
3. Junto a la labor, haga clic en **Cargar tarifa** (o **Editar** si ya tiene una).
4. Complete los bloques **Precio** y **Costo estándar**: **Importe**, **Moneda** (Pesos (ARS), Dólares (USD) o Kilos de cereal), **Grano** y **Base** (Por hectárea o Por hora).
5. Haga clic en **Guardar tarifa**.

![Tarifario](img/administrador/finanzas-tarifario.png)

El sistema confirma con *"Tarifa guardada. Solo afecta valorizaciones futuras."*

### 14.8. Cómo registrar un gasto

1. Abra la pestaña **Gastos**.
2. Haga clic en **Nuevo gasto**.
3. Elija el **Lote** y la **Categoría**.
4. Complete **Fecha**, **Descripción**, **Monto** y **Moneda** (y el **Grano** si la moneda es kilos de cereal).
5. Haga clic en **Continuar**.
6. Revise el resumen en **Confirmá el gasto** y haga clic en **Confirmar y guardar** (o **Volver a editar**).

![Gastos](img/administrador/finanzas-gastos.png)

![Nuevo gasto](img/administrador/finanzas-nuevo-gasto.png)

Para modificar o borrar un gasto, use **Editar** o **Eliminar** en su fila. Use los filtros **Lote**, **Categoría**, **Desde** y **Hasta** para buscar gastos.

### 14.9. Cómo administrar las categorías de gastos

1. Abra la pestaña **Categorías**.
2. Para crear una, escriba el nombre en **Nueva categoría** y haga clic en **Agregar**.
3. Para modificarla, use **Renombrar**, **Desactivar** / **Activar** o **Eliminar**.

![Categorías de gastos](img/administrador/finanzas-categorias.png)

> **Nota.** Si la categoría está en uso, el sistema no la elimina y ofrece **Marcar como inactiva**.

### 14.10. Cómo resolver una sugerencia de un supervisor

Los supervisores no modifican gastos directamente: proponen una **Edición** o una **Baja** que el administrador aprueba o rechaza.

1. Abra la pestaña **Sugerencias**. La **Bandeja de sugerencias** muestra por defecto las **Pendientes**.
2. Revise la sugerencia y haga clic en **Aprobar** o en **Rechazar**.
3. Si rechaza, escriba el **Motivo del rechazo** (obligatorio).

![Sugerencias](img/administrador/finanzas-sugerencias.png)

Estados: **Pendiente**, **Aprobada**, **Rechazada**.

### 14.11. Cómo calcular la rentabilidad por lote

1. Abra la pestaña **Calculadora**.
2. Filtre por **Campaña**, **Cliente**, **Campo** y **Lote**. Para un período a medida, elija **Rango personalizado**, complete **Desde** y **Hasta** y haga clic en **Aplicar**.
3. Elija el modo de valorización: **Al aprobar** (valor al momento de aprobar el parte) o **A valor de hoy**.
4. Haga clic en un lote para ver su detalle.
5. Para descargar la tabla, haga clic en **Exportar a Excel**.

![Calculadora de rentabilidad](img/administrador/finanzas-calculadora.png)

---

## 15. Personal

### 15.1. Para qué sirve

Lista los usuarios de la empresa y permite dar de alta nuevos usuarios del personal.

![Personal](img/administrador/personal.png)

### 15.2. Cómo dar de alta un usuario

1. Haga clic en **Nuevo operario**.
2. Complete el **Email** y la **Contraseña** (mínimo 6 caracteres).
3. Opcionalmente, complete el **Usuario**.
4. Elija el **Rol** (Administrador, Supervisor, Operario, Contratista, Veterinario o Ingeniero agrónomo).
5. Haga clic en **Crear operario**.

![Nuevo usuario del personal](img/administrador/personal-nuevo.png)

El sistema confirma con *"Operario creado."* Entregue al usuario su email y su contraseña.

> **Nota.** Los clientes (productores) no se crean aquí, sino en el módulo **Clientes**.

---

## 16. Clientes

### 16.1. Para qué sirve

Lista los clientes (productores) y permite darlos de alta junto con su establecimiento y sus lotes.

![Clientes](img/administrador/clientes.png)

### 16.2. Cómo dar de alta un cliente

1. Haga clic en **Nuevo cliente**.
2. Complete **Email**, **Nombre**, **Apellido** y **Establecimiento**.
3. Opcionalmente, complete **Teléfono** y **Dirección**.
4. Cargue los lotes: **Nombre del lote** y **Área (ha)**. Use **Agregar lote** para sumar lotes.
5. Haga clic en **Crear cliente**.

![Nuevo cliente](img/administrador/clientes-nuevo.png)

6. La ventana **Cliente creado** muestra el **Usuario** y la **Contraseña temporal**. Haga clic en **Copiar contraseña** y entréguesela al cliente.

> **Importante.** La contraseña temporal se muestra una sola vez. En su primer ingreso, el cliente deberá cambiarla y completar sus datos de contacto.

---

## 17. Mensajes frecuentes

| Mensaje | Causa | Qué hacer |
|---|---|---|
| *"Email o contraseña incorrectos."* | Datos de acceso mal escritos. | Revise el email y la contraseña. |
| *"No pudimos conectar con el servidor. Revisá tu conexión."* | Sin conexión a internet o servidor no disponible. | Verifique su conexión y vuelva a intentar. |
| *"Tu sesión expiró. Volvé a iniciar sesión."* | Pasó mucho tiempo sin actividad. | Inicie sesión nuevamente. |
| *"Tu rol no tiene permiso para resolver esta acción."* | La acción no corresponde a su perfil. | Consulte con el proveedor del sistema. |
| *"El parte ya fue resuelto por otra persona."* | Otro usuario aprobó o rechazó el parte antes. | Actualice la bandeja. |
| *"Stock insuficiente: se requieren X y hay Y disponibles."* | El cliente no tiene stock del insumo aplicado. | Valide las recepciones pendientes del cliente. |
| *"No se pudo completar la operación. Intentá de nuevo."* | Error general. | Vuelva a intentar. Si persiste, consulte al soporte. |

---

## 18. Preguntas frecuentes

**¿Puedo deshacer la aprobación de un parte?**
No. Revise los datos antes de aprobar.

**¿Por qué no veo el clima de un lote?**
Porque el lote no tiene dibujada su delimitación. Vea [7.6](#76-cómo-dibujar-la-delimitación-de-un-lote).

**¿Puedo editar o desactivar un usuario del personal o un cliente?**
No desde el dashboard en esta versión.

**¿Por qué el botón Nuevo pago está deshabilitado?**
Porque no hay proveedores activos. Dé de alta uno en **Egresos › Proveedores**.

**¿Cambiar una tarifa modifica lo ya facturado?**
No. La tarifa solo afecta las valorizaciones futuras.

---

## 19. Glosario

| Término | Definición |
|---|---|
| **Parte de trabajo** | Registro que carga el operario al terminar una labor: lote, hectáreas, horas, insumos y fotos. |
| **Labor** | Tipo de trabajo agrícola: siembra, pulverización, fertilización, cosecha, etc. |
| **Tarea** | Labor planificada sobre un lote en una fecha y hora, asignada a un operario. |
| **Receta fitosanitaria** | Indicación del ingeniero agrónomo con los productos y dosis a aplicar. |
| **Doble golpe** | Segunda aplicación de un producto en un lote, a un intervalo de días definido en la receta. |
| **Recepción** | Ingreso de insumos que el cliente entrega al contratista. |
| **Establecimiento** | Campo de un cliente, formado por uno o más lotes. |
| **Lote** | Parcela de un establecimiento con superficie y delimitación propias. |
| **Firma** | Razón social del grupo contratista (por ejemplo, Eliggi). |
| **eCheq** | Cheque electrónico. |
| **Valorización** | Cálculo del valor económico de un parte según la tarifa vigente. |
