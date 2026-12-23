import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/models/enum_wire_mapper.dart';
import 'package:mobile/domain/models/enums.dart';

/// 6.2 — round-trip EN↔ES total + valores no modelados → null (spec D).
void main() {
  group('DailyReportStatus', () {
    test('toWire mapea todo el enum', () {
      expect(dailyReportStatusToWire(DailyReportStatus.pendingApproval),
          'PENDIENTE_APROBACION');
      expect(dailyReportStatusToWire(DailyReportStatus.approved), 'APROBADO');
      expect(dailyReportStatusToWire(DailyReportStatus.rejected), 'RECHAZADO');
    });

    test('fromWire round-trip + desconocido → null', () {
      for (final e in DailyReportStatus.values) {
        expect(dailyReportStatusFromWire(dailyReportStatusToWire(e)), e);
      }
      expect(dailyReportStatusFromWire('BASURA'), isNull);
    });
  });

  group('ReceptionStatus', () {
    test('round-trip total', () {
      for (final e in ReceptionStatus.values) {
        expect(receptionStatusFromWire(receptionStatusToWire(e)), e);
      }
      expect(receptionStatusFromWire('NOPE'), isNull);
    });
  });

  group('MachineActivityType', () {
    test('round-trip total', () {
      for (final e in MachineActivityType.values) {
        expect(machineActivityTypeFromWire(machineActivityTypeToWire(e)), e);
      }
      expect(machineActivityTypeToWire(MachineActivityType.fuel), 'COMBUSTIBLE');
      expect(
          machineActivityTypeToWire(MachineActivityType.maintenance), 'MANTENIMIENTO');
      expect(machineActivityTypeToWire(MachineActivityType.fieldUsage), 'USO_CAMPO');
    });
  });

  group('MachineStatus', () {
    test('round-trip incluye MANTENIMIENTO y descarta valores desconocidos', () {
      expect(machineStatusToWire(MachineStatus.active), 'ACTIVA');
      expect(machineStatusToWire(MachineStatus.maintenance), 'MANTENIMIENTO');
      expect(machineStatusToWire(MachineStatus.outOfService), 'FUERA_SERVICIO');
      expect(machineStatusFromWire('ACTIVA'), MachineStatus.active);
      expect(machineStatusFromWire('MANTENIMIENTO'), MachineStatus.maintenance);
      expect(machineStatusFromWire('FUERA_SERVICIO'), MachineStatus.outOfService);
      expect(machineStatusFromWire('DESCONOCIDO'), isNull);
    });
  });

  group('PhotoEntityType', () {
    test('round-trip + ACTIVIDAD_MAQUINARIA (no modelado) → null', () {
      expect(photoEntityTypeToWire(PhotoEntityType.dailyReport), 'PARTE_DIARIO');
      expect(photoEntityTypeToWire(PhotoEntityType.reception), 'RECEPCION');
      expect(photoEntityTypeFromWire('PARTE_DIARIO'), PhotoEntityType.dailyReport);
      expect(photoEntityTypeFromWire('RECEPCION'), PhotoEntityType.reception);
      // El backend tiene `ACTIVIDAD_MAQUINARIA` que el móvil no modela.
      expect(photoEntityTypeFromWire('ACTIVIDAD_MAQUINARIA'), isNull);
      expect(photoEntityTypeFromWire('basura'), isNull);
    });
  });
}
