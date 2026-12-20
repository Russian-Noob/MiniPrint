package local.mxw;

import static local.mxw.Wire.*;
import static local.mxw.Wire.Job.Phase;

import java.util.*;

public class WireTest {
  static int checks;

  static void expect(boolean ok) {
    checks++;
    if (!ok) throw new AssertionError(checks);
  }

  static byte[] fromHex(String s) {
    byte[] bytes = new byte[s.length() / 2];
    for (int i = 0; i < bytes.length; i++)
      bytes[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16);
    return bytes;
  }

  // Recorded notifications from one MXW01, MTU 512.
  static void recordedJob() {
    Job j = new Job(new byte[148 * ROW], false, 80);
    byte[] state = fromHex("2221A1030A000000006418000000D00000");
    expect(blocked(state) == null);
    j.receive(state);
    expect(hex(j.next(512)).equals("2221A200010050B7FF"));
    expect(hex(j.next(512)).equals("2221A9000400940030000000"));
    expect(j.next(512) == null);
    j.receive(fromHex("2221A90001000000"));
    for (int i = 0; i < 14; i++) expect(j.next(512).length == 480);
    expect(j.next(512).length == 384);
    expect(hex(j.next(512)).equals("2221AD000100000000"));
    expect(j.phase == Phase.COMPLETE);
    j.receive(fromHex("2221AA000300007D7D00"));
    expect(j.phase == Phase.DONE);
  }

  static byte[] ready = command(0xa1, 0, 0, 0, 81, 31, 0, 0, 0);

  static int dots(byte[] bits) {
    int n = 0;
    for (byte b : bits) n += Integer.bitCount(b & 255);
    return n;
  }

  static void near(float v, float target) {
    expect(Math.abs(v - target) < .005f);
  }

  // Test the same affine coefficients used by the preview and the print bitmap.
  static void corners(Frame f) {
    float[] m = f.matrix();
    for (int x : new int[] {f.left, f.right})
      for (int y : new int[] {f.top, f.bottom}) {
        int sx, sy;
        switch (f.turn) {
          case 1:
            sx = y;
            sy = f.width - x;
            break;
          case 2:
            sx = f.width - x;
            sy = f.height - y;
            break;
          case 3:
            sx = f.height - y;
            sy = x;
            break;
          default:
            sx = x;
            sy = y;
        }
        near(m[0] * sx + m[1] * sy + m[2], x == f.left ? f.x0() : f.x1());
        near(m[3] * sx + m[4] * sy + m[5], y == f.top ? f.y0() : f.y1());
      }
  }

  static void framing() {
    Frame full = Frame.full(1600, 1200, 0);
    expect(full.imageWidth == 384 && full.rows == 288);
    Frame sq = full.ratio(1, 1);
    expect(sq.left == 200 && sq.right == 1400 && sq.rows == 384);
    Frame vertical = full.ratio(3, 4);
    expect(vertical.left == 350 && vertical.right == 1250 && vertical.rows == 512);
    Frame box =
        full.drag(Frame.TOP | Frame.LEFT, 120, 240, 40, 40)
            .drag(Frame.BOTTOM | Frame.RIGHT, -240, -60, 40, 40);
    expect(box.left == 120 && box.top == 240 && box.right == 1360 && box.bottom == 1140);
    Frame moved = box.drag(0, -5000, 9000, 40, 40);
    expect(moved.left == 0 && moved.bottom == 1200 && moved.top == 300 && moved.right == 1240);
    Frame tiny = moved.drag(Frame.BOTTOM | Frame.RIGHT, -5000, -9000, 40, 40);
    expect(tiny.right - tiny.left == 40 && tiny.bottom - tiny.top == 40);
    Frame r = box;
    for (int n = 0; n < 4; n++) {
      corners(r);
      corners(r.zoom(2.5f));
      corners(r.zoom(.25f));
      r = r.clockwise();
    }
    expect(
        r.left == box.left
            && r.top == box.top
            && r.bottom == box.bottom
            && r.right == box.right
            && r.turn == 0);
    Frame pinch = full.gesture(120, 80, 155, 100, 2);
    near((155 - pinch.x0()) / (pinch.x1() - pinch.x0()), 120f / 384);
    near((100 - pinch.y0()) / (pinch.y1() - pinch.y0()), 80f / 288);
    Frame pan = pinch.gesture(0, 0, 14, -10, pinch.scale);
    near(pan.cx, pinch.cx + 14);
    near(pan.cy, pinch.cy - 10);
    near(pan.zoom(.01f).scale, .25f);
    near(pan.zoom(9).scale, 4f);
    near(pan.centered().cx, 192);
    near(pan.centered().cy, 144);
    Frame fit = box.zoom(.75f).centered();
    expect(fit.left == box.left && fit.top == box.top && fit.scale == 1);
    Frame edge = full.gesture(0, 0, 9999, -9999, .25f);
    expect(edge.x0() < 384 && edge.y1() > 0);
    Frame tall = Frame.full(350, 1800, 0);
    expect(tall.rows == 960 && tall.imageWidth < 384);
    corners(tall);
    Random seed = new Random(31);
    for (int i = 0; i < 80; i++) {
      Frame f = Frame.full(100 + seed.nextInt(1820), 100 + seed.nextInt(1820), 0);
      f = f.drag(Frame.TOP | Frame.LEFT, seed.nextInt(f.width), seed.nextInt(f.height), 64, 64);
      for (int j = 0; j < i % 4; j++) f = f.clockwise();
      f =
          f.gesture(
              120, 130, seed.nextFloat() * 384, seed.nextFloat() * f.rows, seed.nextFloat() * 5);
      expect(f.rows >= 1 && f.rows <= 960 && f.imageWidth >= 1 && f.imageWidth <= 384);
      corners(f);
    }
  }

