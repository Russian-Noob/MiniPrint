package local.mxw;

import static local.mxw.LabelTemplates.*;
import static local.mxw.TypeTest.*;
import static org.junit.Assert.*;

import android.app.AlertDialog;
import android.view.*;
import android.widget.*;
import java.util.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import org.robolectric.shadows.ShadowAlertDialog;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35)
public class LabelToolsTest {
  @Test
  public void calendarBoundaries() {
    assertEquals("29.02.2028", date(parse("28.02.2028"), 1));
    assertEquals("01.03.2027", date(parse("28.02.2027"), 1));
    assertEquals("31.12.2026", date(parse("01.01.2027"), -1));
    assertNull(parse("31.02.2026"));
    assertNull(parse("20"));
  }

  @Test
  public void savedTemplates() {
    LabelTemplates library = new LabelTemplates(RuntimeEnvironment.getApplication());
    LabelPrint sample = new LabelPrint(LabelPrint.EXAMPLE, 35, true);
    library.save("Тест", sample, 1);
    library.save("Дата", sample, FIXED);
    LabelTemplates fresh = new LabelTemplates(RuntimeEnvironment.getApplication());
    assertEquals(2, fresh.names().length);
    Calendar day = parse("31.12.2026");
    LabelPrint current = fresh.load("Тест", day).label;
    assertEquals("01.01.2027", current.lines[0]);
    assertEquals(35, current.size);
    assertTrue(current.bold);
    assertArrayEquals(LabelPrint.EXAMPLE, fresh.load("Дата", day).label.lines);
    fresh.save("Тест", sample, 0);
    assertEquals("31.12.2026", fresh.load("Тест", day).label.lines[0]);
    fresh.remove("Тест");
    assertFalse(library.exists("Тест"));
  }

  private static AlertDialog dialog() {
    Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
    return ShadowAlertDialog.getLatestAlertDialog();
  }

  private static void ok() {
    dialog().getButton(AlertDialog.BUTTON_POSITIVE).performClick();
    Shadows.shadowOf(android.os.Looper.getMainLooper()).idle();
  }

  private static View find(View view, String text) {
    if (text.isEmpty() && view instanceof EditText) return view;
    if (!text.isEmpty()
        && view instanceof TextView
        && ((TextView) view).getText().toString().equals(text)) return view;
    if (view instanceof ViewGroup) {
      ViewGroup g = (ViewGroup) view;
      for (int i = 0; i < g.getChildCount(); i++) {
        View hit = find(g.getChildAt(i), text);
        if (hit != null) return hit;
      }
    }
    return null;
  }

  @Test
  public void expiryAndCancel() throws Exception {
    try (var c = Robolectric.buildActivity(MainActivity.class).setup()) {
      LabelPanel panel = get(c.get(), "labelPanel");
      panel.setDate("28.02.2028");
      TypeTest.<Button>get(panel, "dates").performClick();
      View form = dialog().getWindow().getDecorView();
      ((EditText) find(form, "")).setText("2");
      find(form, "Рассчитать дату окончания").performClick();
      ok();
      assertEquals("28.02.2028", panel.snapshot().lines[0]);
      assertNotNull(find(form, "01.03.2028"));
    }
  }

  @Test
  public void dateAndTemplateDialogs() throws Exception {
    try (var c = Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = c.get();
      LabelPanel panel = get(a, "labelPanel");
      EditText[] lines = get(panel, "lines");
      lines[0].setText("31.12.2026");
      TypeTest.<Button>get(panel, "dates").performClick();
      find(dialog().getWindow().getDecorView(), "+1 день").performClick();
      ok();
      assertEquals("01.01.2027", panel.snapshot().lines[0]);
      TypeTest.<Button>get(panel, "today").performClick();
      lines[1].setText("Сыр");
      lines[2].setText("20");
      TypeTest.<CheckBox>get(panel, "bold").setChecked(true);
      TypeTest.<Button>get(panel, "templates").performClick();
      ok();
      ok();
      LabelTemplates library = new LabelTemplates(a);
      assertTrue(library.exists("Сыр"));
      assertEquals(0, library.load("Сыр", Calendar.getInstance()).offset);
      a.setCopies(9);
      lines[1].setText("Другое");
      TypeTest.<CheckBox>get(panel, "bold").setChecked(false);
      TypeTest.<Button>get(panel, "templates").performClick();
      Shadows.shadowOf(dialog()).clickOnItem(0);
      Shadows.shadowOf(dialog()).clickOnItem(0);
      assertEquals("Сыр", panel.snapshot().lines[1]);
      assertTrue(panel.snapshot().bold);
      assertEquals(1, (int) TypeTest.<Integer>get(a, "copies"));
      assertFalse(TypeTest.<PrintSession>get(a, "session").printing());
    }
  }
}
