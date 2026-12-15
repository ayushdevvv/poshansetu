import catalog from './catalog.json'
const saved = localStorage.getItem('poshan_language')
export const lang = saved === 'hi' || saved === 'mr' ? saved : ('en' as const)
document.documentElement.lang = lang
const dict: Record<string, string[]> = catalog
export function tr(s: string): string {
  if (!s || typeof s !== 'string') return s
  const key = s.trim()
  if (Object.hasOwnProperty.call(dict, key)) return dict[key][lang === 'hi' ? 1 : lang === 'mr' ? 2 : 0]
  if (lang !== 'en' && key.includes(': ')) {
    const [prefix, ...rest] = key.split(': ')
    if (Object.hasOwnProperty.call(dict, prefix)) return tr(prefix) + ' · ' + rest.join(': ')
  }
  if (key.includes('; ')) return key.split('; ').map(tr).join(' · ')
  if (lang !== 'en')
    return s.replace(
      /^(Sample centre|Anganwadi centre|Block) (\d+)$/,
      (_, prefix, n) => tr(prefix) + ' ' + n,
    )
  return s
}
export function LanguageTools() {
  return (
    <div className="language-tools">
      <select
        aria-label={tr('Language')}
        value={lang}
        onChange={(e) => {
          window.dispatchEvent(new Event('before-language'))
          localStorage.setItem('poshan_language', e.target.value)
          location.reload()
        }}
      >
        <option value="en">English</option>
        <option value="hi">हिन्दी</option>
        <option value="mr">मराठी</option>
      </select>
    </div>
  )
}

document.title = tr('PoshanSetu') + ' | ' + tr('NUTRITION INTELLIGENCE')
