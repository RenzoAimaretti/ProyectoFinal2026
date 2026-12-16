# Justificación Tecnológica

Plataforma Integral SaaS de Trazabilidad Agropecuaria

Informe de Proyecto Final

Versión 1.0 — Diciembre 2026

## 1. Introducción

### 1.1. Contexto del sistema

Agro Trazabilidad es una plataforma SaaS destinada a contratistas rurales y productores agropecuarios. Unifica en un único sistema la gestión de campos y lotes, producción, insumos, maquinaria, personal, finanzas y ganadería, con trazabilidad completa desde la firma hasta cada lote.

El sistema se compone de tres piezas: un servidor central que expone los servicios y concentra la lógica de negocio, una aplicación web para la administración y para el portal del cliente, y una aplicación móvil que utiliza el operario en el campo, frecuentemente sin conexión a internet.

### 1.2. Objetivo del informe

Este informe justifica dos decisiones del proyecto. En primer lugar, la elección de los lenguajes de programación con los que se construye el sistema. En segundo lugar, las herramientas que el sistema pone a disposición de sus usuarios para apoyar la toma de decisiones.

### 1.3. Alcance

El análisis de los lenguajes se centra en sus capacidades técnicas y en cómo responden a los requisitos del sistema, sin entrar en el detalle de librerías ni de implementaciones particulares. El análisis de las herramientas de decisión describe las funcionalidades disponibles en la versión actual del sistema.

## 2. Justificación de la elección de los lenguajes de programación

### 2.1. Lenguajes adoptados

El sistema se construye con dos lenguajes de programación principales y un lenguaje de consulta para la base de datos, distribuidos según la capa en la que trabajan.

*Tabla 1. Lenguajes adoptados por capa del sistema.*

| Capa | Lenguaje | Función en el sistema |
|------|----------|-----------------------|
| Servidor | TypeScript | Lógica de negocio, seguridad, sincronización de datos e integración con fuentes externas. |
| Aplicación web | TypeScript | Administración de la operación y portal de auditoría del cliente. |
| Aplicación móvil | Dart | Carga de datos en el campo con funcionamiento sin conexión. |
| Base de datos | SQL (PostgreSQL) | Almacenamiento persistente, integridad y consultas de la información. |

### 2.2. Criterios de selección

La elección se basó en tres criterios: la experiencia previa del equipo, el tipado estático como apoyo a un desarrollo asistido por inteligencia artificial, y la necesidad de una aplicación móvil que funcione sin conexión y acceda al hardware del dispositivo.

#### 2.2.1. Experiencia previa del equipo

El equipo ya había trabajado con TypeScript en proyectos anteriores. Elegir un lenguaje conocido redujo la curva de aprendizaje y permitió concentrar el esfuerzo en la complejidad propia del dominio: la trazabilidad, la operación de varias firmas dentro de un mismo grupo y la sincronización de datos cargados sin conexión.

Utilizar el mismo lenguaje en el servidor y en la aplicación web suma una ventaja adicional: ambas capas comparten convenciones, herramientas de calidad de código y forma de trabajo, lo que permite que cualquier integrante del equipo intervenga en cualquiera de ellas.

#### 2.2.2. Tipado estático en un desarrollo asistido por inteligencia artificial

TypeScript y Dart son lenguajes de tipado estático: el tipo de cada dato se conoce y se verifica al compilar, antes de ejecutar el sistema.

Este criterio cobró un peso especial porque el proyecto se desarrolla con el apoyo de asistentes de inteligencia artificial. En ese contexto, la combinación de tipado estático y un lenguaje conocido por el equipo aportó tres beneficios.

El primero es que los tipos funcionan como contratos explícitos. Cada función y cada estructura de datos declaran qué reciben y qué devuelven; el código generado por la inteligencia artificial debe respetar esos contratos, y el compilador rechaza el que no lo hace.

El segundo es una revisión más rápida y confiable. Como el equipo domina el lenguaje, puede leer y validar el código propuesto con criterio propio, en lugar de aceptarlo sin comprenderlo.

