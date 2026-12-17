import 'package:mobile/domain/models/catalogs.dart';
import 'package:mobile/domain/models/task.dart';

import '../domain/usecases/fakes.dart';

/// [FakeTaskReader] that counts how many streams the views open (H52).
class CountingTaskReader extends FakeTaskReader {
  int assignedCalls = 0;
  int allCalls = 0;

  @override
  Stream<List<Task>> watchAssignedTo(String operatorId) {
    assignedCalls++;
    return super.watchAssignedTo(operatorId);
  }

  @override
  Stream<List<Task>> watchAll() {
    allCalls++;
    return super.watchAll();
  }
}

/// [FakeMachineReader] that counts how many streams the views open (H52).
class CountingMachineReader extends FakeMachineReader {
  int allCalls = 0;
  int byCompanyCalls = 0;

  @override
  Stream<List<Machine>> watchAll() {
    allCalls++;
    return super.watchAll();
  }

  @override
  Stream<List<Machine>> watchByCompany(String companyId) {
    byCompanyCalls++;
    return super.watchByCompany(companyId);
  }
}

/// [FakeCompanyReader] that counts how many streams the views open (H52).
class CountingCompanyReader extends FakeCompanyReader {
  int allCalls = 0;

  @override
  Stream<List<Company>> watchAll() {
    allCalls++;
    return super.watchAll();
  }
}

/// A catalog company with the fields the tests do not care about filled in.
Company testCompany(String id, String name) => Company(
  id: id,
  name: name,
  cuit: '30-00000000-0',
  active: true,
  createdAt: DateTime(2026),
  updatedAt: DateTime(2026),
  version: 1,
  deleted: false,
);
