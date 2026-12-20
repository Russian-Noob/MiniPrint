package local.mxw;

import android.Manifest;
import android.app.*;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.util.*;
import java.util.concurrent.*;

public final class MainActivity extends Activity implements PrintSession.Screen {
  static final int INK = 0xff162e36,
      TEAL = 0xff006857,
      LIGHT = 0xffe1f3eb,
      GREY = 0xff48646a,
      PAPER = 0xfff4f7f5;
  private static final int PICK = 107;
  private LinearLayout column, choices, tools, more;
  private TextView status, log, size, densityLabel, toneLabel, tip;
  private EditText text;
  private TextPanel formatting;
  private LabelPanel labelPanel;
  private Button labelTab;
  private boolean showLabel;
  private ProofView preview;
  private Button crop, reset;
  private LinearLayout editTools;
  private TextView zoomLabel, guide;
  private SeekBar zoom;
  private Button connect, check, print, stop, photoTab, textTab, choose, rotate;
  private SeekBar density, tone;
  private CheckBox alternate;
  private PrintSession session;
  private static final int TEXT_LIMIT = 360;
  private TextView textCount;
  private Button fewer, moreCopies, copyCount;
  private int copies = 1;
  private Uri photoUri;
  private float[] pendingFrame;
  private int pendingTone = Photo.LIMIT;

  private static final class Retained {
    final PrintSession session;
    final Pictures photo;
    final Frame frame;

    Retained(MainActivity a) {
      session = a.session;
      photo = a.photo;
      frame = a.frame;
    }
  }

  @Override
  public Object onRetainNonConfigurationInstance() {
    return new Retained(this);
  }

  private byte[] pixels;
  private Bitmap proof;
  private boolean connected, busy, showPhoto = true, picking, loading, rendering;
  private volatile int revision;
  private Pictures photo;
  private Frame frame;
  private final ExecutorService worker = Executors.newSingleThreadExecutor();
  private final Handler h = new Handler(Looper.getMainLooper());
  private final Runnable redraw = this::raster;
  private final Runnable typePreview = this::renderText;
  private BluetoothLeScanner scanner;
  private ScanCallback current;
  private final Set<String> seen = new HashSet<>();
  private final Runnable scanEnd =
      () -> {
        stopScan();
        state(
            seen.isEmpty()
                ? "MXW01 не найден. Проверьте Bluetooth и питание"
                : "Выберите принтер ниже",
            false,
            false);
      };

  int dp(int d) {
    return Math.round(getResources().getDisplayMetrics().density * d);
  }

  GradientDrawable shape(int color, int radius) {
    GradientDrawable g = new GradientDrawable();
    g.setColor(color);
    g.setCornerRadius(dp(radius));
    return g;
  }

  void add(View v, int top) {
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(-1, -2);
    lp.topMargin = dp(top);
    column.addView(v, lp);
  }

