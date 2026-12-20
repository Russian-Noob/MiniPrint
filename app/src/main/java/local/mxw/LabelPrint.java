package local.mxw;

import android.graphics.*;
import android.icu.text.BreakIterator;
import java.util.Arrays;
import java.util.Locale;

/** 50 x 15 mm stock. At 203 dpi the head covers 384 dots of the nominal 400. */
final class LabelPrint {
  static final int HEIGHT = 120, WIDTH = Wire.WIDTH, PAD = 8;
  static final int DEFAULT = 40, MIN = 16, MAX = 40, SMALLEST = 13, INK_HEIGHT = 32;
  static final String[] EXAMPLE = {"18.08.2026", "Лосось", "20"};
  final String[] lines;
  final int size;
  final boolean bold;

  LabelPrint(String[] lines, int size, boolean bold) {
    if (lines.length != 3) throw new IllegalArgumentException("three fields");
    this.lines = lines.clone();
    this.size = Math.max(MIN, Math.min(MAX, size));
    this.bold = bold;
  }

  static final class Result {
    final byte[] bits;
    final String message;
    final String continuation;
    final int titleSize;

    Result(byte[] bits, String message) {
      this(bits, message, "", 0);
    }

    Result(byte[] bits, String message, String continuation, int titleSize) {
      this.bits = bits;
      this.message = message;
      this.continuation = continuation;
      this.titleSize = titleSize;
    }
  }

  private static final class Strip {
    int left = WIDTH, right = -1, top = HEIGHT, bottom = -1;
    int[] pixels;
    int px;
    String text;

    int height() {
      return bottom - top + 1;
    }

    int width() {
      return right - left + 1;
    }
  }

  // Determine the ink box after the same threshold as Wire.pack, not from font metrics.
  private Strip measure(String value, Bitmap scratch, Canvas canvas, Paint pen, int max, int min) {
    boolean blank = value.isEmpty();
    String s = blank ? "0" : value;
    Rect bounds = new Rect();
    for (int px = max; px >= min; px--) {
      pen.setTextSize(px);
      pen.getTextBounds(s, 0, s.length(), bounds);
      if (bounds.width() > WIDTH - 2 * PAD
          || bounds.height() > INK_HEIGHT + 2
          || pen.measureText(s) > WIDTH - 2 * PAD + 4) continue;
      canvas.drawColor(Color.WHITE);
      canvas.drawText(s, WIDTH / 2f - bounds.exactCenterX(), 32 - bounds.exactCenterY(), pen);
      Strip strip = new Strip();
      int[] p = new int[WIDTH * 64];
      scratch.getPixels(p, 0, WIDTH, 0, 0, WIDTH, 64);
      for (int i = 0; i < p.length; i++) {
        int c = p[i];
        if (299 * ((c >> 16) & 255) + 587 * ((c >> 8) & 255) + 114 * (c & 255) >= 127500) continue;
        int x = i % WIDTH, y = i / WIDTH;
        strip.left = Math.min(strip.left, x);
        strip.right = Math.max(strip.right, x);
        strip.top = Math.min(strip.top, y);
        strip.bottom = Math.max(strip.bottom, y);
      }
      if (strip.right < 0) return null;
      if (strip.left == 0
          || strip.right >= WIDTH - 1
          || strip.height() > INK_HEIGHT
          || strip.width() > WIDTH - 2 * PAD) continue;
      strip.px = px;
      strip.text = value;
      if (!blank) strip.pixels = p;
      return strip;
    }
    return null;
  }

