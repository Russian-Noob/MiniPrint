package local.mxw;

import android.app.Dialog;
import android.content.Context;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.view.*;
import android.widget.*;

/** Free rectangular selection in original, oriented photo coordinates. */
final class CropDialog extends Dialog {
  interface Result {
    void apply(Frame selection);
  }

  private final Editor editor;
  private final TextView dimensions;
  private final float unit;
  private final int paper = 0xff162e36, mint = 0xffa4f5d6;

  CropDialog(Context owner, Pictures picture, Frame initial, Result result) {
    super(owner, android.R.style.Theme_Material_NoActionBar);
    unit = owner.getResources().getDisplayMetrics().density;
    LinearLayout page = new LinearLayout(getContext());
    page.setOrientation(LinearLayout.VERTICAL);
    page.setBackgroundColor(paper);
    page.setPadding(dp(14), dp(14), dp(14), dp(16));
    TextView header = label("Обрезать фото", 23);
    header.setTypeface(Typeface.DEFAULT_BOLD);
    page.addView(header);
    dimensions = label("", 14);
    dimensions.setTextColor(mint);
    page.addView(dimensions);
    editor = new Editor(getContext(), picture, initial);
    page.addView(editor, new LinearLayout.LayoutParams(-1, 0, 1));
    page.addView(label("Тяните за края рамки или двигайте её за середину", 14));
    LinearLayout ratios = new LinearLayout(getContext());
    addButton(ratios, "Всё", false, v -> editor.set(initial.ratio(0, 0)));
    addButton(ratios, "1:1", false, v -> editor.set(initial.ratio(1, 1)));
    addButton(ratios, "4:3", false, v -> editor.set(initial.ratio(4, 3)));
    addButton(ratios, "3:4", false, v -> editor.set(initial.ratio(3, 4)));
    page.addView(ratios);
    LinearLayout actions = new LinearLayout(getContext());
    addButton(actions, "Отмена", false, v -> dismiss());
    addButton(
        actions,
        "Применить",
        true,
        v -> {
          result.apply(editor.box);
          dismiss();
        });
    page.addView(actions);
    setContentView(page);
    if (Build.VERSION.SDK_INT >= 35)
      page.setOnApplyWindowInsetsListener(
          (v, in) -> {
            android.graphics.Insets edges =
                in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            v.setPadding(
                edges.left + dp(14),
                edges.top + dp(14),
                edges.right + dp(14),
                edges.bottom + dp(16));
            return in;
          });
    getWindow().setLayout(-1, -1);
  }

  private int dp(int n) {
    return Math.round(unit * n);
  }

  private TextView label(String t, int size) {
    TextView v = new TextView(getContext());
    v.setText(t);
    v.setGravity(Gravity.CENTER);
    v.setTextColor(Color.WHITE);
    v.setPadding(0, dp(3), 0, dp(3));
    v.setTextSize(size);
    return v;
  }

