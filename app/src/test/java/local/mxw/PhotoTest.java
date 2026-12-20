package local.mxw;

import static org.junit.Assert.*;

import android.graphics.*;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class)
@Config(manifest = Config.NONE, sdk = 35)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class PhotoTest {
  private static boolean dot(byte[] bits, int x, int y) {
    return (bits[(Photo.TOP + y) * Wire.ROW + x / 8] & (1 << (x % 8))) != 0;
  }

  private static byte[] raster(Pictures image, Frame frame) {
    byte[] bits = image.render(frame, 0);
    assertArrayEquals(bits, Wire.pack(Photo.preview(bits)));
    return bits;
  }

  @Test
  public void cropRotateAndMove() {
    Bitmap source = Bitmap.createBitmap(768, 768, Bitmap.Config.ARGB_8888);
    Pictures image = new Pictures(source);
    Canvas canvas = new Canvas(source);
    canvas.drawColor(Color.BLACK);
    Paint ink = new Paint();
    ink.setColor(Color.WHITE);
    canvas.drawRect(192, 192, 576, 576, ink);
    Frame crop = image.initial().cut(192, 192, 576, 576);
    for (int i = 0; i < 4; i++) {
      for (float scale : new float[] {.25f, .5f, 1f, 2f, 4f}) {
        Frame placed = crop.gesture(192, 192, 150, 240, scale);
        assertFalse("crop leaked pixels at scale " + scale, Photo.hasInk(raster(image, placed)));
      }
      crop = crop.clockwise();
    }
    ink.setColor(Color.BLACK);
    canvas.drawRect(192, 192, 384, 384, ink);
    int[] x = {96, 288, 288, 96}, y = {96, 96, 288, 288};
    for (int i = 0; i < 4; i++) {
      byte[] bits = raster(image, crop);
      for (int j = 0; j < 4; j++) assertEquals(i == j, dot(bits, x[j], y[j]));
      crop = crop.clockwise();
    }
    byte[] shifted = raster(image, crop.gesture(192, 192, 288, 288, .5f));
    for (int row = 0; row < 384; row++) {
      for (int col = 0; col < 384; col++) {
        assertEquals(col >= 192 && col < 288 && row >= 192 && row < 288, dot(shifted, col, row));
      }
    }
  }
}
