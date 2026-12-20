package local.mxw;

import android.content.ContentResolver;
import android.graphics.*;
import android.net.Uri;
import android.os.Build;
import androidx.exifinterface.media.ExifInterface;
import java.io.*;

/** Decode only the selected content URI. Keep a sampled original for rotation. */
final class Pictures {
  final Bitmap original;

  Pictures(Bitmap original) {
    this.original = original;
  }

  Pictures(ContentResolver resolver, Uri uri) throws IOException {
    this(decode(resolver, uri));
  }

  private static Bitmap decode(ContentResolver resolver, Uri uri) throws IOException {
    if (!"content".equals(uri.getScheme())) throw new IOException("Invalid URI");
    Bitmap decoded =
        Build.VERSION.SDK_INT >= 28 ? Modern.read(resolver, uri) : legacy(resolver, uri);
    if (decoded == null) throw new IOException("Cannot decode");
    return decoded;
  }

  @androidx.annotation.RequiresApi(28)
  static final class Modern {
    static Bitmap read(ContentResolver r, Uri uri) throws IOException {
      return ImageDecoder.decodeBitmap(
          ImageDecoder.createSource(r, uri),
          (decoder, info, source) -> {
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            decoder.setTargetColorSpace(ColorSpace.get(ColorSpace.Named.SRGB));
            int w = info.getSize().getWidth(), h = info.getSize().getHeight();
            double rate = Math.min(1.0, 1920.0 / Math.max(w, h));
            if (rate < 1)
              decoder.setTargetSize(
                  Math.max(1, (int) Math.round(w * rate)), Math.max(1, (int) Math.round(h * rate)));
          });
    }
  }

  private static Bitmap legacy(ContentResolver r, Uri uri) throws IOException {
    BitmapFactory.Options opts = new BitmapFactory.Options();
    opts.inJustDecodeBounds = true;
    try (InputStream s = r.openInputStream(uri)) {
      BitmapFactory.decodeStream(s, null, opts);
    }
    if (opts.outWidth <= 0 || opts.outHeight <= 0) throw new IOException("Image size");
    opts.inSampleSize = 1;
    while (Math.max(opts.outWidth, opts.outHeight) / opts.inSampleSize > 1920)
      opts.inSampleSize *= 2;
    opts.inJustDecodeBounds = false;
    int orientation = 1;
    try (InputStream s = r.openInputStream(uri)) {
      if (s != null)
        orientation = new ExifInterface(s).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1);
    } catch (IOException ignored) {
    }
    Bitmap b;
    try (InputStream s = r.openInputStream(uri)) {
      b = BitmapFactory.decodeStream(s, null, opts);
    }
    if (b == null || orientation == 1) return b;
    Matrix m = new Matrix();
    switch (orientation) {
      case 2:
        m.setScale(-1, 1);
        break;
      case 3:
        m.setRotate(180);
        break;
      case 4:
        m.setScale(1, -1);
        break;
      case 5:
        m.setRotate(90);
        m.postScale(-1, 1);
        break;
      case 6:
        m.setRotate(90);
        break;
      case 7:
        m.setRotate(-90);
        m.postScale(-1, 1);
        break;
      case 8:
        m.setRotate(-90);
        break;
      default:
        return b;
    }
    return Bitmap.createBitmap(b, 0, 0, b.getWidth(), b.getHeight(), m, true);
  }

  Frame initial() {
    return Frame.full(original.getWidth(), original.getHeight(), 0);
  }

  void draw(Canvas canvas, Frame f, Paint p) {
    int saved = canvas.save();
    canvas.clipRect(f.x0(), f.y0(), f.x1(), f.y1());
    Matrix m = new Matrix();
    m.setValues(f.matrix());
    canvas.drawBitmap(original, m, p);
    canvas.restoreToCount(saved);
  }

  byte[] render(Frame f, int tone) {
    Bitmap sheet = Bitmap.createBitmap(Wire.WIDTH, f.rows, Bitmap.Config.ARGB_8888);
    Canvas cv = new Canvas(sheet);
    cv.drawColor(Color.WHITE);
    draw(cv, f, new Paint(Paint.FILTER_BITMAP_FLAG));
    int[] argb = new int[Wire.WIDTH * f.rows];
    sheet.getPixels(argb, 0, Wire.WIDTH, 0, 0, Wire.WIDTH, f.rows);
    sheet.recycle();
    return Photo.mono(argb, Wire.WIDTH, tone);
  }
}
