# Manual de Usuario — Ingeniero Agrónomo

**Plataforma SaaS Agro-Trazabilidad · Dashboard web**

| Campo | Valor |
|---|---|
| Perfil | Ingeniero Agrónomo |
| Perfil en el sistema | Ingeniero agrónomo |
| Versión del manual | 0.1 (borrador para revisión) |
| Fecha | 15/12/2026 |

---

## Índice

1. [Introducción](#1-introducción)
2. [Requisitos y acceso al sistema](#2-requisitos-y-acceso-al-sistema)
3. [Conociendo la pantalla de Recetas](#3-conociendo-la-pantalla-de-recetas)
4. [Cómo escribir una receta fitosanitaria](#4-cómo-escribir-una-receta-fitosanitaria)
5. [Alertas de doble golpe y re-aplicación](#5-alertas-de-doble-golpe-y-re-aplicación)
6. [Mensajes frecuentes](#6-mensajes-frecuentes)
7. [Preguntas frecuentes](#7-preguntas-frecuentes)
8. [Glosario](#8-glosario)

---

## 1. Introducción

### 1.1. Propósito del manual

Este manual explica cómo cargar **recetas fitosanitarias** en el dashboard web de la Plataforma SaaS Agro-Trazabilidad con el perfil **Ingeniero agrónomo**.

### 1.2. A quién va dirigido

Al ingeniero agrónomo responsable de indicar los productos, las dosis por hectárea y la planificación de re-aplicaciones.

### 1.3. Cómo funciona el circuito

1. El administrador planifica una tarea de aplicación (por ejemplo, una pulverización) sobre un lote.
2. La tarea aparece en su bandeja de **Recetas pendientes** con la marca **Sin receta**.
3. Usted escribe la receta: productos, dosis, caldo y, si corresponde, el plan de re-aplicación.
4. El operario consulta la receta antes de aplicar.
5. Si definió una re-aplicación, el sistema genera una **alerta de doble golpe** cuando se acerca la fecha.
6. El administrador crea una tarea de re-aplicación desde la alerta; la alerta desaparece y la nueva tarea aparece en su bandeja con los datos de la receta original precargados.

---

## 2. Requisitos y acceso al sistema

### 2.1. Requisitos

- Una computadora con un navegador web actualizado.
- Conexión a internet.
- Un usuario con perfil **Ingeniero agrónomo**, entregado por el administrador.

### 2.2. Cómo iniciar sesión

1. Abra el navegador e ingrese a la dirección del sistema.
2. Complete el campo **Email**.
3. Complete el campo **Contraseña**.
4. Haga clic en **Ingresar**.

![Pantalla de inicio de sesión](img/comun/login.png)

Al ingresar, el sistema abre directamente la pantalla **Recetas**.

### 2.3. Cómo cerrar sesión

Haga clic en **Salir**, en la esquina superior derecha.

---

## 3. Conociendo la pantalla de Recetas

![Recetas pendientes](img/ingeniero/inicio.png)

El perfil Ingeniero agrónomo trabaja en un único módulo: **Recetas**. El número rojo junto a **Recetas** en el menú indica cuántas tareas esperan una receta.

| Zona | Contenido |
|---|---|
| **Recetas pendientes** | Contadores **Sin receta** (tareas que esperan su receta) y **Doble golpe** (alertas de re-aplicación). El botón **Actualizar** recarga los datos. |
| **Alertas de Doble Golpe y Re-aplicación** | Lotes cuya fecha de re-aplicación se acerca. Vea [sección 5](#5-alertas-de-doble-golpe-y-re-aplicación). |
| Lista de pendientes | Tareas con la marca **Sin receta**. Cada una indica la labor, el establecimiento, el lote, la fecha y su estado. Si la tarea proviene de una alerta de doble golpe, se marca como **Reaplicación** e indica la fecha de la receta original. |

Use el buscador *"Buscar labor, campo o lote…"* para encontrar una tarea.

Estados de una tarea: **No iniciada**, **En progreso**, **Finalizada**, **Cancelada**.

> **Nota.** Si la lista muestra *"Nada pendiente"*, no hay actividades esperando una receta.

---

## 4. Cómo escribir una receta fitosanitaria

### 4.1. Abrir el editor

1. En la lista de pendientes, ubique la tarea.
2. Haga clic en **Escribir receta**.
3. Se abre el panel **Escribir receta**, con la labor, el establecimiento y el lote en el encabezado.
4. Si la tarea proviene de una alerta de doble golpe, el editor muestra el aviso **Receta precargada desde la reaplicación** y los datos de la receta original ya completados.

> **Nota.** En una reaplicación, los datos precargados son editables: confirme o corrija plaga, cultivo, observaciones, caldo y productos con sus dosis antes de guardar.

![Editor de recetas: receta precargada desde la reaplicación](img/ingeniero/escribir-receta-reaplicacion.png)

### 4.2. Completar los datos de la aplicación

1. En **Datos de la aplicación**, verifique la **Fecha** de la receta (obligatoria).
2. Opcionalmente, complete:
   - **Plaga / objetivo** (por ejemplo, *Chinche verde*);
   - **Cultivo** (por ejemplo, *Soja*);
   - **Observaciones**: notas para quien aplica la receta.

![Editor de recetas: datos y productos](img/ingeniero/escribir-receta.png)

### 4.3. Cargar los productos

1. En **Productos**, complete la primera fila:
   - **Producto**: elija el insumo de la lista.
   - **Base de dosificación**: por ejemplo, **Por hectárea**.
   - **Dosis**: cantidad por hectárea.
2. Para sumar otro producto, haga clic en **Agregar producto**.
3. El **Orden de carga** es el orden en que el operario debe incorporar los productos al tanque. Use las flechas **↑** y **↓** para reordenar las filas.
4. Para borrar un producto, use la **✕** de su fila.

> **Nota.** La unidad de la dosis (litros, kilos, etc.) se toma del catálogo de insumos. Si figura *"sin unidad"*, pida al administrador que la defina.

### 4.4. Indicar el caldo

1. En **Caldo**, complete el **Caldo por hectárea**: la cantidad de agua a aplicar por hectárea.
2. Verifique la **Unidad** (por defecto, *L/ha*).
3. El recuadro **Caldo total del lote** calcula el total multiplicando por la superficie del lote.
4. La sección **Resultado** muestra, para cada producto, la dosis por hectárea, por cada 100 L y el **Total a cargar**. Se recalcula a medida que carga los productos.

![Editor de recetas: caldo, resultado y re-aplicación](img/ingeniero/escribir-receta-caldo.png)

### 4.5. Planificar la re-aplicación (opcional)

Si la aplicación requiere un segundo tratamiento (**doble golpe**):

1. En **Plan de reaplicación (opcional)**, elija **Programar reaplicación**.
2. Seleccione una de las opciones:
   - **Sin reaplicación**: no se programa una segunda aplicación.
   - **Por intervalo (días)**: complete el **Intervalo (días)** con un número entero de 1 día o más; el sistema calcula la fecha sumando esos días a la fecha de la receta.
   - **Por fecha**: complete la **Fecha de reaplicación**, que debe ser posterior a la fecha de la receta.
3. Sólo se muestra y guarda el campo correspondiente a la opción elegida; no hace falta cargar intervalo y fecha a la vez.

> **Reaplicación precargada.** Si la tarea proviene de una alerta de doble golpe, el editor abre con los datos de la receta original precargados (plaga, cultivo, observaciones, caldo y productos con dosis) y un aviso **Receta precargada desde la reaplicación**. Revise y confirme o edite lo que necesite antes de **Crear receta**. El plan de reaplicación de la nueva receta comienza en **Sin reaplicación**.

### 4.6. Guardar la receta

1. Haga clic en **Crear receta**.
2. La tarea deja de figurar como **Sin receta** y el operario ya puede consultarla.

Para salir sin guardar, haga clic en **Cancelar**.

### 4.7. Errores al guardar una receta

Si falta un dato, el sistema muestra *"Revisá los campos marcados antes de guardar."* y señala el campo con uno de estos mensajes:

| Mensaje | Qué hacer |
|---|---|
| *"Indicá la fecha de la receta."* | Complete la **Fecha**. |
| *"Agregá al menos un producto."* | Cargue un producto. |
| *"Elegí un producto."* | Elija el insumo en la fila. |
| *"La dosis debe ser mayor que 0."* | Corrija la **Dosis**. |
| *"El caldo por hectárea debe ser mayor que 0."* | Complete el **Caldo por hectárea**. |
| *"Indicá la unidad del caldo (por ejemplo L/ha)."* | Complete la **Unidad**. |
| *"El intervalo debe ser un número entero de 1 día o más."* | Corrija el **Intervalo (días)**. |
| *"La fecha de reaplicación debe ser posterior a la fecha de la receta."* | Corrija la **Fecha de reaplicación**. |

> **Importante.** Cuando la tarea ya comenzó, la receta queda bloqueada y se muestra el aviso **Receta congelada**: ya no se puede modificar.

---

## 5. Alertas de doble golpe y re-aplicación

La sección **Alertas de Doble Golpe y Re-aplicación** lista los lotes con una re-aplicación planificada en sus recetas.

| Estado | Significado |
|---|---|
| **Próxima** | La fecha de re-aplicación se acerca. |
| **Vence hoy** | La re-aplicación debe hacerse hoy. |
| **Vencida** | La fecha ya pasó y no hay una tarea nueva asignada. |

Cada alerta indica el establecimiento, el lote, el cliente, el cultivo, la plaga y la fecha de re-aplicación. La tarea de re-aplicación la crea el administrador; cuando lo hace, la alerta deja de mostrarse y la nueva tarea aparece en la lista de pendientes del ingeniero con la marca **Reaplicación**, vinculada a la receta original para precargar el editor.

> **Nota.** Si la tarea de reaplicación se cancela o se elimina, la alerta vuelve a mostrarse. Si la sección muestra *"No hay alertas de doble golpe ni re-aplicaciones pendientes en los lotes."*, no hay re-aplicaciones próximas.

---

## 6. Mensajes frecuentes

| Mensaje | Causa | Qué hacer |
|---|---|---|
| *"Email o contraseña incorrectos."* | Datos de acceso mal escritos. | Revise el email y la contraseña. |
| *"Tu sesión expiró. Volvé a iniciar sesión."* | Pasó mucho tiempo sin actividad. | Inicie sesión nuevamente. |
| *"Revisá los campos marcados antes de guardar."* | Falta un dato obligatorio en la receta. | Vea [4.7](#47-errores-al-guardar-una-receta). |

---

## 7. Preguntas frecuentes

**¿Puedo modificar una receta ya guardada?**
Solo mientras la tarea no haya comenzado. Después queda como **Receta congelada**.

**¿Por qué no veo otros módulos en el menú?**
El perfil Ingeniero agrónomo accede únicamente a **Recetas**.

**¿Quién crea la tarea de re-aplicación?**
El administrador, desde la alerta de doble golpe. Luego la tarea aparece en su lista para que escriba la receta.

**¿La nueva receta de reaplicación trae los datos de la original?**
Sí. Al crearse la tarea desde la alerta de doble golpe, el editor abre con plaga, cultivo, observaciones, caldo y productos con dosis de la receta original precargados. Puede confirmarlos o editarlos antes de crear la receta.

**¿Qué pasa con la alerta cuando el administrador crea la tarea de reaplicación?**
Desaparece de la lista de alertas. Si la tarea de reaplicación se cancela o se elimina, la alerta vuelve a mostrarse.

---

## 8. Glosario

| Término | Definición |
|---|---|
| **Receta fitosanitaria** | Indicación de productos, dosis y caldo para una aplicación. |
| **Caldo** | Mezcla de agua y productos que se aplica por hectárea. |
| **Base de dosificación** | Referencia de la dosis (por ejemplo, por hectárea). |
| **Orden de carga** | Orden en que se incorporan los productos al tanque. |
| **Doble golpe** | Segunda aplicación de un producto en el mismo lote, a un intervalo definido. |
| **Receta congelada** | Receta que ya no se puede modificar porque la tarea comenzó. |
