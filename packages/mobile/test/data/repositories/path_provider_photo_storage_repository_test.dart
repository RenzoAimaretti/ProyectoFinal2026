import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/path_provider_photo_storage_repository.dart';
import 'package:path/path.dart' as p;

void main() {
  late Directory docs;
  late Directory picked;
  late Directory cache;
  late PathProviderPhotoStorageRepository sut;

  setUp(() async {
    docs = await Directory.systemTemp.createTemp('agrolify-docs-');
    picked = await Directory.systemTemp.createTemp('agrolify-picked-');
    cache = await Directory.systemTemp.createTemp('agrolify-cache-');
    sut = PathProviderPhotoStorageRepository(
      documentsDirectory: () async => docs,
      temporaryDirectory: () async => cache,
      sweepsPickerCache: true,
    );
  });

  tearDown(() async {
    for (final dir in [docs, picked, cache]) {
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

  test('deleteAll also removes the photos image_picker left in the '
      'temporary folder (H74)', () async {
    Future<File> cached(String relative) async {
      final file = File(p.join(cache.path, relative));
      await file.parent.create(recursive: true);
      await file.writeAsString('bytes');
      return file;
    }

    final leftovers = [
      await cached('scaled_1f2e.jpg'),
      await cached('image_picker_42.JPEG'),
      await cached(p.join('7c1a-uuid', 'IMG_0001.png')),
      await cached('photo.heic'),
      await cached('photo.webp'),
    ];
    final others = [
      await cached('etilqs_3f9a'),
      await cached(p.join('http_cache', 'response.json')),
    ];
    final stored = await sut.copyToAppDocs(leftovers.first.path);

    await sut.deleteAll();

    for (final file in leftovers) {
      expect(await file.exists(), isFalse, reason: file.path);
    }
    // Only images: whatever else other code keeps in the cache stays.
    for (final file in others) {
      expect(await file.exists(), isTrue, reason: file.path);
    }
    expect(await File(stored).exists(), isFalse);
    expect(await cache.exists(), isTrue);
  });

  test('deleteAll works when the temporary folder does not exist', () async {
    await cache.delete(recursive: true);
    final stored = await sut.copyToAppDocs(await pickedFile('a.jpg'));

    await sut.deleteAll();

    expect(await File(stored).exists(), isFalse);
  });

  test('copyToAppDocs keeps the picked file, so a failed save can be '
      'retried with it', () async {
    final source = File(p.join(cache.path, 'scaled_a.jpg'));
    await source.writeAsString('jpeg bytes');

    await sut.copyToAppDocs(source.path);

    expect(await source.exists(), isTrue);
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
