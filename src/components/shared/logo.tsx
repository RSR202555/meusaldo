import { cn } from "@/lib/utils"

/** Um "M" cujo vale desce e volta a subir: a linha do saldo que se recupera. */
export const LogoMark = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 64 64" aria-hidden className={cn("size-8 shrink-0", className)}>
    <rect width="64" height="64" rx="15" className="fill-primary" />
    <path d="M15 46V21.500a2.500 2.500 0 0 1 4.500-1.500L32 36.500 44.500 20a2.500 2.500 0 0 1 4.500 1.500V46" fill="none" stroke="#04150E" strokeWidth="6.500" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
export const Logo = () => (
  <span className="flex items-center gap-2.5"><LogoMark /><span className="text-base font-semibold tracking-tight">Meu<span className="text-primary-strong">Saldo</span></span></span>
)
