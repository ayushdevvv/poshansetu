import { Inbox } from 'lucide-react'
export default function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="empty-state">
      <span>
        <Inbox size={22} />
      </span>
      <strong>{title}</strong>
      <p>{body}</p>
    </div>
  )
}
