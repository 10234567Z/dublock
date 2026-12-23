// Keep the audio clock independent of video decoding and UI work on the main thread.
// Until armed, send only a peak level to the meter. No microphone monitoring.
class DubLockMic extends AudioWorkletProcessor {
  constructor() {
    super()
    this.recording = false
    this.peak = 0
    this.nextMeter = 0
    this.port.onmessage = ({ data }) => {
      this.recording = data === 'start'
      if (!this.recording) this.port.postMessage({ done: true })
    }
  }

  process(inputs) {
    const mono = inputs[0]?.[0]
    if (mono) {
      for (const s of mono) this.peak = Math.max(Math.abs(s), this.peak)
      if (currentFrame >= this.nextMeter) {
        this.port.postMessage({ peak: this.peak })
        this.peak = 0
        this.nextMeter = currentFrame + sampleRate / 20
      }
      if (this.recording) {
        const samples = mono.slice()
        this.port.postMessage({ frame: currentFrame, samples }, [samples.buffer])
      }
    }
    return true
  }
}
registerProcessor('dublock-mic', DubLockMic)
