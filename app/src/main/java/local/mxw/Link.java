package local.mxw;

import static local.mxw.Wire.Job.Phase;

import android.bluetooth.*;
import android.content.Context;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import java.util.UUID;

/**
 * One instance per connection. MainActivity requests permissions before device selection. GATT
 * calls are serialized on the UI looper and run through guarded(), including callbacks via
 * accept(). Cleanup handles revoked permissions independently.
 */
@android.annotation.SuppressLint("MissingPermission")
@SuppressWarnings("deprecation")
final class Link extends BluetoothGattCallback implements Transport {
  interface Ui {
    void event(String line);

    void state(String label, boolean connected, boolean busy);

    void closed(String reason, boolean retryable);

    void started();

    void acknowledged();

    void printed();
  }

  private static UUID uuid(String key) {
    return UUID.fromString("0000" + key + "-0000-1000-8000-00805f9b34fb");
  }

  static final UUID SERVICE = uuid("ae30"),
      CMD = uuid("ae01"),
      RX = uuid("ae02"),
      DATA = uuid("ae03"),
      CCC = uuid("2902");
  private final Handler h = new Handler(Looper.getMainLooper());
  private final Ui ui;
  private BluetoothGatt g;
  private BluetoothGattCharacteristic cmd, rx, data;
  private int mtu = 23;
  private boolean ready, writing, stopped, cancel;
  private UUID pending;
  private String lastStatus = "";
  private Wire.Job job;
  private final Runnable timeout = () -> finish("Тайм-аут. Проверьте принтер перед повтором", true);
  private final Runnable pauseLimit = () -> finish("Пауза принтера превысила 15 с", true);
  private final Runnable step = this::advance;

  Link(Ui ui) {
    this.ui = ui;
  }

  private void arm(int ms) {
    h.removeCallbacks(timeout);
    h.postDelayed(timeout, ms);
  }

  private void accept(BluetoothGatt source, Runnable task) {
    h.post(
        () -> {
          if (!stopped && g == source) guarded(task);
        });
  }

  private void guarded(Runnable task) {
    try {
      task.run();
    } catch (SecurityException denied) {
      close("Нет разрешения на подключение по Bluetooth");
    } catch (RuntimeException ex) {
      close("Ошибка BLE · " + ex.getClass().getSimpleName());
    }
  }

  void open(Context c, BluetoothDevice d) {
    if (Build.VERSION.SDK_INT >= 31
        && c.checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) {
      close("Разрешите подключение к устройствам поблизости");
      return;
    }
    ui.state("Подключение…", false, false);
    arm(15000);
    guarded(
        () -> {
          g = d.connectGatt(c, false, this, BluetoothDevice.TRANSPORT_LE);
          if (g == null) finish("Не удалось открыть GATT", true);
        });
  }

  public void close(String reason) {
    finish(reason, false);
  }

  private void finish(String reason, boolean retryable) {
    if (stopped) return;
    stopped = true;
    h.removeCallbacksAndMessages(null);
    BluetoothGatt old = g;
    g = null;
    if (old != null) {
      try {
        old.disconnect();
      } catch (RuntimeException ignored) {
      }
      try {
        old.close();
      } catch (RuntimeException ignored) {
      }
    }
    ui.closed(reason, retryable && !cancel);
  }

  @Override
  public void onConnectionStateChange(BluetoothGatt source, int status, int state) {
    accept(
        source,
        () -> {
          if (status != 0 || state == BluetoothProfile.STATE_DISCONNECTED) {
            finish("Связь закрыта · " + status, true);
            return;
          }
          if (state == BluetoothProfile.STATE_CONNECTED && !g.discoverServices())
            close("Не удалось прочитать сервисы");
        });
  }

  @Override
  public void onServicesDiscovered(BluetoothGatt source, int status) {
    accept(
        source,
        () -> {
          BluetoothGattService s = g.getService(SERVICE);
          if (status != 0) {
            finish("Ошибка поиска сервисов · " + status, true);
            return;
          }
          if (s == null) {
            close("Сервис AE30 не найден");
            return;
          }
          cmd = s.getCharacteristic(CMD);
          rx = s.getCharacteristic(RX);
          data = s.getCharacteristic(DATA);
          if (cmd == null
              || data == null
              || rx == null
              || (cmd.getProperties() & 4) == 0
              || (data.getProperties() & 4) == 0
              || (rx.getProperties() & 16) == 0) {
            close("Не совпадают характеристики MXW01");
            return;
          }
          ui.event("AE30 · AE01 / AE02 / AE03");
          if (!g.requestMtu(503)) subscribe();
        });
  }

  @Override
  public void onMtuChanged(BluetoothGatt source, int value, int status) {
    accept(
        source,
        () -> {
          if (status == 0) mtu = Math.max(23, value);
          if (!subscribing && rx != null) subscribe();
        });
  }

  private boolean subscribing;

  private void subscribe() {
    subscribing = true;
    ui.event("MTU " + mtu);
    BluetoothGattDescriptor d = rx.getDescriptor(CCC);
    if (d == null || !g.setCharacteristicNotification(rx, true)) {
      close("Нет подписки AE02");
      return;
    }
    byte[] v = BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;
    boolean ok =
        Build.VERSION.SDK_INT >= 33
            ? g.writeDescriptor(d, v) == BluetoothStatusCodes.SUCCESS
            : d.setValue(v) && g.writeDescriptor(d);
    if (!ok) close("Ошибка записи CCCD");
  }

