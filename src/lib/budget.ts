import type { Tone } from "@/components/shared/ui"

export interface BudgetLevel { tone: "green" | "amber" | "red"; pill: Tone; label: string; threshold: number | null }

/** Nível de alerta conforme os três limites configurados pelo usuário (padrão 70/90/100%). */
export function budgetLevel(used: number, limit: number, [first, second, third]: readonly [number, number, number]): BudgetLevel {
  const percent = limit > 0 ? (used / limit) * 100 : 0
  if (percent >= third) return { tone: "red", pill: "red", label: percent > 100 ? "Estourado" : "Limite atingido", threshold: third }
  if (percent >= second) return { tone: "red", pill: "red", label: "Quase no limite", threshold: second }
  if (percent >= first) return { tone: "amber", pill: "amber", label: "Atenção", threshold: first }
  return { tone: "green", pill: "neutral", label: "No plano", threshold: null }
}
