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
      className="inline-flex items-center p-1 rounded-xl bg-neutral-900 border border-neutral-800"
    >
      <Link
        href="/create"
        aria-current={active === 'create' ? 'page' : undefined}
        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
          active === 'create'
            ? 'bg-rose-600 text-white shadow-sm'
            : 'text-neutral-400 hover:text-white'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        Tạo video
      </Link>
      <Link
        href="/dashboard"
        aria-current={active === 'dashboard' ? 'page' : undefined}
        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
          active === 'dashboard'
            ? 'bg-rose-600 text-white shadow-sm'
            : 'text-neutral-400 hover:text-white'
        }`}
      >
        <LayoutDashboard className="w-3.5 h-3.5" />
        Dashboard
      </Link>
      <Link
        href="/products"
        aria-current={active === 'products' ? 'page' : undefined}
        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
          active === 'products'
            ? 'bg-rose-600 text-white shadow-sm'
            : 'text-neutral-400 hover:text-white'
        }`}
      >
        <Package className="w-3.5 h-3.5" />
        Sản phẩm
      </Link>
    </nav>
  )
}

