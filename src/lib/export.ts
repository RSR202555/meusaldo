/** CSV com ";" e BOM, o formato que o Excel em português abre direto. */
export function toCsv(rows: Record<string, string | number | null | undefined>[]): string {
  if (!rows.length) return ""
  const cell = (v: string | number | null | undefined) => {
    if (typeof v === "number") return v.toFixed(2).replace(".", ",")
    const text = v ?? ""
    // Texto iniciado por = + - @ seria executado como fórmula pela planilha.
    const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
    return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
  }
  const headers = Object.keys(rows[0]!)
  return [headers.map(cell).join(";"), ...rows.map((r) => headers.map((h) => cell(r[h])).join(";"))].join("\r\n")
}

export function download(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([type === "text/csv" ? "\uFEFF" + content : content], { type: `${type};charset=utf-8` }))
  const a = Object.assign(document.createElement("a"), { href: url, download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
