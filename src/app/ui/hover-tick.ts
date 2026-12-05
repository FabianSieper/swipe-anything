/**
 * The hover tick, synthesised to match the reference site (unseen.co).
 *
 * Measured from the reference's audio sprite (48 kHz, mono): the hover sound
 * is a ~10 ms burst of white noise — peak sample 0.077, held near full level
 * for ~5 ms (first 5 ms window RMS = 57 % of peak, i.e. a rectangular burst,
 * not a slow swell), then a sharp tail, flat spectrum with a slightly cut low
 * end. No tonal body, no filter sweep: a tiny dry "tick".
 *
 * Softened against the raw measurement on user feedback (the pure reference
 * tick read as harsh in the ears): lower peak, rounded attack, and a 5 kHz
 * low-pass that takes the sizzle off the noise while keeping the tick's
 * character and length.
 *
 * Everything here is plain Web Audio (no audio files), so the app ships no
 * copyrighted asset. The graph is exported separately from SoundService so
 * the tuning probes can render it offline and compare against the
 * measurement.
 */

/** Peak gain of the tick — below the reference's 0.077 (harshness). */
export const TICK_PEAK = 0.05;
/** Attack time — rounded (~2.5 ms) so the tick has no click edge. */
export const TICK_ATTACK = 0.0025;
/** Full-level hold — the burst stays rectangular-ish for ~4 ms. */
export const TICK_HOLD = 0.004;
/** Tail decay constant — soft ~2.5 ms fall-off to silence. */
export const TICK_DECAY = 0.0025;
/** Low-pass that removes the noise's sizzle (harsh high end). */
export const TICK_TONE_HZ = 5000;
/** Total lifetime of the burst (noise buffer window). */
export const TICK_LENGTH = 0.02;

/** Shared 20 ms of white noise, generated once per context. */
export function tickNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * TICK_LENGTH);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

/**
 * Builds one tick at time `when`: a 1 ms-attack, τ-decay burst of white
 * noise through a gentle high-pass (kills the DC rumble the measurement
 * shows as a slightly quieter low band). Connects to `out`, stops itself.
 */
export function buildHoverTick(
  ctx: BaseAudioContext,
  buffer: AudioBuffer,
  out: AudioNode,
  when: number
): void {
  const src = ctx.createBufferSource();
  src.buffer = buffer;

  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 150;

  const lowpass = ctx.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = TICK_TONE_HZ;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0, when);
  env.gain.linearRampToValueAtTime(TICK_PEAK, when + TICK_ATTACK);
  env.gain.setValueAtTime(TICK_PEAK, when + TICK_HOLD);
  env.gain.setTargetAtTime(0, when + TICK_HOLD, TICK_DECAY);

  src.connect(highpass);
  highpass.connect(lowpass);
  lowpass.connect(env);
  env.connect(out);
  src.start(when);
  src.stop(when + TICK_LENGTH);
}