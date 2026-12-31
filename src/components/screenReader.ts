// Reads the text in a screenshot, on this device: nothing is uploaded. The
// reader (Tesseract, about 5 MB) is downloaded from Coast's own site the first
// time, then kept by the service worker. What the text means is
// domain/importHistory.ts's job.

import plainCore from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import simdCore from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url'
import workerUrl from 'tesseract.js/dist/worker.min.js?url'
import englishUrl from '@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz?url'

/** Wide enough for Carfax's small print, small enough to read quickly. */
const READ_WIDTH = 1000
/** Only the top of a very tall picture is read: that's where the newest visits are. */
const READ_HEIGHT = 4000

/** Something to tell the user, in their words. */
export class ScreenReadError extends Error {}

/** A tiny module that only loads where the faster reader works. */
const hasSimd = () =>
  WebAssembly.validate(
    new Uint8Array([
      0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253,
      15, 253, 98, 11,
    ]),
  )

const absolute = (url: string) => new URL(url, document.baseURI).href

async function openReader() {
  try {
    const { default: Tesseract } = await import('tesseract.js')
    return await Tesseract.createWorker('eng', 1, {
      // The reader adds "/eng.traineddata.gz" to this. Behind a # that's ignored,
      // so it gets the file under the name the build gave it.
      langPath: `${absolute(englishUrl)}#`,
      workerPath: absolute(workerUrl),
      corePath: absolute(hasSimd() ? simdCore : plainCore),
      errorHandler: () => {}, // the failed promise below says enough
      workerBlobURL: false,
      cacheMethod: 'none',
    })
  } catch {
    throw new ScreenReadError("Coast couldn't download its picture reader. Check your internet and try again.")
  }
}

async function toCanvas(file: File): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const scale = Math.min(1, READ_WIDTH / img.naturalWidth)
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.naturalWidth * scale)
    canvas.height = Math.round(Math.min(READ_HEIGHT, img.naturalHeight * scale))
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, img.naturalHeight * scale)
    return canvas
  } catch {
    throw new ScreenReadError("Coast couldn't open that picture. Try another screenshot.")
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function readScreenshot(file: File): Promise<string> {
  const canvas = await toCanvas(file)
  const reader = await openReader()
  try {
    return (await reader.recognize(canvas)).data.text
  } finally {
    canvas.width = 0 // iPhones hold on to a picture's memory otherwise
    await reader.terminate()
  }
}
