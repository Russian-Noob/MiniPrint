package local.mxw;

import java.util.Arrays;
import java.util.Locale;

/** Original implementation for a 384-dot MXW01, monochrome only. */
public final class Wire {
  public static final int WIDTH = 384, ROW = 48, MAX_ROWS = 1024;
  static final int LOW = 50, NORMAL = 100, HIGH = 100;

  private Wire() {}

  static int u(byte x) {
    return x & 255;
  }

  static byte crc(byte[] v, int pos, int n) {
    int c = 0;
    for (int i = pos; i < pos + n; i++) {
      c ^= u(v[i]);
      for (int bit = 0; bit < 8; bit++) c = ((c << 1) ^ ((c & 128) == 0 ? 0 : 7)) & 255;
    }
    return (byte) c;
  }

  static byte[] command(int op, int... data) {
    int n = data.length;
    byte[] b = new byte[n + 8];
    b[0] = 0x22;
    b[1] = 0x21;
    b[2] = (byte) op;
    b[4] = (byte) n;
    b[5] = (byte) (n >>> 8);
    for (int i = 0; i < n; i++) b[6 + i] = (byte) data[i];
    b[n + 6] = crc(b, 6, n);
    b[n + 7] = (byte) 255;
    return b;
  }

  static byte[] start(int rows, boolean standard) {
    if (rows < 1 || rows > MAX_ROWS) throw new IllegalArgumentException("height");
    byte[] b = command(0xa9, rows, rows >>> 8, ROW, 0);
    if (!standard) b[10] = b[11] = 0; // Trailer observed on MXW01.
    return b;
  }

  static byte[] flush(boolean standard) {
    byte[] b = command(0xad, 0);
    if (!standard) b[8] = 0;
    return b;
  }

  static String hex(byte[] b) {
    StringBuilder out = new StringBuilder();
    for (byte v : b) out.append(String.format(Locale.ROOT, "%02X", u(v)));
    return out.toString();
  }

  public static byte[] pack(int[] argb) {
    if (argb.length == 0 || argb.length % WIDTH != 0 || argb.length > WIDTH * MAX_ROWS)
      throw new IllegalArgumentException("raster size");
    byte[] out = new byte[argb.length / 8];
    for (int i = 0; i < argb.length; i++) {
      int p = argb[i], a = p >>> 24;
      int y = (299 * ((p >> 16) & 255) + 587 * ((p >> 8) & 255) + 114 * (p & 255) + 500) / 1000;
      if (255 * (255 - a) + a * y < 128 * 255) out[i / 8] |= (byte) (1 << (i % 8));
    }
    return out;
  }

  // Require one complete notification per callback. V5X trailers can differ.
  static int opcode(byte[] b) {
    if (b == null || b.length < 6 || b[0] != 34 || b[1] != 33) return -1;
    int n = u(b[4]) + 256 * u(b[5]), extra = b.length - 6 - n;
    if (extra < 0 || extra > 2) return -1;
    if (extra == 2 && !(b[b.length - 2] == 0 && b[b.length - 1] == 0)) {
      if (u(b[b.length - 1]) != 255 || b[b.length - 2] != crc(b, 6, n)) return -1;
    }
    if (extra == 1 && u(b[b.length - 1]) != 255 && b[b.length - 1] != 0) return -1;
    return u(b[2]);
  }

  static int flow(byte[] b) {
    switch (hex(b)) {
      case "AA01":
      case "2221A800010020E0FF":
      case "2221AE0101001070FF":
      case "2221AE0001000000":
        return -1;
      case "AA00":
      case "2221A80001003090FF":
      case "2221AE0101000000FF":
      case "2221AE0001001000":
        return 1;
      default:
        return 0;
    }
  }

  private static final int HOT = 50;

  static String blocked(byte[] b) {
    if (opcode(b) != 0xa1 || u(b[4]) < 7) return "Неполный ответ A1";
    if (b[12] != 0) {
      int code = u(b[4]) >= 8 ? u(b[13]) : -1;
      switch (code) {
        case 1:
        case 9:
          return "Проверьте бумагу";
        case 4:
          return "Перегрев головки";
        case 8:
          return "Зарядите принтер";
        default:
          return "Ошибка принтера (" + code + ")";
      }
    }
    if (b[6] != 0) return "Принтер занят";
    if (u(b[10]) >= HOT) return "Дайте принтеру остыть";
    return null;
  }

  static String status(byte[] b) {
    String problem = blocked(b);
    return (problem == null ? "Готов" : problem)
        + (b.length > 10 ? " · заряд " + u(b[9]) + " · t " + u(b[10]) : "");
  }

  /** Caller serializes writes, supplies a timeout and waits at least 30 ms between chunks. */
  static final class Job {
    enum Phase {
      CHECK,
      DENSITY,
      START,
      ACK,
      PIXELS,
      FLUSH,
      COMPLETE,
      DONE,
      ERROR
    }

    Phase phase = Phase.CHECK;
    final boolean standard;
    final int density;
    final byte[] data;
    int offset;
    boolean paused;
    String error;

    Job(byte[] data, boolean standard) {
      this(data, standard, NORMAL);
    }

    Job(byte[] data, boolean standard, int density) {
      if (density < LOW || density > HIGH) throw new IllegalArgumentException("density");
      this.density = density;
      if (data != null
          && (data.length % ROW != 0 || data.length < ROW || data.length > MAX_ROWS * ROW))
        throw new IllegalArgumentException("width/height");
      this.data = data;
      this.standard = standard;
    }

    void fail(String why) {
      phase = Phase.ERROR;
      error = why;
    }

    void receive(byte[] b) {
      if (phase == Phase.DONE || phase == Phase.ERROR) return;
      int flow = flow(b);
      if (flow != 0) {
        paused = flow < 0;
        return;
      }
      int op = opcode(b);
      if (op < 0) {
        fail("Неизвестный формат ответа");
        return;
      }
      if (op == 0xa1) {
        if (phase == Phase.CHECK) {
          String why = blocked(b);
          if (why != null) fail(why);
          else phase = data == null ? Phase.DONE : Phase.DENSITY;
        } else if (u(b[4]) >= 7) {
          // Busy is expected during a job. Keep the same thermal cutoff as the preflight.
          if (b[12] != 0) fail(blocked(b));
          else if (u(b[10]) >= HOT) fail("Дайте принтеру остыть");
        }
      } else if (op == 0xa9 && phase == Phase.ACK) {
        if (u(b[4]) < 1 || b[6] != 0) fail("Принтер отклонил задание A9");
        else phase = Phase.PIXELS;
      } else if (op == 0xaa && phase == Phase.COMPLETE) phase = Phase.DONE;
      else if (op == 0xb3) fail("Устройство запросило авторизацию производителя");
    }

    // The first write is always command(0xa1,0) on AE01.
    byte[] next(int mtu) {
      switch (phase) {
        case DENSITY:
          phase = Phase.START;
          return command(0xa2, density);
        case START:
          phase = Phase.ACK;
          return start(data.length / ROW, standard);
        case PIXELS:
          if (paused) return null;
          int room = Math.min(mtu - 3, 480);
          if (room < 20) throw new IllegalArgumentException("MTU");
          if (room >= ROW) room -= room % ROW;
          int end = Math.min(data.length, offset + room);
          byte[] part = Arrays.copyOfRange(data, offset, end);
          offset = end;
          if (offset == data.length) phase = Phase.FLUSH;
          return part;
        case FLUSH:
          if (paused) return null;
          phase = Phase.COMPLETE;
          return flush(standard);
        default:
          return null;
      }
    }
  }
}
