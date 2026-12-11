import { supabase } from './supabase'

const BUCKET = 'hunt-media'
const MAX_SIDE = 1600
const MAX_GIF_BYTES = 4 * 1024 * 1024

/** Shrinks a photo to a sensible size, so a clue never costs a player several megabytes on mobile data. */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser cannot prepare images.')
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.86))
  if (!blob) throw new Error('Could not prepare the image.')
  return blob
}

/** Uploads an image for a clue or mission and returns its public address. */
export async function uploadHuntImage(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('Choose an image file.')
  let body: Blob = file
  let ext = 'webp'
  if (file.type === 'image/gif') {
    if (file.size > MAX_GIF_BYTES) throw new Error('That animated image is over 4 MB. Choose a smaller one.')
    ext = 'gif'
  } else {
    body = await shrink(file)
  }
  const path = `clues/${crypto.randomUUID()}.${ext}`
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, {
    contentType: ext === 'gif' ? 'image/gif' : 'image/webp',
    cacheControl: '31536000',
  })
  if (error) {
    throw new Error(
      /bucket/i.test(error.message)
        ? 'The image store is not set up. Run supabase/migrations/0024_hunt_media.sql in the Supabase SQL editor.'
        : error.message,
    )
  }
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl
}
