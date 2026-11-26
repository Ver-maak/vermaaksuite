import { applications } from '@/lib/applications'
import { Clock } from 'lucide-react'

export function Applications() {
  return <div className="application-directory">{applications.map(({ name, detail, icon: Icon, category }) =>
    <article className="application-entry" key={name}><div className="app-tile-icon"><Icon /></div><span className="status-tag"><Clock size={12} />Coming soon</span><small>{category}</small><h2>{name}</h2><p>{detail}</p></article>
  )}</div>
}