El tercero es un código más legible y mantenible. Los tipos documentan la intención del código y vuelven más seguros los cambios posteriores: al modificar un modelo de datos, el compilador señala cada punto del sistema que debe ajustarse.

#### 2.2.3. Funcionamiento sin conexión y acceso al hardware del dispositivo

El operario carga partes diarios, fotografías y consumos de combustible en lugares sin cobertura. Por eso la aplicación móvil debe operar sin conexión, guardar los datos en el propio dispositivo y sincronizarlos con el servidor cuando recupera la señal. Además, el módulo ganadero requiere leer caravanas electrónicas mediante conexión Bluetooth o USB.

Dart, junto con su framework multiplataforma Flutter, responde a ambos requisitos desde una única base de código para Android e iOS, como se detalla en la sección 2.4.

### 2.3. Capacidades técnicas de TypeScript

TypeScript es un lenguaje que extiende JavaScript con un sistema de tipos estático. Sus capacidades más relevantes para el sistema son las siguientes.

**Sistema de tipos expresivo.** Además de los tipos básicos, permite definir estructuras, tipos genéricos reutilizables y uniones de valores posibles. Esto permite modelar con precisión los estados del negocio, por ejemplo los estados por los que pasa un parte de trabajo hasta su aprobación, y obliga a contemplar todos los casos en cada punto del código. La inferencia de tipos reduce la cantidad de anotaciones necesarias sin perder estas garantías.

**Un mismo lenguaje en servidor y navegador.** TypeScript se compila a JavaScript, que se ejecuta tanto en el servidor como en el navegador. Las estructuras de datos que intercambian la aplicación web y el servidor pueden describirse con el mismo lenguaje, lo que reduce los errores de comunicación entre ambas capas.

**Modelo de ejecución asincrónico.** El entorno de ejecución del servidor procesa las operaciones de entrada y salida, como consultas a la base de datos o a servicios externos, sin bloquear la atención de otras solicitudes. Esto le permite atender muchas conexiones simultáneas con pocos recursos, una característica adecuada para recibir las sincronizaciones de varios dispositivos móviles al mismo tiempo.

**Decoradores y metadatos.** El lenguaje permite anotar clases y propiedades con información adicional. Esta capacidad hace posible organizar el servidor en módulos independientes, resolver automáticamente las dependencias entre componentes y declarar reglas de validación de datos junto a la propia definición de cada estructura.

**Tipado de extremo a extremo.** Los tipos del servidor pueden generarse automáticamente a partir del esquema de la base de datos. De este modo, un cambio en la estructura de una tabla se refleja como error de compilación en el código que deja de ser compatible.

### 2.4. Capacidades técnicas de Dart

Dart es un lenguaje orientado a objetos y de tipado estático, diseñado para construir interfaces de usuario en múltiples plataformas. Sus capacidades más relevantes para la aplicación móvil son las siguientes.

**Compilación a código nativo.** Para su distribución, Dart compila de forma anticipada a código máquina del dispositivo, lo que ofrece buen rendimiento y arranque rápido incluso en teléfonos de gama media, habituales en el trabajo de campo. Durante el desarrollo, en cambio, permite aplicar cambios sobre la aplicación en ejecución sin reiniciarla, lo que acelera la construcción de las pantallas.

**Seguridad ante valores nulos.** El sistema de tipos de Dart distingue entre los datos que pueden estar ausentes y los que no, y obliga a tratar los primeros de forma explícita. Esto elimina una de las causas más frecuentes de fallos durante la ejecución, algo especialmente valioso en una aplicación que se usa en el campo, donde un error no puede diagnosticarse en el momento.

**Programación asincrónica y concurrente.** El lenguaje incorpora mecanismos para trabajar con resultados que llegan en el futuro y con flujos continuos de datos, y permite ejecutar tareas pesadas en unidades de ejecución aisladas. Gracias a esto, la aplicación puede reaccionar a los cambios de conectividad y sincronizar datos en segundo plano sin que la interfaz se congele.

