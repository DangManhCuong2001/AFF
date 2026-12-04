'use client'

import Link from 'next/link'
import {LayoutDashboard, Package, Sparkles} from 'lucide-react'

interface StudioNavTabsProps {
  active: 'create' | 'dashboard' | 'products'
}

export function StudioNavTabs({active}: StudioNavTabsProps) {
  return (
    <nav
      aria-label="Điều hướng Vipee Studio"
      className="flex w-full md:w-auto items-center gap-1 p-1 rounded-2xl bg-neutral-950/90 border border-neutral-800/90 shadow-lg shadow-black/10 overflow-x-auto"
    >
      <Link
        href="/create"
        aria-current={active === 'create' ? 'page' : undefined}
        title="Tạo video mới"
        className={`min-w-max flex-1 md:flex-none justify-center px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
          active === 'create'
            ? 'bg-rose-600 text-white shadow-sm shadow-rose-950/40'
            : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        Tạo video
      </Link>
      <Link
        href="/dashboard"
        aria-current={active === 'dashboard' ? 'page' : undefined}
        title="Dashboard vận hành"
        className={`min-w-max flex-1 md:flex-none justify-center px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
          active === 'dashboard'
            ? 'bg-rose-600 text-white shadow-sm shadow-rose-950/40'
            : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
        }`}
      >
        <LayoutDashboard className="w-3.5 h-3.5" />
        Dashboard
      </Link>
      <Link
        href="/products"
        aria-current={active === 'products' ? 'page' : undefined}
        title="Thư viện sản phẩm"
        className={`min-w-max flex-1 md:flex-none justify-center px-3.5 py-2 rounded-xl text-xs font-semibold transition flex items-center gap-1.5 ${
          active === 'products'
            ? 'bg-rose-600 text-white shadow-sm shadow-rose-950/40'
            : 'text-neutral-400 hover:text-white hover:bg-neutral-900'
        }`}
      >
        <Package className="w-3.5 h-3.5" />
        Sản phẩm
      </Link>
    </nav>
  )
}

