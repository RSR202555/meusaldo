import { useEffect } from "react"
import { toast } from "sonner"
import { useRegisterSW } from "virtual:pwa-register/react"

/** Avisa quando há versão nova, sem recarregar no meio de um lançamento. */
export function UpdatePrompt() {
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW()
  useEffect(() => {
    if (needRefresh) toast("Nova versão disponível", { duration: Infinity, action: { label: "Atualizar", onClick: () => void updateServiceWorker(true) } })
  }, [needRefresh, updateServiceWorker])
  return null
}
