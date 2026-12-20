package local.mxw;

import static local.mxw.TypeTest.*;
import static org.junit.Assert.*;

import android.graphics.*;
import android.view.*;
import android.widget.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;

@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = 35, qualifiers = "w390dp-h844dp-mdpi")
public class LayoutTest {
  private void draw(MainActivity a, String name, int width, int height) throws Exception {
    settle(a);
    View page = ((ViewGroup) a.findViewById(android.R.id.content)).getChildAt(0);
    page.measure(
        View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
        View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY));
    page.layout(0, 0, width, height);
    Bitmap image = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
    page.draw(new Canvas(image));
    try (java.io.FileOutputStream out = new java.io.FileOutputStream("build/" + name + ".png")) {
      assertTrue(image.compress(Bitmap.CompressFormat.PNG, 100, out));
    }
    Button print = get(a, "print");
    assertTrue(print.getHeight() >= 48 && print.getWidth() >= 48);
    int[] pos = new int[2];
    print.getLocationInWindow(pos);
    assertTrue(pos[1] + print.getHeight() <= height);
    assertTrue(pos[0] + print.getWidth() <= width);
    assertTrue(TypeTest.<Button>get(a, "settings").getHeight() >= 48);
  }

  @Test
  public void editors() throws Exception {
    try (var c = Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = c.get();
      LabelPanel p = get(a, "labelPanel");
      TypeTest.<Button>get(p, "example").performClick();
      PrintSession session = get(a, "session");
      new ReleaseTest.FakePrinter(session);
      session.state("Готов · заряд 94 · t 21", true, false);
      draw(a, "label-screen", 390, 844);
      for (EditText f : TypeTest.<EditText[]>get(p, "lines")) assertTrue(f.getHeight() >= 48);
      TypeTest.<Button>get(a, "textTab").performClick();
      draw(a, "text-screen", 390, 844);
      TypeTest.<Button>get(a, "photoTab").performClick();
      draw(a, "photo-screen", 390, 844);
      TypeTest.<Button>get(a, "settings").performClick();
      Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
      assertTrue(org.robolectric.shadows.ShadowAlertDialog.getLatestAlertDialog().isShowing());
    }
  }

  @Test
  @Config(sdk = 35, qualifiers = "w320dp-h640dp-mdpi")
  public void compact() throws Exception {
    try (var c = Robolectric.buildActivity(MainActivity.class).setup()) {
      draw(c.get(), "compact-screen", 320, 640);
    }
  }
}
