import { Check, ChevronDown, Ellipsis, Pencil, Plus, Trash2, X } from 'lucide-react'
import { BlockedTime } from './BlockedTime'
import { SizeButton } from './Sizing'
import { Avatar, Menu } from './ui'
import {
  availableFor,
  periodDays,
  weekLabel,
  displayAmount,
  sprints,
  type Member,
  type Dependency,
  type Decision,
  type Plan,
  type Summary,
} from './planning'

export function EditMenu({ name, edit, remove }: { name: string; edit: () => void; remove: () => void }) {
  return (
    <Menu up label={'Actions for ' + name} trigger={<Ellipsis size={19} />}>
      {(close) => (
        <>
          <button
            onClick={() => {
              close()
              edit()
            }}
          >
            <Pencil />
            Edit
          </button>
          <button
            className="negative"
            onClick={() => {
              close()
              remove()
            }}
          >
            <Trash2 />
            Remove
          </button>
        </>
      )}
    </Menu>
  )
}

type Props<T> = {
  plan: Plan
  stats: Summary
  add: () => void
  edit: (v: T) => void
  remove: (v: T) => void
}
export function CapacityView({
  plan,
  stats,
  add,
  edit,
  remove,
  settings,
  editBlocks,
}: Props<Member> & { settings: () => void; editBlocks: () => void }) {
  const auto = plan.period && !plan.period.manual
  const formatDate = (date: string) =>
    new Date(date + 'T00:00:00Z').toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    })
  return (
    <>
      <section className="panel details">
        <div>
          <h2>
            Quarter length <span className="mode-label">{auto ? 'Auto' : 'Manual'}</span>
          </h2>
          <button className="setting" onClick={settings}>
            {sprints(plan.sprints)} <Pencil size={16} />
          </button>
          <p>
            {plan.period && (
              <>
                {formatDate(plan.period.start)} – {formatDate(plan.period.end)} ·{' '}
              </>
            )}
            {auto && plan.period
              ? weekLabel(periodDays(plan.period))
              : displayAmount(plan.sprints * 2) + ' weeks planned'}
          </p>
        </div>
        <div>
          <h2>Team members</h2>
          <b>{plan.members.length}</b>
          <p>Capacity ranges from 0 to 1 per person.</p>
        </div>
        <div>
          <h2>Team capacity</h2>
          <b>{sprints(stats.total)}</b>
          <p>After holidays and partial allocations</p>
        </div>
      </section>
      <BlockedTime plan={plan} stats={stats} edit={editBlocks} />
      <section className="panel pool">
        <div className="table-controls">
          <h2>Team members</h2>
        </div>
        <div className="members-grid table-head">
          <span>Name</span>
          <span>Capacity</span>
          <span>Holidays</span>
          <span>Available</span>
          <span />
        </div>
        {plan.members.map((m) => (
          <div className="members-grid data-row" key={m.id}>
            <button className="item-title" onClick={() => edit(m)}>
              <Avatar name={m.name} />
              {m.name}
            </button>
            <span data-label="Capacity">{m.capacity}</span>
            <span data-label="Holidays">
              {m.holidays} {m.holidays === 1 ? 'week' : 'weeks'}
            </span>
            <span data-label="Available">{sprints(availableFor(m, plan.sprints))}</span>
            <EditMenu name={m.name} edit={() => edit(m)} remove={() => remove(m)} />
          </div>
        ))}
        {!plan.members.length && (
          <div className="empty">
            <strong>Add team members to set capacity</strong>
            <button className="text-button" onClick={add}>
              <Plus />
              Add member
            </button>
          </div>
        )}
      </section>
      <p className="explanation">
        Each person contributes their capacity × ({displayAmount(plan.sprints)} sprints − holiday weeks ÷
        2). Changes apply to the selected quarter.
      </p>
    </>
  )
}

export function DependenciesView({
  plan,
  stats,
  add,
  edit,
  remove,
  decide,
  estimate,
}: Props<Dependency> & {
  estimate: (item: Dependency) => void
  decide: (d: Dependency, choice: Decision) => void
}) {
  const count = (status: Decision) => plan.dependencies.filter((d) => d.status === status).length
  return (
    <>
      <section className="panel details">
        <div>
          <h2>Accepted</h2>
          <b>{sprints(stats.reserved)}</b>
          <p>Reserved before objectives</p>
        </div>
        <div>
          <h2>Pending review</h2>
          <b>{count('pending')}</b>
          <p>{count('refused')} refused this quarter</p>
        </div>
        <div>
          <h2>Capacity for objectives</h2>
          <b>{sprints(stats.objectiveBudget)}</b>
          <p className={stats.remaining < 0 ? 'negative' : ''}>
            {stats.remaining < 0
              ? sprints(-stats.remaining) + ' over capacity'
              : 'After ' +
                sprints(stats.blocked) +
                ' blocked and ' +
                sprints(stats.reserved) +
                ' accepted'}
          </p>
        </div>
      </section>
      <section className="panel pool">
        <div className="table-controls">
          <h2>Incoming dependencies</h2>
        </div>
        <div className="dependency-grid table-head">
          <span>Request</span>
          <span>From</span>
          <span>Size</span>
          <span>Decision</span>
          <span />
        </div>
        {plan.dependencies.map((d) => (
          <div className="dependency-grid data-row" key={d.id}>
            <button className="item-title" onClick={() => edit(d)}>
              {d.title}
            </button>
            <span data-label="From">{d.from}</span>
            <span data-label="Size">
              <SizeButton item={d} onClick={() => estimate(d)} />
            </span>
            <div className="decision">
              {d.status === 'pending' ? (
                <>
                  <button className="button compact" onClick={() => decide(d, 'accepted')}>
                    <Check className="positive" />
                    Accept
                  </button>
                  <button className="button compact" onClick={() => decide(d, 'refused')}>
                    <X className="negative" />
                    Refuse
                  </button>
                </>
              ) : (
                <Menu
                  align="left"
                  label={'Change decision for ' + d.title}
                  up
                  buttonClass={'badge ' + d.status}
                  trigger={
                    <>
                      {d.status}
                      <ChevronDown />
                    </>
                  }
                >
                  {(close) => (
                    <>
                      {(['accepted', 'refused', 'pending'] as const).map((choice) => (
                        <button
                          key={choice}
                          onClick={() => {
                            close()
                            decide(d, choice)
                          }}
                        >
                          {choice}
                          {choice === d.status && <Check className="check" />}
                        </button>
                      ))}
                    </>
                  )}
                </Menu>
              )}
            </div>
            <EditMenu name={d.title} edit={() => edit(d)} remove={() => remove(d)} />
          </div>
        ))}
        {!plan.dependencies.length && (
          <div className="empty">
            <strong>No incoming dependencies</strong>
            <button className="text-button" onClick={add}>
              <Plus />
              Add dependency
            </button>
          </div>
        )}
      </section>
      <p className="explanation">
        Accepted requests always take priority. Pending and refused requests use no capacity.
      </p>
    </>
  )
}
