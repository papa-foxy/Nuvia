/**
 * Beeps and the screen wake lock for a running workout. Phones only allow sound
 * after a tap, so prepareSound() is called from the buttons that start a timer.
 */
let audio: AudioContext | null = null;

export function prepareSound() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    audio ??= new Ctx();
    if (audio.state !== 'running') void audio.resume();
  } catch {
    /* no sound on this device */
  }
}

function tone(at: number, frequency: number, seconds: number) {
  if (!audio) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  osc.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.35, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(gain).connect(audio.destination);
  osc.start(at);
  osc.stop(at + seconds);
}

/** tick: countdown. mark: a target was reached. end: the rest is over. */
export function playSignal(kind: 'tick' | 'mark' | 'end') {
  try {
    if (kind !== 'tick') navigator.vibrate?.(kind === 'end' ? [200, 100, 200] : 150);
    if (!audio || audio.state !== 'running') return;
    const t = audio.currentTime;
    if (kind === 'tick') tone(t, 660, 0.12);
    else if (kind === 'mark') tone(t, 990, 0.35);
    else [0, 0.22, 0.44].forEach((d) => tone(t + d, 880, 0.18));
  } catch {
    /* sound is a bonus, never a reason to fail */
  }
}

/** Keeps the screen on until the returned function is called. Does nothing where that isn't allowed. */
export function keepScreenOn(): () => void {
  let lock: WakeLockSentinel | null = null;
  let released = false;
  const request = async () => {
    if (released || document.visibilityState !== 'visible') return;
    try {
      lock = (await navigator.wakeLock?.request('screen')) ?? null;
      if (released) void lock?.release();
    } catch {
      /* low battery or not supported */
    }
  };
  void request();
  // The phone drops the lock whenever the app is hidden.
  document.addEventListener('visibilitychange', request);
  return () => {
    released = true;
    document.removeEventListener('visibilitychange', request);
    void lock?.release().catch(() => {});
  };
}
