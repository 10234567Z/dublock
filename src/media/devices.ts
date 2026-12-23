export type Purpose = 'picture' | 'rehearsal' | 'voice'

export function safeMediaError(error: unknown, purpose: Purpose) {
  const devices = purpose === 'voice' ? 'camera and microphone' : 'camera'
  if (error instanceof DOMException) {
    if (error.name === 'AbortError') return new Error('Capture was interrupted. Check your devices and retry.')
    if (error.name === 'NotAllowedError') return new Error(`Allow ${devices} access in your browser to start.`)
    if (error.name === 'NotFoundError') return new Error(`Connect your ${devices}, or choose a video file.`)
    if (error.name === 'NotReadableError') return new Error(`Close other apps using your ${devices} and retry.`)
    return new Error(`Couldn’t start capture. Check your ${devices} and retry.`)
  }
  return error
}

// Permission can resolve after cancellation. Always stop a late stream, even
// if the dialog and preview that requested it have since been unmounted.
export function getDevices(purpose: Purpose, signal: AbortSignal) {
  signal.throwIfAborted()
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('Open DubLock over HTTPS or localhost to use your camera.')
  const picture = purpose === 'picture'
  return new Promise<MediaStream>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user', width: { ideal: picture ? 1280 : 640 }, height: { ideal: picture ? 720 : 480 },
        frameRate: { ideal: 30, max: 30 },
      },
      audio: purpose === 'voice' && {
        echoCancellation: false, autoGainControl: false, noiseSuppression: false, channelCount: 1,
      },
    }).then(stream => {
      if (signal.aborted) stream.getTracks().forEach(track => track.stop())
      else resolve(stream)
    }, reject).finally(() => signal.removeEventListener('abort', abort))
  })
}

// Some browser operations can stay pending even after the tracks are stopped.
export async function waitForMedia<T>(pending: Promise<T>, signal: AbortSignal, message: string, ms = 10000) {
  const interrupted = Promise.withResolvers<never>()
  const cancel = () => interrupted.reject(signal.reason)
  const timer = setTimeout(() => interrupted.reject(new Error(message)), ms)
  signal.addEventListener('abort', cancel, { once: true })
  if (signal.aborted) cancel()
  try {
    return await Promise.race([interrupted.promise, pending])
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', cancel)
  }
}
