# Manual de Usuario — Cliente / Productor

**Plataforma SaaS Agro-Trazabilidad · Dashboard web**

| Campo | Valor |
|---|---|
| Perfil | Cliente / Productor (usuario auditor) |
| Perfil en el sistema | Productor |
| Versión del manual | 0.1 (borrador para revisión) |
| Fecha | 15/12/2026 |

---

## Índice

1. [Introducción](#1-introducción)
2. [Requisitos y acceso al sistema](#2-requisitos-y-acceso-al-sistema)
3. [Primer ingreso: completar su cuenta](#3-primer-ingreso-completar-su-cuenta)
4. [Conociendo la pantalla principal](#4-conociendo-la-pantalla-principal)
5. [Panel principal: resumen operativo](#5-panel-principal-resumen-operativo)
6. [Métricas](#6-métricas)
7. [Insumos](#7-insumos)
8. [Mensajes frecuentes](#8-mensajes-frecuentes)
9. [Preguntas frecuentes](#9-preguntas-frecuentes)
10. [Glosario](#10-glosario)

---

## 1. Introducción

### 1.1. Propósito del manual

Este manual explica cómo usar el **portal del productor** de la Plataforma SaaS Agro-Trazabilidad: seguir el avance de las labores en sus lotes, controlar los insumos que entregó al contratista y descargar informes.

### 1.2. A quién va dirigido

A los clientes del contratista: productores y dueños de campos.

### 1.3. Qué puede hacer

| Tarea | Dónde |
|---|---|
| Ver el mapa de sus lotes y las labores del día. | **Panel principal** |
| Consultar indicadores de campaña y descargar un informe en PDF. | **Métricas** |
| Controlar el balance de sus insumos y registrar entregas. | **Insumos** |

---

## 2. Requisitos y acceso al sistema

### 2.1. Requisitos

- Una computadora, tablet o celular con navegador web actualizado.
- Conexión a internet.
- El usuario y la contraseña temporal que le entregó el contratista.

### 2.2. Cómo iniciar sesión

1. Abra el navegador e ingrese a la dirección del sistema.
2. Complete el campo **Email**.
3. Complete el campo **Contraseña**.
4. Haga clic en **Ingresar**.

![Pantalla de inicio de sesión](img/comun/login.png)

La primera vez que ingrese, el sistema le pedirá completar su cuenta (ver [sección 3](#3-primer-ingreso-completar-su-cuenta)).

### 2.3. Cómo cerrar sesión

Haga clic en **Salir**, en la esquina superior derecha.

---

## 3. Primer ingreso: completar su cuenta

La primera vez que ingresa con la contraseña temporal, el sistema muestra la pantalla **Completá tu cuenta**. No podrá usar el portal hasta completarla.

1. En **Contraseña actual**, escriba la contraseña temporal que le entregó el contratista.
2. En **Nueva contraseña**, escriba una contraseña propia de **al menos 8 caracteres**.
3. Repítala en **Repetir nueva contraseña**.
4. Complete su **Teléfono** (por ejemplo, *+54 9 11 5555 5555*).
5. Complete su **Dirección** (por ejemplo, *Ruta 5 km 120, Chivilcoy*).
6. Haga clic en **Guardar y continuar**.

El sistema confirma con *"Datos actualizados"* y abre el **Panel principal**. Desde ese momento, ingrese con su nueva contraseña.

| Mensaje | Qué hacer |
|---|---|
| *"La contraseña actual es incorrecta."* | Revise la contraseña temporal. |
| *"La nueva contraseña debe tener al menos 8 caracteres."* | Use una contraseña más larga. |
| *"Las contraseñas no coinciden."* | Escriba la misma contraseña en los dos campos. |
| *"Ingresá tu teléfono."* / *"Ingresá tu dirección."* | Complete el dato faltante. |

> **Nota.** Si ingresó con una cuenta equivocada, use **Cerrar sesión y entrar con otra cuenta**.

---

## 4. Conociendo la pantalla principal

![Portal del productor](img/productor/inicio.png)

| Zona | Contenido |
|---|---|
| **Menú lateral** | **Panel principal**, **Métricas** e **Insumos**. |
| **Encabezado** | Título de la pantalla, cambio de tema claro/oscuro, su email con el perfil **Productor** y el botón **Salir**. |
| **Área de trabajo** | Contenido de la pantalla elegida. |

---

## 5. Panel principal: resumen operativo

### 5.1. Para qué sirve

El **Panel principal** (encabezado **Portal del productor**) resume el estado de sus campos: mapa de lotes, indicadores de campaña, labores del día y últimas entregas de insumos.

### 5.2. Cómo filtrar la información

1. En **Mis establecimientos**, elija un campo o deje **Todos mis campos**.
2. En **Campaña**, elija la campaña o deje **Todas**.
3. Haga clic en **Actualizar** para recargar los datos.

### 5.3. Indicadores

| Indicador | Qué muestra |
|---|---|
| **Clima y viento** | Temperatura, viento y lluvia del lote elegido. |
| **Dólar oficial** y **Pizarra BCR** | Cotizaciones de referencia. |
| **Superficie sembrada** | Hectáreas sembradas y su distribución por cultivo. |
| **Total cosechado** | Toneladas cosechadas y rinde promedio. |
| **Actividades de hoy** | Cantidad de labores del día y cuántas están en curso. |
| **Estado de insumos** | **Al día** o la cantidad de insumos **faltantes**, y las recepciones pendientes. |

### 5.4. Actividades del día

La línea de tiempo **Actividades del día** muestra las labores programadas hoy en sus lotes y su estado: **Finalizada**, **En curso** o **Pendiente**.

### 5.5. Mapa de sus lotes

Más abajo, **Mapa SIG de tus lotes** muestra sus lotes sobre la imagen satelital.

![Mapa SIG de sus lotes](img/productor/inicio-mapa.png)

1. En la lista **Tus lotes**, haga clic en un lote para ubicarlo en el mapa.
2. El color de cada lote indica su estado: **Libre**, **Sembrado**, **Aplicado** o **Cosechado**.

La sección **Últimas recepciones** resume sus entregas de insumos recientes. El enlace **Ir a Insumos** abre el detalle.

---

## 6. Métricas

### 6.1. Para qué sirve

Muestra un tablero de indicadores de campaña que usted puede personalizar, y permite descargar un informe en PDF.

![Métricas](img/productor/metricas.png)

### 6.2. Cómo filtrar las métricas

Elija el **Establecimiento** y la **Campaña**, y haga clic en **Actualizar**.

### 6.3. Cómo personalizar el tablero

1. Haga clic en **Editar página**.
2. Para reordenar una tarjeta, arrástrela a su nueva posición o use **Mover atrás** / **Mover adelante**.
3. Para cambiar su tamaño, use **Cambiar ancho…**.
4. Para quitarla, use **Quitar**.
5. Cuando termine, haga clic en **Listo**.

![Edición del tablero](img/productor/metricas-editar.png)

Para volver al diseño original, haga clic en **Restablecer**.

> **Nota.** El diseño del tablero se guarda en el navegador que usa. Si ingresa desde otra computadora, verá el diseño predeterminado.

### 6.4. Cómo agregar una métrica al tablero

1. En modo edición, haga clic en **Agregar widgets**.
2. En **Catálogo de widgets**, busque la métrica en *"Buscar métrica o estadística…"* o filtre por categoría: **Producción y rinde**, **Lotes y superficie**, **Insumos y stock** o **Mercado**.
3. Haga clic en **Agregar** junto a la métrica.

![Catálogo de widgets](img/productor/metricas-catalogo.png)

El tablero admite hasta 12 métricas.

### 6.5. Cómo descargar un informe en PDF

1. Haga clic en **Descargar PDF**.
2. Elija el período: **Por mes**, **Entre fechas** o **Todo el período**.
3. Opcionalmente, marque **Incluir resumen ejecutivo con IA** para agregar al informe un resumen generado automáticamente.
4. Elija las métricas a incluir. Use los atajos **Activas en tablero**, **Todas** o **Ninguna**.
5. Confirme la descarga con el botón de la ventana.

![Descargar informe en PDF](img/productor/metricas-pdf.png)

El navegador descarga un archivo con el nombre `informe-metricas-<cliente>-<período>.pdf`.

| Mensaje | Qué hacer |
|---|---|
| *"Seleccioná al menos una métrica para incluir en el informe."* | Marque al menos una métrica. |
| *"Completá la fecha de inicio y la fecha de fin."* | Complete ambas fechas. |
| *"La fecha Desde no puede ser posterior a la fecha Hasta."* | Corrija el rango. |

---

## 7. Insumos

### 7.1. Para qué sirve

Le permite controlar los insumos que entregó al contratista: cuánto ingresó, cuánto se consumió en las labores y cuánto queda disponible.

![Insumos](img/productor/insumos.png)

La pantalla tiene dos pestañas: **Mi balance** y **Mis ingresos**.

### 7.2. Cómo leer su balance

| Columna | Significado |
|---|---|
| Ingresado | Cantidad entregada y validada por el contratista. |
| Consumido | Cantidad usada en labores aprobadas. |
| Disponible | Ingresado menos consumido. |
| Planificado (recetas) | Cantidad que requieren las recetas pendientes en sus lotes. |
| Balance vs. recetas | **Faltante** (no alcanza para lo planificado), **OK** o **Sobrante**. |

> **Importante.** Si un insumo figura como **Faltante**, coordine una nueva entrega con el contratista para no demorar las labores.

### 7.3. Cómo registrar una entrega de insumos

1. Haga clic en **Registrar ingreso**.
2. En la ventana **Registrar ingreso de insumos**, el **Cliente** ya figura con su nombre. Indique la **Fecha**.
3. En cada fila, elija el **Insumo** y escriba la **Cantidad**. Use **Agregar** para sumar filas.
4. Opcionalmente, haga clic en **Adjuntar fotos** para subir fotos del remito (hasta 5 imágenes).
5. Haga clic en **Registrar ingreso**.

![Registrar ingreso de insumos](img/productor/insumos-registrar.png)

El sistema confirma con *"Ingreso registrado"*. La entrega queda **pendiente de validación por el administrador**, y suma a su balance cuando el contratista la valida.

| Mensaje | Qué hacer |
|---|---|
| *"Indicá una fecha."* | Complete la fecha. |
| *"Completá insumo y cantidad mayor a cero en cada fila."* | Revise cada fila. |
| *"No repitas el mismo insumo en un ingreso."* | Sume las cantidades en una sola fila. |
| *"Podés adjuntar hasta 5 fotos por ingreso."* | Quite fotos. |
| *"Todos los archivos deben ser imágenes."* | Adjunte solo imágenes. |

### 7.4. Cómo seguir sus entregas

En la pestaña **Mis ingresos** puede ver cada entrega y su estado:

| Estado | Significado |
|---|---|
| **Pendiente de validación** | El contratista todavía no la controló. |
| **Validada** | Fue controlada y sumó a su stock. |
| **Rechazada** | El contratista la rechazó indicando un motivo. |

---

## 8. Mensajes frecuentes

| Mensaje | Causa | Qué hacer |
|---|---|---|
| *"Email o contraseña incorrectos."* | Datos de acceso mal escritos. | Revise el email y la contraseña. |
| *"No pudimos conectar con el servidor. Revisá tu conexión."* | Sin conexión a internet. | Verifique su conexión y vuelva a intentar. |
| *"Tu sesión expiró. Volvé a iniciar sesión."* | Pasó mucho tiempo sin actividad. | Inicie sesión nuevamente. |

---

## 9. Preguntas frecuentes

**Olvidé mi contraseña. ¿Qué hago?**
Comuníquese con el contratista.

**¿Por qué mi entrega no suma al balance?**
Porque todavía está **Pendiente de validación**. Suma cuando el contratista la valida.

**¿Puedo ver los lotes de otros productores?**
No. El portal muestra solo sus establecimientos y lotes.

**¿Por qué mi tablero de métricas se ve distinto en otra computadora?**
El diseño personalizado se guarda en cada navegador.

---

## 10. Glosario

| Término | Definición |
|---|---|
| **Establecimiento** | Campo de su propiedad, formado por uno o más lotes. |
| **Lote** | Parcela de un establecimiento. |
| **Campaña** | Ciclo agrícola (por ejemplo, 2026/27). |
| **Labor** | Trabajo realizado en un lote: siembra, pulverización, cosecha, etc. |
| **Recepción / ingreso** | Entrega de insumos al contratista. |
| **Balance vs. recetas** | Comparación entre el stock disponible y lo que requieren las recetas planificadas. |
| **SIG** | Sistema de Información Geográfica: el mapa satelital de sus lotes. |
