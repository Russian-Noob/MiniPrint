package local.mxw;

interface Transport {
  void run(byte[] pixels, boolean standard, int density);

  void cancel();

  void close(String reason);
}
