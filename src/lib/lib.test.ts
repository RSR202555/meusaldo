import { describe, expect, it } from "vitest"
import { addMonths, diffDays, endOfMonth, monthsBetween } from "./date"
import { splitInstallments, sum } from "./money"
import { salaryDates } from "@/features/salary/salary"
import { presetPeriod, shiftMonth } from "./period"
import { buildOccurrences } from "./recurrence"

describe("datas", () => {
  it("ajusta o fim do mês e atravessa anos", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28")
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29")
    expect(addMonths("2026-12-30", 1)).toBe("2027-01-30")
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15")
    expect(endOfMonth("2026-12-05")).toBe("2026-12-31")
    expect(diffDays("2026-12-30", "2027-01-02")).toBe(3)
    expect(monthsBetween("2026-11-20", "2027-01-05")).toEqual(["2026-11-01", "2026-12-01", "2027-01-01"])
  })
})

describe("salário", () => {
  it("repete o dia em cada mês e respeita meses curtos", () => {
    expect(salaryDates("2027-01-01", 5, 3)).toEqual(["2027-01-05", "2027-02-05", "2027-03-05"])
    expect(salaryDates("2027-01-15", 31, 4)).toEqual(["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"])
    expect(salaryDates("2027-12-01", 30, 3)).toEqual(["2027-12-30", "2028-01-30", "2028-02-29"])
  })
})

describe("dinheiro", () => {
  it("soma sem erro de ponto flutuante", () => expect(sum([0.1, 0.2, -0.3])).toBe(0))
  it("parcelas somam o valor original", () => {
    expect(splitInstallments(100, 3)).toEqual([33.34, 33.33, 33.33])
    expect(sum(splitInstallments(1234.57, 72))).toBe(1234.57)
  })
})

describe("período", () => {
  it("calcula atalhos e navega entre meses", () => {
    expect(presetPeriod("3m", "2026-01-15")).toMatchObject({ from: "2025-11-01", to: "2026-01-31" })
    expect(presetPeriod("last", "2026-01-15")).toMatchObject({ from: "2025-12-01", to: "2025-12-31" })
    const month = presetPeriod("month", "2026-01-15")
    expect(shiftMonth(month, 1, "2026-01-15")).toEqual({ preset: "custom", from: "2026-02-01", to: "2026-02-28" })
    expect(shiftMonth(month, -1, "2026-01-15").preset).toBe("last")
    expect(shiftMonth(presetPeriod("year", "2026-05-01"), 1, "2026-05-01").from).toBe("2027-01-01")
    const onward = presetPeriod("onward", "2026-12-30")
    expect(onward.from <= "2026-12-05" && "2028-01-05" <= onward.to).toBe(true)
    expect(shiftMonth(onward, 1, "2026-12-30")).toMatchObject({ from: "2027-01-01", to: "2027-01-31" })
    expect(shiftMonth(presetPeriod("all", "2026-12-30"), -1, "2026-12-30").preset).toBe("last")
  })
})

describe("recorrência", () => {
  it("mantém o dia original mesmo após meses curtos", () =>
    expect(buildOccurrences("2026-01-31", "monthly", 3)).toEqual(["2026-01-31", "2026-02-28", "2026-03-31"]))
  it("quinzenal e anual", () => {
    expect(buildOccurrences("2026-01-01", "biweekly", 2)).toEqual(["2026-01-01", "2026-01-15"])
    expect(buildOccurrences("2028-02-29", "yearly", 2)).toEqual(["2028-02-29", "2029-02-28"])
  })
})
