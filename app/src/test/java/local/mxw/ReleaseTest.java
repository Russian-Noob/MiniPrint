package local.mxw;

import static local.mxw.TypeTest.*;
import static org.junit.Assert.*;

import android.graphics.*;
import android.os.*;
import android.widget.*;
import java.time.Duration;
import java.util.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.*;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class ReleaseTest {
  private static void set(Object owner, String name, Object value) throws Exception {
    java.lang.reflect.Field field = owner.getClass().getDeclaredField(name);
    field.setAccessible(true);
    field.set(owner, value);
  }

  private static void tick() {
    Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(500));
  }

  @Test
  public void inputAndFocus() throws Exception {
    try (ActivityController<MainActivity> c =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = c.get();
      settle(a);
      LabelPanel p = get(a, "labelPanel");
      EditText[] lines = get(p, "lines");
      assertTrue(lines[0].getText().toString().matches("[0-9]{2}[.][0-9]{2}[.][0-9]{4}"));
      assertEquals(0, lines[2].length());
      for (int i = 0; i < 2; i++)
        assertSame(lines[i + 1], a.findViewById(lines[i].getNextFocusForwardId()));
      for (EditText f : lines) {
        for (int n : new int[] {159, 160, 161}) {
          f.setText("i".repeat(n));
          assertEquals(n, f.length());
          assertEquals(n > 160, p.validateLengths() != null);
          if (n > 160) assertNull(get(a, "pixels"));
        }
        f.setText("");
      }
      TypeTest.<Button>get(a, "textTab").performClick();
      EditText input = get(a, "text");
      for (int n : new int[] {359, 360, 361}) {
        input.setText("i".repeat(n));
        settle(a);
        assertEquals(n, input.length());
        assertEquals(n <= 360, get(a, "pixels") != null);
      }
      input.setText("i".repeat(360) + " END");
      settle(a);
      assertTrue(input.getText().toString().endsWith(" END"));
      assertNull(get(a, "pixels"));
      input.getText().replace(2, 8, "ok");
      settle(a);
      assertEquals(360, input.length());
      assertNotNull(get(a, "pixels"));
    }
  }

  @Test
  public void photoSurvivesRecreation() throws Exception {
    try (ActivityController<MainActivity> c =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = c.get();
      settle(a);
      TypeTest.<Button>get(a, "photoTab").performClick();
      Bitmap b = Bitmap.createBitmap(480, 480, Bitmap.Config.ARGB_8888);
      b.eraseColor(Color.GRAY);
      new Canvas(b).drawCircle(180, 120, 90, new Paint());
      Pictures pic = new Pictures(b);
      set(a, "photo", pic);
      Frame placed =
          pic.initial().cut(20, 40, 340, 360).clockwise().gesture(150, 145, 180, 111, 1.5f);
      TypeTest.<SeekBar>get(a, "tone").setProgress(Photo.LIMIT + 20);
      a.place(placed);
      settle(a);
      byte[] before = get(a, "pixels");
      assertNotNull(before);
      assertArrayEquals(before, pic.render(Frame.restore(placed.save(), pic.initial()), 20));
      c.recreate();
      MainActivity restored = c.get();
      settle(restored);
      assertArrayEquals(before, TypeTest.<byte[]>get(restored, "pixels"));
      assertArrayEquals(placed.save(), TypeTest.<Frame>get(restored, "frame").save(), 0f);
      assertEquals(Photo.LIMIT + 20, TypeTest.<SeekBar>get(restored, "tone").getProgress());
    }
  }

  static final class FakePrinter implements Transport {
    final PrintSession session;
    final List<byte[]> jobs = new ArrayList<>();
    boolean closed;
    int density;
    boolean alternate;

    FakePrinter(PrintSession s) throws Exception {
      session = s;
      set(s, "transport", this);
      s.state("Ready", true, false);
    }

    public void run(byte[] data, boolean standard, int level) {
      jobs.add(data);
      density = level;
      alternate = standard;
      session.started();
      session.state("Sending", true, true);
    }

    public void close(String reason) {
      closed = true;
      session.closed(reason, false);
    }

    public void cancel() {
      close("Cancelled");
    }
  }

  @Test
  public void queueWaitsForConfirmationAndSurvivesStop() throws Exception {
    try (ActivityController<MainActivity> c =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = c.get();
      settle(a);
      PrintSession s = get(a, "session");
      FakePrinter printer = new FakePrinter(s);
      Button more = get(a, "moreCopies");
      more.performClick();
      more.performClick();
      Button print = get(a, "print");
      assertTrue(print.isEnabled());
      print.performClick();
      assertFalse(more.isEnabled());
      assertFalse(print.isEnabled());
      assertEquals(1, printer.jobs.size());
      tick();
      assertEquals(1, printer.jobs.size());
      c.pause().stop();
      assertFalse(printer.closed);
      s.printed();
      assertEquals(1, printer.jobs.size());
      s.printed();
      tick();
      assertEquals(2, printer.jobs.size());
      assertTrue(s.printing());
      c.restart().start().resume().visible();
      c.recreate();
      MainActivity restored = c.get();
      assertSame(s, get(restored, "session"));
      assertEquals(3, (int) TypeTest.<Integer>get(restored, "copies"));
      s.printed();
      tick();
      assertEquals(3, printer.jobs.size());
      s.printed();
      tick();
      assertEquals(3, printer.jobs.size());
      assertFalse(s.printing());
      assertTrue(
          TypeTest.<TextView>get(restored, "status").getText().toString().contains("3 из 3"));
      for (byte[] copy : printer.jobs) assertArrayEquals(printer.jobs.get(0), copy);
    }
  }

  @Test
  public void compatibilitySurvivesRecreation() throws Exception {
    try (ActivityController<MainActivity> c =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      TypeTest.<android.widget.CheckBox>get(c.get(), "alternate").setChecked(true);
      c.recreate();
      assertTrue(TypeTest.<android.widget.CheckBox>get(c.get(), "alternate").isChecked());
    }
  }

  @Test
  public void cancellationAndInterruption() throws Exception {
    PrintSession s = new PrintSession(RuntimeEnvironment.getApplication());
    FakePrinter p = new FakePrinter(s);
    byte[] raster = new byte[48];
    raster[0] = 1;
    s.print(raster, true, 77, 99);
    raster[0] = 0;
    assertEquals(1, p.jobs.get(0)[0]);
    assertEquals(77, p.density);
    assertTrue(p.alternate);
    s.printed();
    s.cancel();
    tick();
    assertEquals(1, p.jobs.size());
    assertFalse(s.printing());
    s.print(raster, false, 100, 3);
    s.printed();
    tick();
    PrintSession recovered = new PrintSession(RuntimeEnvironment.getApplication());
    assertTrue(TypeTest.<String>get(recovered, "message").contains("1 из 3"));
    assertFalse(recovered.printing());
    p.close("lost");
    tick();
    s.printed();
    tick();
    assertEquals(3, p.jobs.size());
    assertFalse(s.printing());
    assertTrue(TypeTest.<String>get(s, "message").contains("неизвестен"));
    p = new FakePrinter(s);
    s.print(raster, false, 100, 2);
    s.cancel();
    tick();
    assertTrue(p.closed);
    assertEquals(1, p.jobs.size());
    p = new FakePrinter(s);
    s.print(raster, false, 100, 1);
    s.printed();
    tick();
    assertEquals(1, p.jobs.size());
    assertFalse(s.printing());
  }

  @Test
  public void busyIsExpectedButHotStopsData() {
    Wire.Job j = new Wire.Job(new byte[5760], false);
    j.receive(Wire.command(161, 0, 0, 0, 95, 24, 0, 0, 0));
    j.next(512);
    j.next(512);
    j.receive(Wire.command(169, 0));
    j.receive(Wire.command(161, 1, 0, 0, 95, 49, 0, 0, 0));
    assertEquals(480, j.next(512).length);
    j.receive(Wire.command(161, 1, 0, 0, 95, 50, 0, 0, 0));
    assertEquals(Wire.Job.Phase.ERROR, j.phase);
    assertNull(j.next(512));
    assertEquals("Дайте принтеру остыть", j.error);
  }
}
