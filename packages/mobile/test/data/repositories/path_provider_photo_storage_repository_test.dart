import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/path_provider_photo_storage_repository.dart';
import 'package:path/path.dart' as p;

void main() {
  late Directory docs;
  late Directory picked;
  late PathProviderPhotoStorageRepository sut;

  setUp(() async {
    docs = await Directory.systemTemp.createTemp('agrolify-docs-');
    picked = await Directory.systemTemp.createTemp('agrolify-picked-');
    sut = PathProviderPhotoStorageRepository(
      documentsDirectory: () async => docs,
    );
  });

  tearDown(() async {
    for (final dir in [docs, picked]) {
      if (await dir.exists()) await dir.delete(recursive: true);
    }
  });

  Future<String> pickedFile(String name) async {
    final file = File(p.join(picked.path, name));
    await file.writeAsString('jpeg bytes');
    return file.path;
  }

  test('copies a picked photo into <docs>/photos', () async {
    final stored = await sut.copyToAppDocs(await pickedFile('a.jpg'));

    expect(p.dirname(stored), p.join(docs.path, 'photos'));
    expect(p.extension(stored), '.jpg');
    expect(await File(stored).readAsString(), 'jpeg bytes');
  });

  test('deleteAll removes every stored photo file (H41)', () async {
    final first = await sut.copyToAppDocs(await pickedFile('a.jpg'));
    final second = await sut.copyToAppDocs(await pickedFile('b.png'));
    final other = File(p.join(docs.path, 'agrolify.sqlite'));
    await other.writeAsString('db');

    await sut.deleteAll();

    expect(await File(first).exists(), isFalse);
    expect(await File(second).exists(), isFalse);
    expect(await Directory(p.join(docs.path, 'photos')).exists(), isFalse);
    // Only the photos folder: the database next to it stays.
    expect(await other.exists(), isTrue);
    // The source files picked from the gallery are not the app's to delete.
    expect(await File(p.join(picked.path, 'a.jpg')).exists(), isTrue);
  });

  test('deleteAll without stored photos is a no-op', () async {
    await sut.deleteAll();

    expect(await docs.exists(), isTrue);
  });

  test('a photo stored after deleteAll is saved normally', () async {
    await sut.copyToAppDocs(await pickedFile('a.jpg'));
    await sut.deleteAll();

    final stored = await sut.copyToAppDocs(await pickedFile('c.jpg'));

    expect(await File(stored).exists(), isTrue);
  });
}
