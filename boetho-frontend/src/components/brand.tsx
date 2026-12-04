import mark from '../assets/boetho.svg'
import { version } from '../../package.json'

export function Brand({ large = false }: { large?: boolean }) {
  return (
    <div className={large ? 'brand brand-large' : 'brand'}>
      <img className="brand-icon" src={mark} alt="" width="28" height="28" />
      <span className="brand-wordmark">Boetheos</span>
      <span className="brand-release">
        <span className="brand-channel">Beta</span>
        <span className="brand-version">v{version}</span>
      </span>
    </div>
  )
}
