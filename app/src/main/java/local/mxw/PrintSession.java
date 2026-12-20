package local.mxw;

import android.Manifest;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

/**
 * Main-thread owner of the connection and one immutable batch. No Activity is kept across
 * rotations.
 */
final class PrintSession implements Link.Ui {
  interface Screen {
    void event(String line);

    void state(String label, boolean connected, boolean busy);
  }

  static final int MAX_COPIES = 99;
  private static final String LAST_PRINTER = "last_ready_mxw01";
  private String candidate;
  private boolean manualDisconnect;
  private static final String PENDING = "unconfirmed";
  private final Handler timer = new Handler(Looper.getMainLooper());
  private final SharedPreferences journal;
  private final Runnable next = this::send;

  interface Opener {
    void open(Link link);
  }

  private Opener opener;
  private int retries;
  private boolean pendingRetry;
  private String interruption;
  private final Runnable retry = this::open;
  private final Runnable stable = () -> retries = 0;
  private Screen screen;
  private Transport transport;
  private String message = "Нет подключения";
  private boolean connected, busy, waiting, cancelled;
  private boolean result, started, acknowledged;
  private static final String AUTO = "auto_start", RETRY = "auto_retry";

  boolean autoStart() {
    return journal.getBoolean(AUTO, true);
  }

  boolean autoRetry() {
    return journal.getBoolean(RETRY, true);
  }

  String savedPrinter() {
    return journal.getString(LAST_PRINTER, null);
  }

  void setAutoStart(boolean on) {
    journal.edit().putBoolean(AUTO, on).apply();
  }

  void setAutoRetry(boolean on) {
    journal.edit().putBoolean(RETRY, on).apply();
    if (!on && pendingRetry) disconnectManually();
  }

  void forgetPrinter() {
    if (busy) return;
    disconnectManually();
    journal.edit().remove(LAST_PRINTER).apply();
    state("Принтер удалён из памяти", false, false);
  }

  private byte[] raster;
  private boolean standard;
  private int total, confirmed, density;

  PrintSession(Context context) {
    journal = context.getSharedPreferences("print_progress", Context.MODE_PRIVATE);
    String interrupted = journal.getString(PENDING, null);
    if (interrupted != null) {
      interruption = interrupted;
      message = interrupted;
      result = true;
    }
  }

  void attach(Screen view) {
    screen = view;
    if (view != null) view.state(message, connected, busy);
  }

  boolean showResult() {
    return result;
  }

  boolean hasLink() {
    return transport != null || pendingRetry;
  }

  boolean printing() {
    return raster != null;
  }

