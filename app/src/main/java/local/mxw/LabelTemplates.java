package local.mxw;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.*;
import org.json.*;

final class LabelTemplates {
  static final int FIXED = Integer.MIN_VALUE;
  private final SharedPreferences store;

  LabelTemplates(Context context) {
    store = context.getSharedPreferences("label_templates", Context.MODE_PRIVATE);
  }

  static String date(Calendar base, int offset) {
    Calendar value = (Calendar) base.clone();
    value.add(Calendar.DAY_OF_MONTH, offset);
    SimpleDateFormat format = new SimpleDateFormat("dd.MM.yyyy", Locale.ROOT);
    format.setTimeZone(base.getTimeZone());
    return format.format(value.getTime());
  }

  static Calendar parse(String text) {
    if (!text.matches("[0-9]{2}[.][0-9]{2}[.][0-9]{4}")) return null;
    SimpleDateFormat format = new SimpleDateFormat("dd.MM.yyyy", Locale.ROOT);
    format.setLenient(false);
    try {
      Calendar c = Calendar.getInstance();
      c.setTime(format.parse(text));
      return c;
    } catch (java.text.ParseException invalid) {
      return null;
    }
  }

  String[] names() {
    String[] list = store.getAll().keySet().toArray(new String[0]);
    Arrays.sort(list, String.CASE_INSENSITIVE_ORDER);
    return list;
  }

  boolean exists(String name) {
    return store.contains(name);
  }

  void remove(String name) {
    store.edit().remove(name).apply();
  }

  void save(String name, LabelPrint label, int offset) {
    JSONArray data = new JSONArray();
    for (String line : label.lines) data.put(line);
    data.put(label.size).put(label.bold).put(offset);
    store.edit().putString(name, data.toString()).apply();
  }

  Entry load(String name, Calendar today) {
    try {
      JSONArray data = new JSONArray(store.getString(name, ""));
      int offset = data.getInt(5);
      String first = offset == FIXED ? data.getString(0) : date(today, offset);
      LabelPrint label =
          new LabelPrint(
              new String[] {first, data.getString(1), data.getString(2)},
              data.getInt(3),
              data.getBoolean(4));
      return new Entry(label, offset);
    } catch (JSONException invalid) {
      return null;
    }
  }

  static final class Entry {
    final LabelPrint label;
    final int offset;

    Entry(LabelPrint label, int offset) {
      this.label = label;
      this.offset = offset;
    }
  }
}
