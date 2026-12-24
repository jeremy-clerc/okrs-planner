import type { Account } from './api'
import { useState, type ReactNode } from 'react'
import { PencilLine, UsersRound } from 'lucide-react'
import { roundedMean, sprints, type Sizing, type SizingEdit } from './planning'
import { Avatar, field } from './ui'

export function SizeButton({ item, onClick }: { item: Sizing; onClick: () => void }) {
  const count = Object.keys(item.estimates ?? {}).length
  const label = item.override
    ? 'Manual override'
    : count
      ? count + (count === 1 ? ' estimate' : ' estimates')
      : 'Add estimate'
  return (
    <button
      type="button"
      className="estimate-button"
      aria-label={'Estimate ' + item.title}
      title={label + ' · View estimates'}
      onClick={onClick}
    >
      {sprints(item.size)}
      {item.override ? (
        <small>Manual</small>
      ) : count > 0 ? (
        <span>
          <UsersRound size={12} />
          {count}
        </span>
      ) : (
        <PencilLine size={13} />
      )}
    </button>
  )
}

export function sizingChange(form: FormData, id: string, item?: Sizing): SizingEdit | undefined {
  const estimate = field(form, 'size')
  const manual = field(form, 'override')
  const change: SizingEdit = { id }
  if (estimate) change.estimate = Number(estimate)
  if (manual && Number(manual) !== item?.override) change.override = Number(manual)
  if (!manual && item?.override != null) change.clearOverride = true
  return change.estimate || change.override || change.clearOverride ? change : undefined
}

type Props = {
  account: Account
  names?: Record<string, string>
  item?: Sizing
  initial?: number
  children?: ReactNode
  standalone?: boolean
}

export function SizingFields({ account, names, item, initial, children, standalone }: Props) {
  function displayName(id: string) {
    if (id === account.userId) return account.username || 'You'
    return names && Object.hasOwn(names, id) ? names[id] : id
  }
  const votes = new Map(Object.entries(item?.estimates ?? {}))
  const own = votes.get(account.userId)
  const [input, setInput] = useState(String(own ?? initial ?? ''))
  const [manual, setManual] = useState(item?.override != null)
  const [override, setOverride] = useState(String(item?.override ?? ''))
  if (input && Number(input) > 0) votes.set(account.userId, Number(input))
  const average = roundedMean([...votes.values()])
  const effective = manual ? Number(override) || undefined : (average ?? item?.size)
  const requireEstimate =
    !item || own != null || (!manual && (standalone || !!item.override) && !votes.size)
  return (
    <div className="sizing">
      <div className={children ? 'pair' : ''}>
        <label>
          Your estimate (sprints)
          <input
            data-focus={standalone ? '' : undefined}
            name="size"
            type="number"
            step=".01"
            min=".01"
            max="10000"
            placeholder="e.g. 3"
            required={requireEstimate}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        {children}
      </div>
      <div className="estimate-summary">
        <div className="row spread">
          <strong>
            Plan size <b>{effective ? sprints(effective) : '—'}</b>
          </strong>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setManual(!manual)
              if (!manual && !override) setOverride(String(average ?? item?.size ?? ''))
            }}
          >
            {manual ? 'Use average' : 'Override'}
          </button>
        </div>
        {manual && (
          <label>
            Manual size (sprints)
            <input
              name="override"
              type="number"
              required
              min=".01"
              step=".01"
              max="10000"
              value={override}
              onChange={(e) => setOverride(e.target.value)}
            />
          </label>
        )}
        <p>
          {average
            ? 'Team average rounded to 0.5 · ' + sprints(average)
            : 'Estimates are averaged and rounded to the nearest half sprint.'}
        </p>
        {votes.size > 0 && (
          <details open={standalone}>
            <summary>
              {votes.size} {votes.size === 1 ? 'estimate' : 'estimates'}
            </summary>
            <div className="voters">
              {[...votes].map(([id, value]) => (
                <div className="row" key={id}>
                  <Avatar name={displayName(id)} />
                  <span>
                    {displayName(id)}
                    {id && id === account.userId ? ' (you)' : ''}
                  </span>
                  <strong>{sprints(value)}</strong>
                </div>
              ))}
            </div>
          </details>
        )}
      </div>
    </div>
  )
}
