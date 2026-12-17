import '../models/enums.dart';
import '../validation/photo_file_rule.dart';

/// A stored photo ready to be uploaded (S8.1, S8.2).
///
/// [photoId] is the id the phone gave the photo: the backend keeps it, so a
/// retry of the same photo returns the stored one instead of a second photo.
/// [entityType] and [entityId] name the parent (a reception or a daily
/// report, whose server id is its local id); [format] was read from the
/// file's leading bytes.
class PhotoUpload {
  const PhotoUpload({
    required this.photoId,
    required this.entityType,
    required this.entityId,
    required this.orderIndex,
    required this.format,
    required this.bytes,
  });

  final String photoId;
  final PhotoEntityType entityType;
  final String entityId;
  final int orderIndex;
  final PhotoFormat format;
  final List<int> bytes;
}

/// Remote port of the photos: uploads one photo of a reception or a daily
/// report. The HTTP adapter throws the sync exceptions on 401/4xx/5xx/network
/// errors, like the other remote ports.
abstract class PhotoRemoteRepository {
  Future<void> upload(PhotoUpload photo, {required String token});
}
