// Touches WebCodecs once so the engine loads its media framework here, off the
// main thread. See utils/decoderWarmup.ts.
const reply = () => postMessage(null);
if (typeof VideoDecoder === 'undefined') {
  reply();
} else {
  VideoDecoder.isConfigSupported({ codec: 'avc1.640028', codedWidth: 1920, codedHeight: 1080 })
    .catch(() => undefined)
    .finally(reply);
}
