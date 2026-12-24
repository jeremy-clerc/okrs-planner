import { useState, type ReactNode } from 'react'
import {
  automaticSprints,
  calendarPeriod,
  displayAmount,
  holidayLimit,
  periodDays,
  quarterLabel,
  sprints,
  summarize,
  weekLabel,
  type Plan,
} from './planning'
import { Dialog, Form, type Close } from './ui'

type Props = Close & {
  plan: Plan
  quarter: string
  busy: boolean
  error: ReactNode
  save: (data: Partial<Plan>) => void
}

export function PeriodEditor({ plan, quarter, save, busy, error, onClose }: Props) {
  const defaults = calendarPeriod(quarter)
  const [period, setPeriod] = useState(plan.period ?? { ...defaults, manual: true })
  const [count, setCount] = useState(String(displayAmount(plan.sprints)))
  const days = periodDays(period)
  const duration = automaticSprints(days)
  const selected = period.manual ? Number(count) : duration
  const maxHolidays = holidayLimit(selected, period)
  const conflict = plan.members.find((m) => m.holidays > maxHolidays)
  const issue =
    !Number.isFinite(days) || days < 1
      ? 'The end date must be on or after the start date.'
      : days > 728
        ? 'Choose a period up to 52 sprints long.'
        : period.manual && (!selected || selected < 0.01 || selected > 52)
          ? 'Choose a sprint count between 0.01 and 52.'
          : conflict
            ? conflict.name +
              ' has more holiday weeks than the selected period. Adjust their holidays or extend the period.'
            : ''
  const stats = summarize({ ...plan, sprints: selected })
  return (
    <Dialog title={'Quarter length · ' + quarterLabel(quarter)} onClose={onClose}>
      <Form
        busy={busy}
        disabled={!!issue}
        onClose={onClose}
        onSave={() => save({ period, sprints: selected })}
      >
        {error}
        <div className="pair date-inputs">
          <label>
            Start date
            <input
              type="date"
              name="start"
              value={period.start}
              required
              onChange={(e) => setPeriod({ ...period, start: e.target.value })}
            />
          </label>
          <label>
            End date
            <input
              type="date"
              name="end"
              min={period.start}
              value={period.end}
              required
              onChange={(e) => setPeriod({ ...period, end: e.target.value })}
            />
          </label>
        </div>
        <div className="row spread period-reset">
          <span>Both dates included</span>
          <button
            type="button"
            className="text-button"
            onClick={() => {
              setPeriod(defaults)
              setCount(String(automaticSprints(periodDays(defaults))))
            }}
          >
            Reset to calendar quarter
          </button>
        </div>
        <label>
          Sprint count
          <select
            value={period.manual ? 'manual' : 'auto'}
            onChange={(e) => setPeriod({ ...period, manual: e.target.value === 'manual' })}
          >
            <option value="auto">Automatic from dates</option>
            <option value="manual">Manual override</option>
          </select>
        </label>
        {period.manual && (
          <label>
            Number of sprints
            <input
              name="sprints"
              required
              type="number"
              step=".01"
              min=".01"
              max="52"
              value={count}
              onChange={(e) => setCount(e.target.value)}
            />
          </label>
        )}
        {issue ? (
          <p role="alert" className="negative">
            {issue}
          </p>
        ) : (
          <div className="block-totals" aria-live="polite">
            <div className="row spread">
              Calendar length<strong>{weekLabel(days)}</strong>
            </div>
            <div className="row spread">
              From dates<strong>{sprints(duration)}</strong>
            </div>
            <div className="row spread">
              Team capacity after holidays<strong>{sprints(stats.total)}</strong>
            </div>
            <div className="row spread">
              For objectives<strong>{sprints(stats.objectiveBudget)}</strong>
            </div>
          </div>
        )}
        <p>
          {period.manual
            ? 'The override sets the sprint count for capacity and blocked time. Switch back to automatic to follow the dates.'
            : 'A sprint is two weeks. We round down to the nearest half sprint, counting only complete weeks.'}
        </p>
      </Form>
    </Dialog>
  )
}
