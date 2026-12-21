// Item discreto "Tenho um voucher" no Hub — PASSO 4 dos Cupons e Vouchers.
// Fica abaixo dos módulos (após HubSections) e leva para /resgatar.
import { Link } from 'react-router-dom'
import { Gift } from 'lucide-react'

export function HubVoucherLink() {
  return (
    <div className="flex justify-center">
      <Link
        to="/resgatar"
        className="inline-flex items-center gap-1.5 rounded-full border border-[#E6E0D2] bg-white px-4 py-2 text-sm text-[#5F5A4F] transition-colors hover:border-[#FDBE2D]/60 hover:text-[#1C1B18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]"
      >
        <Gift className="h-4 w-4" aria-hidden="true" />
        Tenho um voucher
      </Link>
    </div>
  )
}
