package local.mxw;

import android.content.Context;
import android.graphics.*;
import android.view.*;

/** Shows the exact printer dots when stationary. Use the same placement while dragging. */
// Created only in Java with required collaborators. No XML inflation.
@android.annotation.SuppressLint("ViewConstructor")
final class ProofView extends View {
  interface Change {
    void moved(Frame frame);
  }

  private final Paint smooth = new Paint(Paint.FILTER_BITMAP_FLAG);
  private final Paint gray = new Paint(Paint.FILTER_BITMAP_FLAG);
  private final int slop;
  private final Change change;
  private Bitmap proof;
  private Pictures picture;
  private Frame frame;
  private boolean draft, dragging;
  private float oldX, oldY, span;
  private final RectF area = new RectF();

  ProofView(Context context, Change change) {
    super(context);
    this.change = change;
    slop = ViewConfiguration.get(context).getScaledTouchSlop();
    ColorMatrix cm = new ColorMatrix();
    cm.setSaturation(0);
    gray.setColorFilter(new ColorMatrixColorFilter(cm));
    setContentDescription("Предпросмотр. Нажмите для увеличения");
  }

  void show(Bitmap result) {
    proof = result;
    draft = false;
    requestLayout();
    invalidate();
  }

  void edit(Pictures p, Frame f, boolean moving) {
    picture = p;
    frame = f;
    draft = moving;
    if (f == null) dragging = false;
    invalidate();
  }

  private int rows() {
    return draft && frame != null
        ? frame.rows + Photo.TOP + Photo.BOTTOM
        : proof == null ? 1 : proof.getHeight();
  }

  @Override
  protected void onMeasure(int ws, int hs) {
    int w = MeasureSpec.getSize(ws);
    float ideal = w * rows() / (float) Wire.WIDTH;
    int height =
        Math.round(
            Math.max(
                66 * getResources().getDisplayMetrics().density,
                Math.min(ideal, 266 * getResources().getDisplayMetrics().density)));
    setMeasuredDimension(w, resolveSize(height, hs));
  }

  @Override
  protected void onDraw(Canvas c) {
    if (proof == null) return;
    int rows = rows();
    float k = Math.min(getWidth() / (float) Wire.WIDTH, getHeight() / (float) rows);
    float x = (getWidth() - Wire.WIDTH * k) / 2, y = (getHeight() - rows * k) / 2;
    area.set(x, y, getWidth() - x, getHeight() - y);
    smooth.setColor(Color.WHITE);
    c.drawRect(area, smooth);
    if (draft && picture != null && frame != null) {
      int saved = c.save();
      c.translate(x, y + Photo.TOP * k);
      c.scale(k, k);
      c.clipRect(0, 0, Wire.WIDTH, frame.rows);
      picture.draw(c, frame, gray);
      // Alignment guides are confined to the live gesture view.
      smooth.setColor(0x95006857);
      smooth.setStrokeWidth(getResources().getDisplayMetrics().density);
      for (int i = 1; i < 3; i++) {
        float xx = Wire.WIDTH * i / 3f, yy = frame.rows * i / 3f;
        c.drawLine(xx, 0, xx, frame.rows, smooth);
        c.drawLine(0, yy, Wire.WIDTH, yy, smooth);
      }
      c.restoreToCount(saved);
    } else c.drawBitmap(proof, null, area, smooth);
  }

  private float focusX(MotionEvent e) {
    return e.getPointerCount() > 1 ? (e.getX(0) + e.getX(1)) / 2 : e.getX();
  }

  private float focusY(MotionEvent e) {
    return e.getPointerCount() > 1 ? (e.getY(0) + e.getY(1)) / 2 : e.getY();
  }

  private float distance(MotionEvent e) {
    return e.getPointerCount() > 1
        ? (float) Math.hypot(e.getX(0) - e.getX(1), e.getY(0) - e.getY(1))
        : 0;
  }

  @Override
  public boolean onTouchEvent(MotionEvent e) {
    if (!isEnabled()) return false;
    if (frame == null || picture == null || area.width() <= 0) return super.onTouchEvent(e);
    int action = e.getActionMasked();
    float x = focusX(e), y = focusY(e), d = distance(e);
    switch (action) {
      case MotionEvent.ACTION_DOWN:
        if (!area.contains(x, y)) return false;
        getParent().requestDisallowInterceptTouchEvent(true);
        dragging = false;
        break;
      case MotionEvent.ACTION_POINTER_DOWN:
        dragging = true;
        break;
      case MotionEvent.ACTION_POINTER_UP:
        int remaining = e.getActionIndex() == 0 ? 1 : 0;
        oldX = e.getX(remaining);
        oldY = e.getY(remaining);
        span = -1;
        return true;
      case MotionEvent.ACTION_MOVE:
        if (!dragging && Math.hypot(x - oldX, y - oldY) < slop) return true;
        dragging = true;
        if (span < 0 && e.getPointerCount() >= 2) break;
        float k = area.width() / Wire.WIDTH;
        float zoom = span > 1 && d > 1 ? frame.scale * d / span : frame.scale;
        Frame now =
            frame.gesture(
                (oldX - area.left) / k,
                (oldY - area.top) / k - Photo.TOP,
                (x - area.left) / k,
                (y - area.top) / k - Photo.TOP,
                zoom);
        change.moved(now);
        break;
      case MotionEvent.ACTION_CANCEL:
      case MotionEvent.ACTION_UP:
        getParent().requestDisallowInterceptTouchEvent(false);
        if (!dragging && action == MotionEvent.ACTION_UP) performClick();
        dragging = false;
        return true;
      default:
        return true;
    }
    oldX = x;
    oldY = y;
    span = d;
    return true;
  }

  @Override
  public boolean performClick() {
    return super.performClick();
  }
}
