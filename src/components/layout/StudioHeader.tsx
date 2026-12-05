import type {ReactNode} from 'react'
import Image from 'next/image'
import Link from 'next/link'
import {StudioNavTabs} from './StudioNavTabs'

interface StudioHeaderProps {
  active: 'create' | 'dashboard' | 'products'
  title: string
  subtitle: string
  children?: ReactNode
}

export function StudioHeader({active, title, subtitle, children}: StudioHeaderProps) {
  return (
    <header className="space-y-5">
      <div className="flex flex-col gap-3 border-b border-neutral-800 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/create" className="flex w-fit items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-rose-500" aria-label="Vipee, về trang Tạo video">
          <Image src="/vipee-icon-512.png" alt="" width={36} height={36} priority className="rounded-lg" />
          <span className="text-lg font-bold tracking-tight text-white">Vipee</span>
          <span className="hidden text-xs font-medium text-neutral-500 md:inline">Studio</span>
        </Link>
        <div className="w-full sm:w-auto">
          <StudioNavTabs active={active} />
        </div>
      </div>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-white md:text-3xl">{title}</h1>
          <p className="mt-1 text-sm leading-relaxed text-neutral-400">{subtitle}</p>
        </div>
        {children && <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">{children}</div>}
      </div>
    </header>
  )
}