  static void pictures() {
    expect(Wire.NORMAL == 100 && Wire.HIGH == 100 && Wire.LOW == 50);
    expect(Arrays.equals(Photo.fit(4032, 3024), new int[] {384, 288}));
    expect(Arrays.equals(Photo.fit(3024, 4032), new int[] {384, 512}));
    expect(Arrays.equals(Photo.fit(1, 4000), new int[] {1, 960}));
    expect(Arrays.equals(Photo.fit(4000, 1), new int[] {384, 1}));
    expect(Arrays.equals(Photo.fit(640, 3200), new int[] {192, 960}));
    int[] pixels = new int[WIDTH * 288];
    expect(!Photo.hasInk(Photo.mono(pixels, WIDTH, 60)));
    Arrays.fill(pixels, 0xffffffff);
    expect(!Photo.hasInk(Photo.mono(pixels, WIDTH, 60)));
    Arrays.fill(pixels, 0xff000000);
    byte[] black = Photo.mono(pixels, WIDTH, -60);
    expect(dots(black) == pixels.length);
    expect(black.length == (288 + 64) * ROW);
    expect(dots(Arrays.copyOfRange(black, 0, Photo.TOP * ROW)) == 0);
    expect(dots(Arrays.copyOfRange(black, black.length - Photo.BOTTOM * ROW, black.length)) == 0);
    byte[] centered = Photo.mono(new int[] {0xff000000, 0xffffffff}, 2, 0);
    expect(dots(centered) == 1 && u(centered[Photo.TOP * ROW + 23]) == 128);
    for (int i = 0; i < pixels.length; i++) {
      int gray = i % 384 * 255 / 383;
      pixels[i] = 0xff000000 | gray * 0x010101;
    }
    byte[] normal = Photo.mono(pixels, WIDTH, 0);
    expect(dots(Photo.mono(pixels, WIDTH, -60)) < dots(normal));
    expect(dots(Photo.mono(pixels, WIDTH, 60)) > dots(normal));
    expect(Math.abs(dots(normal) - pixels.length / 2) < 1000);
    expect(Arrays.equals(pack(Photo.preview(normal)), normal));
    expect(Photo.mono(new int[384 * 960], 384, 0).length == ROW * MAX_ROWS);
    Job j = new Job(normal, false);
    j.receive(ready);
    expect(hex(j.next(512)).equals("2221A2000100643BFF"));
    expect(hex(j.next(512)).equals("2221A9000400600130000000"));
    j.receive(fromHex("2221A90001000000"));
    byte[] actual = new byte[normal.length];
    int index = 0;
    while (j.phase == Phase.PIXELS) {
      byte[] part = j.next(512);
      System.arraycopy(part, 0, actual, index, part.length);
      index += part.length;
    }
    expect(index == normal.length && Arrays.equals(actual, pack(Photo.preview(normal))));
    expect(Arrays.equals(j.next(512), flush(false)));
    j.receive(fromHex("2221AA000300007D7D00"));
    expect(j.phase == Phase.DONE);
    for (int d = 50; d <= 100; d++) {
      Job sample = new Job(normal, false, d);
      sample.receive(ready);
      expect(Arrays.equals(sample.next(247), command(162, d)));
    }
    for (int d : new int[] {49, 101}) {
      try {
        new Job(normal, false, d);
        throw new AssertionError();
      } catch (IllegalArgumentException ok) {
        expect(true);
      }
    }
    Job hot = new Job(normal, false);
    hot.receive(command(161, 0, 0, 0, 60, 55, 0, 0, 0));
    expect(hot.phase == Phase.ERROR && hot.next(512) == null);
  }

