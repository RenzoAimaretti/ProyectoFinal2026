/// T44 verifier probes: H74(a) cache sweep boundaries.
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/path_provider_photo_storage_repository.dart';
import 'package:path/path.dart' as p;

void main() {
  late Directory root;
  late Directory docs;
  late Directory cache;
  late Directory outside;
  late PathProviderPhotoStorageRepository sut;

  setUp(() async {
    root = await Directory.systemTemp.createTemp('t44-photo-');
    docs = await Directory(p.join(root.path, 'docs')).create();
    cache = await Directory(p.join(root.path, 'cache')).create();
    outside = await Directory(p.join(root.path, 'outside')).create();
    sut = PathProviderPhotoStorageRepository(
      documentsDirectory: () async => docs,
      temporaryDirectory: () async => cache,
      sweepsPickerCache: true,
    );
  });
  tearDown(() async {
    if (await root.exists()) await root.delete(recursive: true);
  });

  Future<File> put(Directory dir, String rel, [String body = 'x']) async {
    final f = File(p.join(dir.path, rel));
    await f.parent.create(recursive: true);
    await f.writeAsString(body);
    return f;
  }

  test(
    'A1 non-images, db-like and prefs-like files survive; nested images go',
    () async {
      final keep = [
        await put(cache, 'agrolify.sqlite'),
        await put(cache, 'agrolify.sqlite-journal'),
        await put(
          cache,
          p.join('shared_prefs', 'FlutterSharedPreferences.xml'),
        ),
        await put(cache, 'notes.jpg.txt'),
        await put(cache, 'video.mp4'),
      ];
      final gone = [
        await put(cache, p.join('a', 'b', 'c', 'deep.JPG')),
        await put(cache, 'x.Png'),
      ];
      await sut.deleteAll();
      for (final f in keep) {
        expect(await f.exists(), isTrue, reason: f.path);
      }
      for (final f in gone) {
        expect(await f.exists(), isFalse, reason: f.path);
      }
    },
  );

  test(
    'A2 a directory link inside the cache: images OUTSIDE the cache',
    () async {
      final target = await put(outside, 'user_photo.jpg');
      try {
        await Link(p.join(cache.path, 'linked')).create(outside.path);
      } on FileSystemException catch (e) {
        markTestSkipped('cannot create link: $e');
        return;
      }
      Object? error;
      try {
        await sut.deleteAll();
      } catch (e) {
        error = e;
      }
      expect(error, isNull);
      expect(
        await target.exists(),
        isTrue,
        reason: 'deleteAll followed a link out of the cache folder',
      );
    },
  );

  test('A3 a directory named like an image is not deleted, no crash', () async {
    final dir = await Directory(p.join(cache.path, 'album.jpg')).create();
    final inner = await put(dir, 'readme.txt');
    await sut.deleteAll();
    expect(await inner.exists(), isTrue);
  });

  test('A4 idempotent: a second deleteAll (logout retry) works', () async {
    await put(cache, 'a.jpg');
    await sut.deleteAll();
    await sut.deleteAll();
  });

  test('on desktop the shared temp folder is left alone', () async {
    final image = await put(cache, 'other_app.png');
    final desktop = PathProviderPhotoStorageRepository(
      documentsDirectory: () async => docs,
      temporaryDirectory: () async => cache,
      sweepsPickerCache: false,
    );
    await desktop.deleteAll();
    expect(await image.exists(), isTrue);
  });
}
