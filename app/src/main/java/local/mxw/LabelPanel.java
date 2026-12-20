package local.mxw;

import static local.mxw.MainActivity.*;

import android.graphics.*;
import android.text.*;
import android.view.*;
import android.view.inputmethod.EditorInfo;
import android.widget.*;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** A separate three-line editor. The original variable-length text mode is independent. */
// Created only in Java with required collaborators. No XML inflation.
@android.annotation.SuppressLint("ViewConstructor")
final class LabelPanel extends LinearLayout {
  private final EditText[] lines = new EditText[3];
  private final Button today, example;
  static final int LIMIT = 160;
  private final TextView[] counts = new TextView[3];
  private final CheckBox bold;
  private final SeekBar scale;
  private final TextView caption, flowHint;
  private boolean locked;

  LabelPanel(MainActivity a, Runnable changed) {
    super(a);
    setOrientation(VERTICAL);
    LinearLayout header = new LinearLayout(a);
    header.setGravity(Gravity.CENTER_VERTICAL);
    TextView title = a.title("Этикетка 50 × 15 мм", 16, INK);
    title.setTypeface(Typeface.DEFAULT_BOLD);
    header.addView(title, new LayoutParams(0, -2, 1));
    today =
        a.button(
            "Сегодня",
            false,
            v -> {
              String date = new SimpleDateFormat("dd.MM.yyyy", Locale.ROOT).format(new Date());
              lines[0].setText(date);
              lines[0].setSelection(date.length());
            });
    today.setTextSize(14);
    today.setContentDescription("Вставить сегодняшнюю дату в первую строку");
    header.addView(today, new LayoutParams(a.dp(100), -2));
    addView(header, new LayoutParams(-1, -2));
    example =
        a.button(
            a.getString(R.string.example),
            false,
            v -> {
              for (int i = 0; i < 3; i++) lines[i].setText(LabelPrint.EXAMPLE[i]);
            });
    String[] hints = {"Дата или текст", "Название", "Перенос или свой текст"};
    TextWatcher watcher =
        new TextWatcher() {
          public void beforeTextChanged(CharSequence s, int p, int n, int k) {}

          public void onTextChanged(CharSequence s, int p, int n, int k) {}

          public void afterTextChanged(Editable s) {
            changed.run();
          }
        };
    int[] fieldIds = {R.id.label_first, R.id.label_second, R.id.label_third};
    for (int i = 0; i < 3; i++) {
      LinearLayout row = new LinearLayout(a);
      row.setGravity(Gravity.CENTER_VERTICAL);
      row.setBackground(a.shape(Color.WHITE, 12));
      TextView index = a.title("0" + (i + 1), 13, TEAL);
      index.setGravity(Gravity.CENTER);
      index.setTypeface(Typeface.DEFAULT_BOLD);
      row.addView(index, new LayoutParams(a.dp(40), -2));
      EditText field = lines[i] = new EditText(a);
      field.setId(fieldIds[i]);
      field.setBackgroundColor(Color.TRANSPARENT);
      field.setTextColor(INK);
      field.setHintTextColor(GREY);
      field.setTextSize(17);
      field.setMinHeight(a.dp(48));
      field.setPadding(a.dp(4), a.dp(6), a.dp(8), a.dp(6));
      field.setSingleLine(true);
      field.setSelectAllOnFocus(true);
      field.setHint(hints[i]);
      field.setImeOptions(i == 2 ? EditorInfo.IME_ACTION_DONE : EditorInfo.IME_ACTION_NEXT);
      if (i < 2) field.setNextFocusForwardId(fieldIds[i + 1]);
      field.setFilters(
          new InputFilter[] {
            (s, start, end, dst, dstart, dend) -> {
              String value = s.subSequence(start, end).toString();
              String clean = value.replaceAll("[\\r\\n\\t\\u2028\\u2029]+", " ");
              return value.equals(clean) ? null : clean;
            },
          });
      field.setText(
          i == 0 ? new SimpleDateFormat("dd.MM.yyyy", Locale.ROOT).format(new Date()) : "");
      counts[i] = a.title("", 12, GREY);
      field.addTextChangedListener(watcher);
      row.addView(field, new LayoutParams(0, -2, 1));
      row.addView(counts[i]);
      LayoutParams params = new LayoutParams(-1, -2);
      params.topMargin = a.dp(6);
      addView(row, params);
    }
    flowHint = a.title("", 13, GREY);
    flowHint.setPadding(a.dp(4), a.dp(5), a.dp(4), 0);
    flowHint.setVisibility(GONE);
    addView(flowHint, new LayoutParams(-1, -2));
    LinearLayout settings = new LinearLayout(a);
    settings.setGravity(Gravity.CENTER_VERTICAL);
    caption = a.title("Размер   ·   " + LabelPrint.DEFAULT + " пикс.", 14, INK);
    settings.addView(caption, new LayoutParams(0, -2, 1));
    bold = new CheckBox(a);
    bold.setText("Жирный");
    bold.setTextColor(INK);
    bold.setTypeface(Typeface.DEFAULT_BOLD);
    bold.setId(R.id.label_bold);
    bold.setOnCheckedChangeListener((v, on) -> changed.run());
    settings.addView(bold, new LayoutParams(-2, a.dp(48)));
    settings.addView(example, new LayoutParams(-2, a.dp(48)));
    addView(settings, new LayoutParams(-1, -2));
    scale = new SeekBar(a);
    scale.setId(R.id.label_size);
    scale.setContentDescription("Размер текста этикетки");
    scale.setMax(LabelPrint.MAX - LabelPrint.MIN);
    scale.setProgress(LabelPrint.DEFAULT - LabelPrint.MIN);
    scale.setProgressTintList(android.content.res.ColorStateList.valueOf(TEAL));
    scale.setThumbTintList(android.content.res.ColorStateList.valueOf(TEAL));
    scale.setOnSeekBarChangeListener(
        new SeekBar.OnSeekBarChangeListener() {
          public void onStartTrackingTouch(SeekBar s) {}

          public void onStopTrackingTouch(SeekBar s) {}

          public void onProgressChanged(SeekBar s, int value, boolean user) {
            caption.setText(a.getString(R.string.size_px, LabelPrint.MIN + value));
            changed.run();
          }
        });
    addView(scale, new LayoutParams(-1, a.dp(40)));
  }

