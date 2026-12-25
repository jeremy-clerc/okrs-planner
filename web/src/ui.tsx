import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import {
  BookOpen,
  ChartNoAxesColumn,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Database,
  Gauge,
  Globe,
  Layers,
  CalendarDays,
  Pencil,
  Plus,
  Rocket,
  ShieldCheck,
  Sparkles,
  Target,
  Workflow,
  X,
  Zap,
} from 'lucide-react'
import { quarterLabel, type Objective, type TeamRef } from './planning'

type Child = { children: ReactNode }
export type Close = { onClose: () => void }
export const icons = [
  { id: 'rocket', label: 'Launch', shape: Rocket },
  { id: 'gauge', label: 'Performance', shape: Gauge },
  { id: 'shield', label: 'Security', shape: ShieldCheck },
  { id: 'chart', label: 'Analytics', shape: ChartNoAxesColumn },
  { id: 'workflow', label: 'Process', shape: Workflow },
  { id: 'database', label: 'Database', shape: Database },
  { id: 'book', label: 'Documentation', shape: BookOpen },
  { id: 'sparkles', label: 'Innovation', shape: Sparkles },
  { id: 'target', label: 'Goal', shape: Target },
  { id: 'zap', label: 'Power', shape: Zap },
  { id: 'globe', label: 'Web', shape: Globe },
]
export function ObjectiveIcon({ name }: { name: string }) {
  const icon = icons.find((i) => i.id === name) ?? icons[8]
  return (
    <span className={'objective-icon ' + icon.id}>
      <icon.shape size={18} />
    </span>
  )
}

export function ObjectiveDescription({ item }: { item: Pick<Objective, 'title' | 'description'> }) {
  if (!item.description) return null
  return (
    <details className="objective-description">
      <summary aria-label={'Description for ' + item.title}>
        <ChevronDown size={15} />
        <span>{item.description}</span>
        <strong>Description</strong>
      </summary>
      <div>{item.description}</div>
    </details>
  )
}

export function Avatar({ name }: { name: string }) {
  const parts = name.split(/\s+/)
  const initials = parts.length === 1 ? name.slice(0, 2) : parts[0][0] + parts.at(-1)![0]
  return (
    <span
      className={'avatar color' + Array.from(name).reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 7, 0)}
      title={name}
    >
      {initials.toUpperCase()}
    </span>
  )
}

export function Menu({
  label,
  trigger,
  children,
  buttonClass = 'icon-button',
  align = 'right',
  up = false,
  active,
}: {
  label: string
  trigger: ReactNode
  children: (close: () => void) => ReactNode
  buttonClass?: string
  align?: 'left' | 'right'
  up?: boolean
  active?: boolean
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    function outside(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [open])
  return (
    <div
      ref={ref}
      className="menu"
      onBlur={(e) => {
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
      }}
    >
      <button
        className={buttonClass + (open || active ? ' active' : '')}
        aria-expanded={open}
        aria-label={label}
        onClick={() => setOpen(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div
          className={
            'popover ' +
            align +
            (up && (ref.current?.getBoundingClientRect().bottom ?? 0) > window.innerHeight - 225
              ? ' above'
              : '')
          }
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  )
}

export function Teams({
  current,
  teams,
  onChange,
  onCreate,
  onRename,
}: {
  current: TeamRef
  teams: TeamRef[]
  onChange: (id: string) => void
  onCreate: () => void
  onRename: () => void
}) {
  return (
    <Menu
      buttonClass="team-select"
      label="Switch team"
      align="left"
      trigger={
        <>
          <Layers size={18} />
          <span>{current.name}</span>
          <ChevronDown size={15} />
        </>
      }
    >
      {(close) => (
        <>
          <div className="menu-caption">Teams</div>
          <div className="team-list">
            {teams.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  onChange(t.id)
                  close()
                }}
              >
                <Layers />
                {t.name}
                {t.id === current.id && <Check className="check" />}
              </button>
            ))}
          </div>
          <hr />
          <button
            onClick={() => {
              close()
              onRename()
            }}
          >
            <Pencil />
            Rename team
          </button>
          <button
            onClick={() => {
              close()
              onCreate()
            }}
          >
            <Plus />
            Create team
          </button>
        </>
      )}
    </Menu>
  )
}

export function QuarterPicker({ value, change }: { value: string; change: (quarter: string) => void }) {
  const [year, setYear] = useState(Number(value.slice(0, 4)))
  return (
    <Menu
      label="Select quarter"
      align="left"
      buttonClass="button quarter-select"
      trigger={
        <>
          <CalendarDays />
          {quarterLabel(value)}
          <ChevronDown size={14} />
        </>
      }
    >
      {(close) => (
        <div className="quarters">
          <div className="row spread">
            <button
              className="icon-button"
              disabled={year <= 1900}
              aria-label="Previous year"
              onClick={() => setYear(year - 1)}
            >
              <ChevronLeft />
            </button>
            <strong>{year}</strong>
            <button
              className="icon-button"
              disabled={year >= 2199}
              aria-label="Next year"
              onClick={() => setYear(year + 1)}
            >
              <ChevronRight />
            </button>
          </div>
          <div className="quarter-grid">
            {[1, 2, 3, 4].map((q) => {
              const key = year + '-Q' + q
              return (
                <button
                  key={q}
                  className={value === key ? 'selected' : ''}
                  onClick={() => {
                    change(key)
                    close()
                  }}
                >
                  Q{q}
                  <small>{['Jan – Mar', 'Apr – Jun', 'Jul – Sep', 'Oct – Dec'][q - 1]}</small>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </Menu>
  )
}

export function Dialog({ title, children, onClose }: { title: string } & Child & Close) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-focus]')?.focus()
    return () => dialog.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        onClose()
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose()
      }}
    >
      <div className="dialog-content">
        <header className="spread row">
          <h2>{title}</h2>
          <button className="icon-button" aria-label="Close" onClick={onClose}>
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function Form({
  children,
  onClose,
  onSave,
  busy,
  submit = 'Save changes',
  danger = false,
  disabled = false,
}: Child &
  Close & {
    onSave: (form: FormData) => void
    busy: boolean
    submit?: string
    danger?: boolean
    disabled?: boolean
  }) {
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!busy && !disabled) onSave(new FormData(event.currentTarget))
  }
  return (
    <form onSubmit={save}>
      <div className="fields">{children}</div>
      <footer>
        <button type="button" className="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="submit"
          className={'button ' + (danger ? 'danger' : 'primary')}
          disabled={busy || disabled}
        >
          {busy ? 'Saving…' : submit}
        </button>
      </footer>
    </form>
  )
}

export const field = (form: FormData, key: string) => String(form.get(key) ?? '').trim()
