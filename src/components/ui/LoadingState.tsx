import {LoaderCircle} from 'lucide-react'

export function LoadingState({label = 'Đang tải dữ liệu...'}: {label?: string}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-14 text-sm text-neutral-400" role="status" aria-live="polite">
      <LoaderCircle className="h-7 w-7 animate-spin text-rose-400" aria-hidden="true" />
      <span>{label}</span>
    </div>
  )
}

export function LoadingDots({label = 'Đang xử lý'}: {label?: string}) {
  return (
    <span className="inline-flex items-center gap-2" role="status" aria-live="polite">
      <span>{label}</span>
      <span className="inline-flex gap-0.5" aria-hidden="true">
        <i className="h-1.5 w-1.5 rounded-full bg-current animate-bounce [animation-delay:-.3s]" />
        <i className="h-1.5 w-1.5 rounded-full bg-current animate-bounce [animation-delay:-.15s]" />
        <i className="h-1.5 w-1.5 rounded-full bg-current animate-bounce" />
      </span>
    </span>
  )
}
