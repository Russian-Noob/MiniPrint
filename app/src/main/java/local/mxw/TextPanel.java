package local.mxw;

import static local.mxw.MainActivity.*;

import android.app.AlertDialog;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.*;
import android.view.*;
import android.widget.*;

/** One formatting preset for the complete ticket. */
// Created only in Java with required collaborators. No XML inflation.
@android.annotation.SuppressLint("ViewConstructor")
final class TextPanel extends LinearLayout {
  private final MainActivity owner;
  private final SharedPreferences preferences;
  private final EditText editor;
  private final Runnable changed;
  private final Button font, weight, minus, plus, reset;
  private final Button[] align = new Button[3];
  private final SeekBar scale;
  private final TextView size;
  private TextPrint style;
  private boolean locked;

  TextPanel(MainActivity activity, EditText editor, Runnable changed) {
    super(activity);
    this.owner = activity;
    this.editor = editor;
    this.changed = changed;
    preferences = activity.getPreferences(Context.MODE_PRIVATE);
    style = TextPrint.read(preferences);
    setOrientation(VERTICAL);
    LinearLayout captions = row(0);
    slot(captions, owner.title("Шрифт", 13, GREY), 0);
    slot(captions, owner.title("Жирность", 13, GREY), 0);
    LinearLayout selectors = row(5);
    font = owner.button("", false, v -> pick(true));
    weight = owner.button("", false, v -> pick(false));
    font.setTextSize(14);
    weight.setTextSize(14);
    slot(selectors, font, 0);
    slot(selectors, weight, 0);

    LinearLayout values = row(4);
    size = owner.title("", 14, INK);
    size.setTypeface(Typeface.DEFAULT_BOLD);
    slot(values, size, 0);
    reset = owner.button("Сбросить", false, v -> apply(TextPrint.defaults(), true));
    reset.setTextSize(13);
    owner.surface(reset, Color.TRANSPARENT, TEAL);
    reset.setGravity(Gravity.CENTER_VERTICAL | Gravity.END);
    slot(values, reset, 94);
    LinearLayout stepper = row(0);
    minus = owner.button("−", false, v -> resize(style.size - 1, true));
    plus = owner.button("+", false, v -> resize(style.size + 1, true));
    minus.setContentDescription("Уменьшить размер текста");
    plus.setContentDescription("Увеличить размер текста");
    minus.setTextSize(21);
    plus.setTextSize(21);
    scale = new SeekBar(activity);
    scale.setContentDescription("Размер текста в пикселях принтера");
    scale.setMax(TextPrint.MAX_SIZE - TextPrint.MIN_SIZE);
    scale.setMinimumHeight(owner.dp(48));
    scale.setProgressTintList(android.content.res.ColorStateList.valueOf(TEAL));
    scale.setThumbTintList(android.content.res.ColorStateList.valueOf(TEAL));
    slot(stepper, minus, 48);
    slot(stepper, scale, 0);
    scale.getLayoutParams().height = owner.dp(48);
    slot(stepper, plus, 48);
    scale.setOnSeekBarChangeListener(
        new SeekBar.OnSeekBarChangeListener() {
          private boolean dragging;

          public void onStartTrackingTouch(SeekBar s) {
            dragging = true;
          }

          public void onStopTrackingTouch(SeekBar s) {
            dragging = false;
            style.save(preferences);
          }

          public void onProgressChanged(SeekBar s, int progress, boolean user) {
            if (user) resize(TextPrint.MIN_SIZE + progress, !dragging);
          }
        });
    LinearLayout alignment = row(8);
    for (int i = 0; i < align.length; i++) {
      int side = i;
      align[i] =
          owner.button(
              TextPrint.SIDES[i],
              false,
              v -> apply(new TextPrint(style.family, style.weight, side, style.size), true));
      align[i].setTextSize(14);
      align[i].setContentDescription(
          "Выравнивание " + TextPrint.SIDES[i].toLowerCase(java.util.Locale.ROOT));
      slot(alignment, align[i], 0);
    }
    showStyle();
  }

