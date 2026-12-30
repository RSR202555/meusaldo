import {
  Banknote, Briefcase, Car, CirclePlus, CreditCard, FileText, Gamepad2, Gift, GraduationCap, HeartPulse, House, Landmark, Laptop, PawPrint, PiggyBank,
  Plane, Plug, Repeat, ShoppingBag, Smartphone, Store, Tag, TrendingUp, Utensils, Wallet, Wrench, type LucideIcon,
} from "lucide-react"
import { cn } from "@/lib/utils"

export const ICONS: Record<string, LucideIcon> = {
  landmark: Landmark, wallet: Wallet, "piggy-bank": PiggyBank, banknote: Banknote, smartphone: Smartphone, "credit-card": CreditCard,
  briefcase: Briefcase, laptop: Laptop, wrench: Wrench, store: Store, "trending-up": TrendingUp, "circle-plus": CirclePlus,
  utensils: Utensils, house: House, car: Car, "heart-pulse": HeartPulse, "graduation-cap": GraduationCap, gamepad: Gamepad2,
  repeat: Repeat, "shopping-bag": ShoppingBag, plug: Plug, "file-text": FileText, plane: Plane, gift: Gift, paw: PawPrint, tag: Tag,
}
export const ACCOUNT_ICONS = ["landmark", "wallet", "piggy-bank", "banknote", "smartphone", "trending-up"]

/** Selo com a cor da entidade. A cor nunca vem sozinha: sempre acompanha ícone e nome. */
export function EntityIcon({ icon, color, size = "md", className }: { icon: string; color: string; size?: "sm" | "md"; className?: string }) {
  const Icon = ICONS[icon] ?? Tag
  return (
    <span
      aria-hidden
      className={cn("inline-grid shrink-0 place-items-center rounded-lg", size === "sm" ? "size-7 [&_svg]:size-3.5" : "size-9 [&_svg]:size-4", className)}
      style={{ backgroundColor: `${color}24`, color }}
    >
      <Icon />
    </span>
  )
}
