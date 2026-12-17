import 'dart:convert';

import '../../domain/models/enums.dart';
import '../../domain/repositories/photo_remote_repository.dart';
import '../services/photo_api_service.dart';

/// HTTP implementation of [PhotoRemoteRepository] (S8.1, S8.2).
///
/// Sends `{id, dataUrl, orderIndex}` to the photo route of the parent: the
/// local photo id travels as `id`, so a retry after a lost response returns
/// the stored photo instead of a second one, and the data URL carries the
/// mime type read from the file's leading bytes.
class HttpPhotoRepository implements PhotoRemoteRepository {
  HttpPhotoRepository({PhotoApiService? apiService})
    : _ownsService = apiService == null,
      _apiService = apiService ?? PhotoApiService();

  final PhotoApiService _apiService;
  final bool _ownsService;

  /// Closes the API service when this repository created it.
  void close() {
    if (_ownsService) _apiService.close();
  }

  @override
  Future<void> upload(PhotoUpload photo, {required String token}) {
    return _apiService.upload(
      token: token,
      parentPath: switch (photo.entityType) {
        PhotoEntityType.RECEPTION => 'receptions',
        PhotoEntityType.DAILY_REPORT => 'daily-reports',
      },
      parentId: photo.entityId,
      payload: {
        'id': photo.photoId,
        'dataUrl':
            'data:${photo.format.mimeType};base64,${base64Encode(photo.bytes)}',
        'orderIndex': photo.orderIndex,
      },
    );
  }
}
