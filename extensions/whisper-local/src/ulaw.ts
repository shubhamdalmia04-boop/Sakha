// G.711 mu-law -> linear PCM16 decode. The Gateway's transcription relay
// (src/gateway/talk-transcription-relay.ts) always forwards audio as
// g711_ulaw/8000 regardless of which provider is selected; whisper.cpp needs
// linear PCM, so every sample must be decoded before it reaches whisper-cli.
const BIAS = 0x84;
const DECODE_TABLE = buildDecodeTable();

function buildDecodeTable(): Int16Array {
  const table = new Int16Array(256);
  for (let ulaw = 0; ulaw < 256; ulaw++) {
    const inverted = ~ulaw & 0xff;
    const sign = inverted & 0x80;
    const exponent = (inverted >> 4) & 0x07;
    const mantissa = inverted & 0x0f;
    let sample = ((mantissa << 3) + BIAS) << exponent;
    sample -= BIAS;
    table[ulaw] = sign ? -sample : sample;
  }
  return table;
}

export function ulawToPcm16(ulaw: Buffer): Buffer {
  const pcm = Buffer.alloc(ulaw.length * 2);
  for (let i = 0; i < ulaw.length; i++) {
    pcm.writeInt16LE(DECODE_TABLE[ulaw[i]], i * 2);
  }
  return pcm;
}
