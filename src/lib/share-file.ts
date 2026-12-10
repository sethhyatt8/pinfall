export const ROUND_SHARE_LINE = 'Opens the share sheet. Choose Google Drive and the folder Pinfall Readings.'

export type RoundShareResult = 'shared' | 'downloaded' | 'cancelled' | 'failed'

/** Share the round file. Download only when this browser cannot share files. */
export async function shareRoundFile(file: File): Promise<RoundShareResult> {
  const payload = { files: [file], title: 'Pinfall round' }
  const canShare =
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare(payload)
  if (!canShare) {
    downloadFile(file)
    return 'downloaded'
  }
  try {
    await navigator.share(payload)
    return 'shared'
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
    return 'failed'
  }
}

export function roundShareNote(result: RoundShareResult): string | null {
  if (result === 'shared') return 'Choose Google Drive and the folder Pinfall Readings. Pinfall does not upload it.'
  if (result === 'downloaded') return 'This browser can’t share files. The round file downloaded instead.'
  if (result === 'failed') return 'The share sheet did not open. Tap Send round again.'
  return null
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  URL.revokeObjectURL(url)
}

export async function shareOrDownload(file: File): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const share = { files: [file], title: file.name }
  try {
    if (typeof navigator.canShare === 'function' && navigator.canShare(share)) {
      await navigator.share(share)
      return 'shared'
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled'
  }
  downloadFile(file)
  return 'downloaded'
}
