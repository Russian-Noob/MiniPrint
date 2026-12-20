package local.mxw;

import static org.junit.Assert.*;

import android.bluetooth.*;
import android.os.Looper;
import java.time.Duration;
import java.util.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import org.robolectric.shadow.api.Shadow;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 35, shadows = GattTest.Radio.class)
public class GattTest {
  @Implements(BluetoothGatt.class)
  public static class Radio {
    List<Integer> sent = new ArrayList<>();

    @Implementation
    protected int writeCharacteristic(BluetoothGattCharacteristic c, byte[] buffer, int type) {
      sent.add(c.getUuid().equals(Link.CMD) ? Wire.opcode(buffer) : -buffer.length);
      return BluetoothStatusCodes.SUCCESS;
    }

    @Implementation
    protected void disconnect() {}

    @Implementation
    protected void close() {}
  }

  private PrintSession session;
  private Link link;
  private BluetoothGatt gatt;
  private Radio radio;
  private final BluetoothGattCharacteristic cmd = new BluetoothGattCharacteristic(Link.CMD, 4, 0),
      data = new BluetoothGattCharacteristic(Link.DATA, 4, 0),
      rx = new BluetoothGattCharacteristic(Link.RX, 16, 0);

  private void set(Object o, String field, Object value) throws Exception {
    java.lang.reflect.Field f = o.getClass().getDeclaredField(field);
    f.setAccessible(true);
    f.set(o, value);
  }

  @Before
  public void setup() throws Exception {
    gatt = Shadow.newInstanceOf(BluetoothGatt.class);
    radio = Shadow.extract(gatt);
    session = new PrintSession(RuntimeEnvironment.getApplication());
    link = new Link(session);
    set(session, "transport", link);
    set(link, "g", gatt);
    set(link, "ready", true);
    set(link, "mtu", 512);
    set(link, "cmd", cmd);
    set(link, "data", data);
    session.state("Ready", true, false);
    session.print(new byte[576], false, 100, 2);
  }

  private void waitMs(int ms) {
    Shadows.shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(ms));
  }

  private void reply(int op, int... data) {
    link.onCharacteristicChanged(gatt, rx, Wire.command(op, data));
    waitMs(0);
  }

  private void written(BluetoothGattCharacteristic channel) {
    link.onCharacteristicWrite(gatt, channel, 0);
    waitMs(70);
  }

  private void sendCopy() {
    reply(161, 0, 0, 0, 95, 24, 0, 0, 0);
    written(cmd);
    written(cmd);
    written(cmd);
    reply(169, 0);
    link.onCharacteristicChanged(gatt, rx, new byte[] {(byte) 0xaa, 1});
    written(data);
    assertEquals(Integer.valueOf(-480), radio.sent.get(radio.sent.size() - 1));
    link.onCharacteristicChanged(gatt, rx, new byte[] {(byte) 0xaa, 0});
    waitMs(5);
    written(data);
  }

  @Test
  public void twoAcknowledgedCopies() {
    sendCopy();
    List<Integer> one = Arrays.asList(161, 162, 169, -480, -96, 173);
    assertEquals(one, radio.sent);
    written(cmd);
    waitMs(1500);
    assertEquals(one, radio.sent);
    reply(170, 0);
    reply(170, 0);
    waitMs(400);
    assertEquals(7, radio.sent.size());
    sendCopy();
    reply(170, 0);
    written(cmd);
    waitMs(500);
    assertFalse(session.printing());
    assertEquals(one, radio.sent.subList(6, 12));
    assertEquals(12, radio.sent.size());
  }

  @Test
  public void noAckNoRepeat() {
    sendCopy();
    written(cmd);
    waitMs(31000);
    assertFalse(session.hasLink());
    assertFalse(session.printing());
    assertEquals(6, radio.sent.size());
  }

  @Test
  public void cancellationWhileWriting() {
    sendCopy();
    session.cancel();
    written(cmd);
    written(cmd);
    waitMs(500);
    assertEquals(Arrays.asList(161, 162, 169, -480, -96, 173, 172), radio.sent);
    assertFalse(session.printing());
    assertFalse(session.hasLink());
  }
}