  LinearLayout pair(View left, View right, int top) {
    LinearLayout row = new LinearLayout(this);
    row.setGravity(Gravity.CENTER_VERTICAL);
    row.addView(left, new LinearLayout.LayoutParams(0, -2, 1));
    LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, 1);
    lp.leftMargin = dp(8);
    row.addView(right, lp);
    add(row, top);
    return row;
  }

  TextView title(String t, int sp, int color) {
    TextView v = new TextView(this);
    v.setText(t);
    v.setTextSize(sp);
    v.setTextColor(color);
    v.setIncludeFontPadding(false);
    return v;
  }

  TextView label(String t, int sp, int color, int margin) {
    TextView v = title(t, sp, color);
    add(v, margin);
    return v;
  }

  Button button(String t, boolean primary, View.OnClickListener click) {
    Button b = new Button(this);
    b.setMinWidth(0);
    b.setAllCaps(false);
    b.setText(t);
    b.setTextSize(15);
    b.setTypeface(Typeface.DEFAULT_BOLD);
    b.setTextColor(primary ? Color.WHITE : TEAL);
    b.setBackground(shape(primary ? TEAL : LIGHT, 13));
    b.setMinHeight(dp(48));
    b.setPadding(dp(6), dp(6), dp(6), dp(6));
    b.setOnClickListener(click);
    return b;
  }

  SeekBar slider(int max, int value, String description) {
    SeekBar s = new SeekBar(this);
    s.setMax(max);
    s.setProgress(value);
    s.setMinimumHeight(dp(44));
    s.setContentDescription(description);
    s.setProgressTintList(ColorStateList.valueOf(TEAL));
    s.setThumbTintList(ColorStateList.valueOf(TEAL));
    s.setOnSeekBarChangeListener(
        new SeekBar.OnSeekBarChangeListener() {
          public void onStartTrackingTouch(SeekBar bar) {}

          public void onStopTrackingTouch(SeekBar bar) {}

          public void onProgressChanged(SeekBar bar, int v, boolean byUser) {
            if (bar == density) {
              densityLabel.setText(getString(R.string.density, Wire.LOW + v));
              if (byUser)
                getPreferences(MODE_PRIVATE).edit().putInt("density", Wire.LOW + v).apply();
            } else if (bar == tone) {
              int shift = v - Photo.LIMIT;
              toneLabel.setText(
                  shift == 0
                      ? "Тон фото   ·   исходный"
                      : "Тон фото   ·   " + (shift > 0 ? "темнее " : "светлее ") + Math.abs(shift));
              if (byUser && showPhoto && frame != null) queueRaster();
            } else if (bar == zoom && byUser && frame != null) {
              place(frame.zoom((v + 25) / 100f));
            }
          }
        });
    add(s, 0);
    return s;
  }

  void enable(View v, boolean yes) {
    v.setEnabled(yes);
    v.setAlpha(yes ? 1f : 0.43f);
  }

  void visible(View v, boolean show) {
    v.setVisibility(show ? View.VISIBLE : View.GONE);
  }

  private void setCopies(int n) {
    if (busy) return;
    copies = Math.max(1, Math.min(PrintSession.MAX_COPIES, n));
    update();
  }

  private void chooseCopies() {
    if (busy) return;
    NumberPicker picker = new NumberPicker(this);
    picker.setMinValue(1);
    picker.setMaxValue(PrintSession.MAX_COPIES);
    picker.setValue(copies);
    picker.setWrapSelectorWheel(false);
    new AlertDialog.Builder(this)
        .setTitle(R.string.copy_picker)
        .setView(picker)
        .setPositiveButton(
            android.R.string.ok,
            (dialog, which) -> {
              picker.clearFocus();
              setCopies(picker.getValue());
            })
        .setNegativeButton(android.R.string.cancel, null)
        .show();
  }

  void update() {
    enable(fewer, !busy && copies > 1);
    enable(moreCopies, !busy && copies < PrintSession.MAX_COPIES);
    enable(copyCount, !busy);
    copyCount.setText(String.valueOf(copies));
    copyCount.setContentDescription(getString(R.string.copies, copies));
    print.setText(getString(R.string.print_many, copies));
    print.setContentDescription(getString(R.string.print_description, copies));
    connect.setText(
        current != null ? "Остановить поиск" : !session.hasLink() ? "Найти MXW01" : "Отключить");
    enable(connect, !busy);
    enable(check, connected && !busy);
    enable(print, connected && !busy && pixels != null && !rendering && !loading);
    enable(alternate, !busy);
    enable(density, !busy);
    enable(text, !busy);
    enable(photoTab, !busy && !loading);
    enable(textTab, !busy && !loading);
    enable(labelTab, !busy && !loading);
    enable(choose, !busy && !loading && current == null && (!session.hasLink() || connected));
    enable(rotate, !busy && !loading && photo != null);
    boolean editing = showPhoto && frame != null && !loading;
    visible(editTools, editing);
    visible(zoomLabel, editing);
    visible(zoom, editing);
    visible(guide, editing);
    enable(crop, !busy);
    enable(reset, !busy);
    enable(zoom, !busy);
    preview.setEnabled(!busy && !loading);
    enable(tone, !busy && !loading);
    visible(stop, busy);
    visible((View) print.getParent(), !busy);
    visible(text, !showPhoto && !showLabel);
    visible(textCount, !showPhoto && !showLabel);
    visible(formatting, !showPhoto && !showLabel);
    visible(tools, showPhoto);
    visible(labelPanel, showLabel);
    labelPanel.lock(busy);
    formatting.lock(busy);
    visible(tone, showPhoto && photo != null);
    visible(toneLabel, showPhoto && photo != null);
    visible(preview, proof != null);
    choose.setText(loading ? "Загрузка…" : photo == null ? "Выбрать фото" : "Другое фото");
    tip.setText(
        busy || session.showResult()
            ? status.getText()
            : !connected
                ? "Для печати подключите MXW01"
                : loading || rendering
                    ? "Готовим изображение…"
                    : pixels == null
                        ? "Добавьте содержимое для печати"
                        : getString(R.string.copies, copies));
  }

  void tab(Button v, boolean active) {
    v.setBackground(shape(active ? INK : Color.WHITE, 12));
    v.setTextColor(active ? Color.WHITE : INK);
    v.setSelected(active);
  }

  void select(boolean gallery, boolean labelMode) {
    showPhoto = gallery;
    showLabel = labelMode;
    revision++;
    rendering = false;
    h.removeCallbacks(redraw);
    h.removeCallbacks(typePreview);
    tab(photoTab, gallery);
    tab(textTab, !gallery && !labelMode);
    tab(labelTab, labelMode);
    preview.edit(null, null, false);
    proof = null;
    pixels = null;
    preview.show(null);
    if (!gallery) {
      queueText();
      return;
    }
    if (frame != null) {
      preview.edit(photo, frame, false);
      queueRaster();
    } else if (photoUri != null) loadPhoto(photoUri, true);
    else clear("Выберите снимок из галереи для предпросмотра");
  }

  @Override
  public void onCreate(Bundle b) {
    super.onCreate(b);
    Retained retained = (Retained) getLastNonConfigurationInstance();
    session = retained == null ? new PrintSession(getApplicationContext()) : retained.session;
    if (retained != null) {
      photo = retained.photo;
      frame = retained.frame;
    }
    if (b != null) {
      copies = Math.max(1, Math.min(PrintSession.MAX_COPIES, b.getInt("copies", 1)));
      String uri = b.getString("photoUri");
      if (uri != null) photoUri = Uri.parse(uri);
      pendingFrame = b.getFloatArray("placement");
      pendingTone = b.getInt("tone", Photo.LIMIT);
      picking = b.getBoolean("picking");
    }
    LinearLayout page = new LinearLayout(this);
    page.setOrientation(LinearLayout.VERTICAL);
    page.setBackgroundColor(PAPER);
    ScrollView root = new ScrollView(this);
    page.addView(root, new LinearLayout.LayoutParams(-1, 0, 1));
    column = new LinearLayout(this);
    column.setOrientation(LinearLayout.VERTICAL);
    column.setPadding(dp(18), dp(16), dp(18), dp(20));
    root.addView(column);
    TextView brand = title("MiniPrint", 29, INK);
    brand.setTypeface(Typeface.DEFAULT_BOLD);
    TextView version = title(getString(R.string.version, BuildConfig.VERSION_NAME), 12, TEAL);
    version.setGravity(Gravity.END);
    pair(brand, version, 0);
    status = label("Нет подключения", 15, GREY, 6);
    connect =
        button(
            "",
            false,
            v -> {
              if (current != null) {
                stopScan();
                choices.removeAllViews();
                state("Поиск остановлен", false, false);
              } else if (session.hasLink()) session.disconnectManually();
              else find();
            });
    check =
        button(
            "Состояние",
            false,
            v -> {
              if (session.hasLink()) session.check();
            });
    pair(connect, check, 12);
    choices = new LinearLayout(this);
    choices.setOrientation(LinearLayout.VERTICAL);
    add(choices, 0);
    photoTab = button("Фото", false, v -> select(true, false));
    textTab = button("Текст", false, v -> select(false, false));
    labelTab = button("Этикетка", false, v -> select(false, true));
    LinearLayout tabs = pair(photoTab, textTab, 18);
    LinearLayout.LayoutParams lastTab = new LinearLayout.LayoutParams(0, -2, 1.22f);
    lastTab.leftMargin = dp(8);
    tabs.addView(labelTab, lastTab);
    labelPanel =
        new LabelPanel(
            this,
            () -> {
              if (showLabel) queueText();
            });
    add(labelPanel, 10);
    choose = button("Выбрать фото", false, v -> openPicker());
    rotate = button("Повернуть 90°", false, v -> place(frame.clockwise()));
    tools = pair(choose, rotate, 8);
    text = new EditText(this);
    text.setBackground(shape(Color.WHITE, 12));
    text.setPadding(dp(14), dp(12), dp(14), dp(12));
    text.setTextColor(INK);
    text.setTextSize(17);
    text.setMinLines(2);
    text.setMaxLines(5);
    text.setHint("Введите текст");
    // Validate without silently discarding part of a paste.
    text.setGravity(Gravity.TOP | Gravity.START);
    add(text, 8);
    textCount = label("", 12, GREY, 3);
    textCount.setGravity(Gravity.END);
    formatting = new TextPanel(this, text, this::queueText);
    add(formatting, 12);
    size = label("", 13, GREY, 16);
    preview = new ProofView(this, this::place);
    preview.setBackground(shape(0xffe1e9e6, 12));
    preview.setOnClickListener(
        v -> {
          if (proof == null || rendering) return;
          ImageView enlarged = new ImageView(this);
          enlarged.setImageBitmap(proof);
          enlarged.setAdjustViewBounds(true);
          enlarged.setScaleType(ImageView.ScaleType.FIT_CENTER);
          ScrollView scroll = new ScrollView(this);
          scroll.addView(enlarged, new ScrollView.LayoutParams(-1, -2));
          new AlertDialog.Builder(this).setView(scroll).setPositiveButton("Закрыть", null).show();
        });
    add(preview, 7);
    guide =
        label("Двигайте фото пальцем. Для масштаба сведите или разведите два пальца.", 13, GREY, 6);
    crop =
        button(
            "Обрезать",
            false,
            v -> {
              if (frame == null || photo == null || busy) return;
              new CropDialog(
                      this,
                      photo,
                      frame,
                      f -> {
                        if (frame.left != f.left
                            || frame.top != f.top
                            || frame.right != f.right
                            || frame.bottom != f.bottom) place(f.centered());
                      })
                  .show();
            });
    reset = button("Сбросить вид", false, v -> place(frame.centered()));
    editTools = pair(crop, reset, 10);
    zoomLabel = label("Масштаб   ·   100%", 15, INK, 10);
    zoom = slider(375, 75, "Масштаб от 25 до 400 процентов");
    toneLabel = label("Тон фото   ·   исходный", 15, INK, 12);
    tone = slider(Photo.LIMIT * 2, Photo.LIMIT, "Тон фото, вправо темнее");
    int saved =
        Math.min(
            Wire.HIGH,
            Math.max(Wire.LOW, getPreferences(MODE_PRIVATE).getInt("density", Wire.NORMAL)));
    densityLabel = label(getString(R.string.density, saved), 15, INK, 10);
    densityLabel.setTypeface(Typeface.DEFAULT_BOLD);
    density = slider(Wire.HIGH - Wire.LOW, saved - Wire.LOW, "Плотность печати");
    label("От 50 до 100. Влияет на насыщенность отпечатка на бумаге.", 13, GREY, 0);
    Button advanced =
        button(
            "Журнал и настройки",
            false,
            v -> {
              boolean open = more.getVisibility() != View.VISIBLE;
              visible(more, open);
              ((Button) v).setText(open ? "Скрыть настройки" : "Журнал и настройки");
              if (open) root.post(() -> root.fullScroll(View.FOCUS_DOWN));
            });
    add(advanced, 16);
    more = new LinearLayout(this);
    more.setOrientation(LinearLayout.VERTICAL);
    add(more, 4);
    visible(more, false);
    LinearLayout content = column;
    column = more;
    alternate = new CheckBox(this);
    alternate.setText(R.string.compatibility);
    alternate.setTextColor(INK);
    alternate.setTextSize(14);
    add(alternate, 4);
    label("Для проверенного MXW01 оставьте выключенным.", 13, GREY, 2);
    label("ЖУРНАЛ BLE", 12, GREY, 17).setLetterSpacing(.08f);
    log = label("Пока нет событий", 12, 0xffd5fcee, 8);
    log.setTypeface(Typeface.MONOSPACE);
    log.setPadding(dp(12), dp(12), dp(12), dp(12));
    log.setBackground(shape(INK, 12));
    log.setTextIsSelectable(true);
    column = new LinearLayout(this);
    column.setOrientation(LinearLayout.VERTICAL);
    column.setBackgroundColor(Color.WHITE);
    column.setPadding(dp(18), dp(8), dp(18), dp(12));
    page.addView(column, new LinearLayout.LayoutParams(-1, -2));
    tip = label("", 13, GREY, 0);
    tip.setGravity(Gravity.CENTER);
    print =
        button(
            getString(R.string.print_one),
            true,
            v -> {
              if (!busy && connected && pixels != null && !rendering && !loading)
                session.print(
                    pixels, alternate.isChecked(), Wire.LOW + density.getProgress(), copies);
            });
    LinearLayout row = new LinearLayout(this);
    fewer = button("−", false, v -> setCopies(copies - 1));
    moreCopies = button("+", false, v -> setCopies(copies + 1));
    fewer.setContentDescription(getString(R.string.less_copies));
    moreCopies.setContentDescription(getString(R.string.more_copies));
    copyCount = button("", false, v -> chooseCopies());
    copyCount.setTextSize(17);
    row.addView(fewer, new LinearLayout.LayoutParams(dp(48), dp(48)));
    row.addView(copyCount, new LinearLayout.LayoutParams(0, dp(48), 1));
    row.addView(moreCopies, new LinearLayout.LayoutParams(dp(48), dp(48)));
    LinearLayout.LayoutParams action = new LinearLayout.LayoutParams(0, -2, 2.4f);
    action.leftMargin = dp(6);
    row.addView(print, action);
    add(row, 6);
    stop =
        button(
            "Остановить",
            false,
            v -> {
              if (session.hasLink()) session.cancel();
            });
    add(stop, 6);
    column = content;
    text.addTextChangedListener(
        new TextWatcher() {
          public void beforeTextChanged(CharSequence s, int a, int b, int c) {}

          public void onTextChanged(CharSequence s, int a, int b, int c) {}

          public void afterTextChanged(Editable s) {
            if (!showPhoto && !showLabel) queueText();
          }
        });
    text.setId(R.id.print_text);
    text.setText(getString(R.string.test_print, BuildConfig.VERSION_NAME));
    if (frame != null) {
      tone.setProgress(pendingTone);
      int percentage = Math.round(frame.scale * 100);
      zoom.setProgress(percentage - 25);
      zoomLabel.setText(getString(R.string.zoom, percentage));
    }
    select(b != null && b.getBoolean("photo", false), b == null || b.getBoolean("label", false));
    session.attach(this);
    setContentView(page);
    if (Build.VERSION.SDK_INT >= 35)
      page.setOnApplyWindowInsetsListener(
          (v, in) -> {
            android.graphics.Insets edges =
                in.getInsets(
                    WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime());
            v.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            return in;
          });
  }

  @Override
  protected void onSaveInstanceState(Bundle out) {
    out.putBoolean("photo", showPhoto);
    out.putBoolean("label", showLabel);
    out.putInt("copies", copies);
    out.putBoolean("picking", picking);
    if (photoUri != null) out.putString("photoUri", photoUri.toString());
    out.putFloatArray("placement", frame == null ? pendingFrame : frame.save());
    out.putInt("tone", frame == null ? pendingTone : tone.getProgress());
    super.onSaveInstanceState(out);
  }

  private void openPicker() {
    if (busy || loading || picking) return;
    picking = true;
    if (Build.VERSION.SDK_INT >= 33) {
      try {
        startActivityForResult(new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*"), PICK);
        return;
      } catch (ActivityNotFoundException ignored) {
      }
    }
    try {
      startActivityForResult(
          new Intent(Intent.ACTION_OPEN_DOCUMENT)
              .addCategory(Intent.CATEGORY_OPENABLE)
              .setType("image/*"),
          PICK);
    } catch (ActivityNotFoundException failure) {
      picking = false;
      Toast.makeText(this, "Нет системного выбора фотографий", Toast.LENGTH_LONG).show();
    }
  }

  @Override
  protected void onActivityResult(int request, int result, Intent intent) {
    super.onActivityResult(request, result, intent);
    if (request != PICK) return;
    picking = false;
    if (result != RESULT_OK || intent == null || intent.getData() == null) return;
    loadPhoto(intent.getData(), false);
  }

  private void loadPhoto(Uri uri, boolean restore) {
    photoUri = uri;
    if (!restore) {
      pendingFrame = null;
      pendingTone = Photo.LIMIT;
    }
    final float[] saved = pendingFrame;
    final int savedTone = pendingTone;
    photo = null;
    frame = null;
    loading = true;
    revision++;
    rendering = false;
    h.removeCallbacks(redraw);
    clear("Подготовка фото…");
    worker.execute(
        () -> {
          try {
            Pictures picture = new Pictures(getContentResolver(), uri);
            Frame initial = Frame.restore(saved, picture.initial());
            h.post(
                () -> {
                  if (isDestroyed()) return;
                  photo = picture;
                  loading = false;
                  tone.setProgress(savedTone);
                  restorePlacement(initial);
                });
          } catch (Exception | OutOfMemoryError failure) {
            h.post(
                () -> {
                  if (isDestroyed()) return;
                  loading = false;
                  photo = null;
                  frame = null;
                  photoUri = null;
                  clear(
                      restore
                          ? getString(R.string.reload)
                          : "Не удалось открыть фото. Выберите другой файл.");
                });
          }
        });
  }

  void clear(String caption) {
    pixels = null;
    proof = null;
    preview.edit(null, null, false);
    preview.show(null);
    size.setText(caption);
    update();
  }

  void place(Frame f) {
    if (busy || !showPhoto || loading || photo == null) return;
    restorePlacement(f);
  }

  private void restorePlacement(Frame f) {
    frame = f;
    int percent = Math.round(100 * f.scale);
    zoomLabel.setText(getString(R.string.zoom, percent));
    if (zoom.getProgress() != percent - 25) zoom.setProgress(percent - 25);
    preview.edit(photo, frame, true);
    queueRaster();
  }

  void queueRaster() {
    revision++;
    rendering = true;
    pixels = null;
    size.setText("Подготовка предпросмотра…");
    update();
    h.removeCallbacks(redraw);
    h.postDelayed(redraw, 48);
  }

  void raster() {
    if (!showPhoto || frame == null || photo == null) return;
    final int request = revision, shift = tone.getProgress() - Photo.LIMIT;
    final Pictures input = photo;
    final Frame layout = frame;
    worker.execute(
        () -> {
          if (request != revision) return;
          byte[] bits = input.render(layout, shift);
          h.post(
              () -> {
                if (request != revision || !showPhoto || isDestroyed()) return;
                rendering = false;
                display(bits);
              });
        });
  }

  void display(byte[] bits) {
    int rows = bits.length / Wire.ROW;
    pixels = Photo.hasInk(bits) ? bits : null;
    proof = Bitmap.createBitmap(Photo.preview(bits), Wire.WIDTH, rows, Bitmap.Config.ARGB_8888);
    preview.show(proof);
    size.setText(
        pixels == null
            ? "Пустой отпечаток. Выберите другой материал."
            : showLabel
                ? "Предпросмотр    ·    50 × 15 мм    ·    Увеличить"
                : "Предпросмотр    ·    384 × " + rows + "    ·    Увеличить");
    update();
  }

  private void queueText() {
    if (showPhoto) return;
    revision++;
    h.removeCallbacks(typePreview);
    pixels = null;
    String problem = null;
    if (showLabel) problem = labelPanel.validateLengths();
    else {
      int n = text.length();
      textCount.setText(getString(R.string.counter, n, TEXT_LIMIT));
      textCount.setTextColor(n > TEXT_LIMIT ? 0xffa22022 : GREY);
      if (n > TEXT_LIMIT) problem = getString(R.string.too_long, TEXT_LIMIT);
    }
    if (problem != null) {
      rendering = false;
      clear(problem);
      return;
    }
    if (!showLabel && text.getText().toString().trim().isEmpty()) {
      rendering = false;
      clear("Добавьте текст");
      return;
    }
    rendering = true;
    size.setText("Подготовка предпросмотра…");
    update();
    h.postDelayed(typePreview, 45);
  }

  private void renderText() {
    if (showPhoto) return;
    final int request = revision;
    if (showLabel) {
      final LabelPrint label = labelPanel.snapshot();
      worker.execute(
          () -> {
            if (request != revision) return;
            LabelPrint.Result result = label.render();
            h.post(
                () -> {
                  if (request != revision || !showLabel || isDestroyed()) return;
                  rendering = false;
                  labelPanel.showLayout(result);
                  if (result.bits == null) clear(result.message);
                  else display(result.bits);
                });
          });
      return;
    }
    final TextPrint selected = formatting.style();
    final String content = text.getText().toString();
    worker.execute(
        () -> {
          if (request != revision) return;
          byte[] bits = selected.render(content);
          h.post(
              () -> {
                if (request != revision || showPhoto || isDestroyed()) return;
                rendering = false;
                if (bits == null)
                  clear("Текст не помещается. Уменьшите размер или сократите текст.");
                else display(bits);
              });
        });
  }

  private void find() {
    String[] permissions =
        Build.VERSION.SDK_INT >= 31
            ? new String[] {
              Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT
            }
            : new String[] {Manifest.permission.ACCESS_FINE_LOCATION};
    for (String perm : permissions)
      if (checkSelfPermission(perm) != PackageManager.PERMISSION_GRANTED) {
        requestPermissions(permissions, 42);
        return;
      }
    try {
      BluetoothAdapter adapter = getSystemService(BluetoothManager.class).getAdapter();
      if (adapter == null || !adapter.isEnabled()) {
        state("Включите Bluetooth", false, false);
        return;
      }
      scanner = adapter.getBluetoothLeScanner();
      if (scanner == null) {
        state("Сканер BLE недоступен", false, false);
        return;
      }
      choices.removeAllViews();
      seen.clear();
      current =
          new ScanCallback() {
            @Override
            public void onScanFailed(int code) {
              if (current != this) return;
              stopScan();
              state("Ошибка поиска · " + code, false, false);
            }

            @Override
            public void onScanResult(int type, ScanResult r) {
              if (current != this) return;
              BluetoothDevice d = r.getDevice();
              String name = r.getScanRecord() == null ? null : r.getScanRecord().getDeviceName();
              if (name == null) {
                try {
                  name = d.getName();
                } catch (SecurityException denied) {
                  stopScan();
                  state("Нет доступа к устройствам Bluetooth", false, false);
                  return;
                }
              }
              if (name == null || !name.trim().matches("(?i)MXW01([ _-].*)?")) return;
              String address = d.getAddress();
              if (!seen.add(address)) return;
              Button b =
                  button(
                      name + "  ·  " + address.substring(address.length() - 5) + "  /  Подключить",
                      false,
                      v -> {
                        if (session.hasLink()) return;
                        stopScan();
                        choices.removeAllViews();
                        session.connect(MainActivity.this, d);
                      });
              choices.addView(b, new LinearLayout.LayoutParams(-1, -2));
              status.setText("Выберите свой принтер");
            }
          };
      scanner.startScan(current);
      h.postDelayed(scanEnd, 12000);
      state("Поиск MXW01…", false, false);
    } catch (RuntimeException failure) {
      stopScan();
      state("Bluetooth недоступен. Проверьте разрешения", false, false);
    }
  }

  private void stopScan() {
    h.removeCallbacks(scanEnd);
    ScanCallback cb = current;
    current = null;
    if (cb != null)
      try {
        scanner.stopScan(cb);
      } catch (SecurityException | IllegalStateException ignored) {
        // The Bluetooth permission or adapter can disappear during a scan.
      }
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
    super.onRequestPermissionsResult(code, perms, results);
    if (code != 42 || results.length == 0) return;
    for (int r : results)
      if (r != PackageManager.PERMISSION_GRANTED) {
        state("Дайте разрешение на поиск BLE", false, false);
        return;
      }
    find();
  }

  public void event(String line) {
    if (line.startsWith("MTU ")
        || line.startsWith("AE30 ")
        || line.startsWith("TX ")
        || line.matches("RX 2221(A1|A9|AA|A8|AE)[0-9A-F]{0,40}"))
      android.util.Log.i("MiniPrint", line);
    String out = line + "\n" + log.getText();
    log.setText(out.substring(0, Math.min(1600, out.length())));
  }

  public void state(String label, boolean up, boolean occupied) {
    status.setText(label);
    connected = up;
    busy = occupied;
    update();
    status.setKeepScreenOn(occupied);
    if (!label.startsWith("Передача")) android.util.Log.i("MiniPrint", label);
  }

  @Override
  protected void onStart() {
    super.onStart();
    if (!picking && current == null && choices.getChildCount() == 0) session.connectLast(this);
  }

  @Override
  protected void onStop() {
    super.onStop();
    if (current != null) {
      stopScan();
      state("Поиск остановлен", false, false);
    }
    if (!picking && !session.printing() && !isChangingConfigurations())
      session.disconnect("Связь закрыта при выходе");
  }

  @Override
  protected void onDestroy() {
    session.attach(null);
    if (!isChangingConfigurations()) session.disconnect("Соединение закрыто");
    revision++;
    h.removeCallbacksAndMessages(null);
    worker.shutdownNow();
    super.onDestroy();
  }
}
