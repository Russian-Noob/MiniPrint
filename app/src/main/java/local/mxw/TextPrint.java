package local.mxw;

import android.content.SharedPreferences;
import android.graphics.*;
import android.text.*;
import android.view.Gravity;

/** Text size is in physical raster pixels. The phone's text scale applies only to the editor. */
final class TextPrint {
  static final int MIN_SIZE = 14, MAX_SIZE = 96, DEFAULT_SIZE = 30;
  static final int MARGIN = 16, FOOT = 56;
  static final String[] FONTS = {"Стандартный", "С засечками", "Узкий", "Моноширинный"};
  static final String[] FAMILIES = {"sans-serif", "serif", "sans-serif-condensed", "monospace"};
  static final String[] WEIGHTS = {"Обычный", "Жирный", "Очень жирный"};
  static final String[] SIDES = {"Слева", "По центру", "Справа"};
  static final Layout.Alignment[] ALIGN = {
    Layout.Alignment.ALIGN_NORMAL, Layout.Alignment.ALIGN_CENTER, Layout.Alignment.ALIGN_OPPOSITE
  };
  static final int[] GRAVITY = {Gravity.LEFT, Gravity.CENTER_HORIZONTAL, Gravity.RIGHT};
  final int family, weight, side, size;

  TextPrint(int family, int weight, int side, int size) {
    this.family = clamp(family, 0, FONTS.length - 1);
    this.weight = clamp(weight, 0, WEIGHTS.length - 1);
    this.side = clamp(side, 0, SIDES.length - 1);
    this.size = clamp(size, MIN_SIZE, MAX_SIZE);
  }

  static int clamp(int v, int lo, int hi) {
    return Math.max(lo, Math.min(v, hi));
  }

  static TextPrint defaults() {
    return new TextPrint(0, 0, 0, DEFAULT_SIZE);
  }

  static TextPrint read(SharedPreferences prefs) {
    return new TextPrint(
        prefs.getInt("text.family", 0),
        prefs.getInt("text.weight", 0),
        prefs.getInt("text.align", 0),
        prefs.getInt("text.size", DEFAULT_SIZE));
  }

  void save(SharedPreferences prefs) {
    prefs
        .edit()
        .putInt("text.family", family)
        .putInt("text.weight", weight)
        .putInt("text.align", side)
        .putInt("text.size", size)
        .apply();
  }

  static Typeface face(int family, int weight) {
    return Typeface.create(FAMILIES[family], weight == 0 ? Typeface.NORMAL : Typeface.BOLD);
  }

  static void thickness(Paint p, int weight) {
    // A thin extra outline works even with fonts that lack a separate black weight.
    p.setStyle(weight == 2 ? Paint.Style.FILL_AND_STROKE : Paint.Style.FILL);
    p.setStrokeJoin(Paint.Join.ROUND);
    p.setStrokeWidth(weight == 2 ? Math.max(1f, p.getTextSize() * .048f) : 0);
  }

  StaticLayout layout(String text) {
    TextPaint p = new TextPaint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
    p.setColor(Color.BLACK);
    p.setTextSize(size);
    p.setTypeface(face(family, weight));
    thickness(p, weight);
    return StaticLayout.Builder.obtain(text, 0, text.length(), p, Wire.WIDTH - 2 * MARGIN)
        .setAlignment(ALIGN[side])
        .setTextDirection(TextDirectionHeuristics.LTR)
        .setBreakStrategy(android.graphics.text.LineBreaker.BREAK_STRATEGY_SIMPLE)
        .setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE)
        .setIncludePad(true)
        .build();
  }

  byte[] render(String text) {
    StaticLayout lines = layout(text);
    int height = lines.getHeight() + MARGIN + FOOT;
    if (height > Wire.MAX_ROWS) return null;
    Bitmap page = Bitmap.createBitmap(Wire.WIDTH, height, Bitmap.Config.ARGB_8888);
    int[] pixels = new int[Wire.WIDTH * height];
    try {
      Canvas c = new Canvas(page);
      c.drawColor(Color.WHITE);
      c.translate(MARGIN, MARGIN);
      lines.draw(c);
      page.getPixels(pixels, 0, Wire.WIDTH, 0, 0, Wire.WIDTH, height);
    } finally {
      page.recycle();
    }
    return Wire.pack(pixels);
  }
}
