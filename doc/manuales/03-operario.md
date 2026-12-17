# Manual de Usuario — Operario a Campo

**Plataforma SaaS Agro-Trazabilidad · Dashboard web**

| Campo | Valor |
|---|---|
| Perfil | Operario a Campo (maquinista / chofer) |
| Perfil en el sistema | Operario |
| Versión del manual | 0.1 (borrador para revisión) |
| Fecha | 15/12/2026 |

---

## Índice

1. [Introducción](#1-introducción)
2. [Requisitos y acceso al sistema](#2-requisitos-y-acceso-al-sistema)
3. [Conociendo la pantalla principal](#3-conociendo-la-pantalla-principal)
4. [Panel principal: el trabajo del día](#4-panel-principal-el-trabajo-del-día)
5. [Campos de clientes: ubicar un lote](#5-campos-de-clientes-ubicar-un-lote)
6. [Producción: mis tareas y sus recetas](#6-producción-mis-tareas-y-sus-recetas)
7. [Labores](#7-labores)
8. [Maquinaria](#8-maquinaria)
9. [Mensajes frecuentes](#9-mensajes-frecuentes)
10. [Preguntas frecuentes](#10-preguntas-frecuentes)
11. [Glosario](#11-glosario)

---

## 1. Introducción

### 1.1. Propósito del manual

Este manual explica cómo usar el dashboard web de la Plataforma SaaS Agro-Trazabilidad con el perfil **Operario** para **consultar** el trabajo del día: las tareas programadas, la receta de cada aplicación, la ubicación de los lotes y el estado de la maquinaria.

### 1.2. A quién va dirigido

A los operarios a campo: maquinistas y choferes.

### 1.3. Alcance

En el dashboard web, el perfil Operario **consulta** información. La carga de partes diarios, fotos y consumo de combustible se realizará desde la aplicación móvil, que no forma parte de esta versión del manual.

> **Nota.** Algunas pantallas muestran botones de alta, como **Nueva labor** o **Registrar máquina**. Esas acciones las realiza el administrador o el supervisor; con el perfil Operario, el sistema no las guarda.

---

## 2. Requisitos y acceso al sistema

### 2.1. Requisitos

- Una computadora, tablet o celular con navegador web actualizado.
- Conexión a internet.
- Un usuario con perfil **Operario**, entregado por el administrador.

### 2.2. Cómo iniciar sesión

1. Abra el navegador e ingrese a la dirección del sistema.
2. Complete el campo **Email**.
3. Complete el campo **Contraseña**.
4. Haga clic en **Ingresar**.

![Pantalla de inicio de sesión](img/comun/login.png)

> **Nota.** Si el sistema muestra *"Email o contraseña incorrectos."*, revise los datos. Si olvidó la contraseña, pídale una nueva al administrador.

### 2.3. Cómo cerrar sesión

Haga clic en **Salir**, en la esquina superior derecha.

---

## 3. Conociendo la pantalla principal

![Panel principal del Operario](img/operario/inicio.png)

### 3.1. Menú lateral

| Módulo | Para qué lo usa |
|---|---|
| **Panel principal** | Ver el trabajo del día. |
| **Campos de clientes** | Ubicar un lote en el mapa. |
| **Producción** | Ver sus tareas y la receta de cada una. |
| **Labores** | Consultar los tipos de labor. |
| **Maquinaria** | Consultar las máquinas, su uso y sus alertas de mantenimiento. |

### 3.2. Encabezado

Arriba a la derecha están el botón de tema claro/oscuro (ícono de sol o luna), su email con el perfil **Operario** y el botón **Salir**.

> **Consejo.** En el campo, con mucha luz, el tema claro se lee mejor. De noche, el tema oscuro cansa menos la vista.

---

## 4. Panel principal: el trabajo del día

### 4.1. Actividades del día

La línea de tiempo **Actividades del día** muestra las labores programadas para hoy, ordenadas por hora.

| Color / ícono | Estado |
|---|---|
| Círculo verde con tilde | **Finalizada** |
| Círculo rojo | **En curso** |
| Círculo vacío | **Pendiente** |
| Círculo punteado | **Cancelada** |

Cada tarjeta indica la labor, el campo y el lote. Si una aplicación todavía no tiene receta, aparece la marca **Sin receta**.

- **Hoy** muestra las labores del día.
- **Activas** muestra las labores en curso o pendientes.
- **Ir a Producción** abre la lista completa de tareas.

### 4.2. Cómo ver el detalle de un parte

1. En la tarjeta **Partes por aprobar**, haga clic en **Ver detalle** junto al parte.
2. El panel muestra la fecha, el lote, las **Hectáreas trabajadas**, las **Horas de labor**, los **Insumos aplicados** y las **Fotos del parte**.

![Detalle de un parte](img/operario/parte-ver-detalle.png)

> **Nota.** El Operario consulta el parte; la aprobación la hace el administrador.

### 4.3. Condiciones de campo

Más abajo, **Condiciones de campo y mercado** muestra el clima, el viento y el radar de lluvia de un lote. Elija el **Campo** y el **Lote** para verlos antes de salir a trabajar.

---

## 5. Campos de clientes: ubicar un lote

### 5.1. Para qué sirve

Muestra en el mapa satelital los lotes de cada establecimiento, para saber exactamente dónde trabajar.

![Campos de clientes](img/operario/mi-campo.png)

### 5.2. Cómo ubicar un lote

1. Haga clic en **Cambiar establecimiento** y escriba el nombre del campo o del cliente en *"Buscar campo o cliente…"*.
2. Elija el establecimiento. El mapa muestra sus lotes.
3. Ubique el lote por su nombre en la lista **Lotes del establecimiento** o con el buscador *"Buscar por nombre…"*.
4. Use los botones **+** y **−** del mapa para acercar o alejar la vista.

El color de cada lote indica su estado: **Libre**, **Sembrado**, **Aplicado** o **Cosechado**.

---

## 6. Producción: mis tareas y sus recetas

### 6.1. Para qué sirve

Lista las **Tareas del día** ordenadas por hora, con su estado y su receta.

![Producción](img/operario/produccion.png)

### 6.2. Cómo ver las tareas de un día

1. En el campo **Fecha**, elija el día.
2. Opcionalmente, escriba en *"Buscar labor, campo o lote…"*.

| Estado | Significado |
|---|---|
| **No iniciada** | La tarea todavía no comenzó. |
| **En progreso** | La tarea se está realizando. |
| **Finalizada** | La tarea terminó. |
| **Cancelada** | La tarea no se realizará. |

> **Nota.** Si aparece *"No hay tareas para esta fecha"*, no hay trabajo programado ese día.

### 6.3. Cómo ver la receta de una aplicación

Antes de una pulverización o fertilización, consulte la receta indicada por el ingeniero agrónomo.

1. En la tarea, verifique que diga **Con receta**.
2. Haga clic en **Ver receta**.
3. La ventana **Receta fitosanitaria** muestra:
   - el **Caldo** por hectárea y el total a cargar;
   - cada **producto** con su dosis y el total a cargar;
   - el **plan de re-aplicación**, si corresponde.

![Receta fitosanitaria](img/operario/produccion-ver-receta.png)

> **Importante.** No realice una aplicación marcada **Sin receta**. Consulte al administrador o al ingeniero agrónomo.

---

## 7. Labores

Muestra el catálogo de labores con su tipo y descripción. Use el buscador *"Buscar labor…"* para encontrar una.

![Labores](img/operario/labores.png)

---

## 8. Maquinaria

### 8.1. Para qué sirve

Muestra las máquinas de la flota, su uso por tarea, el combustible y las alertas de mantenimiento.

![Maquinaria](img/operario/maquinaria.png)

### 8.2. Cómo consultar una máquina

1. En la pestaña **Máquinas**, escriba en *"Buscar por nombre o tipo"*.
2. Haga clic sobre la máquina para ver su detalle.

Estados de una máquina: **Activa**, **En mantenimiento**, **Fuera de servicio**. La marca **Alerta** indica que necesita mantenimiento.

### 8.3. Cómo consultar el uso y el combustible

1. Abra la pestaña **Uso**.
2. Filtre por **Tarea**, **Máquina**, **Desde** y **Hasta**. Use **Limpiar filtros** para ver todo.

![Uso de maquinaria](img/operario/maquinaria-uso.png)

### 8.4. Cómo ver las alertas de mantenimiento

Abra la pestaña **Historial**. En **Alertas de mantenimiento**, las máquinas que llegaron a su límite figuran como **Alcanzado**, y las que están por llegar, como **Próximo**.

![Historial de maquinaria](img/operario/maquinaria-historial.png)

> **Importante.** Si una máquina que va a usar figura como **Alcanzado**, avise al administrador antes de salir.

---

## 9. Mensajes frecuentes

| Mensaje | Causa | Qué hacer |
|---|---|---|
| *"Email o contraseña incorrectos."* | Datos de acceso mal escritos. | Revise el email y la contraseña. |
| *"No pudimos conectar con el servidor. Revisá tu conexión."* | Sin señal o sin internet. | Busque mejor señal y vuelva a intentar. |
| *"Tu sesión expiró. Volvé a iniciar sesión."* | Pasó mucho tiempo sin actividad. | Inicie sesión nuevamente. |
| *"No hay tareas para esta fecha"* | No hay trabajo programado ese día. | Verifique la fecha elegida. |

---

## 10. Preguntas frecuentes

**¿Puedo cargar un parte de trabajo desde la web?**
No. La carga de partes se hará desde la aplicación móvil.

**¿Por qué una tarea dice "Sin receta"?**
Porque el ingeniero agrónomo todavía no cargó la receta. No realice la aplicación hasta que figure **Con receta**.

**¿Dónde veo cuánto producto cargar en la pulverizadora?**
En **Producción › Ver receta**, en los totales a cargar de caldo y de cada producto.

---

## 11. Glosario

| Término | Definición |
|---|---|
| **Tarea** | Labor asignada sobre un lote en una fecha y hora. |
| **Parte de trabajo** | Registro de una labor realizada: hectáreas, horas, insumos y fotos. |
| **Receta fitosanitaria** | Indicación del ingeniero agrónomo con los productos y dosis a aplicar. |
| **Caldo** | Mezcla de agua y productos que se aplica por hectárea. |
| **Lote** | Parcela de un campo. |
| **Doble golpe** | Segunda aplicación de un producto en el mismo lote. |
