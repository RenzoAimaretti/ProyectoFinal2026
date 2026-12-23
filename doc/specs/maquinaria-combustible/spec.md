# Spec: Maquinaria & Combustible

## Purpose

Gestión de flota: registro de compras e ingreso de combustible con comprobantes, discriminación de costos por firma/razón social, y mantenimiento preventivo con historial de costos y alertas.

## Requirements

### Requirement: R018 — Registro de compra de combustible

El sistema DEBE permitir que el operario o administrativo registre la compra e ingreso de litros de combustible y comprobantes asociados para controlar el consumo durante la campaña.

#### Scenario: Registro de compra de combustible

- GIVEN un operario o administrativo
- WHEN registra la compra e ingreso de litros con comprobantes asociados
- THEN el sistema registra el combustible para control de consumo

### Requirement: R019 — Discriminación de costos de combustible por firma

El sistema DEBE asignar el gasto de combustible por firma o razón social para evitar la mezcla de costos entre unidades de negocio.

#### Scenario: Asignación de gasto por firma

- GIVEN un gasto de combustible registrado
- WHEN se asigna al gasto o razón social correspondiente
- THEN el sistema discrimina el costo evitando mezcla entre unidades de negocio

### Requirement: R020 — Registro de mantenimientos y reparaciones

El sistema DEBE permitir que el administrativo registre mantenimientos preventivos y correctivos (reparaciones) para llevar el historial de costos y repuestos por máquina.

El preventivo se planifica por horas de uso o hectáreas (R021). El correctivo arregla una rotura: no depende del uso, no genera alertas y no modifica el contador. Al registrarlo se puede indicar cómo queda la máquina: activa, en mantenimiento o fuera de servicio. Un administrador o supervisor también puede cambiar ese estado desde el detalle de la máquina.

La app móvil no ofrece las máquinas que no están activas para cargar un uso. El servidor acepta el uso de una máquina parada, porque es trabajo ya realizado que puede enviarse después de la rotura.

#### Scenario: Registro de mantenimiento

- GIVEN un administrativo autenticado
- WHEN registra un mantenimiento preventivo o correctivo con sus repuestos
- THEN el sistema actualiza el historial de costos y repuestos por máquina

#### Scenario: Correctivo que deja la máquina parada

- GIVEN una máquina activa que se rompió
- WHEN un administrador o supervisor registra un mantenimiento correctivo e indica "Fuera de servicio"
- THEN la máquina queda fuera de servicio, el contador no cambia y la app deja de ofrecerla para cargar usos

#### Scenario: Uso enviado después de la rotura

- GIVEN un uso cargado sin conexión con una máquina activa
- WHEN la máquina pasa a fuera de servicio antes de que el celular lo envíe
- THEN el servidor guarda el uso y lo suma al contador

### Requirement: R021 — Horas de uso y hectáreas acumuladas por máquina

El sistema DEBE sumar las horas de uso y hectáreas acumuladas por máquina para alertar sobre futuros mantenimientos preventivos.

El límite de horas o de hectáreas se configura por tipo de máquina y se compara con el uso desde el último mantenimiento. Registrar un mantenimiento preventivo reinicia ese contador; uno correctivo no. El uso del mismo día del mantenimiento se considera anterior a él. El total histórico y la lista de mantenimientos se conservan.

#### Scenario: Alerta de mantenimiento preventivo

- GIVEN una máquina con horas de uso y hectáreas acumuladas
- WHEN se alcanza el umbral de mantenimiento preventivo
- THEN el sistema alerta sobre el mantenimiento preventivo correspondiente

#### Scenario: Reinicio del contador

- GIVEN una máquina con una alerta de mantenimiento
- WHEN un administrador o supervisor registra un mantenimiento preventivo
- THEN el contador vuelve a cero, la alerta desaparece y el total histórico no cambia