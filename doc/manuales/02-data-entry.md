# Manual de Usuario — Operativo Administrativo (Data Entry)

**Plataforma SaaS Agro-Trazabilidad · Dashboard web**

| Campo | Valor |
|---|---|
| Perfil | Operativo Administrativo / Data Entry |
| Perfil en el sistema | Supervisor |
| Versión del manual | 0.1 (borrador para revisión) |
| Fecha | 15/12/2026 |

---

## Índice

1. [Introducción](#1-introducción)
2. [Requisitos y acceso al sistema](#2-requisitos-y-acceso-al-sistema)
3. [Conociendo la pantalla principal](#3-conociendo-la-pantalla-principal)
4. [Validar recepciones de insumos (remitos)](#4-validar-recepciones-de-insumos-remitos)
5. [Facturas](#5-facturas)
6. [Cobros](#6-cobros)
7. [Cheques](#7-cheques)
8. [eCheqs](#8-echeqs)
9. [Proveedores y pagos](#9-proveedores-y-pagos)
10. [Gastos](#10-gastos)
11. [Categorías de gastos](#11-categorías-de-gastos)
12. [Mis sugerencias](#12-mis-sugerencias)
13. [Consultar clientes](#13-consultar-clientes)
14. [Mensajes frecuentes](#14-mensajes-frecuentes)
15. [Preguntas frecuentes](#15-preguntas-frecuentes)
16. [Glosario](#16-glosario)

---

## 1. Introducción

### 1.1. Propósito del manual

Este manual explica cómo realizar la **carga administrativa** en el dashboard web de la Plataforma SaaS Agro-Trazabilidad: validación de remitos de insumos, facturas, cobros, cheques, eCheqs, pagos a proveedores y gastos.

### 1.2. A quién va dirigido

Al personal administrativo dedicado a la carga rápida y la conciliación de comprobantes. Este personal ingresa al sistema con el perfil **Supervisor**.

### 1.3. Qué puede hacer y qué no

| Puede | No puede |
|---|---|
| Validar o rechazar recepciones de insumos. | Ver el **Tarifario** ni la **Calculadora** de rentabilidad. |
| Emitir facturas, registrar cobros, cheques, eCheqs y pagos. | Modificar o borrar un gasto directamente: debe **sugerir** el cambio al administrador. |
| Registrar gastos y administrar sus categorías. | Dar de alta clientes. |

> **Nota.** El perfil Supervisor también tiene acceso a los módulos operativos (Producción, Campos de clientes, Maquinaria, etc.). Su uso se describe en el **Manual del Administrador**. Este manual cubre solo las tareas administrativas.

---

## 2. Requisitos y acceso al sistema

### 2.1. Requisitos

- Una computadora con un navegador web actualizado (Google Chrome, Microsoft Edge o Mozilla Firefox).
- Conexión a internet.
- Un usuario con perfil **Supervisor**, entregado por el administrador.

### 2.2. Cómo iniciar sesión

1. Abra el navegador e ingrese a la dirección del sistema.
2. En la pantalla **Iniciar sesión**, complete el campo **Email**.
3. Complete el campo **Contraseña**.
4. Haga clic en **Ingresar**.

![Pantalla de inicio de sesión](img/comun/login.png)

Si los datos son correctos, el sistema muestra el **Panel principal**.

### 2.3. Cómo cerrar sesión

Haga clic en **Salir**, en la esquina superior derecha.

---

## 3. Conociendo la pantalla principal

![Panel principal del Supervisor](img/data-entry/inicio.png)

### 3.1. Zonas de la pantalla

| Zona | Función |
|---|---|
| **Menú lateral** (izquierda) | Acceso a los módulos. Las tareas de este manual están en **Finanzas** y **Clientes**. |
| **Encabezado** (arriba) | Título de la pantalla, cambio de tema claro/oscuro, su email y perfil (**Supervisor**) y el botón **Salir**. |
| **Área de trabajo** (centro) | Contenido del módulo elegido. |

### 3.2. Qué mirar al iniciar el día

En el **Panel principal**, la tarjeta **Recepciones por validar** muestra los remitos de insumos que esperan validación. Es la primera tarea pendiente del día (ver [sección 4](#4-validar-recepciones-de-insumos-remitos)).

### 3.3. Elementos comunes

- **Paginación.** Las tablas muestran 10 filas por página. Use **Anterior** y **Siguiente**.
- **Actualizar.** Vuelve a cargar los datos de la pantalla.
- **Campos obligatorios.** Los formularios marcan con un asterisco (\*) los campos obligatorios.

---

## 4. Validar recepciones de insumos (remitos)

### 4.1. Para qué sirve

Cuando un cliente entrega insumos, la recepción queda **Pendiente de validación**. Al validarla, el stock del cliente se actualiza.

### 4.2. Cómo validar una recepción

1. En el **Panel principal**, ubique la tarjeta **Recepciones por validar**.
2. Haga clic en **Revisar** junto a la recepción.
3. Compare el remito físico con los **Insumos declarados**. Si la cantidad recibida es distinta, corríjala en el campo **Validado**. El sistema muestra la diferencia.
4. Haga clic en **Validar**.

![Revisar una recepción](img/data-entry/recepcion-revisar.png)

El sistema confirma con *"Recepción validada"* y *"El stock del cliente se actualizó."*

> **Nota.** Cada cantidad validada debe ser mayor a cero. Si no, el sistema muestra *"Cada cantidad validada debe ser mayor a cero."*

### 4.3. Cómo rechazar una recepción

1. Abra la recepción como en los pasos 1 y 2 de [4.2](#42-cómo-validar-una-recepción).
2. Haga clic en **Rechazar**.
3. Escriba el **Motivo** y confirme con **Rechazar recepción**.

> **Importante.** El motivo es obligatorio: *"Ingresá un motivo para rechazar la recepción."*

---

## 5. Facturas

Ruta: **Finanzas › Facturación y cobros › Facturas**.

![Facturas](img/data-entry/finanzas-facturas.png)

### 5.1. Cómo emitir una factura

1. Haga clic en **Nueva factura**.
2. Elija el **Cliente**.
3. Complete el **Número** y la **Fecha de emisión**.
4. Opcionalmente, complete **Vencimiento (opcional)** y **Notas (opcional)**.
5. En **Conceptos**, complete para cada uno **Descripción**, **Cantidad** y **Precio unitario**. Opcionalmente, elija el **Lote** y la **Tarea** a la que corresponde.
6. Para sumar más conceptos, haga clic en **Agregar concepto**. Para borrar uno, use **Quitar**.
7. Haga clic en **Crear factura**.

![Nueva factura](img/data-entry/finanzas-nueva-factura.png)

### 5.2. Errores al emitir una factura

| Mensaje | Qué hacer |
|---|---|
| *"Seleccioná un cliente."* | Elija el cliente. |
| *"Agregá al menos un concepto."* | Cargue un concepto. |
| *"Cada concepto necesita una descripción, cantidad y precio unitario mayores a cero."* | Complete los tres datos de cada concepto. |
| *"Seleccioná una tarea del lote y cliente de esta factura."* | La tarea elegida no corresponde al lote o al cliente. |

Estados de una factura: **Emitida**, **Cobrada**, **Anulada**.

---

## 6. Cobros

Ruta: **Finanzas › Facturación y cobros › Cobros**.

![Cobros](img/data-entry/finanzas-cobros.png)

Arriba de la tabla se muestran los totales del período: **Facturado**, **Cobrado (facturado)**, **Pendiente** y **Cobrado informal**. El filtro **Tipo de cobro** permite ver **Todos**, **Facturados** o **Informales**.

### 6.1. Cómo registrar un cobro

1. Haga clic en **Nuevo cobro**.
2. Elija el **Cliente**.
3. Elija el **Tipo**:
   - **Facturado**: el cobro cancela una factura. Elija la **Factura**.
   - **Informal**: el cobro no tiene factura asociada.
4. Elija el **Medio**: Efectivo, Transferencia, Cheque o eCheq.
5. Complete el **Importe (ARS)** y la **Fecha**.
6. Opcionalmente, escriba **Notas (opcional)**.
7. Haga clic en **Registrar cobro**.

![Nuevo cobro](img/data-entry/finanzas-nuevo-cobro.png)

> **Nota.** Un cobro facturado requiere una factura: *"Un cobro facturado requiere una factura."*

Para corregir un cobro ya cargado, haga clic en **Editar** en su fila.

---

## 7. Cheques

Ruta: **Finanzas › Facturación y cobros › Cheques**.

![Cheques](img/data-entry/finanzas-cheques.png)

### 7.1. Cómo cargar un cheque

1. Haga clic en **Nuevo cheque**.
2. Complete **Número**, **Emisor**, **Importe** y **Vencimiento**.
3. Opcionalmente, complete **Banco**, **Factura de destino**, **Cobro vinculado** y **Notas**.
4. Opcionalmente, adjunte las fotos del **Frente** y del **Dorso** (PNG, JPEG o WebP de hasta 6 MB).
5. Confirme con el botón de la ventana.

![Nuevo cheque](img/data-entry/finanzas-nuevo-cheque.png)

### 7.2. Cómo actualizar el estado de un cheque

Use los botones de la fila del cheque según su estado:

| Estado actual | Acciones disponibles | Resultado |
|---|---|---|
| **En cartera** | **Depositar** | Pasa a **Depositado**. |
| **En cartera** | **Endosar** | Pasa a **Endosado**. |
| **En cartera** o **Depositado** | **Rechazar** | Pasa a **Rechazado**. Debe indicar el motivo y hacer clic en **Confirmar rechazo**. |
| **Depositado** | **Marcar cobrado** | Pasa a **Cobrado**. |

Si el cheque cobrado tiene una **Factura de destino**, el sistema ofrece **Registrar cobro del cheque**. Haga clic en **Preparar cobro** para cargar el cobro con los datos del cheque, o en **Ahora no**.

---

## 8. eCheqs

Ruta: **Finanzas › Facturación y cobros › eCheqs**.

![eCheqs](img/data-entry/finanzas-echeqs.png)

La pantalla tiene dos tablas: **eCheqs pendientes** (los vencidos se marcan con **· Vencido**) y **eCheqs conciliados**.

### 8.1. Cómo cargar un eCheq

1. Haga clic en **Nuevo eCheq**.
2. Complete **Código**, **Emisor**, **Importe**, **Tipo** (**Recibido** o **Emitido**) y **Vencimiento**.
3. Opcionalmente, adjunte el **Comprobante**.
4. Confirme con el botón de la ventana.

![Nuevo eCheq](img/data-entry/finanzas-nuevo-echeq.png)

> **Nota.** Si falta algún dato, el sistema muestra *"Indicá el código, emisor, importe mayor a cero, tipo y vencimiento del eCheq."*

### 8.2. Cómo conciliar un eCheq

1. En **eCheqs pendientes**, ubique el eCheq.
2. Haga clic en **Acreditar** (si es recibido) o **Debitar** (si es emitido).
3. El sistema ofrece registrar el cobro o el pago correspondiente.

Para anularlo, haga clic en **Rechazar**. Estados: **Pendiente**, **Acreditado**, **Debitado**, **Rechazado**.

---

## 9. Proveedores y pagos

Ruta: **Finanzas › Egresos**.

### 9.1. Cómo dar de alta un proveedor

1. Abra **Proveedores**.
2. Haga clic en **Nuevo proveedor**.
3. Complete el **Nombre** (obligatorio).
4. Opcionalmente, complete CUIT, Teléfono y Email.
5. Confirme con el botón de la ventana.

![Proveedores](img/data-entry/finanzas-proveedores.png)

![Nuevo proveedor](img/data-entry/finanzas-nuevo-proveedor.png)

Para modificar un proveedor, use **Editar**. Para darlo de baja, use **Desactivar** y confirme con **Confirmar baja**.

### 9.2. Cómo registrar un pago a un proveedor

1. Abra **Pagos**.
2. Haga clic en **Nuevo pago**.
3. Elija el **Proveedor**.
4. Complete **Fecha**, **Importe (ARS)** y **Medio**.
5. Haga clic en **Registrar pago**.

> **Nota.** El botón **Nuevo pago** se habilita cuando existe al menos un proveedor activo.

---

## 10. Gastos

Ruta: **Finanzas › Gastos**.

![Gastos](img/data-entry/finanzas-gastos.png)

### 10.1. Cómo registrar un gasto

1. Haga clic en **Nuevo gasto**.
2. Elija el **Lote** y la **Categoría**.
3. Complete **Fecha**, **Descripción**, **Monto** y **Moneda**. Si la moneda es kilos de cereal, elija también el **Grano**.
4. Haga clic en **Continuar**.
5. En **Confirmá el gasto**, revise los datos y haga clic en **Confirmar y guardar**. Para corregir algo, use **Volver a editar**.

![Nuevo gasto](img/data-entry/finanzas-nuevo-gasto.png)

### 10.2. Cómo sugerir la corrección o la baja de un gasto

El perfil Supervisor no modifica ni borra gastos directamente. Envía una **sugerencia** que el administrador aprueba o rechaza.

1. En la fila del gasto, haga clic en **Sugerir edición** (para corregirlo) o en **Sugerir baja** (para eliminarlo).
2. Si sugiere una edición, modifique los datos en la ventana.
3. Envíe la sugerencia.

![Sugerir edición de un gasto](img/data-entry/finanzas-sugerir-edicion.png)

Mientras la sugerencia está pendiente, el gasto muestra la marca **Sugerencia pendiente** y no admite otra sugerencia.

### 10.3. Cómo buscar gastos

Use los filtros **Lote**, **Categoría**, **Desde** y **Hasta**.

---

## 11. Categorías de gastos

Ruta: **Finanzas › Categorías**.

![Categorías de gastos](img/data-entry/finanzas-categorias.png)

| Tarea | Pasos |
|---|---|
| Crear | Escriba el nombre en **Nueva categoría** y haga clic en **Agregar**. |
| Renombrar | Haga clic en **Renombrar**, cambie el nombre y confirme. |
| Desactivar / activar | Haga clic en **Desactivar** o **Activar**. |
| Eliminar | Haga clic en **Eliminar**. Si está en uso, el sistema ofrece **Marcar como inactiva**. |

---

## 12. Mis sugerencias

Ruta: **Finanzas › Sugerencias**.

Muestra las sugerencias que usted envió y su estado. Use el filtro **Estado** para ver solo un tipo.

![Mis sugerencias](img/data-entry/finanzas-sugerencias.png)

| Estado | Significado |
|---|---|
| **Pendiente** | El administrador todavía no la revisó. |
| **Aprobada** | El cambio se aplicó al gasto. |
| **Rechazada** | El administrador la rechazó indicando un motivo. |

---

## 13. Consultar clientes

Ruta: **Clientes**.

Muestra la lista de clientes con su CUIT y su estado. Use el buscador *"Buscar cliente…"*.

![Clientes](img/data-entry/clientes.png)

> **Nota.** El alta de clientes la realiza el administrador.

---

## 14. Mensajes frecuentes

| Mensaje | Causa | Qué hacer |
|---|---|---|
| *"Email o contraseña incorrectos."* | Datos de acceso mal escritos. | Revise el email y la contraseña. |
| *"Tu sesión expiró. Volvé a iniciar sesión."* | Pasó mucho tiempo sin actividad. | Inicie sesión nuevamente. |
| *"Tu rol no tiene permiso para resolver esta acción."* | La acción no corresponde a su perfil. | Consulte al administrador. |
| *"No se pudo completar la operación. Intentá de nuevo."* | Error general. | Vuelva a intentar. Si persiste, avise al administrador. |

---

## 15. Preguntas frecuentes

**¿Por qué no veo las pestañas Tarifario y Calculadora?**
Son exclusivas del administrador.

**¿Por qué no puedo editar un gasto?**
El perfil Supervisor sugiere los cambios y el administrador los aprueba. Vea [10.2](#102-cómo-sugerir-la-corrección-o-la-baja-de-un-gasto).

**Cargué un cobro con un dato equivocado. ¿Qué hago?**
Haga clic en **Editar** en la fila del cobro y corrija el dato.

**¿Por qué el botón Nuevo pago está deshabilitado?**
Porque no hay proveedores activos. Dé de alta uno en **Egresos › Proveedores**.

---

## 16. Glosario

| Término | Definición |
|---|---|
| **Recepción / remito** | Ingreso de insumos que el cliente entrega al contratista. |
| **Cobro facturado** | Cobro asociado a una factura. |
| **Cobro informal** | Cobro sin factura asociada. |
| **Endosar** | Transferir un cheque a un tercero. |
| **eCheq** | Cheque electrónico. |
| **Acreditar / Debitar** | Conciliar un eCheq recibido (acreditar) o emitido (debitar). |
| **Sugerencia** | Pedido de cambio o baja de un gasto que el administrador aprueba o rechaza. |
