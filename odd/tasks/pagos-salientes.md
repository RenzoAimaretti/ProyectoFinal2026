# Pagos salientes y proveedores

Un eCheq `EMITIDO` es dinero que sale y hoy no tiene contraparte contable: `Payment` modela solo entradas y no existe el concepto de proveedor. Esta feature agrega proveedores y egresos para que ese cheque electrónico deje de ser un registro suelto.

Alcance decidido (L2): administración propia de proveedores, y **solo el pago** —sin facturas de proveedor ni cuenta corriente—.

Rama: `feat/pagos-salientes`, cortada de `dev` @ `b68470d`. PR contra `dev`.

## Specs

### S1 — Proveedores administrados por el usuario

> Administración propia de proveedores

Existe una entidad `Supplier` del **tenant** (como `Client`, no de la firma): nombre obligatorio, CUIT, teléfono y email opcionales, y un flag `active`. Se administran en una pantalla propia con alta, edición y baja lógica; desactivar un proveedor no borra sus pagos.

> El pago saliente necesita un proveedor. ¿Cómo se cargan? → Administración propia de proveedores

Decisión del cliente (L2.1). Se descartó crearlos al vuelo desde el formulario de pago porque un nombre mal tipeado parte los totales de un mismo proveedor en dos.

### S2 — Registrar un egreso

> Solo el pago (recomendado)

`OutgoingPayment`, siempre dentro de **una firma**: proveedor, fecha, importe (mayor que cero), medio (`EFECTIVO`, `TRANSFERENCIA`, `CHEQUE`, `ECHEQ`) y notas opcionales. Lecturas y listados filtrados por firma; un egreso de otra firma responde no encontrado.

No hay liquidación ni saldo: es el registro de que se pagó.

### S3 — El eCheq emitido se vincula a su egreso

Un eCheq `EMITIDO` guarda el egreso con el que salió la plata, del mismo modo que un `RECIBIDO` guarda su cobro. Al debitarse, el sistema **ofrece** registrar el egreso y vincularlo; nunca lo crea solo. Un eCheq `RECIBIDO` sigue vinculándose a un cobro y nunca a un egreso.

### S4 — El egreso no se puede desviar a otra firma

**Corrección del padre (L4):** el eCheq guarda al emisor como texto libre (`issuer`), no como referencia a un proveedor, así que el proveedor **no es derivable**. La confirmación al debitar muestra fecha e importe de solo lectura y exige **elegir el proveedor** de la lista; la firma sale del JWT y no se toca.

El backend rechaza vincular un egreso de otra firma, o a un eCheq que no sea `EMITIDO`.

### S5 — Aislamiento por firma

Toda lectura de egresos filtra por `companyId`. Un egreso de otra firma es invisible, no un 403 que revele su existencia. Los proveedores, al ser del tenant, son visibles para todas sus firmas; el pago no.

## Tasks

| ID | Tarea | Specs | Ruta |
|----|-------|-------|------|
| T1 | Entidad `Supplier` con migración y módulo hexagonal (alta, edición, baja lógica, listado) | S1 | inline |
| T2 | `OutgoingPayment` con migración y módulo (alta, listado, detalle) scopeado por firma | S2, S5 | inline |
| T3 | `Echeq.outgoingPaymentId` y las rutas para ofrecer, crear y vincular el egreso, con validación de firma y de dirección | S3, S4 | inline |
| T4 | UI de proveedores: listado con búsqueda y formulario de alta/edición | S1 | worker |
| T5 | UI de egresos en Finanzas: listado paginado y alta con proveedor, fecha, importe y medio | S2 | worker |
| T6 | Oferta de registro del egreso al debitar un eCheq emitido | S3, S4 | worker |

## Fuera de alcance

Facturas de proveedor y cuentas por pagar; retenciones; conciliación bancaria; exportación contable; reportes de egresos por proveedor más allá del listado.

## Log

**L1 — Pedido del cliente (verbatim).**

> Hagamos esta en una PR nueva Pago saliente (caro), los cambios que hicimos recien mergemos a dev

**L2 — Decisiones del cliente sobre el alcance.**

1. Proveedores: **administración propia**.
2. Alcance: **solo el pago**, sin factura de proveedor.

**L3 — Estado previo.** Los cambios recientes (área de lotes, paginación y edición de lotes, selector de archivos) se mergearon a `dev` en la PR #33, junto con la PR #31 que ya estaba mergeada.

**L4 — Corrección del padre sobre S4.** El spec original suponía un proveedor de solo lectura en la confirmación del eCheq, pero el emisor del eCheq es texto libre: no hay forma de resolver el proveedor sin inventarlo. Se elige de la lista, que es el único dato que el sistema no puede deducir.
