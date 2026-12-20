package local.mxw;

import static local.mxw.LabelTemplates.*;

import android.app.AlertDialog;
import android.app.DatePickerDialog;
import android.text.InputType;
import android.view.*;
import android.widget.*;
import java.util.Calendar;

final class LabelTools {
  private final MainActivity a;
  private final LabelPanel panel;
  private final LabelTemplates library;

  LabelTools(MainActivity a, LabelPanel panel) {
    this.a = a;
    this.panel = panel;
    library = new LabelTemplates(a);
  }

  private LinearLayout form() {
    LinearLayout box = new LinearLayout(a);
    box.setOrientation(LinearLayout.VERTICAL);
    box.setPadding(a.dp(22), a.dp(10), a.dp(22), a.dp(6));
    return box;
  }

  private ScrollView scroll(LinearLayout box) {
    ScrollView view = new ScrollView(a);
    view.addView(box);
    return view;
  }

  private Button action(String title, Runnable task) {
    Button b = a.button(title, false, v -> task.run());
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, 1);
    lp.setMargins(a.dp(2), a.dp(4), a.dp(2), a.dp(4));
    b.setLayoutParams(lp);
    return b;
  }

  private void row(LinearLayout box, Button... buttons) {
    LinearLayout line = new LinearLayout(a);
    for (Button button : buttons) line.addView(button);
    box.addView(line);
  }

  private EditText days(String hint, boolean signed) {
    EditText input = new EditText(a);
    input.setInputType(
        InputType.TYPE_CLASS_NUMBER | (signed ? InputType.TYPE_NUMBER_FLAG_SIGNED : 0));
    input.setHint(hint);
    input.setSingleLine(true);
    return input;
  }

  private Integer count(EditText input, boolean signed) {
    try {
      int value = Integer.parseInt(input.getText().toString().trim());
      if (value >= (signed ? -3650 : 0) && value <= 3650) return value;
    } catch (NumberFormatException ignored) {
    }
    input.setError(signed ? "От −3650 до 3650 дней" : "От 0 до 3650 дней");
    return null;
  }

  void editDate() {
    LinearLayout box = form();
    Calendar parsed = parse(panel.snapshot().lines[0].trim());
    Calendar chosen = parsed == null ? Calendar.getInstance() : parsed;
    TextView value = a.title("", 24, MainActivity.INK);
    value.setGravity(Gravity.CENTER);
    box.addView(value);
    Runnable refresh = () -> value.setText(date(chosen, 0));
    refresh.run();
    row(
        box,
        action(
            "Сегодня",
            () -> {
              chosen.setTimeInMillis(System.currentTimeMillis());
              refresh.run();
            }),
        action(
            "Завтра",
            () -> {
              chosen.setTimeInMillis(System.currentTimeMillis());
              chosen.add(Calendar.DAY_OF_MONTH, 1);
              refresh.run();
            }));
    row(
        box,
        action(
            "−1 день",
            () -> {
              chosen.add(Calendar.DAY_OF_MONTH, -1);
              refresh.run();
            }),
        action(
            "+1 день",
            () -> {
              chosen.add(Calendar.DAY_OF_MONTH, 1);
              refresh.run();
            }));
    row(
        box,
        action(
            "Выбрать в календаре",
            () ->
                new DatePickerDialog(
                        a,
                        (view, y, m, d) -> {
                          chosen.set(y, m, d);
                          refresh.run();
                        },
                        chosen.get(Calendar.YEAR),
                        chosen.get(Calendar.MONTH),
                        chosen.get(Calendar.DAY_OF_MONTH))
                    .show()));
    box.addView(a.title("Срок годности от выбранной даты", 14, MainActivity.INK));
    EditText amount = days("Число дней", false);
    box.addView(amount);
    row(
        box,
        action(
            "Рассчитать дату окончания",
            () -> {
              Integer n = count(amount, false);
              if (n == null) return;
              String end = date(chosen, n);
              new AlertDialog.Builder(a)
                  .setTitle("Годен до " + end)
                  .setMessage(date(chosen, 0) + " + " + n + " дн.")
                  .setPositiveButton(
                      "Выбрать дату",
                      (d, w) -> {
                        chosen.add(Calendar.DAY_OF_MONTH, n);
                        refresh.run();
                        amount.setText("");
                      })
                  .setNegativeButton(android.R.string.cancel, null)
                  .show();
            }));
    new AlertDialog.Builder(a)
        .setTitle("Дата в первой строке")
        .setView(scroll(box))
        .setPositiveButton("Вставить", (d, w) -> panel.setDate(date(chosen, 0)))
        .setNegativeButton(android.R.string.cancel, null)
        .show();
  }

  void templates() {
    String[] names = library.names();
    AlertDialog.Builder b = new AlertDialog.Builder(a).setTitle("Шаблоны этикеток");
    if (names.length == 0) b.setMessage("Сохраните текущую этикетку, чтобы использовать её снова.");
    else b.setItems(names, (d, i) -> options(names[i]));
    b.setPositiveButton("Сохранить текущую", (d, w) -> save(null))
        .setNegativeButton("Закрыть", null)
        .show();
  }

  private void options(String name) {
    Entry entry = library.load(name, Calendar.getInstance());
    if (entry == null) {
      delete(name);
      return;
    }
    String subtitle =
        entry.offset == FIXED
            ? "Фиксированная строка"
            : entry.offset == 0
                ? "Сегодня"
                : "Сегодня " + (entry.offset > 0 ? "+" : "") + entry.offset + " дн.";
    new AlertDialog.Builder(a)
        .setTitle(name)
        .setItems(
            new String[] {"Открыть · " + subtitle, "Заменить текущей этикеткой", "Удалить"},
            (d, i) -> {
              if (i == 0) {
                Entry current = library.load(name, Calendar.getInstance());
                if (current != null) panel.applyTemplate(current.label);
              } else if (i == 1) save(name);
              else delete(name);
            })
        .setNegativeButton(android.R.string.cancel, null)
        .show();
  }

  private void delete(String name) {
    new AlertDialog.Builder(a)
        .setTitle("Удалить «" + name + "»?")
        .setPositiveButton("Удалить", (d, w) -> library.remove(name))
        .setNegativeButton(android.R.string.cancel, null)
        .show();
  }

  private void save(String existing) {
    String error = panel.validateLengths();
    if (error != null) {
      Toast.makeText(a, error, Toast.LENGTH_LONG).show();
      return;
    }
    LabelPrint label = panel.snapshot();
    LinearLayout box = form();
    EditText name = new EditText(a);
    name.setSingleLine(true);
    name.setHint("Название шаблона");
    name.setText(existing == null ? label.lines[1].trim() : existing);
    name.setEnabled(existing == null);
    box.addView(name);
    CheckBox dynamic = new CheckBox(a);
    dynamic.setText("Обновлять дату при открытии");
    box.addView(dynamic);
    EditText offset = days("Сдвиг в днях", true);
    offset.setContentDescription("Сдвиг даты в днях");
    box.addView(offset);
    TextView hint = new TextView(a);
    box.addView(hint);
    Entry previous = existing == null ? null : library.load(existing, Calendar.getInstance());
    int initial =
        previous != null
            ? previous.offset
            : label.lines[0].equals(date(Calendar.getInstance(), 0)) ? 0 : FIXED;
    offset.setText(String.valueOf(initial == FIXED ? 0 : initial));
    CompoundButton.OnCheckedChangeListener refreshMode =
        (v, on) -> {
          offset.setVisibility(on ? View.VISIBLE : View.GONE);
          hint.setText(
              on
                  ? "Первая строка — дата со сдвигом в днях. 0 — сегодня, 1 — завтра, −1 — вчера."
                  : "Первая строка сохранится без изменений.");
        };
    dynamic.setChecked(initial != FIXED);
    dynamic.setOnCheckedChangeListener(refreshMode);
    refreshMode.onCheckedChanged(dynamic, dynamic.isChecked());
    AlertDialog dialog =
        new AlertDialog.Builder(a)
            .setTitle(existing == null ? "Новый шаблон" : "Заменить шаблон")
            .setView(scroll(box))
            .setPositiveButton(existing == null ? "Сохранить" : "Заменить", null)
            .setNegativeButton(android.R.string.cancel, null)
            .show();
    dialog
        .getButton(AlertDialog.BUTTON_POSITIVE)
        .setOnClickListener(
            v -> {
              String key = name.getText().toString().trim();
              if (key.isEmpty() || key.length() > 60) {
                name.setError("От 1 до 60 символов");
                return;
              }
              if (existing == null && library.exists(key)) {
                name.setError("Имя уже занято. Выберите другое или замените шаблон через список.");
                return;
              }
              Integer shift = dynamic.isChecked() ? count(offset, true) : Integer.valueOf(FIXED);
              if (shift == null) return;
              library.save(key, label, shift);
              dialog.dismiss();
              Toast.makeText(a, "Шаблон сохранён", Toast.LENGTH_SHORT).show();
            });
  }
}
