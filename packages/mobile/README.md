# mobile

A new Flutter project.

## Backend URL

The app talks to the NestJS backend on port 3001. Without configuration it
uses the local development backend: `http://10.0.2.2:3001` on the Android
emulator (the host machine's localhost) and `http://localhost:3001` on web
and desktop.

To reach another backend (a physical phone on the same network, or a deployed
server), pass `API_BASE_URL` at build time:

```sh
flutter run --dart-define=API_BASE_URL=http://192.168.0.10:3001
flutter build apk --dart-define=API_BASE_URL=https://api.example.com
```

The value is fixed into the build; a trailing `/` is ignored. A physical phone
needs the host's LAN address, not `localhost` or `10.0.2.2`.

## Getting Started

This project is a starting point for a Flutter application.

A few resources to get you started if this is your first Flutter project:

- [Lab: Write your first Flutter app](https://docs.flutter.dev/get-started/codelab)
- [Cookbook: Useful Flutter samples](https://docs.flutter.dev/cookbook)

For help getting started with Flutter development, view the
[online documentation](https://docs.flutter.dev/), which offers tutorials,
samples, guidance on mobile development, and a full API reference.