  String validateLengths() {
    String problem = null;
    for (int i = 0; i < 3; i++) {
      int n = lines[i].length();
      counts[i].setText(getResources().getString(R.string.counter, n, LIMIT));
      counts[i].setTextColor(n > LIMIT ? 0xffa22022 : GREY);
      if (n > LIMIT && problem == null)
        problem = getResources().getString(R.string.label_overflow, i + 1, LIMIT);
    }
    if (problem != null) {
      flowHint.setVisibility(GONE);
      lines[2].setHint("Перенос или свой текст");
    }
    return problem;
  }

  LabelPrint snapshot() {
    String[] content = new String[3];
    for (int i = 0; i < 3; i++) content[i] = lines[i].getText().toString();
    return new LabelPrint(content, LabelPrint.MIN + scale.getProgress(), bold.isChecked());
  }

  // Keep auto-flow out of the editable value, so typing here never destroys the title.
  void showLayout(LabelPrint.Result result) {
    boolean wrapped = !result.continuation.isEmpty();
    lines[2].setHint(wrapped ? "↳ " + result.continuation : "Перенос или свой текст");
    boolean reduced =
        result.titleSize > 0 && result.titleSize < LabelPrint.MIN + scale.getProgress();
    String note = "";
    if (wrapped)
      note =
          reduced
              ? "Перенос на две строки · " + result.titleSize + " пикс."
              : "Продолжение названия в строке 3";
    else if (reduced
        && !lines[1].getText().toString().trim().isEmpty()
        && !lines[2].getText().toString().trim().isEmpty())
      note = "Название · " + result.titleSize + " пикс. Для переноса очистите строку 3.";
    flowHint.setText(note);
    flowHint.setVisibility(note.isEmpty() ? GONE : VISIBLE);
  }

  void lock(boolean value) {
    if (locked == value) return;
    locked = value;
    for (EditText f : lines) f.setEnabled(!locked);
    today.setEnabled(!locked);
    example.setEnabled(!locked);
    scale.setEnabled(!locked);
    bold.setEnabled(!locked);
    setAlpha(locked ? .6f : 1f);
  }
}
