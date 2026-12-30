import { useMemo } from "react"
import type { Option } from "@/components/shared/form"
import type { Kind } from "@/types/domain"
import { useAccounts, useCards, useCategories } from "./queries"

/** Opções ativas para formulários; `keep` mantém o item já usado mesmo se tiver sido desativado. */
export function useCategoryOptions(kind: Kind | undefined, keep?: string | null): Option[] {
  const { data } = useCategories()
  return useMemo(() => (data ?? []).filter((c) => (!kind || c.kind === kind) && (c.is_active || c.id === keep))
    .map((c) => ({ value: c.id, label: c.name, icon: c.icon, color: c.color })), [data, kind, keep])
}
export function useAccountOptions(keep?: string | null): Option[] {
  const { data } = useAccounts()
  return useMemo(() => (data ?? []).filter((a) => a.is_active || a.id === keep).map((a) => ({ value: a.id, label: a.name, icon: a.icon, color: a.color })), [data, keep])
}
export function useCardOptions(): Option[] {
  const { data } = useCards()
  return useMemo(() => (data ?? []).filter((c) => c.is_active).map((c) => ({ value: c.id, label: c.name, icon: "credit-card", color: c.color })), [data])
}
