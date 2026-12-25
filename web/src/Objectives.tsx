import { useState, type CSSProperties } from 'react'
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  CircleCheck,
  CircleHelp,
  CircleMinus,
  Ellipsis,
  GripVertical,
  ListFilter,
  ListOrdered,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react'
import { jiraKey, sprints, type Objective, type ObjectiveStatus, type Summary } from './planning'
import { SizeButton } from './Sizing'
import { Menu, ObjectiveDescription, ObjectiveIcon } from './ui'

export function Jira({ url }: { url: string }) {
  if (!url) return <span className="muted">—</span>
  return (
    <a
      className="jira-link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={url}
    >
      <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true">
        <path d="M22 2H11a5 5 0 0 0 5 5h2v2a5 5 0 0 0 5 5V3a1 1 0 0 0-1-1" fill="#2684ff" />
        <path d="M17 7H6a5 5 0 0 0 5 5h2v2a5 5 0 0 0 5 5V8a1 1 0 0 0-1-1" fill="#1468ec" />
        <path d="M12 12H1a5 5 0 0 0 5 5h2v2a5 5 0 0 0 5 5V13a1 1 0 0 0-1-1" fill="#154db0" />
      </svg>
      <span>{jiraKey(url)}</span>
      <ArrowUpRight size={13} />
    </a>
  )
}

type Actions = {
  estimate: (o: Objective) => void
  edit: (o: Objective) => void
  remove: (o: Objective) => void
}
type RowProps = Actions & {
  item: Objective
  index: number
  status: ObjectiveStatus
  move: (from: number, to: number) => void
  last: boolean
  draggable: boolean
}
function ObjectiveRow({ item, index, status, estimate, edit, remove, move, last, draggable }: RowProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled: !draggable,
  })
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 3 : undefined,
  }
  return (
    <div
      className={'objective-grid item' + (isDragging ? ' dragging' : '')}
      ref={setNodeRef}
      style={style}
      role="row"
    >
      <div role="cell" className="priority">
        <button
          {...attributes}
          {...listeners}
          aria-label={'Reorder ' + item.title}
          disabled={!draggable}
          className="grip"
          title={draggable ? 'Drag to reprioritize' : 'Clear filters to drag'}
        >
          <GripVertical size={18} />
        </button>
        <span>{index + 1}</span>
      </div>
      <div role="cell" className="title-cell">
        <button className="item-title" onClick={() => edit(item)}>
          <ObjectiveIcon name={item.icon} />
          {item.title}
        </button>
        <ObjectiveDescription item={item} />
      </div>
      <div role="cell" className="jira-cell">
        <Jira url={item.jira} />
      </div>
      <div role="cell" className="size-cell">
        <SizeButton item={item} onClick={() => estimate(item)} />
      </div>
      <div role="cell" className="status-cell">
        <span
          className={
            'badge ' + (status === 'Unsized' ? 'unsized' : status === 'In plan' ? 'accepted' : 'below')
          }
        >
          {status === 'Unsized' ? (
            <CircleHelp />
          ) : status === 'In plan' ? (
            <CircleCheck />
          ) : (
            <CircleMinus />
          )}
          {status}
        </span>
      </div>
      <div role="cell" className="actions">
        <Menu label={'Actions for ' + item.title} up trigger={<Ellipsis size={19} />}>
          {(close) => (
            <>
              <button
                onClick={() => {
                  close()
                  edit(item)
                }}
              >
                <Pencil />
                Edit objective
              </button>
              <button
                onClick={() => {
                  close()
                  move(index, index - 1)
                }}
                disabled={index === 0}
              >
                <ArrowUp />
                Move up
              </button>
              <button
                onClick={() => {
                  close()
                  move(index, index + 1)
                }}
                disabled={last}
              >
                <ArrowDown />
                Move down
              </button>
              <hr />
              <button
                className="negative"
                onClick={() => {
                  close()
                  remove(item)
                }}
              >
                <Trash2 />
                Remove
              </button>
            </>
          )}
        </Menu>
      </div>
    </div>
  )
}