  public static void main(String[] args) {
    recordedJob();
    pictures();
    framing();
    expect(hex(command(0xa1, 0)).equals("2221A10001000000FF"));
    expect(hex(command(0xac, 0)).equals("2221AC0001000000FF"));
    expect(hex(start(300, false)).equals("2221A90004002C0130000000"));
    expect(hex(flush(false)).equals("2221AD000100000000"));
    expect(hex(flush(true)).equals("2221AD0001000000FF"));
    expect(hex(command(0xa8, 32)).equals("2221A800010020E0FF"));
    expect(hex(command(0xa8, 48)).equals("2221A80001003090FF"));
    expect(u(crc("123456789".getBytes(), 0, 9)) == 244);
    expect(opcode(new byte[] {34, 33, 1}) < 0);
    expect(opcode(new byte[] {34, 33, (byte) 169, 1, 1, 0, 0, 0}) == 169);
    byte[] bad = ready.clone();
    bad[9]++;
    expect(opcode(bad) < 0);
    expect(blocked(ready) == null);
    for (int i : new int[] {1, 4, 8, 9, 21})
      expect(blocked(command(161, 0, 0, 0, 60, 30, 0, 1, i)) != null);
    expect(blocked(command(161, 1, 0, 0, 60, 30, 0, 0, 0)) != null);
    expect(blocked(command(161, 0, 0, 0, 60, 55, 0, 0, 0)) != null);
    int[] pixels = new int[768];
    for (int i : new int[] {0, 2, 7, 8, 383, 385}) pixels[i] = 0xff000000;
    byte[] bits = pack(pixels);
    expect(
        bits.length == 96
            && u(bits[0]) == 133
            && bits[1] == 1
            && u(bits[47]) == 128
            && bits[48] == 2);
    Job err = new Job(bits, false);
    err.receive(ready);
    err.next(503);
    err.next(503);
    err.receive(command(169, 1));
    expect(err.phase == Phase.ERROR && err.next(503) == null);
    for (boolean profile : new boolean[] {false, true})
      for (int mtu : new int[] {23, 51, 185, 247, 503, 517}) {
        byte[] data = new byte[48 * 121];
        new Random(5).nextBytes(data);
        Job j = new Job(data, profile);
        expect(j.next(mtu) == null);
        j.receive(ready);
        expect(u(j.next(mtu)[2]) == 162);
        expect(Arrays.equals(j.next(mtu), start(121, profile)));
        expect(j.next(mtu) == null);
        j.receive(command(169, 0));
        j.receive(command(168, 32));
        expect(j.next(mtu) == null);
        j.receive(command(168, 48));
        int pos = 0;
        while (j.phase == Phase.PIXELS) {
          byte[] p = j.next(mtu);
          expect(p.length > 0 && p.length <= Math.min(mtu - 3, 480));
          expect(Arrays.equals(p, Arrays.copyOfRange(data, pos, pos + p.length)));
          pos += p.length;
        }
        expect(pos == data.length);
        expect(Arrays.equals(j.next(mtu), flush(profile)));
        expect(j.phase == Phase.COMPLETE && j.next(mtu) == null);
        j.receive(command(170, 0));
        expect(j.phase == Phase.DONE);
      }
    System.out.println(
        "OK: "
            + checks
            + " checks; 12 MTU/profile tests + photo + recorded job; default A2="
            + hex(command(162, NORMAL)));
  }
}
