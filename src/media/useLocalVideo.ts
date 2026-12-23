import { useLayoutEffect, type RefObject } from 'react'

/** Revoking the object URL alone doesn't release an already loaded movie.
 * In particular, a detached video can keep playing in Picture-in-Picture. */
export function useLocalVideo(ref: RefObject<HTMLVideoElement | null>, file: File) {
  useLayoutEffect(() => {
    const video = ref.current!
    const url = URL.createObjectURL(file)
    video.src = url
    return () => {
      if (document.pictureInPictureElement === video) {
        void document.exitPictureInPicture().catch(() => {})
      }
      video.pause()
      video.removeAttribute('src')
      video.load()
      URL.revokeObjectURL(url)
    }
  }, [ref, file])
}
