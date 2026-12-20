package local.mxw;

/** Immutable crop in rotated bitmap pixels plus a separate paper placement in printer dots. */
final class Frame {
  static final int LEFT = 1, RIGHT = 2, TOP = 4, BOTTOM = 8;
  static final float MIN = .25f, MAX = 4f;
  final int width, height, turn, left, top, right, bottom;
  final int imageWidth, rows;
  final float scale, cx, cy;

  static Frame full(int w, int h, int turn) {
    if (w < 1 || h < 1) throw new IllegalArgumentException("dimensions");
    return new Frame(w, h, turn, 0, 0, w, h, 1, Wire.WIDTH / 2f, Float.NaN);
  }

  float[] save() {
    return new float[] {width, height, turn, left, top, right, bottom, scale, cx, cy};
  }

  static Frame restore(float[] v, Frame original) {
    if (v == null || v.length != 10) return original;
    int turn = (int) v[2];
    if (v[0] != ((turn & 1) == 0 ? original.width : original.height)
        || v[1] != ((turn & 1) == 0 ? original.height : original.width)) return original;
    return new Frame(
        (int) v[0], (int) v[1], turn, (int) v[3], (int) v[4], (int) v[5], (int) v[6], v[7], v[8],
        v[9]);
  }

  private Frame(
      int w, int h, int rotation, int l, int t, int r, int b, float zoom, float x, float y) {
    if (l < 0 || r > w || l >= r || t < 0 || b > h || t >= b)
      throw new IllegalArgumentException("crop");
    width = w;
    height = h;
    turn = rotation & 3;
    left = l;
    top = t;
    right = r;
    bottom = b;
    int[] fit = Photo.fit(r - l, b - t);
    imageWidth = fit[0];
    rows = fit[1];
    scale = clamp(zoom, MIN, MAX);
    cx = limit(x, imageWidth * scale, Wire.WIDTH);
    cy = Float.isNaN(y) ? rows / 2f : limit(y, rows * scale, rows);
  }

  private static float clamp(float a, float lo, float hi) {
    return Math.max(lo, Math.min(a, hi));
  }

  private static float limit(float center, float size, float paper) {
    // Keep at least a fifth of the smaller span on the ticket, but permit white margins.
    float overlap = Math.min(size, paper) * .2f;
    return clamp(center, overlap - size / 2, paper - overlap + size / 2);
  }

  Frame cut(int l, int t, int r, int b) {
    return new Frame(width, height, turn, l, t, r, b, 1, Wire.WIDTH / 2f, Float.NaN);
  }

  Frame clockwise() {
    return new Frame(
        height,
        width,
        turn + 1,
        height - bottom,
        left,
        height - top,
        right,
        1,
        Wire.WIDTH / 2f,
        Float.NaN);
  }

  Frame ratio(int rw, int rh) {
    if (rw == 0 || rh == 0) return full(width, height, turn);
    double k = Math.min((double) width / rw, (double) height / rh);
    int w = Math.max(1, (int) Math.round(rw * k)), h = Math.max(1, (int) Math.round(rh * k));
    int l = (width - w) / 2, t = (height - h) / 2;
    return cut(l, t, l + w, t + h);
  }

  Frame drag(int edges, int dx, int dy, int minW, int minH) {
    if (edges == 0) {
      dx = Math.max(-left, Math.min(dx, width - right));
      dy = Math.max(-top, Math.min(dy, height - bottom));
      return cut(left + dx, top + dy, right + dx, bottom + dy);
    }
    minW = Math.max(1, Math.min(right - left, minW));
    minH = Math.max(1, Math.min(bottom - top, minH));
    return cut(
        (edges & LEFT) != 0 ? Math.max(0, Math.min(left + dx, right - minW)) : left,
        (edges & TOP) != 0 ? Math.max(0, Math.min(top + dy, bottom - minH)) : top,
        (edges & RIGHT) != 0 ? Math.min(width, Math.max(right + dx, left + minW)) : right,
        (edges & BOTTOM) != 0 ? Math.min(height, Math.max(bottom + dy, top + minH)) : bottom);
  }

  Frame centered() {
    return cut(left, top, right, bottom);
  }

  // Keep the source point under the fingers stable as both span and focus change.
  Frame gesture(float oldX, float oldY, float newX, float newY, float targetZoom) {
    float z = clamp(targetZoom, MIN, MAX), factor = z / scale;
    return new Frame(
        width,
        height,
        turn,
        left,
        top,
        right,
        bottom,
        z,
        newX + (cx - oldX) * factor,
        newY + (cy - oldY) * factor);
  }

  Frame zoom(float target) {
    return gesture(Wire.WIDTH / 2f, rows / 2f, Wire.WIDTH / 2f, rows / 2f, target);
  }

  float x0() {
    return cx - imageWidth * scale / 2;
  }

  float y0() {
    return cy - rows * scale / 2;
  }

  float x1() {
    return cx + imageWidth * scale / 2;
  }

  float y1() {
    return cy + rows * scale / 2;
  }

  // Affine transform from the unrotated original to output, in Android Matrix order.
  float[] matrix() {
    float x = imageWidth * scale / (right - left), y = rows * scale / (bottom - top);
    float a = x0() - x * left, b = y0() - y * top;
    switch (turn) {
      case 1:
        return new float[] {0, -x, a + width * x, y, 0, b, 0, 0, 1};
      case 2:
        return new float[] {-x, 0, a + width * x, 0, -y, b + height * y, 0, 0, 1};
      case 3:
        return new float[] {0, x, a, -y, 0, b + height * y, 0, 0, 1};
      default:
        return new float[] {x, 0, a, 0, y, b, 0, 0, 1};
    }
  }
}
