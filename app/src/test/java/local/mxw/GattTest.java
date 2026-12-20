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

  @Implements(BluetoothDevice.class)
  public static class RestartingDevice extends org.robolectric.shadows.ShadowBluetoothDevice {
    int attempts;
    static boolean available;

    @Implementation
    protected BluetoothGatt connectGatt(
        android.content.Context context,
        boolean auto,
        BluetoothGattCallback callback,
        int transport) {
      attempts++;
      return available ? Shadow.newInstanceOf(BluetoothGatt.class) : null;
    }
  }

  @Test
  @Config(shadows = {RestartingDevice.class, Radio.class})
  public void bluetoothRestartDoesNotEndRetriesOnNullGatt() {
    android.app.Application app = RuntimeEnvironment.getApplication();
    Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.BLUETOOTH_CONNECT);
    RestartingDevice.available = false;
    BluetoothDevice device = Shadow.newInstanceOf(BluetoothDevice.class);
    RestartingDevice restart = Shadow.extract(device);
    PrintSession fresh = new PrintSession(app);
    fresh.connect(app, device);
    assertTrue(fresh.hasLink());
    waitMs(3000);
    assertEquals(3, restart.attempts);
    waitMs(4000);
    assertEquals(4, restart.attempts);
    assertFalse(fresh.hasLink());
  }

  @Test
  @Config(shadows = {RestartingDevice.class, Radio.class})
  public void startupOnlyUsesLastConfirmedPrinter() throws Exception {
    android.app.Application app = RuntimeEnvironment.getApplication();
    Shadows.shadowOf(app).grantPermissions(android.Manifest.permission.BLUETOOTH_CONNECT);
    BluetoothAdapter adapter = app.getSystemService(BluetoothManager.class).getAdapter();
    Shadows.shadowOf(adapter).setEnabled(true);
    BluetoothDevice first = adapter.getRemoteDevice("00:11:22:33:44:55");
    BluetoothDevice other = adapter.getRemoteDevice("00:11:22:33:44:66");
    RestartingDevice.available = true;
    PrintSession initial = new PrintSession(app);
    initial.connectLast(app);
    assertFalse(initial.hasLink());
    initial.connect(app, first);
    Link firstLink = checkStatus(initial);
    PrintSession empty = new PrintSession(app);
    empty.connectLast(app);
    assertFalse(empty.hasLink());
    confirmStatus(firstLink);
    initial.disconnectManually();
    initial.connectLast(app);
    assertFalse(initial.hasLink());
    initial.connect(app, other);
    initial.disconnect("Unavailable");

    try (org.robolectric.android.controller.ActivityController<MainActivity> controller =
        Robolectric.buildActivity(MainActivity.class).setup()) {
      PrintSession resumed = TypeTest.get(controller.get(), "session");
      assertTrue(resumed.hasLink());
      assertEquals(first.getAddress(), TypeTest.<String>get(resumed, "candidate"));
      assertFalse(resumed.printing());
      assertNull(TypeTest.get(controller.get(), "current"));
      Link restoredLink = checkStatus(resumed);
      confirmStatus(restoredLink);
      assertTrue(TypeTest.<Boolean>get(resumed, "connected"));
      assertFalse(resumed.printing());
      controller.pause().stop().restart().start().resume();
      assertTrue(resumed.hasLink());
      resumed.disconnectManually();
      controller.pause().stop().restart().start().resume();
      assertFalse(resumed.hasLink());
    }
    Shadows.shadowOf(adapter).setEnabled(false);
    PrintSession disabled = new PrintSession(app);
    disabled.connectLast(app);
    assertFalse(disabled.hasLink());
    Shadows.shadowOf(adapter).setEnabled(true);
    Shadows.shadowOf(app).denyPermissions(android.Manifest.permission.BLUETOOTH_CONNECT);
    disabled.connectLast(app);
    assertFalse(disabled.hasLink());
  }

  private Link checkStatus(PrintSession current) throws Exception {
    Link active = TypeTest.get(current, "transport");
    set(active, "cmd", cmd);
    set(active, "ready", true);
    active.run(null, false);
    return active;
  }

  private void confirmStatus(Link active) throws Exception {
    BluetoothGatt channel = TypeTest.get(active, "g");
    active.onCharacteristicWrite(channel, cmd, 0);
    active.onCharacteristicChanged(channel, rx, Wire.command(161, 0, 0, 0, 95, 24, 0, 0, 0));
    waitMs(100);
    Radio startup = Shadow.extract(channel);
    assertEquals(Collections.singletonList(161), startup.sent);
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
  public void transient133ReopensOnceAndIgnoresOldCallbacks() throws Exception {
    sendCopy();
    List<Link> opened = new ArrayList<>();
    set(session, "opener", (PrintSession.Opener) opened::add);
    link.onConnectionStateChange(gatt, 133, BluetoothProfile.STATE_DISCONNECTED);
    waitMs(999);
    assertTrue(opened.isEmpty());
    assertFalse(session.printing());
    assertTrue(session.hasLink());
    waitMs(1);
    assertEquals(1, opened.size());
    assertNotSame(link, opened.get(0));
    session.state("Ready", true, false);
    assertTrue(TypeTest.<String>get(session, "message").contains("неизвестен"));
    reply(170, 0);
    link.onConnectionStateChange(gatt, 133, BluetoothProfile.STATE_DISCONNECTED);
    waitMs(11000);
    assertEquals(1, opened.size());
    assertEquals(6, radio.sent.size());
    assertFalse(session.printing());
    assertEquals(0, (int) TypeTest.<Integer>get(session, "retries"));
  }

  @Test
  public void retryBudgetAndBackoff() {
    PrintSession fresh = new PrintSession(RuntimeEnvironment.getApplication());
    List<Link> opened = new ArrayList<>();
    fresh.connect(
        attempt -> {
          opened.add(attempt);
          fresh.closed("133", true);
        });
    for (int i = 0; i < 3; i++) {
      waitMs((1000 << i) - 1);
      assertEquals(i + 1, opened.size());
      waitMs(1);
      assertEquals(i + 2, opened.size());
    }
    waitMs(30000);
    assertEquals(4, opened.size());
    assertFalse(fresh.hasLink());
  }

  @Test
  public void manualStopCancelsReconnect() {
    PrintSession fresh = new PrintSession(RuntimeEnvironment.getApplication());
    List<Link> opened = new ArrayList<>();
    fresh.connect(opened::add);
    fresh.closed("133", true);
    fresh.disconnect("Stop");
    waitMs(8000);
    assertEquals(1, opened.size());
    assertFalse(fresh.hasLink());
    fresh.connect(opened::add);
    opened.get(1).close("No permission");
    waitMs(8000);
    assertEquals(2, opened.size());
    assertFalse(fresh.hasLink());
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
  public void earlyCancelIsNotAnUnknownPrint() throws Exception {
    session.cancel();
    assertEquals(Collections.singletonList(161), radio.sent);
    assertTrue(TypeTest.<String>get(session, "message").contains("Отменено до печати"));
    assertFalse(new PrintSession(RuntimeEnvironment.getApplication()).showResult());
  }

  @Test
  public void ackSurvivesDisconnectBeforeWriteCallback() throws Exception {
    sendCopy();
    reply(170, 0);
    reply(170, 0);
    link.onConnectionStateChange(gatt, 133, BluetoothProfile.STATE_DISCONNECTED);
    waitMs(1000);
    String message = TypeTest.get(session, "message");
    assertTrue(message, message.contains("1 из 2"));
    assertFalse(message.contains("неизвестен"));
    assertEquals(6, radio.sent.size());
  }

  @Test
  public void pauseIsBoundedEvenWithRepeatedNotifications() {
    reply(161, 0, 0, 0, 95, 24, 0, 0, 0);
    written(cmd);
    written(cmd);
    written(cmd);
    reply(169, 0);
    link.onCharacteristicChanged(gatt, rx, new byte[] {(byte) 0xaa, 1});
    written(data);
    waitMs(9900);
    link.onCharacteristicChanged(gatt, rx, new byte[] {(byte) 0xaa, 1});
    waitMs(4000);
    assertTrue(session.printing());
    waitMs(1100);
    assertFalse(session.printing());
    assertEquals(Arrays.asList(161, 162, 169, -480), radio.sent);
  }

  @Test
  public void preferencesAndForget() throws Exception {
    PrintSession fresh = new PrintSession(RuntimeEnvironment.getApplication());
    fresh.setAutoStart(false);
    fresh.setAutoRetry(false);
    set(fresh, "candidate", "00:11:22:33:44:55");
    fresh.state("Ready", true, false);
    PrintSession saved = new PrintSession(RuntimeEnvironment.getApplication());
    assertFalse(saved.autoStart());
    assertFalse(saved.autoRetry());
    assertNotNull(saved.savedPrinter());
    saved.connect(l -> saved.closed("133", true));
    assertFalse(saved.hasLink());
    saved.forgetPrinter();
    assertNull(fresh.savedPrinter());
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