  void connectLast(Context context) {
    if (!autoStart() || hasLink() || manualDisconnect) return;
    String address = journal.getString(LAST_PRINTER, null);
    if (address == null || !BluetoothAdapter.checkBluetoothAddress(address)) return;
    if (Build.VERSION.SDK_INT >= 31
        && context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)
            != PackageManager.PERMISSION_GRANTED) return;
    try {
      BluetoothManager manager = context.getSystemService(BluetoothManager.class);
      BluetoothAdapter adapter = manager == null ? null : manager.getAdapter();
      if (adapter == null || !adapter.isEnabled()) {
        state("Включите Bluetooth", false, false);
        return;
      }
      connect(context, adapter.getRemoteDevice(address));
    } catch (SecurityException | IllegalArgumentException unavailable) {
      state("Не удалось подключиться. Выберите принтер вручную", false, false);
    }
  }

  void disconnectManually() {
    manualDisconnect = true;
    disconnect("Нет подключения");
  }

  void connect(Context context, BluetoothDevice printer) {
    if (hasLink()) return;
    manualDisconnect = false;
    candidate = printer.getAddress();
    Context application = context.getApplicationContext();
    connect(link -> link.open(application, printer));
  }

  void connect(Opener target) {
    if (hasLink()) return;
    opener = target;
    retries = 0;
    open();
  }

  private void open() {
    pendingRetry = false;
    if (opener == null) return;
    Link link = new Link(this);
    transport = link;
    opener.open(link);
  }

  void check() {
    if (connected && !busy) transport.run(null, false, Wire.NORMAL);
  }

  void disconnect(String reason) {
    if (transport != null) transport.close(reason);
    else if (pendingRetry) closed(reason, false);
  }

  void print(byte[] pixels, boolean alternate, int level, int copies) {
    if (!connected || busy || printing() || pixels == null || transport == null) return;
    if (copies < 1 || copies > MAX_COPIES) throw new IllegalArgumentException("copies");
    interruption = null;
    raster = pixels.clone();
    standard = alternate;
    density = level;
    confirmed = 0;
    total = copies;
    cancelled = false;
    send();
  }

  private String progress() {
    return "Подтверждено " + confirmed + " из " + total;
  }

  private String uncertain() {
    return progress() + ". Результат последней копии неизвестен. Проверьте бумагу перед повтором.";
  }

  private void send() {
    if (!printing() || cancelled || transport == null) return;
    waiting = false;
    started = acknowledged = false;
    if (confirmed == 0) journal.edit().remove(PENDING).apply();
    transport.run(raster, standard, density);
  }

  @Override
  public void started() {
    if (!printing() || waiting || started) return;
    started = true;
    journal.edit().putString(PENDING, uncertain()).apply();
  }

  // AA is authoritative even if Android has not finished the AD write callback.
  @Override
  public void acknowledged() {
    if (!printing() || waiting || acknowledged) return;
    acknowledged = true;
    confirmed++;
    if (confirmed == total) journal.edit().remove(PENDING).apply();
    else journal.edit().putString(PENDING, "Серия прервана. " + progress()).apply();
  }

  // Only Link's completed print job (AA after AD) can advance the queue.
  @Override
  public void printed() {
    if (!printing() || waiting) return;
    acknowledged();
    if (confirmed == total || cancelled) {
      raster = null;
      journal.edit().remove(PENDING).apply();
      result = true;
      state((cancelled ? "Остановлено. " : "Печать завершена. ") + progress(), true, false);
      cancelled = false;
      return;
    }
    waiting = true;
    state(progress(), true, true);
    timer.postDelayed(next, 350);
  }

  void cancel() {
    if (!busy || transport == null || cancelled) return;
    if (printing()) cancelled = true;
    if (waiting) {
      timer.removeCallbacks(next);
      waiting = cancelled = false;
      raster = null;
      journal.edit().remove(PENDING).apply();
      result = true;
      state("Остановлено. " + progress(), true, false);
    } else transport.cancel();
  }

  @Override
  public void closed(String reason, boolean retryable) {
    timer.removeCallbacks(retry);
    timer.removeCallbacks(stable);
    pendingRetry = false;
    timer.removeCallbacks(next);
    result = printing() || interruption != null;
    if (printing()) {
      boolean unknown = started && !acknowledged && !waiting;
      String outcome = unknown ? uncertain() : progress();
      reason += ". " + outcome;
      if (unknown || (confirmed > 0 && confirmed < total)) {
        interruption = outcome;
        journal.edit().putString(PENDING, outcome).apply();
      } else journal.edit().remove(PENDING).apply();
    }
    raster = null;
    waiting = false;
    transport = null;
    // Only reopen the link. Never replay a possibly printed raster.
    if (retryable && autoRetry() && !cancelled && opener != null && retries < 3) {
      int seconds = 1 << retries++;
      pendingRetry = true;
      reason += " · Повтор " + retries + "/3 через " + seconds + " с";
      timer.postDelayed(retry, seconds * 1000L);
    } else {
      if (retryable && autoRetry() && retries >= 3 && opener != null)
        reason += " · Попытки исчерпаны";
      candidate = null;
      opener = null;
    }
    cancelled = false;
    event(reason);
    state(reason, false, false);
  }

  @Override
  public void event(String line) {
    if (screen != null) screen.event(line);
  }

  @Override
  public void state(String label, boolean up, boolean occupied) {
    // Link reports idle and connected only after a successful status handshake.
    if (up && !occupied && candidate != null) {
      journal.edit().putString(LAST_PRINTER, candidate).apply();
      candidate = null;
    }
    if (occupied) result = false;
    if (up && !occupied && retries > 0) {
      timer.removeCallbacks(stable);
      timer.postDelayed(stable, 10000);
    }
    if (interruption != null && !occupied) {
      result = true;
      if (!label.contains(interruption)) label += ". " + interruption;
    }
    connected = up;
    busy = occupied || printing();
    message =
        printing() && !waiting
            ? "Копия " + (confirmed + 1) + " из " + total + " · " + label
            : label;
    if (screen != null) screen.state(message, connected, busy);
  }
}
