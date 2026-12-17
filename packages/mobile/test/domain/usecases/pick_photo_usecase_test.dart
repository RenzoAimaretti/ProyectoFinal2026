import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/repositories/io_picked_photo_files.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/repositories/picked_photo_files.dart';
import 'package:mobile/domain/usecases/pick_photo_usecase.dart';
import 'package:mobile/domain/validation/photo_file_rule.dart';
import 'package:path/path.dart' as p;

import '../../app/photo_picker_fakes.dart';

/// S8.4, S8.5: a picked photo that is not JPG, PNG or WEBP, or is over 6 MB,
/// is not returned and its temporary file is dropped.
void main() {
  const jpeg = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1];
  const heic = [0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63];

  late FakePhotoPicker picker;
  late _FakePickedFiles files;
  late PickPhotoUseCase useCase;

  setUp(() {
    picker = FakePhotoPicker();
    files = _FakePickedFiles();
    useCase = PickPhotoUseCase(picker, files);
  });

  test('returns a supported photo and keeps its file', () async {
    picker.galleryResult = '/cache/a.jpg';
    files.files['/cache/a.jpg'] = const PickedPhotoFile(
      header: jpeg,
      length: 500,
    );

    expect(await useCase.pickFromGallery(), '/cache/a.jpg');
    expect(files.inspected.single, ('/cache/a.jpg', photoHeaderLength));
    expect(files.discarded, isEmpty);
  });

  test('a cancelled pick returns null and inspects nothing', () async {
    expect(await useCase.pickFromCamera(), isNull);
    expect(picker.cameraCalls, 1);
    expect(files.inspected, isEmpty);
  });

  test('an unsupported format is rejected and its file discarded', () async {
    picker.cameraResult = '/cache/b.heic';
    files.files['/cache/b.heic'] = const PickedPhotoFile(
      header: heic,
      length: 500,
    );

    await expectLater(
      useCase.pickFromCamera(),
      throwsA(
        isA<InvalidPhotoFileException>().having(
          (e) => e.message,
          'message',
          'Solo se pueden adjuntar fotos JPG, PNG o WEBP.',
        ),
      ),
    );
    expect(files.discarded, ['/cache/b.heic']);
  });

  test('a photo over 6 MB is rejected and its file discarded', () async {
    picker.galleryResult = '/cache/c.jpg';
    files.files['/cache/c.jpg'] = const PickedPhotoFile(
      header: jpeg,
      length: maxPhotoBytes + 1,
    );

    await expectLater(
      useCase.pickFromGallery(),
      throwsA(
        isA<InvalidPhotoFileException>().having(
          (e) => e.message,
          'message',
          'La foto supera los 6 MB. Elegí otra.',
        ),
      ),
    );
    expect(files.discarded, ['/cache/c.jpg']);
  });

  test('a failed discard still reports the rejection', () async {
    picker.galleryResult = '/cache/d.gif';
    files.files['/cache/d.gif'] = const PickedPhotoFile(
      header: [0x47],
      length: 9,
    );
    files.discardError = StateError('locked');

    await expectLater(
      useCase.pickFromGallery(),
      throwsA(isA<InvalidPhotoFileException>()),
    );
  });

  group('T55 verifier P7: pick-time checks with the real file adapter', () {
    late Directory root;
    late Directory cache;
    late Directory outside;

    setUp(() async {
      root = await Directory.systemTemp.createTemp('pick-photo-');
      cache = await Directory(p.join(root.path, 'cache')).create();
      outside = await Directory(p.join(root.path, 'docs')).create();
    });
    tearDown(() async {
      if (await root.exists()) await root.delete(recursive: true);
    });

    Future<File> write(
      Directory dir,
      String name,
      List<int> head,
      int size,
    ) async {
      final file = File(p.join(dir.path, name));
      final bytes = List<int>.filled(size, 0)..setRange(0, head.length, head);
      await file.writeAsBytes(bytes);
      return file;
    }

    PickPhotoUseCase realUseCase(String path, {bool deletes = true}) {
      final picker = FakePhotoPicker()
        ..cameraResult = path
        ..galleryResult = path;
      return PickPhotoUseCase(
        picker,
        IoPickedPhotoFiles(
          temporaryDirectory: () async => cache,
          deletesPickedFiles: deletes,
        ),
      );
    }

    test(
      'a GIF in the cache is rejected with the exact message and deleted',
      () async {
        final file = await write(cache, 'a.gif', utf8.encode('GIF89a'), 100);

        await expectLater(
          realUseCase(file.path).pickFromGallery(),
          throwsA(
            isA<InvalidPhotoFileException>().having(
              (e) => e.message,
              'message',
              'Solo se pueden adjuntar fotos JPG, PNG o WEBP.',
            ),
          ),
        );
        expect(file.existsSync(), isFalse);
      },
    );

    test(
      'a HEIC outside the cache is rejected and the original kept',
      () async {
        final file = await write(outside, 'a.heic', heic, 100);

        await expectLater(
          realUseCase(file.path).pickFromCamera(),
          throwsA(isA<InvalidPhotoFileException>()),
        );
        expect(file.existsSync(), isTrue);
      },
    );

    test('with deletes off a rejected file in the cache is kept', () async {
      final file = await write(cache, 'b.gif', utf8.encode('GIF89a'), 10);

      await expectLater(
        realUseCase(file.path, deletes: false).pickFromGallery(),
        throwsA(isA<InvalidPhotoFileException>()),
      );
      expect(file.existsSync(), isTrue);
    });

    test('exactly 6 MB is accepted; 6 MB + 1 byte is rejected with the exact '
        'message', () async {
      final ok = await write(cache, 'ok.jpg', jpeg, 6 * 1024 * 1024);
      expect(await realUseCase(ok.path).pickFromGallery(), ok.path);
      expect(ok.existsSync(), isTrue);

      final big = await write(cache, 'big.png', const [
        0x89,
        0x50,
        0x4e,
        0x47,
        0x0d,
        0x0a,
        0x1a,
        0x0a,
      ], 6 * 1024 * 1024 + 1);
      await expectLater(
        realUseCase(big.path).pickFromGallery(),
        throwsA(
          isA<InvalidPhotoFileException>().having(
            (e) => e.message,
            'message',
            'La foto supera los 6 MB. Elegí otra.',
          ),
        ),
      );
      expect(big.existsSync(), isFalse);
    });

    test('a file reached through ".." out of the cache is kept', () async {
      final file = await write(outside, 'c.gif', utf8.encode('GIF89a'), 10);
      final sneaky = p.join(cache.path, '..', 'docs', 'c.gif');

      await expectLater(
        realUseCase(sneaky).pickFromGallery(),
        throwsA(isA<InvalidPhotoFileException>()),
      );
      expect(file.existsSync(), isTrue);
    });
  });
}

class _FakePickedFiles implements PickedPhotoFiles {
  final Map<String, PickedPhotoFile> files = {};
  final List<(String, int)> inspected = [];
  final List<String> discarded = [];
  Object? discardError;

  @override
  Future<PickedPhotoFile> inspect(
    String path, {
    required int headerLength,
  }) async {
    inspected.add((path, headerLength));
    return files[path]!;
  }

  @override
  Future<void> discard(String path) async {
    discarded.add(path);
    if (discardError != null) throw discardError!;
  }
}
