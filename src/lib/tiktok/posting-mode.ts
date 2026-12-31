export type TikTokPostingMode = 'publish' | 'upload'
export const requiredPostingScope = (mode: TikTokPostingMode) => mode === 'upload' ? 'video.upload' : 'video.publish'
export const hasPostingScope = (scope: string | undefined, mode: TikTokPostingMode) => (scope || '').split(/[,\s]+/).includes(requiredPostingScope(mode))

/**
 * TikTok Content Posting API chunk rules:
 * - If total_chunk_count === 1, chunk_size MUST equal video_size.
 * - If total_chunk_count >= 2, chunk_size must be 5–64 MB, total_chunk_count = floor(video_size / chunk_size),
 *   and trailing remainder bytes are merged into the final chunk (< 128 MB).
 */
export function fileUploadPlan(videoSize: number) {
  if (!Number.isSafeInteger(videoSize) || videoSize <= 0 || videoSize > 4 * 1024 ** 3) throw new Error('Video phải có dung lượng lớn hơn 0 và không vượt quá 4 GB.')
  const FIVE_MB = 5 * 1024 ** 2
  const TEN_MB = 10 * 1024 ** 2
  const TWENTY_MB = 20 * 1024 ** 2
  if (videoSize <= TEN_MB) {
    return {chunkSize: videoSize, totalChunkCount: 1}
  }
  const chunkSize = videoSize < TWENTY_MB ? FIVE_MB : TEN_MB
  return {chunkSize, totalChunkCount: Math.floor(videoSize / chunkSize)}
}

export function uploadRanges(videoSize: number, chunkSize: number, totalChunkCount: number) {
  const expected = fileUploadPlan(videoSize)
  if (chunkSize !== expected.chunkSize || totalChunkCount !== expected.totalChunkCount) throw new Error('Thông tin phân đoạn video không hợp lệ.')
  return Array.from({length: totalChunkCount}, (_, index) => ({start: index * chunkSize, end: index === totalChunkCount - 1 ? videoSize : (index + 1) * chunkSize}))
}

export function postingProgress(mode: TikTokPostingMode, status: string, failReason?: string) {
  if (status === 'FAILED') return {phase: 'failed' as const, terminal: true, message: `TikTok không xử lý được video${failReason ? `: ${failReason}` : '.'}`}
  if (status === 'PUBLISH_COMPLETE') return {phase: 'published' as const, terminal: true, message: 'TikTok xác nhận video đã được xuất bản.'}
  if (mode === 'upload' && status === 'SEND_TO_USER_INBOX') return {phase: 'inbox' as const, terminal: true, message: 'TikTok xác nhận đã gửi thông báo vào Inbox của tài khoản được kết nối. Mở Hộp thư trong ứng dụng TikTok để chỉnh sửa và hoàn tất đăng. Video chưa được xuất bản.'}
  if (status === 'PROCESSING_UPLOAD') return {phase: 'processing' as const, terminal: false, message: 'TikTok đang nhận file video; chưa xác nhận nhận đủ file hoặc chuyển vào Inbox.'}
  return {phase: 'processing' as const, terminal: false, message: mode === 'upload' ? 'Đã gửi file. TikTok đang xử lý để chuyển vào Inbox; video chưa được xuất bản.' : 'Đã gửi file. TikTok đang xử lý; chưa xác nhận video được xuất bản.'}
}
