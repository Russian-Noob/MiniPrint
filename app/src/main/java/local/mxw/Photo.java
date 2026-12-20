package local.mxw;

/** Pure Java. Coordinates of the fitted image exclude the paper margins. */
final class Photo {
  static final int TOP = 12, BOTTOM = 52, HEIGHT = Wire.MAX_ROWS - TOP - BOTTOM;
  static final int LIMIT = 60;

  static int[] fit(int width, int height) {
    if (width < 1 || height < 1) throw new IllegalArgumentException("dimensions");
    double k = Math.min((double) Wire.WIDTH / width, (double) HEIGHT / height);
    return new int[] {
      Math.max(1, (int) Math.round(k * width)), Math.max(1, (int) Math.round(k * height))
    };
  }

  // Floyd–Steinberg with alternating scan direction. All pixels are composited on white.
  static byte[] mono(int[] colors, int width, int tone) {
    if (width < 1
        || width > Wire.WIDTH
        || colors.length < width
        || colors.length % width != 0
        || colors.length / width > HEIGHT
        || tone < -LIMIT
        || tone > LIMIT) throw new IllegalArgumentException("raster");
    int rows = colors.length / width, left = (Wire.WIDTH - width) / 2;
    byte[] bits = new byte[(TOP + rows + BOTTOM) * Wire.ROW];
    int[] curve = new int[256];
    for (int i = 0; i < 256; i++) {
      // Keep paper white, including transparent borders.
      curve[i] = i - (tone * i * (255 - i)) / 16256;
    }
    int[] current = new int[width + 2], next = new int[width + 2];
    for (int y = 0; y < rows; y++) {
      int step = (y & 1) == 0 ? 1 : -1;
      for (int x = step == 1 ? 0 : width - 1; x >= 0 && x < width; x += step) {
        int c = colors[y * width + x], a = c >>> 24;
        int gray =
            (299 * ((c >> 16) & 255) + 587 * ((c >> 8) & 255) + 114 * (c & 255) + 500) / 1000;
        int lum = (gray * a + 255 * (255 - a) + 127) / 255;
        int p = x + 1;
        int value = curve[lum] + current[p] / 16;
        if (lum == 0 || lum == 255) value = lum;
        int error = value;
        if (value < 128) {
          int dot = x + left;
          bits[(y + TOP) * Wire.ROW + (dot >> 3)] |= (byte) (1 << (dot & 7));
        } else error -= 255;
        current[p + step] += 7 * error;
        next[p - step] += 3 * error;
        next[p] += 5 * error;
        next[p + step] += error;
      }
      int[] tmp = current;
      current = next;
      next = tmp;
      java.util.Arrays.fill(next, 0);
    }
    return bits;
  }

  static int[] preview(byte[] bits) {
    int[] argb = new int[bits.length * 8];
    for (int i = 0; i < argb.length; i++)
      argb[i] = (bits[i >> 3] & (1 << (i & 7))) != 0 ? 0xff000000 : 0xffffffff;
    return argb;
  }

  static boolean hasInk(byte[] bits) {
    for (byte b : bits) if (b != 0) return true;
    return false;
  }
}
