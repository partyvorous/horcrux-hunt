/**
 * WhatsApp group invite links cannot carry a prefilled message, so the drafted text is copied to
 * the clipboard and the group is opened. The user pastes it and attaches the photo proof.
 */
export async function openGroupWithDraft(groupUrl: string, draft: string): Promise<boolean> {
  let copied = false
  try {
    await navigator.clipboard.writeText(draft)
    copied = true
  } catch {
    copied = false
  }
  window.open(groupUrl, '_blank', 'noopener,noreferrer')
  return copied
}
