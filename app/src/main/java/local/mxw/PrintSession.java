package local.mxw;

import android.bluetooth.BluetoothDevice;
import android.content.Context;
import android.content.SharedPreferences;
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
  private static final String PENDING = "unconfirmed";
  private final Handler timer = new Handler(Looper.getMainLooper());
  private final SharedPreferences journal;
  private final Runnable next = this::send;
  private Screen screen;
  private Transport transport;
  private String message = "Нет подключения";
  private boolean connected, busy, waiting, cancelled;
  private boolean result;
  private byte[] raster;
  private boolean standard;
  private int total, confirmed, density;

  PrintSession(Context context) {
    journal = context.getSharedPreferences("print_progress", Context.MODE_PRIVATE);
    String interrupted = journal.getString(PENDING, null);
    if (interrupted != null) {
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
    return transport != null;
  }

  boolean printing() {
    return raster != null;
  }

  void connect(Context context, BluetoothDevice printer) {
    if (hasLink()) return;
    Link link = new Link(this);
    transport = link;
    link.open(context.getApplicationContext(), printer);
  }

  void check() {
    if (connected && !busy) transport.run(null, false, Wire.NORMAL);
  }

  void disconnect(String reason) {
    if (hasLink()) transport.close(reason);
  }

  void print(byte[] pixels, boolean alternate, int level, int copies) {
    if (!connected || busy || printing() || pixels == null || transport == null) return;
    if (copies < 1 || copies > MAX_COPIES) throw new IllegalArgumentException("copies");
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
    journal.edit().putString(PENDING, uncertain()).apply();
    transport.run(raster, standard, density);
  }

  // Only Link's completed print job (AA after AD) can advance the queue.
  @Override
  public void printed() {
    if (!printing() || waiting) return;
    confirmed++;
    if (confirmed == total || cancelled) {
      raster = null;
      journal.edit().remove(PENDING).apply();
      result = true;
      state((cancelled ? "Остановлено. " : "Печать завершена. ") + progress(), true, false);
      cancelled = false;
      return;
    }
    waiting = true;
    journal.edit().putString(PENDING, "Серия прервана. " + progress()).apply();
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
  public void closed(String reason) {
    timer.removeCallbacks(next);
    result = printing();
    if (printing()) {
      reason += ". " + (waiting ? progress() : uncertain());
      journal.edit().putString(PENDING, reason).apply();
    }
    raster = null;
    waiting = cancelled = false;
    transport = null;
    event(reason);
    state(reason, false, false);
  }

  @Override
  public void event(String line) {
    if (screen != null) screen.event(line);
  }

  @Override
  public void state(String label, boolean up, boolean occupied) {
    if (occupied) result = false;
    connected = up;
    busy = occupied || printing();
    message =
        printing() && !waiting
            ? "Копия " + (confirmed + 1) + " из " + total + " · " + label
            : label;
    if (screen != null) screen.state(message, connected, busy);
  }
}