  private LinearLayout row(int margin) {
    LinearLayout row = new LinearLayout(getContext());
    row.setGravity(Gravity.CENTER_VERTICAL);
    LayoutParams p = new LayoutParams(-1, -2);
    p.topMargin = owner.dp(margin);
    addView(row, p);
    return row;
  }

  private void slot(LinearLayout row, View v, int width) {
    LayoutParams p = new LayoutParams(width == 0 ? 0 : owner.dp(width), -2, width == 0 ? 1 : 0);
    if (row.getChildCount() > 0) p.leftMargin = owner.dp(6);
    row.addView(v, p);
  }

  private void pick(boolean isFont) {
    if (locked) return;
    String[] names = isFont ? TextPrint.FONTS : TextPrint.WEIGHTS;
    int selected = isFont ? style.family : style.weight;
    ArrayAdapter<String> adapter =
        new ArrayAdapter<String>(owner, android.R.layout.simple_list_item_single_choice, names) {
          @Override
          public View getView(int i, View old, ViewGroup parent) {
            TextView v = (TextView) super.getView(i, old, parent);
            int fontIndex = isFont ? i : style.family;
            int weightIndex = isFont ? 0 : i;
            v.setTypeface(TextPrint.face(fontIndex, weightIndex));
            v.setTextSize(18);
            TextPrint.thickness(v.getPaint(), weightIndex);
            v.setText(owner.getString(R.string.font_sample, names[i]));
            return v;
          }
        };
    new AlertDialog.Builder(owner)
        .setTitle(isFont ? "Шрифт" : "Жирность")
        .setSingleChoiceItems(
            adapter,
            selected,
            (d, i) -> {
              d.dismiss();
              apply(
                  new TextPrint(
                      isFont ? i : style.family, isFont ? style.weight : i, style.side, style.size),
                  true);
            })
        .setNegativeButton("Отмена", null)
        .show();
  }

  private void resize(int n, boolean save) {
    apply(new TextPrint(style.family, style.weight, style.side, n), save);
  }

  private void apply(TextPrint next, boolean save) {
    if (locked) return;
    boolean sizeOnly =
        next.family == style.family && next.weight == style.weight && next.side == style.side;
    style = next;
    if (save) style.save(preferences);
    if (sizeOnly) showSize();
    else showStyle();
    changed.run();
  }

  private void showSize() {
    size.setText(owner.getString(R.string.size_px, style.size));
    scale.setProgress(style.size - TextPrint.MIN_SIZE);
    owner.enable(minus, !locked && style.size > TextPrint.MIN_SIZE);
    owner.enable(plus, !locked && style.size < TextPrint.MAX_SIZE);
  }

  private void showStyle() {
    font.setText(owner.getString(R.string.dropdown, TextPrint.FONTS[style.family]));
    weight.setText(owner.getString(R.string.dropdown, TextPrint.WEIGHTS[style.weight]));
    font.setTypeface(TextPrint.face(style.family, 0));
    weight.setTypeface(TextPrint.face(0, style.weight));
    TextPrint.thickness(weight.getPaint(), style.weight);
    editor.setTypeface(TextPrint.face(style.family, style.weight));
    editor.setGravity(Gravity.TOP | TextPrint.GRAVITY[style.side]);
    for (int i = 0; i < align.length; i++) owner.tab(align[i], i == style.side);
    showSize();
  }

  void lock(boolean value) {
    if (locked == value) return;
    locked = value;
    for (int i = 0; i < getChildCount(); i++) {
      LinearLayout row = (LinearLayout) getChildAt(i);
      for (int j = 0; j < row.getChildCount(); j++) row.getChildAt(j).setEnabled(!locked);
    }
    setAlpha(locked ? .55f : 1f);
    showSize();
  }

  TextPrint style() {
    return style;
  }
}
