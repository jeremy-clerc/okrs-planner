import { ArrowDownCircle, ChevronRight, CircleHelp, Info, SlidersHorizontal } from 'lucide-react'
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
            <strong>{displayAmount(s.total)}</strong> sprints
          </span>
          <span className={s.remaining < 0 ? 'negative' : ''}>
            {s.remaining < 0 ? sprints(-s.remaining) + ' over' : s.percent + '% allocated'}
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
          <span>
            <i />
            {s.remaining < 0 ? 'Over capacity' : 'Available'}{' '}
            <strong className={s.remaining < 0 ? 'negative' : ''}>
              {displayAmount(Math.abs(s.remaining))}
            </strong>
          </span>
        </div>
      </article>
      <article className="panel coverage">
        <h2>Plan outlook</h2>
        <div className="fit">
          <b>{s.count}</b> <span>of</span> <b>{plan.objectives.length}</b>
        </div>
        <p>objectives fit this quarter</p>
        {s.remaining < 0 ? (
          <div className="below-label negative">
            <CircleHelp size={16} />
            {s.blocked > s.total ? 'Blocked time exceeds capacity' : 'Reservations exceed capacity'}
          </div>
        ) : s.below > 0 ? (
          <div className="below-label">
            <ArrowDownCircle size={16} />
            {s.below} below the line
          </div>
        ) : !s.total ? (
          <button className="text-button" onClick={capacity}>
            <SlidersHorizontal size={15} /> Set capacity
          </button>
        ) : (
          <div className="below-label positive">{sprints(s.remaining)} available</div>
        )}
      </article>
    </section>
  )
}
