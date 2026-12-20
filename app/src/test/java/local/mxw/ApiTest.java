package local.mxw;

import static org.junit.Assert.*;

import android.net.Uri;
import android.os.Build;
import android.widget.Button;
import java.io.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.Config;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = {24, 30, 31, 33, 35, 37})
public class ApiTest {
  @Test
  public void editorsAndPermissions() throws Exception {
    try (org.robolectric.android.controller.ActivityController<MainActivity> controller =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      MainActivity a = controller.get();
      assertEquals(1, (int) TypeTest.<Integer>get(a, "copies"));
      TypeTest.<Button>get(a, "connect").performClick();
      String[] requested = Shadows.shadowOf(a).getLastRequestedPermission().requestedPermissions;
      assertArrayEquals(
          Build.VERSION.SDK_INT >= 31
              ? new String[] {
                "android.permission.BLUETOOTH_SCAN", "android.permission.BLUETOOTH_CONNECT"
              }
              : new String[] {"android.permission.ACCESS_FINE_LOCATION"},
          requested);
      TypeTest.<Button>get(a, "photoTab").performClick();
      assertTrue(TypeTest.<Button>get(a, "choose").isEnabled());
      // Reject file URIs before either decoder reads the filesystem.
      try {
        new Pictures(a.getContentResolver(), Uri.parse("file:///sample.png"));
        fail();
      } catch (IOException expected) {
        assertEquals("Invalid URI", expected.getMessage());
      }
    }
  }
}