**Multiplataforma con acceso nativo.** Una única base de código genera la aplicación para Android e iOS y, al mismo tiempo, puede comunicarse con las funciones propias de cada sistema operativo. Así se accede a la cámara para las fotografías de respaldo, al GPS para ubicar las labores y a las conexiones Bluetooth o USB para la lectura de caravanas electrónicas.

**Persistencia local tipada.** Dart permite trabajar con una base de datos embebida en el dispositivo con consultas verificadas por el compilador. Esta base es la que sostiene el funcionamiento sin conexión: los registros se guardan localmente y se envían al servidor cuando se recupera la señal.

### 2.5. Capacidades del motor de base de datos

La información se almacena en PostgreSQL y se consulta mediante SQL. Sus capacidades más relevantes para el sistema son las siguientes.

**Transacciones con garantías ACID.** Cada operación se aplica completa o no se aplica, aun ante fallos. Esto protege la consistencia de los datos financieros y del stock de insumos, donde un registro a medias generaría diferencias difíciles de detectar.

**Integridad referencial.** Las relaciones entre firmas, campos, lotes, labores e insumos se validan en la propia base de datos. Esta capacidad es la base técnica de la trazabilidad que ofrece el sistema.

**Tipos de datos semiestructurados y geométricos.** El motor almacena de forma nativa datos con estructura flexible y figuras geométricas, y permite indexarlos para búsquedas espaciales. Esto permite guardar el polígono de cada lote y localizar lotes por ubicación sin depender de extensiones adicionales.

### 2.6. Consideraciones sobre la decisión

La elección se fundamentó en los tres criterios descritos y no surgió de una comparación formal entre lenguajes alternativos.

Trabajar con dos lenguajes de programación implica que el equipo mantenga conocimientos sobre dos entornos distintos. Este costo se considera justificado, porque los requisitos de la aplicación móvil (funcionamiento sin conexión y acceso al hardware) difieren de los del servidor y de la web, y porque ambos lenguajes comparten el mismo principio de tipado estático que guía el desarrollo del proyecto.

## 3. Herramientas del sistema para la toma de decisiones

### 3.1. Enfoque

El sistema no se limita a registrar la operación. El dato se carga una sola vez, en el lugar donde se genera, y se transforma en información que cada rol utiliza para decidir. Las herramientas que se describen a continuación se agrupan según la decisión que apoyan.

### 3.2. Tablero de métricas configurable

El portal del cliente ofrece un tablero que cada usuario arma a su medida, seleccionando indicadores de un catálogo y ordenándolos según su preferencia. El tablero puede exportarse a PDF para compartirlo o presentarlo como informe.

*Tabla 2. Indicadores disponibles en el tablero de métricas.*

| Categoría | Indicador | Decisión que apoya |
|-----------|-----------|--------------------|
| Producción | Cultivos y rendimiento | Qué cultivos rinden mejor en la campaña. |
| Producción | Avance de campaña por labor | Si las labores avanzan al ritmo esperado. |
| Producción | Ritmo semanal de trabajo | Detectar semanas de baja actividad o atrasos. |
| Producción | Rinde por lote | Qué lotes conviene priorizar o revisar. |
| Producción | Sembrado vs. cosechado por lote | Controlar la superficie cosechada contra la sembrada. |
| Producción | Horas y eficiencia de labor | Evaluar la productividad de la maquinaria y del personal. |
| Lotes | Distribución de lotes por estado | Planificar las próximas labores. |
| Lotes | Recetas activas y re-aplicaciones | Seguir los tratamientos fitosanitarios en curso. |
| Insumos | Balance de insumos | Conocer el stock disponible. |
| Insumos | Faltantes y cobertura vs. recetas | Anticipar compras antes de que falte un insumo. |
| Insumos | Recepciones de insumos | Auditar los ingresos de insumos del cliente. |
| Mercado | Valorización bruta estimada | Estimar el valor de la cosecha para decidir cuándo vender. |

