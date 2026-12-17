import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';

/// The app runs in Argentine Spanish: Material widgets such as the date
/// picker take their month names, weekday names and labels from these
/// delegates (H65).
const appLocale = Locale('es', 'AR');

const appSupportedLocales = [appLocale];

const appLocalizationsDelegates = <LocalizationsDelegate<dynamic>>[
  GlobalMaterialLocalizations.delegate,
  GlobalWidgetsLocalizations.delegate,
  GlobalCupertinoLocalizations.delegate,
];