  private void addButton(
      LinearLayout row, String text, boolean primary, View.OnClickListener click) {
    Button b = new Button(getContext());
    b.setAllCaps(false);
    b.setText(text);
    b.setTextSize(15);
    b.setMinWidth(0);
    b.setMinHeight(dp(48));
    b.setPadding(dp(2), dp(6), dp(2), dp(6));
    GradientDrawable bg = new GradientDrawable();
    bg.setCornerRadius(dp(24));
    bg.setColor(primary ? mint : 0xff2e474e);
    b.setStateListAnimator(null);
    b.setBackground(
        new android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(0x33FFFFFF), bg, null));
    b.setTextColor(primary ? paper : Color.WHITE);
    b.setOnClickListener(click);
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, 1);
    lp.setMargins(dp(3), dp(9), dp(3), 0);
    row.addView(b, lp);
  }

  private final class Editor extends View {
    private final Pictures picture;
    private final Paint brush = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG);
    private final RectF all = new RectF(), selection = new RectF(), destination = new RectF();
    private Frame box, start;
    private float k, downX, downY;
    private int edges;

    Editor(Context c, Pictures picture, Frame f) {
      super(c);
      this.picture = picture;
      set(f);
      setFocusable(true);
      setClickable(true);
    }

    void set(Frame f) {
      box = f;
      invalidate();
      dimensions.setText(
          getContext()
              .getString(
                  R.string.dimensions,
                  f.right - f.left,
                  f.bottom - f.top,
                  f.rows + Photo.TOP + Photo.BOTTOM));
      setContentDescription("Область обрезки. " + dimensions.getText());
    }

    @Override
    public boolean performClick() {
      super.performClick();
      // Keyboard and TalkBack users can choose the same crop presets as touch users.
      new android.app.AlertDialog.Builder(getContext())
          .setTitle("Область обрезки")
          .setItems(
              new String[] {"Всё фото", "Квадрат", "4 × 3", "3 × 4"},
              (dialog, item) -> {
                int[] widths = {0, 1, 4, 3}, heights = {0, 1, 3, 4};
                set(box.ratio(widths[item], heights[item]));
              })
          .show();
      return true;
    }

    @Override
    protected void onDraw(Canvas c) {
      k =
          Math.min(
              (getWidth() - dp(32)) / (float) box.width,
              (getHeight() - dp(32)) / (float) box.height);
      if (k <= 0) return;
      float w = k * box.width, h = k * box.height;
      float x = (getWidth() - w) / 2, y = (getHeight() - h) / 2;
      all.set(x, y, x + w, y + h);
      brush.setStyle(Paint.Style.FILL);
      brush.setColor(Color.WHITE);
      c.drawRect(all, brush);
      int saved = c.save();
      c.translate(getWidth() / 2f, getHeight() / 2f);
      c.rotate(90 * box.turn);
      float a = (box.turn & 1) == 0 ? w : h, b = (box.turn & 1) == 0 ? h : w;
      destination.set(-a / 2, -b / 2, a / 2, b / 2);
      c.drawBitmap(picture.original, null, destination, brush);
      c.restoreToCount(saved);
      float l = x + box.left * k,
          r = x + box.right * k,
          t = y + box.top * k,
          bt = y + box.bottom * k;
      selection.set(l, t, r, bt);
      brush.setColor(0xa6102026);
      c.drawRect(x, y, x + w, t, brush);
      c.drawRect(x, bt, x + w, y + h, brush);
      c.drawRect(x, t, l, bt, brush);
      c.drawRect(r, t, x + w, bt, brush);
      brush.setStyle(Paint.Style.STROKE);
      brush.setStrokeWidth(unit);
      brush.setColor(0x99ffffff);
      for (int i = 1; i < 3; i++) {
        float xx = l + (r - l) * i / 3, yy = t + (bt - t) * i / 3;
        c.drawLine(xx, t, xx, bt, brush);
        c.drawLine(l, yy, r, yy, brush);
      }
      brush.setColor(mint);
      brush.setStrokeWidth(2 * unit);
      c.drawRect(selection, brush);
      brush.setStyle(Paint.Style.FILL);
      for (int i = 0; i < 4; i++) {
        float xx = (i & 1) == 0 ? l : r, yy = i < 2 ? t : bt;
        brush.setColor(paper);
        c.drawCircle(xx, yy, 8 * unit, brush);
        brush.setColor(mint);
        c.drawCircle(xx, yy, 6 * unit, brush);
      }
    }

    @Override
    public boolean onTouchEvent(MotionEvent event) {
      float x = event.getX(), y = event.getY();
      switch (event.getActionMasked()) {
        case MotionEvent.ACTION_DOWN:
          if (k <= 0) return false;
          float slop = dp(22);
          if (x < selection.left - slop
              || x > selection.right + slop
              || y < selection.top - slop
              || y > selection.bottom + slop) return false;
          float dx = Math.min(slop, selection.width() * .3f),
              dy = Math.min(slop, selection.height() * .3f);
          edges = x < selection.left + dx ? Frame.LEFT : x > selection.right - dx ? Frame.RIGHT : 0;
          edges |=
              y < selection.top + dy ? Frame.TOP : y > selection.bottom - dy ? Frame.BOTTOM : 0;
          start = box;
          downX = x;
          downY = y;
          return true;
        case MotionEvent.ACTION_MOVE:
        case MotionEvent.ACTION_UP:
          if (event.getActionMasked() == MotionEvent.ACTION_UP
              && start != null
              && edges == 0
              && Math.hypot(x - downX, y - downY)
                  < ViewConfiguration.get(getContext()).getScaledTouchSlop()) {
            set(start);
            start = null;
            return performClick();
          }
          if (start != null && event.getPointerCount() == 1) {
            int min = Math.max(1, Math.round(dp(54) / k));
            set(
                start.drag(
                    edges, Math.round((x - downX) / k), Math.round((y - downY) / k), min, min));
          }
          if (event.getActionMasked() == MotionEvent.ACTION_UP) start = null;
          return true;
        case MotionEvent.ACTION_POINTER_DOWN:
        case MotionEvent.ACTION_CANCEL:
          start = null;
          return true;
        default:
          return true;
      }
    }
  }
}
