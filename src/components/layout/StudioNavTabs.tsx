'use client'

import Link from 'next/link'
import {LayoutDashboard, Package, Sparkles} from 'lucide-react'

interface StudioNavTabsProps {
  active: 'create' | 'dashboard' | 'products'
}

const items = [
  {key: 'create', href: '/create', label: 'Tạo video', icon: Sparkles},
  {key: 'products', href: '/products', label: 'Sản phẩm', icon: Package},
  {key: 'dashboard', href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard},
] as const

export function StudioNavTabs({active}: StudioNavTabsProps) {
  return (
    <nav aria-label="Điều hướng chính" className="grid w-full grid-cols-3 gap-1 rounded-xl border border-neutral-800 bg-neutral-900/70 p-1 sm:flex sm:w-auto">
      {items.map(({key, href, label, icon: Icon}) => (
        <Link
          key={key}
          href={href}
          aria-current={active === key ? 'page' : undefined}
          className={`inline-flex min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 py-2.5 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-rose-500 sm:px-4 ${active === key
            ? 'bg-neutral-800 text-white shadow-sm'
            : 'text-neutral-400 hover:bg-neutral-800/70 hover:text-white'}`}
        >
          <Icon className={`h-4 w-4 shrink-0 max-[350px]:hidden ${active === key ? 'text-rose-400' : ''}`} />
          <span className="truncate">{label}</span>
        </Link>
      ))}
    </nav>
  )
}

