// Native playback, media downloads and a complete transcript work without JS.
const video = document.querySelector<HTMLVideoElement>('#film')!
const start = document.querySelector<HTMLButtonElement>('.start')!
const failure = document.querySelector<HTMLElement>('#failure')!
const copy = document.querySelector<HTMLButtonElement>('#copy')!
const copyField = document.querySelector<HTMLInputElement>('#copy-field')!
const position = document.querySelector<HTMLElement>('#position')!
const chapters = Array.from(document.querySelectorAll<HTMLAnchorElement>('.rail a'), link =>
  ({ link, start: Number(link.dataset.at) }))
const captions = video.querySelector<HTMLTrackElement>('track[kind=captions]')!
let current = -1
let pending: number | undefined
let reset: number | undefined
let attempt = 0

function update() {
  const at = pending ?? video.currentTime
  const minutes = String(Math.floor(at / 60)).padStart(2, '0')
  const seconds = String(Math.floor(at % 60)).padStart(2, '0')
  position.textContent = `${minutes}:${seconds}`
  const index = Math.max(0, chapters.findLastIndex(c => c.start <= at + .005))
  if (index === current) return
  chapters[current]?.link.removeAttribute('aria-current')
  current = index
  chapters[current].link.setAttribute('aria-current', 'step')
  resetCopy()
}

function showVideo() {
  video.controls = true
  start.hidden = true
}
function error() {
  showVideo()
  failure.hidden = false
}
async function play() {
  const token = ++attempt
  showVideo()
  failure.hidden = true
  try {
    await video.play()
  } catch (e) {
    if (token !== attempt || (e instanceof DOMException && e.name === 'AbortError')) return
    error()
  }
}
function seek() {
  if (pending === undefined || video.readyState < HTMLMediaElement.HAVE_METADATA) return
  video.currentTime = pending
  pending = undefined
}
function jump(hash: string, playNow: boolean) {
  const next = chapters.find(c => c.link.hash === hash)
  if (!next) return
  showVideo()
  pending = next.start
  seek()
  update()
  if (playNow) void play()
}
function resetCopy() {
  clearTimeout(reset)
  copyField.hidden = true
  copy.querySelector('span')!.textContent = 'Copy chapter link'
}

video.addEventListener('error', error)
video.addEventListener('loadedmetadata', seek)
video.addEventListener('play', showVideo)
video.addEventListener('playing', () => { failure.hidden = true })
for (const event of ['timeupdate', 'seeked', 'ended']) video.addEventListener(event, update)
function captionError() {
  document.querySelector<HTMLElement>('#text-failure')!.hidden = false
}
captions.addEventListener('error', captionError)
captions.addEventListener('load', () => { document.querySelector<HTMLElement>('#text-failure')!.hidden = true })
if (captions.readyState === HTMLTrackElement.ERROR) captionError()
if (video.error) error()
else if (video.paused && !video.currentTime) {
  video.controls = false
  start.hidden = false
}
start.addEventListener('click', () => {
  void play()
  video.focus({ preventScroll: true })
})
document.querySelector('#retry')!.addEventListener('click', () => {
  pending ??= video.currentTime
  video.load()
  void play()
})
document.querySelectorAll<HTMLAnchorElement>('.rail a, .words a[href^="#"]').forEach(link => {
  link.addEventListener('click', e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    history.replaceState(null, '', link.hash)
    jump(link.hash, true)
    const rect = video.getBoundingClientRect()
    if (rect.top < 0 || rect.bottom > innerHeight || link.closest('#transcript')) {
      video.scrollIntoView({ block: 'center' })
      video.focus({ preventScroll: true })
    }
  })
})
copy.hidden = false
copy.addEventListener('click', async () => {
  const url = chapters[current].link.href
  const label = copy.querySelector('span')!
  resetCopy()
  try {
    await navigator.clipboard.writeText(url)
    label.textContent = 'Link copied'
    reset = window.setTimeout(resetCopy, 2000)
  } catch {
    copyField.value = url
    copyField.hidden = false
    copyField.select()
    label.textContent = 'Copy the selected link'
  }
})
window.addEventListener('hashchange', () => jump(location.hash, false))
jump(location.hash, false)
update()