  // Both halves must fit at the same size. Prefer the most even whole-word split.
  private boolean split(
      String value,
      int px,
      BreakIterator boundaries,
      Strip[] rows,
      Bitmap scratch,
      Canvas c,
      Paint pen) {
    int best = -1;
    float difference = Float.MAX_VALUE;
    boundaries.first();
    for (int i = boundaries.next();
        i != BreakIterator.DONE && i < value.length();
        i = boundaries.next()) {
      String first = value.substring(0, i).trim(), last = value.substring(i).trim();
      if (first.isEmpty() || last.isEmpty()) continue;
      float a = pen.measureText(first), b = pen.measureText(last);
      if (Math.max(a, b) > WIDTH - 2 * PAD + 4) continue;
      if (Math.abs(a - b) < difference) {
        difference = Math.abs(a - b);
        best = i;
      }
    }
    if (best < 0) return false;
    Strip head = measure(value.substring(0, best).trim(), scratch, c, pen, px, px);
    if (head == null) return false;
    Strip tail = measure(value.substring(best).trim(), scratch, c, pen, px, px);
    if (tail == null) return false;
    rows[1] = head;
    rows[2] = tail;
    return true;
  }

  private boolean flowTitle(String value, Strip[] rows, Bitmap scratch, Canvas c, Paint pen) {
    Locale ru = Locale.forLanguageTag("ru");
    BreakIterator words = BreakIterator.getLineInstance(ru);
    BreakIterator letters = BreakIterator.getCharacterInstance(ru);
    words.setText(value);
    letters.setText(value);
    for (int px = size; px >= SMALLEST; px--) {
      pen.setTextSize(px);
      float width = pen.measureText(value);
      Strip single = measure(value, scratch, c, pen, px, px);
      if (single != null) {
        rows[1] = single;
        rows[2] = measure("", scratch, c, pen, size, SMALLEST);
        return rows[2] != null;
      }
      if (width <= WIDTH - 2 * PAD) continue;
      if (split(value, px, words, rows, scratch, c, pen)
          || split(value, px, letters, rows, scratch, c, pen)) return true;
    }
    return false;
  }

  Result render() {
    Paint pen = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
    pen.setColor(Color.BLACK);
    pen.setTypeface(Typeface.create("sans-serif", bold ? Typeface.BOLD : Typeface.NORMAL));
    Bitmap scratch = Bitmap.createBitmap(WIDTH, 64, Bitmap.Config.ARGB_8888);
    Strip[] rows = new Strip[3];
    int total = 0;
    String title = lines[1].trim(), last = lines[2].trim();
    boolean flow = !title.isEmpty() && last.isEmpty();
    try {
      Canvas c = new Canvas(scratch);
      for (int i = 0; i < 3; i++) {
        if (i == 1 && flow) {
          if (!flowTitle(title, rows, scratch, c, pen))
            return new Result(null, "Название не помещается в две строки. Сократите текст.");
        } else if (rows[i] == null) {
          rows[i] = measure(lines[i].trim(), scratch, c, pen, size, SMALLEST);
        }
        if (rows[i] == null) {
          if (i == 1 && !last.isEmpty())
            return new Result(null, "Освободите строку 3 для переноса или сократите название.");
          return new Result(null, "Строка " + (i + 1) + " не помещается. Сократите текст.");
        }
        total += rows[i].height();
      }
    } finally {
      scratch.recycle();
    }
    int[] page = new int[WIDTH * HEIGHT];
    Arrays.fill(page, Color.WHITE);
    int whitespace = HEIGHT - total, inkBefore = 0;
    for (int i = 0; i < 3; i++) {
      Strip strip = rows[i];
      // Divide all unused dots among top, between the lines, and bottom.
      // Rounding cumulative offsets prevents drift if the remainder is 1–3 dots.
      int y = inkBefore + ((i + 1) * whitespace + 2) / 4;
      int x = (WIDTH - strip.width()) / 2;
      if (strip.pixels != null) {
        for (int line = 0; line < strip.height(); line++) {
          System.arraycopy(
              strip.pixels,
              (line + strip.top) * WIDTH + strip.left,
              page,
              (y + line) * WIDTH + x,
              strip.width());
        }
      }
      inkBefore += strip.height();
    }
    byte[] bits = Wire.pack(page);
    return Photo.hasInk(bits)
        ? new Result(bits, null, flow ? rows[2].text : "", rows[1].px)
        : new Result(null, "Заполните хотя бы одну строку");
  }
}
