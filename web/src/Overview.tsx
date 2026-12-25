import {
  ArrowDownCircle,
  ChevronRight,
  CircleCheck,
  CircleHelp,
  Info,
  SlidersHorizontal,
} from 'lucide-react'
import type { Plan, Summary } from './planning'
import { Avatar } from './ui'
import { sprints, displayAmount } from './planning'

function Meter({ stats: s }: { stats: Summary }) {
  const max = Math.max(s.total, s.used)
  const width = (value: number) => (max ? (100 * value) / max : 0)
  const ticks = Number.isInteger(max) && max >= 6 && max <= 60 ? max : 32
  return (
    <div
      className="meter"
      role="img"
      aria-label={sprints(s.used) + ' allocated out of ' + sprints(s.total)}
    >
      <div className="meter-planned" style={{ width: width(s.planned) + '%' }} />
      <div className="meter-reserved" style={{ width: width(s.reserved) + '%' }} />
      <div className="meter-blocked" style={{ width: width(s.blocked) + '%' }} />
      <div className="ticks" style={{ backgroundSize: 100 / ticks + '% 100%' }} />
    </div>
  )
}

export function Overview({
  plan,
  stats: s,
  capacity,
  help,
}: {
  plan: Plan
  stats: Summary
  capacity: () => void
  help: () => void
}) {
  const over = s.remaining < 0
  const balance = displayAmount(Math.abs(s.remaining))
  return (
    <section className="overview">
      <article className="panel capacity">
        <div className="row spread">
          <h2 className="row">
            Team capacity
            <button className="icon-button subtle" onClick={help} aria-label="How capacity works">
              <Info size={15} />
            </button>
          </h2>
          <button className="manage" onClick={capacity} aria-label="Manage team capacity">
            <span className="avatar-stack">
              {plan.members.slice(0, 3).map((m) => (
                <Avatar key={m.id} name={m.name} />
              ))}
              {plan.members.length > 3 && <span className="avatar">+{plan.members.length - 3}</span>}
            </span>
            <span>{sprints(plan.sprints)}</span>
            <ChevronRight size={15} />
          </button>
        </div>
        <div className="spread row meter-title">
          <span>
            <b>{displayAmount(s.used)}</b> <span className="slash">/</span>{' '}
            <strong>{displayAmount(s.total)}</strong> <span className="meter-unit">sprints used</span>
          </span>
          <span className={`balance ${over ? 'negative' : s.remaining ? 'positive' : ''}`} role="status">
            <b>{balance === 0 && s.remaining !== 0 ? '<0.01' : balance}</b>{' '}
            <span className="meter-unit">
              {balance === 1 ? 'sprint' : 'sprints'} {over ? 'over capacity' : 'available'}
            </span>
          </span>
        </div>
        <Meter stats={s} />
        <div className="legend">
          <span>
            <i className="meter-planned" />
            Objectives <strong>{displayAmount(s.planned)}</strong>
          </span>
          <span>
            <i className="meter-reserved" />
            Dependencies <strong>{displayAmount(s.reserved)}</strong>
          </span>
          <span>
            <i className="meter-blocked" />
            Blocked time <strong>{displayAmount(s.blocked)}</strong>
          </span>
          {s.total > 0 && <span className="allocation">{s.percent}% allocated</span>}
        </div>
      </article>
      <article className="panel coverage">
        <h2>Plan outlook</h2>
        <div className="fit">
          <b>{s.count}</b> <span>of</span> <b>{plan.objectives.length}</b>
        </div>
        <p>objectives fit this quarter</p>
        {over ? (
          <div className="below-label negative">
            <CircleHelp size={16} />
            {s.blocked > s.total ? 'Blocked time exceeds capacity' : 'Reservations exceed capacity'}
          </div>
        ) : s.below > 0 ? (
          <div className="below-label">
            <ArrowDownCircle size={16} />
            {s.below} below the line{s.unsized > 0 && ' · ' + s.unsized + ' unsized'}
          </div>
        ) : s.unsized > 0 ? (
          <div className="below-label muted">
            <CircleHelp size={16} /> {s.unsized} unsized
          </div>
        ) : !s.total ? (
          <button className="text-button" onClick={capacity}>
            <SlidersHorizontal size={15} /> Set capacity
          </button>
        ) : plan.objectives.length > 0 ? (
          <div className="below-label positive">
            <CircleCheck size={16} /> All objectives fit
          </div>
        ) : null}
      </article>
    </section>
  )
}
