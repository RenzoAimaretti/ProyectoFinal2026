import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:mobile/data/repositories/http_photo_repository.dart';
import 'package:mobile/data/services/photo_api_service.dart';
import 'package:mobile/data/services/resilient_http_client.dart';
import 'package:mobile/domain/errors.dart';
import 'package:mobile/domain/models/enums.dart';
import 'package:mobile/domain/repositories/photo_remote_repository.dart';
import 'package:mobile/domain/validation/photo_file_rule.dart';

/// S8.1, S8.2: `HttpPhotoRepository` posts `{id, dataUrl, orderIndex}` to the
/// parent's photo route and `PhotoApiService` maps the HTTP outcome to sync
/// exceptions like every other API service.
void main() {
  PhotoApiService serviceFor(http.Client client) =>
      PhotoApiService(client: client, baseUrl: 'http://test.api');

  const bytes = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
  const reception = PhotoUpload(
    photoId: 'photo-1',
    entityType: PhotoEntityType.RECEPTION,
    entityId: 'rec-1',
    orderIndex: 2,
    format: PhotoFormat.jpeg,
    bytes: bytes,
  );

  Future<http.Request> uploadAndCapture(PhotoUpload photo) async {
    late http.Request sent;
    final mock = MockClient((request) async {
      sent = request;
      return http.Response(jsonEncode({'id': photo.photoId}), 201);
    });
    await HttpPhotoRepository(
      apiService: serviceFor(mock),
    ).upload(photo, token: 'tok');
    return sent;
  }

  test('a reception photo goes to POST /receptions/{id}/photos', () async {
    final sent = await uploadAndCapture(reception);

    expect(sent.method, 'POST');
    expect(sent.url.toString(), 'http://test.api/receptions/rec-1/photos');
    expect(sent.headers['Authorization'], 'Bearer tok');
    expect(sent.headers['Content-Type'], startsWith('application/json'));
    expect(jsonDecode(sent.body), {
      'id': 'photo-1',
      'dataUrl': 'data:image/jpeg;base64,${base64Encode(bytes)}',
      'orderIndex': 2,
    });
  });

  test('a daily report photo goes to POST /daily-reports/{id}/photos with '
      'the mime of its format', () async {
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    final sent = await uploadAndCapture(
      const PhotoUpload(
        photoId: 'photo-2',
        entityType: PhotoEntityType.DAILY_REPORT,
        entityId: 'rep-1',
        orderIndex: 0,
        format: PhotoFormat.png,
        bytes: png,
      ),
    );

    expect(sent.url.toString(), 'http://test.api/daily-reports/rep-1/photos');
    expect(jsonDecode(sent.body), {
      'id': 'photo-2',
      'dataUrl': 'data:image/png;base64,${base64Encode(png)}',
      'orderIndex': 0,
    });
  });

  test('a webp photo is sent as image/webp', () async {
    final sent = await uploadAndCapture(
      const PhotoUpload(
        photoId: 'photo-3',
        entityType: PhotoEntityType.RECEPTION,
        entityId: 'rec-1',
        orderIndex: 1,
        format: PhotoFormat.webp,
        bytes: [1],
      ),
    );

    expect(
      (jsonDecode(sent.body) as Map)['dataUrl'],
      startsWith('data:image/webp;base64,'),
    );
  });

  for (final status in [200, 201]) {
    test('$status (stored, or a replay of the same id) completes', () async {
      final mock = MockClient((_) async => http.Response('{}', status));

      await HttpPhotoRepository(
        apiService: serviceFor(mock),
      ).upload(reception, token: 'tok');
    });
  }

  for (final status in [400, 404, 409]) {
    test('$status -> SyncPermanentException with the server message', () async {
      final mock = MockClient(
        (_) async =>
            http.Response(jsonEncode({'message': 'rechazada $status'}), status),
      );

      await expectLater(
        HttpPhotoRepository(
          apiService: serviceFor(mock),
        ).upload(reception, token: 'tok'),
        throwsA(
          isA<SyncPermanentException>().having(
            (e) => e.message,
            'message',
            'rechazada $status',
          ),
        ),
      );
    });
  }

  test('401 -> SyncUnauthorizedException', () async {
    final mock = MockClient(
      (_) async => http.Response(jsonEncode({'message': 'Unauthorized'}), 401),
    );

    await expectLater(
      HttpPhotoRepository(
        apiService: serviceFor(mock),
      ).upload(reception, token: 'tok'),
      throwsA(isA<SyncUnauthorizedException>()),
    );
  });

  test('5xx -> SyncRetriableException', () async {
    final mock = MockClient((_) async => http.Response('boom', 503));

    await expectLater(
      HttpPhotoRepository(
        apiService: serviceFor(mock),
      ).upload(reception, token: 'tok'),
      throwsA(isA<SyncRetriableException>()),
    );
  });

  test('a network error -> SyncRetriableException', () async {
    final mock = MockClient(
      (_) async => throw const SocketException('Network is unreachable'),
    );

    await expectLater(
      HttpPhotoRepository(
        apiService: serviceFor(mock),
      ).upload(reception, token: 'tok'),
      throwsA(isA<SyncRetriableException>()),
    );
  });

  test('a timeout is tried once per cycle (SyncRetryNextCycleException)',
      () async {
    final stuck = MockClient((_) => Completer<http.Response>().future);
    final client = ResilientHttpClient(
      inner: stuck,
      idleTimeout: const Duration(milliseconds: 20),
    );

    await expectLater(
      HttpPhotoRepository(
        apiService: serviceFor(client),
      ).upload(reception, token: 'tok'),
      throwsA(isA<SyncRetryNextCycleException>()),
    );
  });

  test('photo uploads wait longer than other requests (A1)', () {
    expect(
      PhotoApiService.uploadIdleTimeout,
      greaterThan(ResilientHttpClient.defaultIdleTimeout),
    );
    expect(
      PhotoApiService.uploadTotalTimeout,
      greaterThan(PhotoApiService.uploadIdleTimeout),
    );
  });
}
