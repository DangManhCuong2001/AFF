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
    <header className="border-b border-neutral-800 pb-6 flex flex-col gap-4">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <Link
            href="/"
            className="relative rounded-xl overflow-hidden border border-white/10 shadow-lg shadow-rose-500/20 shrink-0"
            aria-label="Về trang chủ Vipee"
          >
            <Image
              src="/vipee-icon-512.png"
              alt="Vipee Logo"
              width={44}
              height={44}
              priority
              className="object-cover"
            />
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-white truncate">{title}</h1>
            <p className="text-sm text-neutral-400 mt-0.5 truncate">{subtitle}</p>
          </div>
        </div>

        <div className="w-full lg:w-auto lg:min-w-[430px] flex justify-start lg:justify-end">
          <StudioNavTabs active={active} />
        </div>
      </div>

      {children && (
        <div className="flex flex-wrap items-center justify-end gap-2.5">{children}</div>
      )}
    </header>
  )
}
