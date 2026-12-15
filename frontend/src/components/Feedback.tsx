import { tr } from '../lib/language'
import { LoadingSpinner } from './ReferenceFeedback'
import { LoaderCircle } from 'lucide-react'
export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span className="spinner-wrap">
      <LoaderCircle className="spin" size={17} />
      <span>{label}</span>
    </span>
  )
}
export function PageLoading({ label = 'Loading your workspace' }: { label?: string }) {
  return (
    <div className="page-loading">
      <LoadingSpinner title={tr('PoshanSetu')} messages={[label, 'Almost there']} />
    </div>
  )
}
export function Skeleton({ className = '' }: { className?: string }) {
  return <div className={`skeleton ${className}`} />
}
export function Button({
  children,
  onClick,
  loading = false,
  disabled = false,
  variant = 'primary',
  type = 'button',
}: {
  children: React.ReactNode
  onClick?: () => void
  loading?: boolean
  disabled?: boolean
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
  type?: 'button' | 'submit'
}) {
  return (
    <button
      type={type}
      className={`button button-${variant}`}
      onClick={onClick}
      disabled={disabled || loading}
    >
      {loading ? <Spinner label={tr('Please wait')} /> : children}
    </button>
  )
}
