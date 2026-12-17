import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:mobile/data/services/secure_token_vault.dart';
import 'package:mobile/domain/repositories/token_vault.dart';

void main() {
  late FlutterSecureStorage storage;
  late SecureTokenVault sut;

  setUp(() {
    FlutterSecureStorage.setMockInitialValues({});
    storage = const FlutterSecureStorage();
    sut = SecureTokenVault(storage);
  });

  test(
    'writes both tokens as one secure-storage entry and reads them back',
    () async {
      await sut.write(
        const SessionTokens(
          userId: 'u1',
          accessToken: 'access',
          refreshToken: 'refresh',
        ),
      );

      final all = await storage.readAll();
      expect(all.keys, [SecureTokenVault.storageKey]);
      final read = await sut.read();
      expect(read!.userId, 'u1');
      expect(read.accessToken, 'access');
      expect(read.refreshToken, 'refresh');
    },
  );

  test('keeps a missing refresh token as null', () async {
    await sut.write(const SessionTokens(userId: 'demo', accessToken: ''));

    final read = await sut.read();
    expect(read!.accessToken, isEmpty);
    expect(read.refreshToken, isNull);
  });

  test('a new write replaces the previous tokens', () async {
    await sut.write(
      const SessionTokens(userId: 'u1', accessToken: 'a1', refreshToken: 'r1'),
    );
    await sut.write(
      const SessionTokens(userId: 'u2', accessToken: 'a2', refreshToken: 'r2'),
    );

    final read = await sut.read();
    expect(read!.userId, 'u2');
    expect(read.refreshToken, 'r2');
    expect((await storage.readAll()).length, 1);
  });

  test('delete removes the tokens', () async {
    await sut.write(
      const SessionTokens(userId: 'u1', accessToken: 'a1', refreshToken: 'r1'),
    );

    await sut.delete();

    expect(await sut.read(), isNull);
    expect(await storage.readAll(), isEmpty);
  });

  test('reads nothing when empty or when the entry is not valid', () async {
    expect(await sut.read(), isNull);

    await storage.write(key: SecureTokenVault.storageKey, value: 'not json');
    expect(await sut.read(), isNull);

    await storage.write(key: SecureTokenVault.storageKey, value: '{"a":1}');
    expect(await sut.read(), isNull);
  });
}
