package local.mxw;

import static org.junit.Assert.*;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.util.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class TypeTest {
  static int[] metrics(byte[] bitmap) {
    assertNotNull(bitmap);
    assertTrue(Arrays.equals(bitmap, Wire.pack(Photo.preview(bitmap))));
    int left = 384, right = -1, count = 0;
    for (int i = 0; i < bitmap.length * 8; i++) {
      if ((bitmap[i / 8] & (1 << (i % 8))) != 0) {
        count++;
        left = Math.min(i % 384, left);
        right = Math.max(i % 384, right);
      }
    }
    assertTrue(count > 0);
    return new int[] {left, right, count};
  }

  @Test
  public void actualAndroidRaster() {
    HashSet<Integer> faces = new HashSet<>();
    for (int family = 0; family < 4; family++) {
      int[] weightCounts = new int[3];
      for (int weight = 0; weight < 3; weight++) {
        int previous = -1;
        for (int side = 0; side < 3; side++) {
          TextPrint style = new TextPrint(family, weight, side, 30);
          byte[] bits = style.render("Привет!\nМир 42");
          int[] m = metrics(bits);
          if (side == 0) {
            weightCounts[weight] = m[2];
            if (weight == 0) faces.add(Arrays.hashCode(bits));
          }
          assertTrue(m[0] > previous);
          assertTrue(m[0] > 3 && m[1] < 380);
          if (side == 1) assertTrue(Math.abs(m[0] + m[1] - 383) < 12);
          previous = m[0];
        }
        for (int size : new int[] {14, 30, 60, 96}) {
          TextPrint sized = new TextPrint(family, weight, 1, size);
          int[] m = metrics(sized.render("Ёж"));
          assertTrue(m[2] > 10);
        }
      }
      System.out.println(
          "family " + family + " regular/bold/heavy black dots " + Arrays.toString(weightCounts));
      assertTrue(weightCounts[0] < weightCounts[1]);
      assertTrue(weightCounts[1] < weightCounts[2]);
    }
    assertEquals(4, faces.size());
    TextPrint large = new TextPrint(0, 0, 1, 96);
    assertNull(large.render("Широкая строка на ленте ".repeat(10)));
    assertTrue(large.layout("Широкая строка на ленте").getLineCount() > 1);
    assertTrue(metrics(large.render("Я"))[2] > metrics(TextPrint.defaults().render("Я"))[2]);
    assertFalse(Photo.hasInk(TextPrint.defaults().render("   ")));
    assertEquals(14, new TextPrint(0, 0, 0, 0).size);
    assertEquals(96, new TextPrint(0, 0, 0, 500).size);
    SharedPreferences p = RuntimeEnvironment.getApplication().getSharedPreferences("check", 0);
    new TextPrint(3, 2, 1, 63).save(p);
    TextPrint roundtrip = TextPrint.read(p);
    assertArrayEquals(
        new int[] {3, 2, 1, 63},
        new int[] {roundtrip.family, roundtrip.weight, roundtrip.side, roundtrip.size});
  }

  @SuppressWarnings("unchecked")
  static <T> T get(Object obj, String name) throws Exception {
    java.lang.reflect.Field field = obj.getClass().getDeclaredField(name);
    field.setAccessible(true);
    return (T) field.get(obj);
  }

  static void settle(MainActivity a) throws Exception {
    for (int i = 0; i < 180; i++) {
      Shadows.shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(70));
      if (!TypeTest.<Boolean>get(a, "rendering")) return;
      Thread.sleep(14);
    }
    fail("preview did not settle");
  }

  static void choose(Button button, int pos) {
    button.performClick();
    Shadows.shadowOf(Looper.getMainLooper()).idle();
    AlertDialog dialog = org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog();
    assertNotNull(dialog);
    ListView list = dialog.getListView();
    View item = list.getAdapter().getView(pos, null, list);
    assertTrue(list.performItemClick(item, pos, pos));
    assertFalse(dialog.isShowing());
  }

  @Test
  public void actualTextControls() throws Exception {
    try (org.robolectric.android.controller.ActivityController<MainActivity> controller =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = controller.get();
      TextPanel controls = get(a, "formatting");
      assertEquals(View.GONE, controls.getVisibility());
      TypeTest.<Button>get(a, "textTab").performClick();
      EditText input = get(a, "text");
      input.setText("Проверка\nЁж");
      settle(a);
      assertEquals(View.VISIBLE, controls.getVisibility());
      assertEquals(30, controls.style().size);
      assertArrayEquals(
          controls.style().render(input.getText().toString()), TypeTest.<byte[]>get(a, "pixels"));
      choose(get(controls, "font"), 3);
      assertEquals(3, controls.style().family);
      choose(get(controls, "weight"), 2);
      assertEquals(2, controls.style().weight);
      TypeTest.<Button[]>get(controls, "align")[2].performClick();
      TypeTest.<Button>get(controls, "plus").performClick();
      assertEquals(31, controls.style().size);
      assertEquals(2, controls.style().side);
      assertNull(get(a, "pixels"));
      settle(a);
      byte[] after = get(a, "pixels");
      assertArrayEquals(controls.style().render(input.getText().toString()), after);
      assertTrue(metrics(after)[1] > 350);
      Bitmap proof = get(a, "proof");
      int[] preview = new int[proof.getWidth() * proof.getHeight()];
      proof.getPixels(preview, 0, proof.getWidth(), 0, 0, proof.getWidth(), proof.getHeight());
      assertArrayEquals(after, Wire.pack(preview));
      TypeTest.<Button>get(a, "photoTab").performClick();
      assertEquals(View.GONE, controls.getVisibility());
      TypeTest.<Button>get(a, "textTab").performClick();
      settle(a);
      assertArrayEquals(after, TypeTest.<byte[]>get(a, "pixels"));
      TypeTest.<Button>get(controls, "reset").performClick();
      settle(a);
      assertEquals(0, controls.style().family);
      assertEquals(0, controls.style().weight);
      assertEquals(0, controls.style().side);
      assertEquals(30, controls.style().size);
      assertEquals("Проверка\nЁж", input.getText().toString());
      input.setText("Ш\n".repeat(90));
      settle(a);
      assertNull(get(a, "pixels"));
      input.setText("   ");
      settle(a);
      assertNull(get(a, "pixels"));
    }
  }

  static int[] measureLabel(byte[] data) {
    assertNotNull(data);
    assertEquals(120 * 48, data.length);
    int[] dots = Photo.preview(data);
    assertArrayEquals(data, Wire.pack(dots));
    int[] gaps = new int[4];
    int run = -1, last = -1, from = 0, lo = 384, hi = -1;
    for (int y = 0; y < 120; y++) {
      int xmin = 384, xmax = -1;
      for (int x = 0; x < 384; x++)
        if (dots[y * 384 + x] == Color.BLACK) {
          xmin = Math.min(xmin, x);
          xmax = Math.max(xmax, x);
        }
      if (xmax < 0) continue;
      if (run < 0 || y - last > 5) {
        if (run >= 0) assertTrue(Math.abs(lo + hi - 383) <= 1);
        ++run;
        assertTrue(run < 3);
        gaps[run] = y - last - 1;
        from = y;
        lo = 384;
        hi = -1;
      }
      lo = Math.min(lo, xmin);
      hi = Math.max(hi, xmax);
      last = y;
      assertTrue(lo >= 8 && hi <= 375);
    }
    assertEquals(2, run);
    assertTrue(Math.abs(lo + hi - 383) <= 1);
    gaps[3] = 119 - last;
    assertTrue(Arrays.stream(gaps).max().getAsInt() - Arrays.stream(gaps).min().getAsInt() <= 1);
    return gaps;
  }

  @Test
  public void actualLabelControls() throws Exception {
    try (org.robolectric.android.controller.ActivityController<MainActivity> controller =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = controller.get();
      settle(a);
      LabelPanel panel = get(a, "labelPanel");
      assertEquals(View.VISIBLE, panel.getVisibility());
      EditText[] fields = get(panel, "lines");
      TypeTest.<Button>get(panel, "example").performClick();
      settle(a);
      for (int i = 0; i < 3; i++)
        assertEquals(LabelPrint.EXAMPLE[i], fields[i].getText().toString());
      byte[] data = get(a, "pixels");
      assertArrayEquals(new LabelPrint(LabelPrint.EXAMPLE, 40, false).render().bits, data);
      System.out.println("Example gaps=" + Arrays.toString(measureLabel(data)));
      Bitmap proof = get(a, "proof");
      int[] p = new int[384 * 120];
      proof.getPixels(p, 0, 384, 0, 0, 384, 120);
      assertArrayEquals(data, Wire.pack(p));
      exportSample(proof, "label.png");
      Wire.Job job = new Wire.Job(data, false);
      job.receive(Wire.command(161, 0, 0, 0, 95, 24, 0, 0, 0));
      assertEquals("2221A2000100643BFF", Wire.hex(job.next(512)));
      assertEquals("2221A9000400780030000000", Wire.hex(job.next(512)));
      job.receive(Wire.command(169, 0));
      byte[] written = new byte[data.length];
      for (int n = 0; n < 12; n++) System.arraycopy(job.next(512), 0, written, n * 480, 480);
      assertArrayEquals(data, written);
      assertEquals("2221AD000100000000", Wire.hex(job.next(512)));
      fields[1].setText("Сёмга\nслабосолёная");
      TypeTest.<CheckBox>get(panel, "bold").performClick();
      TypeTest.<SeekBar>get(panel, "scale").setProgress(20);
      assertNull(get(a, "pixels"));
      settle(a);
      assertEquals("Сёмга слабосолёная", fields[1].getText().toString());
      System.out.println("Long name gaps=" + Arrays.toString(measureLabel(get(a, "pixels"))));
      TypeTest.<Button>get(panel, "today").performClick();
      assertTrue(fields[0].getText().toString().matches("[0-9]{2}\\.[0-9]{2}\\.[0-9]{4}"));
      TypeTest.<Button>get(a, "textTab").performClick();
      TypeTest.<Button>get(a, "labelTab").performClick();
      settle(a);
      assertEquals("Сёмга слабосолёная", fields[1].getText().toString());
      fields[1].setText("Ш".repeat(90));
      settle(a);
      assertNull(get(a, "pixels"));
      fields[1].setText("");
      settle(a);
      assertEquals(5760, TypeTest.<byte[]>get(a, "pixels").length);
      fields[0].setText("");
      fields[2].setText("");
      settle(a);
      assertNull(get(a, "pixels"));
    }
  }

  @Test
  public void labelVariations() {
    for (int n = 16; n <= LabelPrint.MAX; n++)
      for (boolean b : new boolean[] {true, false}) {
        LabelPrint test = new LabelPrint(LabelPrint.EXAMPLE, n, b);
        int[] gaps = measureLabel(test.render().bits);
        if (!b && n >= 24 && n <= LabelPrint.MAX)
          System.out.println(n + "px " + Arrays.toString(gaps));
      }
  }

  private static LabelPrint.Result title(String text, String third, int size) {
    return new LabelPrint(new String[] {"18.08.2026", text, third}, size, false).render();
  }

  @Test
  public void wrapInsteadOfShrinking() throws Exception {
    String name = "Лосось атлантический слабосолёный";
    LabelPrint.Result split = title(name, "", 28);
    System.out.println("Wrapped at " + split.titleSize + " px, tail=" + split.continuation);
    assertEquals(28, split.titleSize);
    assertEquals("слабосолёный", split.continuation);
    assertArrayEquals(title("Лосось атлантический", "слабосолёный", 28).bits, split.bits);
    measureLabel(split.bits);
    assertArrayEquals(split.bits, title(name, "    ", 28).bits);
    LabelPrint.Result one = title("Лосось", "", 28);
    assertEquals(28, one.titleSize);
    assertEquals("", one.continuation);
    LabelPrint.Result occupied = title(name, "20", 28);
    assertTrue(occupied.titleSize < 28 && occupied.titleSize >= 13);
    assertEquals("", occupied.continuation);
    measureLabel(occupied.bits);
    System.out.println("Manual third row: " + occupied.titleSize + "px");
    LabelPrint.Result longTwo =
        title("Лосось атлантический слабосолёный нарезка в вакуумной упаковке", "", 36);
    assertNotNull(longTwo.bits);
    assertTrue(longTwo.titleSize < 36 && longTwo.titleSize >= 13);
    assertFalse(longTwo.continuation.isEmpty());
    System.out.println("Both rows needed smaller type: " + longTwo.titleSize + "px");
    measureLabel(longTwo.bits);
    LabelPrint.Result token = title("Ж".repeat(18), "", 28);
    assertEquals(28, token.titleSize);
    assertFalse(token.continuation.isEmpty());
    assertNull(title("Ш".repeat(150), "", 28).bits);
    try (org.robolectric.android.controller.ActivityController<MainActivity> controller =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = controller.get();
      settle(a);
      LabelPanel panel = get(a, "labelPanel");
      EditText[] fields = get(panel, "lines");
      TypeTest.<Button>get(panel, "example").performClick();
      TypeTest.<SeekBar>get(panel, "scale").setProgress(28 - LabelPrint.MIN);
      settle(a);
      fields[1].setText(name);
      settle(a);
      assertEquals("20", fields[2].getText().toString());
      assertArrayEquals(occupied.bits, TypeTest.<byte[]>get(a, "pixels"));
      fields[2].setText("");
      settle(a);
      assertArrayEquals(split.bits, TypeTest.<byte[]>get(a, "pixels"));
      assertEquals("", fields[2].getText().toString());
      assertTrue(fields[2].getHint().toString().contains(split.continuation));
      Bitmap proof = get(a, "proof");
      exportSample(proof, "wrap.png");
      fields[2].setText("20");
      settle(a);
      assertArrayEquals(occupied.bits, TypeTest.<byte[]>get(a, "pixels"));
      assertEquals(name, fields[1].getText().toString());
      fields[2].setText("");
      fields[1].setText("Лосось");
      settle(a);
      assertArrayEquals(one.bits, TypeTest.<byte[]>get(a, "pixels"));
      assertFalse(fields[2].getHint().toString().contains(split.continuation));
    }
  }

  private static void exportSample(Bitmap bitmap, String name) throws java.io.IOException {
    String dir = System.getProperty("miniprint.samples");
    if (dir == null) return;
    try (java.io.OutputStream out = new java.io.FileOutputStream(new java.io.File(dir, name))) {
      assertTrue(bitmap.compress(Bitmap.CompressFormat.PNG, 100, out));
    }
  }
}