const filters = ['All objectives', 'In plan', 'Below the line', 'Unsized'] as const
type Filter = (typeof filters)[number]

export function Objectives({
  items,
  stats,
  edit,
  estimate,
  remove,
  add,
  reorder,
  rank,
  busy,
}: Actions & {
  items: Objective[]
  stats: Summary
  add: () => void
  reorder: (items: Objective[]) => void
  rank: () => void
  busy: boolean
}) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<Filter>('All objectives')
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const search = query.trim().toLowerCase()
  const filtered = filter !== filters[0] || !!search
  const visible = items
    .map((item, index) => ({ item, index }))
    .filter(
      ({ item, index }) =>
        (filter === filters[0] || filter === stats.statuses[index]) &&
        (!search ||
          [item.title, item.jira, item.description].some((text) =>
            text?.toLowerCase().includes(search),
          )),
    )
  function move(from: number, to: number) {
    if (!busy && from !== to && from >= 0 && to >= 0) reorder(arrayMove(items, from, to))
  }
  return (
    <section className="panel pool">
      <div className="table-controls row spread">
        <div className="pool-heading row">
          <h2 className="row">
            Objective pool <span className="count">{items.length}</span>
          </h2>
          {!!items.length && (
            <button className="text-button rank-open" onClick={rank}>
              <ListOrdered size={16} />
              Rank objectives
            </button>
          )}
        </div>
        <div className="tools row">
          <label className="search">
            <Search size={16} />
            <input
              aria-label="Search objectives"
              placeholder="Search objectives..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button className="icon-button" aria-label="Clear search" onClick={() => setQuery('')}>
                <X size={15} />
              </button>
            )}
          </label>
          <Menu
            label="Filter objectives"
            active={filter !== filters[0]}
            buttonClass="button compact"
            trigger={
              <>
                <ListFilter />
                {filter === filters[0] ? 'Filter' : filter}
              </>
            }
          >
            {(close) => (
              <>
                {filters.map((f) => (
                  <button
                    key={f}
                    onClick={() => {
                      setFilter(f)
                      close()
                    }}
                  >
                    {f}
                    {filter === f && <Check className="check" />}
                  </button>
                ))}
              </>
            )}
          </Menu>
        </div>
      </div>
      <div role="table" aria-label="Objective priorities">
        <div className="objective-grid table-head" role="row">
          {['Priority', 'Objective', 'Jira', 'Size', 'Status', ''].map((col) => (
            <div key={col} role="columnheader">
              {col}
            </div>
          ))}
        </div>
        <DndContext
          autoScroll={{ threshold: { x: 0.03, y: 0.06 }, acceleration: 7 }}
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={({ active, over }) => {
            if (over)
              move(
                items.findIndex((o) => o.id === active.id),
                items.findIndex((o) => o.id === over.id),
              )
          }}
        >
          <SortableContext
            items={visible.map(({ item }) => item)}
            strategy={verticalListSortingStrategy}
          >
            {visible.map(({ item, index }) => (
              <div key={item.id} role="rowgroup">
                {index === stats.cutoff && !filtered && (
                  <div className="cutoff" role="row">
                    <span role="cell">
                      Capacity limit · {sprints(Math.max(0, stats.remaining))} left
                    </span>
                  </div>
                )}
                <ObjectiveRow
                  item={item}
                  index={index}
                  status={stats.statuses[index]}
                  edit={edit}
                  estimate={estimate}
                  remove={remove}
                  move={move}
                  last={index === items.length - 1}
                  draggable={!filtered && !busy}
                />
              </div>
            ))}
          </SortableContext>
        </DndContext>
      </div>
      {visible.length === 0 && (
        <div className="empty">
          {filtered ? (
            <>
              <strong>No matching objectives</strong>
              <button
                className="text-button"
                onClick={() => {
                  setQuery('')
                  setFilter(filters[0])
                }}
              >
                Clear filters
              </button>
            </>
          ) : (
            <>
              <strong>No objectives for this quarter</strong>
              <button className="text-button" onClick={add}>
                <Plus />
                Choose ideas
              </button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
