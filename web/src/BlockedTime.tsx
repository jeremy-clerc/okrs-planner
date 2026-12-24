import { useState, type ReactNode } from 'react'
import { Clock3, Pencil, Plus, Trash2 } from 'lucide-react'
import {
  blockCost,
  defaultBlocks,
  sprints,
  summarize,
  type Plan,
  type Summary,
  type TimeBlock,
} from './planning'
import { Dialog, Form, type Close } from './ui'

function allocation(block: TimeBlock) {
  switch (block.unit) {
    case 'people':
      return block.amount + (block.amount === 1 ? ' person' : ' people')
    case 'percent':
      return block.amount + '%'
    case 'sprints':
      return sprints(block.amount)
  }
}

export function BlockedTime({ plan, stats, edit }: { plan: Plan; stats: Summary; edit: () => void }) {
  return (
    <section className="panel blocked-strip">
      <div className="blocked-heading row">
        <Clock3 size={17} />
        <h2>Blocked time</h2>
        <strong>{sprints(stats.blocked)}</strong>
      </div>
      <div className="blocked-topics">
        {plan.blocks?.length ? (
          plan.blocks.map((block, i) => (
            <span key={i} title={sprints(blockCost(block, stats.total, plan.sprints))}>
              {block.name} <strong>{allocation(block)}</strong>
            </span>
          ))
        ) : (
          <span>No time reserved</span>
        )}
      </div>
      <button className="text-button" aria-label="Edit blocked time" onClick={edit}>
        <Pencil size={14} />
        Edit
      </button>
    </section>
  )
}

type Props = Close & { plan: Plan; save: (blocks: TimeBlock[]) => void; busy: boolean; error: ReactNode }
export function BlockedTimeDialog({ plan, save, busy, error, onClose }: Props) {
  const [rows, setRows] = useState(() =>
    (plan.blocks ?? []).map((b) => ({ ...b, amount: String(b.amount) })),
  )
  const blocks = rows.map((b) => ({ ...b, name: b.name.trim(), amount: Number(b.amount) }))
  const stats = summarize({ ...plan, blocks })
  function update(i: number, change: Partial<(typeof rows)[number]>) {
    setRows(rows.map((b, index) => (i === index ? { ...b, ...change } : b)))
  }
  return (
    <Dialog title="Blocked time" onClose={onClose}>
      <Form busy={busy} onClose={onClose} onSave={() => save(blocks)}>
        {error}
        <p>
          One full-time person reserves {sprints(plan.sprints)}. Each percentage uses the full{' '}
          {sprints(stats.total)} of team capacity after holidays.
        </p>
        <div className="block-editor">
          {rows.map((row, i) => (
            <div className="block-row" key={i}>
              <label>
                Category
                <input
                  aria-label={'Category ' + (i + 1)}
                  required
                  pattern=".*\S.*"
                  maxLength={60}
                  placeholder="e.g. Training"
                  value={row.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                />
              </label>
              <label>
                Amount
                <input
                  aria-label={'Amount for ' + row.name}
                  required
                  type="number"
                  step=".01"
                  min={0}
                  max={row.unit === 'percent' ? 100 : 10000}
                  value={row.amount}
                  onChange={(e) => update(i, { amount: e.target.value })}
                />
              </label>
              <label>
                Unit
                <select
                  aria-label={'Unit for ' + row.name}
                  value={row.unit}
                  onChange={(e) => update(i, { unit: e.target.value as TimeBlock['unit'] })}
                >
                  <option value="people">People</option>
                  <option value="percent">% of team</option>
                  <option value="sprints">Sprints</option>
                </select>
              </label>
              <button
                type="button"
                className="icon-button"
                aria-label={'Remove ' + row.name}
                onClick={() => setRows(rows.filter((_, index) => index !== i))}
              >
                <Trash2 size={16} />
              </button>
              <span className="block-cost">
                {sprints(blockCost(blocks[i], stats.total, plan.sprints))}
              </span>
            </div>
          ))}
          <div className="row spread block-commands">
            <button
              type="button"
              className="text-button"
              onClick={() => setRows([...rows, { name: '', amount: '1', unit: 'sprints' }])}
            >
              <Plus size={16} />
              Add category
            </button>
            <button
              type="button"
              className="text-button"
              onClick={() => setRows(defaultBlocks().map((b) => ({ ...b, amount: String(b.amount) })))}
            >
              Restore defaults
            </button>
          </div>
        </div>
        <div className="block-totals" aria-live="polite">
          <div className="row spread">
            Blocked time<strong>{sprints(stats.blocked)}</strong>
          </div>
          <div className="row spread">
            Accepted dependencies<strong>{sprints(stats.reserved)}</strong>
          </div>
          <div className="row spread">
            For objectives<strong>{sprints(stats.objectiveBudget)}</strong>
          </div>
          {stats.remaining < 0 && (
            <p className="negative">{sprints(-stats.remaining)} over team capacity.</p>
          )}
        </div>
      </Form>
    </Dialog>
  )
}
