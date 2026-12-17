import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/io_picked_photo_files.dart';
import 'package:path/path.dart' as p;

/// S8.4, S8.5: the picked file is read for its signature and size, and a
/// rejected one is deleted only when it is the app's temporary copy.
void main() {
  late Directory root;
  late Directory cache;
  late Directory outside;

  setUp(() async {
    root = await Directory.systemTemp.createTemp('picked-photo-');
    cache = await Directory(p.join(root.path, 'cache')).create();
    outside = await Directory(p.join(root.path, 'outside')).create();
  });
  tearDown(() async {
    if (await root.exists()) await root.delete(recursive: true);
  });

  IoPickedPhotoFiles files({required bool deletesPickedFiles}) =>
      IoPickedPhotoFiles(
        temporaryDirectory: () async => cache,
        deletesPickedFiles: deletesPickedFiles,
      );

  Future<File> put(Directory dir, String name, List<int> bytes) =>
      File(p.join(dir.path, name)).writeAsBytes(bytes);

  test('inspect returns the leading bytes and the size', () async {
    final file = await put(cache, 'a.jpg', List.generate(40, (i) => i));

    final picked = await files(
      deletesPickedFiles: true,
    ).inspect(file.path, headerLength: 12);

    expect(picked.header, List.generate(12, (i) => i));
    expect(picked.length, 40);
  });

  test('inspect of a file shorter than the header returns all of it', () async {
    final file = await put(cache, 'b.jpg', const [1, 2, 3]);

    final picked = await files(
      deletesPickedFiles: true,
    ).inspect(file.path, headerLength: 12);

    expect(picked.header, const [1, 2, 3]);
    expect(picked.length, 3);
  });

  test('discard deletes a picked file inside the cache folder', () async {
    final file = await put(cache, 'c.gif', const [0x47]);

    await files(deletesPickedFiles: true).discard(file.path);

    expect(await file.exists(), isFalse);
  });

  test('discard keeps a file outside the cache folder', () async {
    final file = await put(outside, 'd.gif', const [0x47]);

    await files(deletesPickedFiles: true).discard(file.path);

    expect(await file.exists(), isTrue);
  });

  test('discard keeps every file where picks are the user originals', () async {
    final file = await put(cache, 'e.gif', const [0x47]);

    await files(deletesPickedFiles: false).discard(file.path);

    expect(await file.exists(), isTrue);
  });

  test('discard of a file already gone does nothing', () async {
    await files(
      deletesPickedFiles: true,
    ).discard(p.join(cache.path, 'missing.gif'));
  });
}
