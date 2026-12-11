import { ArrowRight, ChartNoAxesColumnIncreasing } from 'lucide-react'
import type { Workspace } from '../model'
import { moduleCards } from './module-registry'
import type { ModuleId } from './module-registry'
import './module-home.css'

function ModuleIllustration({ id }: { id: ModuleId }) {
  switch (id) {
    case 'overview':
      return (
        <span className="module-window module-dashboard">
          <span className="module-window-bar"><i /><i /><i /></span>
          <span className="module-dashboard-items"><i /><i /><i /></span>
          <span className="module-dashboard-chart">
            <ChartNoAxesColumnIncreasing />
            <span><i /><i /><i /><i /><i /></span>
          </span>
        </span>
      )
    case 'applications':
      return (
        <span className="module-rack">
          <i><b /><b /><b /></i>
          <i><b /><b /><b /></i>
          <i><b /><b /><b /></i>
        </span>
      )
    case 'logs':
      return (
        <span className="module-window module-terminal-preview">
          <span className="module-window-bar"><i /><i /><i /></span>
          <span className="module-terminal-lines">
            <i /><i /><i /><i /><i />
          </span>
        </span>
      )
    case 'architecture':
      return (
        <span className="module-tree">
          <i />
          <span><i /><i /><i /></span>
        </span>
      )
    case 'documents':
      return (
        <span className="module-document">
          <i /><i /><i /><i /><i />
        </span>
      )
    case 'git':
      return (
        <span className="module-window module-commit-preview">
          <span className="module-window-bar"><i /><i /><i /></span>
          <span className="module-commit-graph"><i /><i /><i /><i /><i /></span>
        </span>
      )
  }
}

export function ModuleHome({ workspace, loaded, onOpen }: {
  workspace?: Workspace
  loaded: boolean
  onOpen: (module: ModuleId) => void
}) {
  return (
    <section className="module-home" aria-labelledby="module-home-heading">
      <div className="module-home-heading">
        <h1 id="module-home-heading" tabIndex={-1}>Home</h1>
        <p>{loaded && !workspace ? 'Add a workspace to use local project tools.' : 'Choose a module to get started.'}</p>
      </div>
      <ul className="module-home-grid" role="list" aria-label="Workspace modules">
        {moduleCards.map(({ id, label, icon: Icon, description }) => (
          <li key={id} className={`module-card module-tile module-tile-${id}`}>
            <span className="module-card-art" aria-hidden="true">
              <span className="module-card-icon"><Icon /></span>
              <ModuleIllustration id={id} />
            </span>
            <div className="module-card-copy">
              <div>
                <h2 className="module-card-title">
                  <button id={`module-card-${id}`} className="module-card-trigger" type="button"
                    aria-describedby={`module-description-${id}`} onClick={() => onOpen(id)}>{label}</button>
                </h2>
                <p id={`module-description-${id}`} className="module-card-description">{description}</p>
              </div>
              <span className="module-card-arrow" aria-hidden="true"><ArrowRight /></span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
