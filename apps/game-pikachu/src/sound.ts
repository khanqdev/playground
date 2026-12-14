export type Cue = "select" | "match" | "wrong" | "clear" | "over";

// Mỗi cue là chuỗi (tần số Hz, thời lượng giây) phát nối tiếp.
const CUES: Record<Cue, [number, number][]> = {
  select: [[660, 0.05]],
  match: [
    [660, 0.06],
    [880, 0.09],
  ],
  wrong: [[180, 0.14]],
  clear: [
    [523, 0.09],
    [659, 0.09],
    [784, 0.09],
    [1047, 0.18],
  ],
  over: [
    [392, 0.15],
    [294, 0.15],
    [196, 0.3],
  ],
};

/** Bíp ngắn bằng WebAudio, không tải file. Chỉ phát sau khi `unlock()` (tương tác đầu tiên của người chơi). */
export function createSound() {
  let ctx: AudioContext | null = null;
  let unlocked = false;
  return {
    unlock() {
      unlocked = true;
    },
    play(cue: Cue) {
      if (!unlocked) return;
      try {
        ctx ??= new AudioContext();
        if (ctx.state === "suspended") void ctx.resume();
        let t = ctx.currentTime;
        for (const [freq, dur] of CUES[cue]) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = "square";
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.04, t);
          gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
          osc.connect(gain).connect(ctx.destination);
          osc.start(t);
          osc.stop(t + dur);
          t += dur;
        }
      } catch {
        // Không có WebAudio thì chơi không tiếng.
      }
    },
    close() {
      void ctx?.close().catch(() => {});
      ctx = null;
    },
  };
}
