import { useState } from 'react'
import catalog from './catalog.json'
const saved = localStorage.getItem('poshan_language')
export const lang = saved === 'hi' || saved === 'mr' ? saved : ('en' as const)
document.documentElement.lang = lang
const dict: Record<string, string[]> = catalog

export const speechLanguages = [
  { code: 'en-IN', label: 'English (India)' },
  { code: 'hi-IN', label: 'हिन्दी' },
  { code: 'bn-IN', label: 'বাংলা' },
  { code: 'gu-IN', label: 'ગુજરાતી' },
  { code: 'kn-IN', label: 'ಕನ್ನಡ' },
  { code: 'ml-IN', label: 'മലയാളം' },
  { code: 'mr-IN', label: 'मराठी' },
  { code: 'od-IN', label: 'ଓଡ଼ିଆ' },
  { code: 'pa-IN', label: 'ਪੰਜਾਬੀ' },
  { code: 'ta-IN', label: 'தமிழ்' },
  { code: 'te-IN', label: 'తెలుగు' },
] as const

export const dictationLanguages = [
  ...speechLanguages,
  { code: 'as-IN', label: 'অসমীয়া' },
  { code: 'ur-IN', label: 'اردو' },
  { code: 'ne-IN', label: 'नेपाली' },
  { code: 'kok-IN', label: 'कोंकणी' },
  { code: 'ks-IN', label: 'کٲشُر' },
  { code: 'sd-IN', label: 'سنڌي' },
  { code: 'sa-IN', label: 'संस्कृतम्' },
  { code: 'sat-IN', label: 'ᱥᱟᱱᱛᱟᱲᱤ' },
  { code: 'mni-IN', label: 'মৈতৈলোন্' },
  { code: 'brx-IN', label: 'बड़ो' },
  { code: 'mai-IN', label: 'मैथिली' },
  { code: 'doi-IN', label: 'डोगरी' },
] as const

export function dictationLanguageCode(): string {
  try {
    const stored = localStorage.getItem('poshan_dictation_language')
    return dictationLanguages.some((item) => item.code === stored) ? stored! : `${lang}-IN`
  } catch {
    return `${lang}-IN`
  }
}

export function speechLanguageCode(): string {
  try {
    const stored = localStorage.getItem('poshan_speech_language')
    return speechLanguages.some((item) => item.code === stored) ? stored! : `${lang}-IN`
  } catch {
    return `${lang}-IN`
  }
}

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

export function SpeechLanguageTools() {
  const [voice, setVoice] = useState(speechLanguageCode())
  const [input, setInput] = useState(dictationLanguageCode())
  return (
    <div className="language-tools speech-language-tools">
      <label>
        <span>{tr('Read aloud')}</span>
        <select
          aria-label="Read-aloud language"
          title="Language used for generated voice audio"
          value={voice}
          onChange={(e) => {
            setVoice(e.target.value)
            localStorage.setItem('poshan_speech_language', e.target.value)
            window.dispatchEvent(new Event('speech-language-change'))
          }}
        >
          {speechLanguages.map((item) => (
            <option key={item.code} value={item.code}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label>
        <span>{tr('Voice input')}</span>
        <select
          aria-label="Voice input language"
          title="Language expected from the microphone"
          value={input}
          onChange={(e) => {
            setInput(e.target.value)
            localStorage.setItem('poshan_dictation_language', e.target.value)
            window.dispatchEvent(new Event('speech-language-change'))
          }}
        >
          {dictationLanguages.map((item) => (
            <option key={item.code} value={item.code}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

document.title = tr('PoshanSetu') + ' | ' + tr('NUTRITION INTELLIGENCE')
