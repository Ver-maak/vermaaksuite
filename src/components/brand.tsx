import logo from '@/assets/vermaak-logo.png.asset.json'

export function Brand({ compact = false }: { compact?: boolean }) {
  return <div className="brand"><span className="brand-symbol"><img src={logo.url} alt="Vermaak logo" width={1714} height={1588} fetchPriority={compact ? 'auto' : 'high'}/></span><span><strong>vermaak<span className="brand-dot">.</span></strong>{!compact && <small>ENTERPRISE CLOUD</small>}</span></div>
}