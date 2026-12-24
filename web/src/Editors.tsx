import { useState } from 'react'
import { SizingFields, sizingChange } from './Sizing'
import { Dialog, Form, field, icons, ObjectiveIcon, type Close } from './ui'
import {
  quarterLabel,
  type Team,
  type Member,
  type Objective,
  type Dependency,
  type Plan,
  type Sizing,
  type SizingEdit,
} from './planning'

// Support plain HTTP on trusted local networks as well as HTTPS.
function newID() {
  const values = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(values, (n) => n.toString(16).padStart(2, '0')).join('')
}

export type Editor =
  | { kind: 'objective'; item?: Objective }
  | { kind: 'estimate'; item: Sizing }
  | { kind: 'member'; item?: Member }
  | { kind: 'dependency'; item?: Dependency }
  | { kind: 'length' }
  | { kind: 'delete'; list: 'objectives' | 'members' | 'dependencies'; id: string; name: string }

type Props = Close & {
  error: React.ReactNode
  busy: boolean
  team: Team
  plan: Plan
  quarter: string
  username: string
  save: (data?: Partial<Plan>, sizing?: SizingEdit) => void
}
function ObjectiveEditor({
  item,
  plan,
  team,
  quarter,
  save,
  error,
  username,
  ...rest
}: Props & { item?: Objective }) {
  const [icon, setIcon] = useState(item?.icon ?? 'target')
  const [copy, setCopy] = useState('')
  const originalIndex = item
    ? plan.objectives.findIndex((o) => o.id === item.id)
    : plan.objectives.length
  // Only offer the most recent version of an objective missing from this quarter.
  const pool = new Map<string, { objective: Objective; q: string }>()
  if (!item)
    for (const q of Object.keys(team.plans).sort().reverse()) {
      if (q === quarter) continue
      for (const o of team.plans[q].objectives) {
        if (!pool.has(o.id) && !plan.objectives.some((current) => current.id === o.id))
          pool.set(o.id, { objective: o, q })
      }
    }
  const initial = item ?? pool.get(copy)?.objective
  function saveObjective(form: FormData) {
    const value = {
      id: initial?.id ?? newID(),
      title: field(form, 'title'),
      size: item?.size ?? Number(field(form, 'size')),
      jira: field(form, 'jira'),
      icon,
    }
    const objectives = plan.objectives.filter((o) => o.id !== value.id)
    objectives.splice(Number(field(form, 'rank')) - 1, 0, value)
    save({ objectives }, sizingChange(form, value.id, item))
  }
  return (
    <Dialog title={item ? 'Edit objective' : 'Add objective'} onClose={rest.onClose}>
      <Form {...rest} submit={item ? 'Save changes' : 'Add objective'} onSave={saveObjective}>
        {error}
        {!!pool.size && (
          <label>
            Start from
            <select
              value={copy}
              onChange={(e) => {
                setCopy(e.target.value)
                setIcon(pool.get(e.target.value)?.objective.icon ?? 'target')
              }}
            >
              <option value="">New objective</option>
              {[...pool.values()].map(({ objective, q }) => (
                <option key={objective.id} value={objective.id}>
                  {quarterLabel(q)} · {objective.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Objective
          <input
            key={'t' + copy}
            name="title"
            data-focus
            required
            maxLength={180}
            pattern=".*\S.*"
            defaultValue={initial?.title}
            placeholder="What do you want to achieve?"
          />
        </label>
        <div className="icon-field">
          Icon
          <div className="icon-options">
            {icons.map((i) => (
              <button
                key={i.id}
                type="button"
                aria-label={i.label}
                aria-pressed={i.id === icon}
                title={i.label}
                onClick={() => setIcon(i.id)}
              >
                <ObjectiveIcon name={i.id} />
              </button>
            ))}
          </div>
        </div>
        <SizingFields
          key={'s' + copy}
          item={item}
          initial={item ? undefined : initial?.size}
          username={username}
        >
          <label>
            Priority
            <input
              required
              name="rank"
              type="number"
              min={1}
              max={plan.objectives.length + (item ? 0 : 1)}
              defaultValue={originalIndex + 1}
            />
          </label>
        </SizingFields>
        <label>
          <span>
            Jira link <small>(optional)</small>
          </span>
          <input
            key={'j' + copy}
            name="jira"
            type="url"
            pattern="https?://.+"
            title="Enter a full http or https URL"
            maxLength={2048}
            defaultValue={initial?.jira}
            placeholder="https://company.atlassian.net/browse/…"
          />
        </label>
      </Form>
    </Dialog>
  )
}

export function EditorDialog({ editor, ...props }: Props & { editor: Editor }) {
  const { busy, plan, save, onClose, quarter, error, username } = props
  const rest = { busy, onClose }
  switch (editor.kind) {
    case 'estimate': {
      const item = editor.item
      return (
        <Dialog title="Sprint estimates" onClose={onClose}>
          <Form
            {...rest}
            onSave={(form) => {
              const sizing = sizingChange(form, item.id, item)
              if (sizing) save(undefined, sizing)
              else onClose()
            }}
          >
            {error}
            <h3 className="estimate-title">{item.title}</h3>
            <SizingFields item={item} username={username} standalone />
          </Form>
        </Dialog>
      )
    }
    case 'objective':
      return <ObjectiveEditor item={editor.item} {...props} />
    case 'member': {
      const m = editor.item
      function submit(form: FormData) {
        const member = {
          id: m?.id ?? newID(),
          name: field(form, 'name'),
          capacity: Number(field(form, 'capacity')),
          holidays: Number(field(form, 'holidays')),
        }
        save({
          members: m ? plan.members.map((x) => (x.id === m.id ? member : x)) : [...plan.members, member],
        })
      }
      return (
        <Dialog title={m ? 'Edit member' : 'Add member'} onClose={onClose}>
          <Form {...rest} onSave={submit} submit={m ? 'Save changes' : 'Add member'}>
            {error}
            <label>
              Name
              <input
                name="name"
                required
                data-focus
                maxLength={80}
                pattern=".*\S.*"
                defaultValue={m?.name}
              />
            </label>
            <div className="pair">
              <label>
                Capacity (0–1)
                <input
                  name="capacity"
                  type="number"
                  step=".01"
                  min={0}
                  max={1}
                  defaultValue={m?.capacity ?? 1}
                  required
                />
              </label>
              <label>
                Holiday weeks
                <input
                  name="holidays"
                  type="number"
                  step=".01"
                  min={0}
                  max={plan.sprints * 2}
                  defaultValue={m?.holidays ?? 0}
                  required
                />
              </label>
            </div>
            <p>
              Use 1 for full capacity, 0.5 for half time or 0 for no availability. Holidays apply to{' '}
              {quarterLabel(quarter)}.
            </p>
          </Form>
        </Dialog>
      )
    }
    case 'dependency': {
      const d = editor.item
      function submit(form: FormData) {
        const dependency: Dependency = {
          id: d?.id ?? newID(),
          title: field(form, 'title'),
          size: d?.size ?? Number(field(form, 'size')),
          from: field(form, 'from'),
          status: field(form, 'status') as Dependency['status'],
        }
        save(
          {
            dependencies: d
              ? plan.dependencies.map((x) => (x.id === d.id ? dependency : x))
              : [...plan.dependencies, dependency],
          },
          sizingChange(form, dependency.id, d),
        )
      }
      return (
        <Dialog title={d ? 'Edit dependency' : 'Add dependency'} onClose={onClose}>
          <Form {...rest} onSave={submit} submit={d ? 'Save changes' : 'Add dependency'}>
            {error}
            <label>
              Request
              <input
                name="title"
                required
                data-focus
                maxLength={180}
                pattern=".*\S.*"
                defaultValue={d?.title}
              />
            </label>
            <label>
              Requesting team
              <input name="from" required maxLength={80} pattern=".*\S.*" defaultValue={d?.from} />
            </label>
            <SizingFields item={d} username={username}>
              <label>
                Decision
                <select name="status" defaultValue={d?.status ?? 'pending'}>
                  <option value="pending">Pending</option>
                  <option value="accepted">Accepted</option>
                  <option value="refused">Refused</option>
                </select>
              </label>
            </SizingFields>
          </Form>
        </Dialog>
      )
    }
    case 'length': {
      const min = Math.max(1, ...plan.members.map((m) => Math.ceil(m.holidays / 2)))
      return (
        <Dialog title="Quarter length" onClose={onClose}>
          <Form {...rest} onSave={(data) => save({ sprints: Number(field(data, 'sprints')) })}>
            {error}
            <label>
              Number of sprints
              <input
                required
                name="sprints"
                data-focus
                type="number"
                min={min}
                max={52}
                defaultValue={plan.sprints}
              />
            </label>
            <p>
              Each sprint lasts two weeks.{' '}
              {min > 1 ? 'Existing holidays require at least ' + min + ' sprints.' : ''}
            </p>
          </Form>
        </Dialog>
      )
    }
    case 'delete':
      return (
        <Dialog title="Confirm removal" onClose={onClose}>
          <Form
            {...rest}
            danger
            submit="Remove"
            onSave={() => save({ [editor.list]: plan[editor.list].filter((x) => x.id !== editor.id) })}
          >
            {error}
            <p>
              Remove <strong>{editor.name}</strong> from {quarterLabel(quarter)}? This will update the
              plan for everyone on this team.
            </p>
          </Form>
        </Dialog>
      )
  }
}
