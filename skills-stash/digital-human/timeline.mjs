// 独立的 ES 模块。输入为等间隔的 [A,I,U,E,O] 权重，时间均用秒。
const closed = () => [0, 0, 0, 0, 0]
const ease = x => x * x * (3 - 2 * x)

export function prepareSpeech({ fps, frames }) {
  if (!Number.isFinite(fps) || fps <= 0 || !Array.isArray(frames)) {
    throw new TypeError('Expected a positive sample rate and an array of frames')
  }
  const samples = Array.from(frames, (row, i) => {
    if (!Array.isArray(row) || row.length !== 5 ||
        !Array.from(row).every(x => Number.isFinite(x) && x >= 0 && x <= 1)) {
      throw new TypeError('Invalid five-channel viseme frame: ' + i)
    }
    return row.slice()
  })
  return { fps, samples, duration: samples.length / fps }
}

export function envelope(t, start, end, ramp) {
  if (![t, start, end, ramp].every(Number.isFinite) || end <= start || ramp <= 0) {
    throw new RangeError('Expected finite times, start < end and ramp > 0')
  }
  if (t <= start || t >= end) return 0
  const span = Math.min(ramp, (end - start) / 2)
  return ease(Math.min(1, (t - start) / span, (end - t) / span))
}

export function sampleSpeech({ fps, samples, duration }, t) {
  if (!Number.isFinite(t)) throw new RangeError('Expected a finite time')
  if (t < 0 || t >= duration) return closed()
  const frame = t * fps
  const i = Math.floor(frame)
  const k = frame - i
  // 均匀三次 B 样条会压低孤立尖峰。明确的闭唇约束在采样后施加。
  const weights = [(1-k)**3, 4-6*k*k+3*k**3, 1+3*k+3*k*k-3*k**3, k**3]
  const gain = envelope(t, 0, duration, 0.06)
  const result = closed()
  for (let j = 0; j < 4; j++) {
    const row = samples[Math.max(0, Math.min(i+j-1, samples.length-1))]
    for (let c = 0; c < 5; c++) result[c] += row[c] * weights[j] / 6
  }
  return result.map(x => Math.min(1, x * gain))
}
