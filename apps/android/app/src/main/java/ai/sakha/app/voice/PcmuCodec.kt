package ai.sakha.app.voice

// G.711 mu-law (PCMU) encoding shared by every realtime audio-streaming feature (Talk's
// MicCaptureManager, meeting-intel's MeetingRecordingManager) - all of them send 8kHz PCM16 mic
// capture to a gateway-relayed realtime STT provider that expects mulaw frames.
private const val PCMU_BIAS = 0x84
private const val PCMU_CLIP = 32635

/** Converts raw little-endian PCM16 mono samples into G.711 mu-law bytes. */
internal fun pcm16ToPcmu(pcm16: ByteArray): ByteArray {
  val output = ByteArray(pcm16.size / 2)
  var inputIndex = 0
  var outputIndex = 0
  while (inputIndex + 1 < pcm16.size) {
    val sample =
      (
        (pcm16[inputIndex].toInt() and 0xff) or
          (pcm16[inputIndex + 1].toInt() shl 8)
      ).toShort().toInt()
    output[outputIndex] = linear16ToPcmu(sample)
    inputIndex += 2
    outputIndex += 1
  }
  return output
}

private fun linear16ToPcmu(sample: Int): Byte {
  var sign = 0
  var magnitude = sample
  if (magnitude < 0) {
    sign = 0x80
    magnitude = -magnitude
  }
  if (magnitude > PCMU_CLIP) {
    magnitude = PCMU_CLIP
  }
  magnitude += PCMU_BIAS

  var exponent = 7
  var mask = 0x4000
  while ((magnitude and mask) == 0 && exponent > 0) {
    exponent -= 1
    mask = mask shr 1
  }
  val mantissa = (magnitude shr (exponent + 3)) and 0x0f
  return (sign or (exponent shl 4) or mantissa).inv().toByte()
}
