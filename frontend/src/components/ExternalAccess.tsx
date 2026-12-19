import Icon from './Icon';
import { EXTERNAL_ORDER, EXTERNAL_SYSTEMS, type ExternalSystem } from '../lib/external';
import './external.css';

// Native links keep browser keyboard, context menu and tab behavior.
// Both views share the same fixed destinations and navigation attributes.
export function ExternalShortcut({ system }: { system: ExternalSystem }) {
  const access = EXTERNAL_SYSTEMS[system];
  if (!access.url) return <button type="button" className="external-shortcut" disabled aria-label={`${access.name} não configurado`}>
    <Icon name={access.icon} size={21}/><span>{access.name}</span>
  </button>;
  return <a className="external-shortcut" href={access.url} target="_blank" rel="noopener noreferrer"
    referrerPolicy="no-referrer" aria-label={`Acessar ${access.name} (abre em nova aba)`}>
    <Icon name={access.icon} size={21}/><span>{access.name}</span><Icon name="external" size={16}/>
  </a>;
}

export default function ExternalAccess() {
  return <div className="external-module">
    <div className="page-heading"><div><h1>Acessos externos</h1><p>Abra os portais externos configurados para a unidade.</p></div></div>
    <div className="external-grid">
      {EXTERNAL_ORDER.map(system => {
        const access = EXTERNAL_SYSTEMS[system];
        return <section className="panel external-card" key={system} aria-labelledby={`external-${system}`}>
          <div className="external-card-heading">
            <span className="external-card-icon"><Icon name={access.icon} size={29}/></span>
            <div><h2 id={`external-${system}`}>{access.name}</h2><p>{access.title}</p></div>
          </div>
          <p className="external-description">{access.description}</p>
          <div className="external-destination"><Icon name="shield" size={19}/><span>{access.host}</span></div>
          {access.url ? <a className="primary external-cta" href={access.url} target="_blank" rel="noopener noreferrer"
            referrerPolicy="no-referrer" aria-label={`Acessar ${access.name} (abre em nova aba)`}>
            Acessar {access.name}<Icon name="external" size={20}/>
          </a> : <button type="button" className="secondary external-cta" disabled>Portal não configurado</button>}
        </section>
      })}
    </div>
    <section className="panel external-security">
      <Icon name="shield" size={25}/>
      <div><h2>Seu acesso institucional permanece individual</h2>
      <p>Os portais configurados abrem em outra aba. Entre diretamente no site do serviço com suas credenciais institucionais. O Wilson Comando não solicita nem armazena essas senhas e não sincroniza dados desses sistemas.</p></div>
    </section>
  </div>;
}