### 3.3. Calculadora de rentabilidad

La calculadora muestra la rentabilidad por cliente, campo y lote para una campaña o un período determinado. Permite valorizar los movimientos al momento en que se aprobaron o a valor actual, ordenar los resultados por cualquier criterio y exportarlos a una planilla de cálculo.

El cálculo se realiza en el servidor, que actúa como única fuente de verdad para el tipo de cambio, el redondeo y la separación de datos entre firmas. De este modo, todas las pantallas y exportaciones presentan el mismo resultado.

Esta herramienta permite al administrador identificar qué clientes, campos o lotes son rentables y dónde conviene ajustar tarifas o costos.

### 3.4. Información de mercado y clima

El sistema incorpora información de fuentes externas y la presenta junto a los datos propios de la operación.

*Tabla 3. Fuentes de información externas.*

| Fuente | Información | Decisión que apoya |
|--------|-------------|--------------------|
| Bolsa de Comercio de Rosario | Precio de pizarra de los granos | Valorizar la cosecha y elegir el momento de venta. |
| DolarAPI | Cotización del dólar oficial | Convertir costos e ingresos entre pesos y dólares. |
| Open-Meteo | Pronóstico del clima según la ubicación del lote | Programar siembras, aplicaciones y cosechas. |
| RainViewer | Radar de precipitaciones | Decidir si es posible trabajar en el día. |

Esta información se conserva temporalmente para no depender de la disponibilidad permanente de cada fuente, y el sistema indica cuándo un dato puede estar desactualizado, para que el usuario sepa cuánto confiar en él.

### 3.5. Bandeja de aprobación

La bandeja concentra los partes y registros cargados por los operarios que esperan la validación del administrador. Permite aprobar o rechazar el trabajo informado antes de que impacte en las finanzas, el stock y los reportes que recibe el cliente.

### 3.6. Sugerencias de gastos

El sistema propone altas, modificaciones o bajas de gastos, y el usuario decide aprobarlas o rechazarlas tras revisar el detalle de cada cambio. Así los costos se mantienen actualizados sin perder el control humano sobre cada movimiento.

### 3.7. Mapa del campo

Los campos y lotes se visualizan sobre un mapa interactivo con sus límites y su estado. El mapa permite ver de un vistazo dónde se realiza cada labor y qué lotes requieren atención.

### 3.8. Síntesis por rol

*Tabla 4. Herramientas de decisión según el rol del usuario.*

| Rol | Herramientas principales |
|-----|--------------------------|
| Administrador / Dueño | Calculadora de rentabilidad, bandeja de aprobación, sugerencias de gastos e información de mercado. |
| Ingeniero Agrónomo | Recetas activas, faltantes frente a recetas, clima y radar, y mapa del campo. |
| Cliente / Productor | Tablero de métricas configurable, exportación a PDF y valorización de la cosecha. |

## 4. Conclusiones

La elección de TypeScript y Dart responde a la experiencia del equipo y a los requisitos concretos del sistema. TypeScript unifica el servidor y la aplicación web bajo un mismo lenguaje conocido, con un modelo asincrónico adecuado para atender múltiples sincronizaciones. Dart cubre las necesidades de la aplicación de campo: funcionamiento sin conexión, rendimiento nativo y acceso al hardware del dispositivo desde una única base de código.

El tipado estático, común a ambos lenguajes, resultó un criterio central en un proyecto desarrollado con asistencia de inteligencia artificial: los tipos actúan como contratos que el código generado debe cumplir y que el equipo puede verificar, lo que favorece un código legible y mantenible.

Por último, el sistema transforma los datos de la operación en herramientas de decisión adaptadas a cada rol. El administrador evalúa la rentabilidad y valida el trabajo, el ingeniero agrónomo planifica los tratamientos y el cliente audita el avance de sus lotes, todos a partir de la misma información trazable.
