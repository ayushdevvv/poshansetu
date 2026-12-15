import { tr } from '../lib/language'
import { createContext, useCallback, useContext, useState } from 'react'
import { CenterToast } from './ReferenceFeedback'
type Kind = 'success' | 'error' | 'info'
const Ctx = createContext<{ show: (title: string, message?: string, kind?: Kind) => void }>({
  show: () => {},
})
export function useToast() {
  return useContext(Ctx)
}
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [item, setItem] = useState<{ id: number; message: string; kind: Kind } | null>(null)
  const show = useCallback(
    (title: string, message?: string, kind: Kind = 'success') =>
      setItem({ id: Date.now(), message: message ? `${tr(title)} · ${tr(message)}` : tr(title), kind }),
    [],
  )
  const close = useCallback(() => setItem(null), [])
  return (
    <Ctx.Provider value={{ show }}>
      {children}
      {item && <CenterToast key={item.id} message={item.message} kind={item.kind} onClose={close} />}
    </Ctx.Provider>
  )
}