  @Override
  public void onDescriptorWrite(BluetoothGatt source, BluetoothGattDescriptor d, int status) {
    accept(
        source,
        () -> {
          if (!CCC.equals(d.getUuid()) || status != 0) {
            finish("Ошибка подписки · " + status, status == 133);
            return;
          }
          ready = true;
          run(null, false);
        });
  }

  void run(byte[] pixels, boolean standard) {
    run(pixels, standard, Wire.NORMAL);
  }

  public void run(byte[] pixels, boolean standard, int density) {
    if (!ready || stopped || job != null || writing) return;
    job = new Wire.Job(pixels, standard, density);
    lastStatus = "";
    ui.state("Запрос состояния…", true, true);
    guarded(() -> write(cmd, Wire.command(0xa1, 0)));
  }

  public void cancel() {
    if (job == null || cancel) return;
    // AA can arrive before Android reports the final write. Never cancel an acknowledged copy.
    if (job.phase == Phase.DONE) {
      if (!writing) advance();
      return;
    }
    if (job.phase == Phase.CHECK || job.data == null) {
      close(job.data == null ? "Запрос остановлен" : "Отменено до печати");
      return;
    }
    cancel = true;
    ui.state("Отмена…", true, true);
    if (!writing) advance();
  }

  private void write(BluetoothGattCharacteristic c, byte[] buf) {
    writing = true;
    pending = c.getUuid();
    if (c == cmd) ui.event("TX " + Wire.hex(buf));
    final int type = BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE;
    boolean ok;
    if (Build.VERSION.SDK_INT >= 33)
      ok = g.writeCharacteristic(c, buf, type) == BluetoothStatusCodes.SUCCESS;
    else {
      c.setWriteType(type);
      ok = c.setValue(buf) && g.writeCharacteristic(c);
    }
    if (!ok) {
      close("Android отклонил запись");
      return;
    }
    if (c == cmd && Wire.opcode(buf) == 0xa9) ui.started();
    arm(9000);
  }

  @Override
  public void onCharacteristicWrite(
      BluetoothGatt source, BluetoothGattCharacteristic c, int status) {
    accept(
        source,
        () -> {
          if (!writing || !c.getUuid().equals(pending) || status != 0) {
            finish("Ошибка записи · " + status, status == 133);
            return;
          }
          writing = false;
          if (cancelSent) {
            close("Команда отмены передана");
            return;
          }
          if (job.phase == Phase.COMPLETE) arm(30000);
          else if (job.paused) arm(15000);
          schedule(job.phase == Phase.START ? 60 : 30);
        });
  }

  private void schedule(int delay) {
    if (scheduled) return;
    scheduled = true;
    h.postDelayed(step, delay);
  }

  private boolean scheduled, cancelSent;

  private void advance() {
    scheduled = false;
    if (writing || stopped || job == null) return;
    guarded(
        () -> {
          if (cancel && !cancelSent) {
            cancelSent = true;
            write(cmd, Wire.command(0xac, 0));
            return;
          }
          if (job.phase == Phase.ERROR) {
            close(job.error);
            return;
          }
          if (job.phase == Phase.DONE) {
            h.removeCallbacks(timeout);
            boolean printed = job.data != null;
            job = null;
            if (printed) ui.printed();
            else ui.state(lastStatus, true, false);
            return;
          }
          boolean raster = job.phase == Phase.PIXELS;
          byte[] part = job.next(mtu);
          if (part == null) return;
          if (raster)
            ui.state("Передача · " + (job.offset * 100 / job.data.length) + "%", true, true);
          else if (job.phase == Phase.COMPLETE) ui.state("Ожидание завершения…", true, true);
          else if (job.phase == Phase.ACK) ui.state("Ожидание ответа A9…", true, true);
          write(raster ? data : cmd, part);
        });
  }

  @Override
  public void onCharacteristicChanged(BluetoothGatt s, BluetoothGattCharacteristic c) {
    if (Build.VERSION.SDK_INT < 33 && c.getValue() != null) dispatch(s, c, c.getValue().clone());
  }

  @Override
  public void onCharacteristicChanged(
      BluetoothGatt s, BluetoothGattCharacteristic c, byte[] value) {
    dispatch(s, c, value.clone());
  }

  private void dispatch(BluetoothGatt s, BluetoothGattCharacteristic c, byte[] value) {
    if (!RX.equals(c.getUuid())) return;
    accept(
        s,
        () -> {
          ui.event("RX " + Wire.hex(value));
          if (Wire.opcode(value) == 0xa1) {
            lastStatus = Wire.status(value);
            ui.event(lastStatus);
            if (job == null) ui.state(lastStatus, true, false);
          }
          if (job == null || cancel) return;
          boolean wasPaused = job.paused;
          Phase before = job.phase;
          job.receive(value);
          if (before == Phase.COMPLETE && job.phase == Phase.DONE) ui.acknowledged();
          if (wasPaused && (!job.paused || job.phase == Phase.DONE)) h.removeCallbacks(pauseLimit);
          if (job.phase == Phase.ERROR) {
            close(job.error);
            return;
          }
          if (!wasPaused && job.paused && job.phase != Phase.DONE) {
            ui.state("Пауза по запросу принтера", true, true);
            h.postDelayed(pauseLimit, 15000);
            if (!writing) arm(15000);
          }
          if (!writing) schedule(0);
        });
  }
}
