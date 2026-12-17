/// Formats [value] the es-AR way (H16): decimal comma and a dot every three
/// integer digits, as in "1.234,5".
///
/// The number is rounded to [maxDecimals] and trailing zeros are dropped down
/// to [minDecimals] decimals: `formatDecimal(12.5)` is "12,5", `formatDecimal
/// (120)` is "120", and `formatDecimal(21, minDecimals: 1, maxDecimals: 1)` is
/// "21,0". Only the text on screen changes: stored and sent values keep their
/// numeric form.
///
/// Written by hand because `intl` is not a direct dependency of the app; its
/// `NumberFormat('#,##0.##', 'es_AR')` gives the same text.
String formatDecimal(double value, {int minDecimals = 0, int maxDecimals = 2}) {
  assert(minDecimals >= 0 && minDecimals <= maxDecimals);
  final fixed = value.abs().toStringAsFixed(maxDecimals);
  final dot = fixed.indexOf('.');
  final integerDigits = dot == -1 ? fixed : fixed.substring(0, dot);
  var fraction = dot == -1 ? '' : fixed.substring(dot + 1);
  while (fraction.length > minDecimals && fraction.endsWith('0')) {
    fraction = fraction.substring(0, fraction.length - 1);
  }

  final grouped = StringBuffer();
  for (var i = 0; i < integerDigits.length; i++) {
    if (i > 0 && (integerDigits.length - i) % 3 == 0) grouped.write('.');
    grouped.write(integerDigits[i]);
  }

  final isZero = !'$integerDigits$fraction'.contains(RegExp('[1-9]'));
  final sign = value < 0 && !isZero ? '-' : '';
  return fraction.isEmpty ? '$sign$grouped' : '$sign$grouped,$fraction';
}
