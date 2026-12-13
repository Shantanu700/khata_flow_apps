// Gnani's stream takes 16 kHz 16-bit mono PCM in 1,024-byte frames (512 samples), as on the web (live-mic.ts).
const FRAME = 512

/** Cuts the mic's int16 samples into 16 kHz frames, averaging down when the device delivers a faster rate. */
export function framer(onFrame: (frame: ArrayBuffer) => void) {
  let acc = 0,
    sum = 0,
    n = 0,
    at = 0,
    frame = new Int16Array(FRAME)
  return (samples: Int16Array, rate: number) => {
    const step = rate / 16000
    for (let i = 0; i < samples.length; i++) {
      sum += samples[i]
      n++
      acc++
      if (acc < step) continue
      acc -= step
      frame[at++] = Math.round(sum / n)
      sum = 0
      n = 0
      if (at === FRAME) {
        onFrame(frame.buffer)
        frame = new Int16Array(FRAME)
        at = 0
      }
    }
  }
}

// ponytail: framing self-check, run with `bun src/lib/pcm.ts`.
if (typeof process !== "undefined" && process.argv?.[1]?.endsWith("pcm.ts")) {
  const out: Int16Array[] = []
  const f16 = framer((b) => out.push(new Int16Array(b)))
  f16(
    Int16Array.from({ length: 1300 }, (_, i) => i),
    16000,
  )
  console.assert(out.length === 2 && out[0].length === 512 && out[1][0] === 512, "16 kHz passes samples through")
  out.length = 0
  const f48 = framer((b) => out.push(new Int16Array(b)))
  f48(new Int16Array(48000).fill(300), 48000)
  console.assert(out.length === 31 && out[0].every((v) => v === 300), "48 kHz averages down to 16 kHz")
  console.log("live-mic framing ok")
}
