import { useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, GripVertical, Plus, X } from 'lucide-react'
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
import { summarize, teamProposal, sprints, type Objective, type Plan } from './planning'
import { Dialog, ObjectiveDescription, ObjectiveIcon, type Close } from './ui'

type PickProps = {
  item: Objective
  index: number
  last: boolean
  move: (from: number, to: number) => void
  remove: () => void
}
function Pick({ item, index, last, move, remove }: PickProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
  })
  return (
    <div
      ref={setNodeRef}
      className={'rank-row' + (isDragging ? ' dragging' : '')}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button
        {...attributes}
        {...listeners}
        className="grip"
        aria-label={'Reorder my pick ' + item.title}
      >
        <GripVertical size={17} />
      </button>
      <b className="rank-number">{index + 1}</b>
      <ObjectiveIcon name={item.icon} />
      <span className="rank-title">{item.title}</span>
      <div className="rank-controls">
        <button
          className="icon-button"
          disabled={!index}
          aria-label={'Move up ' + item.title}
          onClick={() => move(index, index - 1)}
        >
          <ArrowUp size={16} />
        </button>
        <button
          className="icon-button"
          disabled={last}
          aria-label={'Move down ' + item.title}
          onClick={() => move(index, index + 1)}
        >
          <ArrowDown size={16} />
        </button>
        <button className="icon-button" aria-label={'Unrank ' + item.title} onClick={remove}>
          <X size={16} />
        </button>
      </div>
      <ObjectiveDescription item={item} />
    </div>
  )
}

type Props = Close & {
  plan: Plan
  userId: string
  teamView: boolean
  busy: boolean
  error: ReactNode
  justSaved: boolean
  changeView: (teamView: boolean) => void
  save: (ranking: string[]) => void
  apply: (order: Objective[]) => void
}
export function RankingDialog({
  plan,
  userId,
  teamView,
  busy,
  error,
  justSaved,
  changeView,
  save,
  apply,
  onClose,
}: Props) {
  const { objectives, rankings = {} } = plan
  const saved = Object.hasOwn(rankings, userId) ? rankings[userId] : []
  const [draft, setDraft] = useState(saved)
  const dirty = saved.length !== draft.length || draft.some((id, i) => saved[i] !== id)
  const items = new Map(objectives.map((o) => [o.id, o]))
  const remaining = objectives.filter((o) => !draft.includes(o.id))
  const voters = Object.keys(rankings)
  const proposed = teamProposal(plan)
  const order = proposed.map((r) => r.item)
  const changed = proposed.some((row, i) => row.index !== i)
  const stats = summarize({ ...plan, objectives: order })
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  function move(from: number, to: number) {
    if (from >= 0 && to >= 0 && from !== to) setDraft(arrayMove(draft, from, to))
  }
  return (
    <Dialog title="Rank objectives" onClose={onClose}>
      <div className="rank-tabs">
        <button aria-pressed={!teamView} onClick={() => changeView(false)}>
          My ranking
        </button>
        <button aria-pressed={teamView} onClick={() => changeView(true)}>
          Team proposal <span className="count">{voters.length}</span>
        </button>
      </div>
      <div className="rank-body" key={teamView ? 'proposal' : 'personal'}>
        {error}
        {!teamView ? (
          <>
            <p>
              Pick your favorites in priority order, then drag to adjust. Saving your ranking leaves the
              shared plan unchanged.
            </p>
            {draft.length > 0 && (
              <>
                <div className="rank-heading row spread">
                  Ranked · {draft.length}
                  <button className="text-button" onClick={() => setDraft([])}>
                    Clear
                  </button>
                </div>
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={({ active, over }) => {
                    if (over) move(draft.indexOf(String(active.id)), draft.indexOf(String(over.id)))
                  }}
                >
                  <SortableContext items={draft} strategy={verticalListSortingStrategy}>
                    {draft.map((id, index) => (
                      <Pick
                        key={id}
                        item={items.get(id)!}
                        index={index}
                        last={index === draft.length - 1}
                        move={move}
                        remove={() => setDraft(draft.filter((v) => v !== id))}
                      />
                    ))}
                  </SortableContext>
                </DndContext>
              </>
            )}
            {remaining.length > 0 && (
              <>
                <div className="rank-heading row spread">
                  Unranked · {remaining.length}
                  <button
                    className="text-button"
                    onClick={() => setDraft([...draft, ...remaining.map((o) => o.id)])}
                  >
                    Add all
                  </button>
                </div>
                {remaining.map((item) => (
                  <div key={item.id} className="rank-row">
                    <button
                      className="add-pick"
                      aria-label={'Rank ' + item.title}
                      onClick={() => setDraft([...draft, item.id])}
                    >
                      <ObjectiveIcon name={item.icon} />
                      <span className="rank-title">{item.title}</span>
                      <span className={item.size == null ? 'rank-size unsized' : 'rank-size'}>
                        {item.size == null ? 'Unsized' : sprints(item.size)}
                      </span>
                      <Plus size={17} />
                    </button>
                    <ObjectiveDescription item={item} />
                  </div>
                ))}
              </>
            )}
          </>
        ) : (
          <>
            {justSaved && (
              <p className="positive">
                <Check size={16} /> {saved.length ? 'Ranking saved.' : 'Ranking withdrawn.'} The shared
                plan is unchanged.
              </p>
            )}
            {dirty && (
              <p className="negative">Your changes are unsaved. Return to My ranking to save them.</p>
            )}
            {voters.length === 0 ? (
              <div className="empty">
                <strong>No rankings yet</strong>
                <button className="text-button" onClick={() => changeView(false)}>
                  Rank objectives
                </button>
              </div>
            ) : (
              <>
                <p>
                  First choice earns {objectives.length} points, then one less per place. Unranked
                  objectives earn zero. Ties keep the current order.
                </p>
                <div className="proposal-info">
                  <strong>
                    {stats.count} of {order.length} fit
                    {stats.unsized > 0 && ' · ' + stats.unsized + ' unsized'}
                  </strong>{' '}
                  · {sprints(Math.abs(stats.remaining))} {stats.remaining < 0 ? 'over capacity' : 'left'}{' '}
                  · {voters.length} {voters.length === 1 ? 'voter' : 'voters'}
                </div>
                {proposed.map(({ item, index, points }, i) => (
                  <div key={item.id}>
                    {i === stats.cutoff && <div className="cutoff">Below the line</div>}
                    <div className="rank-row">
                      <b className="rank-number">{i + 1}</b>
                      <ObjectiveIcon name={item.icon} />
                      <span className="rank-title">{item.title}</span>
                      <span className={item.size == null ? 'rank-size unsized' : 'rank-size'}>
                        {item.size == null ? 'Unsized' : sprints(item.size)}
                      </span>
                      <strong className="points">
                        {points} {points === 1 ? 'pt' : 'pts'}
                      </strong>
                      <span
                        className={'rank-change ' + (index > i ? 'positive' : '')}
                        title={'Current priority ' + (index + 1)}
                      >
                        {index === i ? (
                          '—'
                        ) : (
                          <>
                            {index > i ? <ArrowUp size={13} /> : <ArrowDown size={13} />}
                            {Math.abs(index - i)}
                          </>
                        )}
                      </span>
                      <ObjectiveDescription item={item} />
                    </div>
                  </div>
                ))}
                <p>
                  {changed
                    ? 'Applying replaces the current order for everyone. You can adjust it manually afterwards.'
                    : 'This order already matches the shared plan.'}
                </p>
              </>
            )}
          </>
        )}
      </div>
      <footer>
        <button className="button" onClick={onClose}>
          Close
        </button>
        {teamView ? (
          <button
            className="button primary"
            disabled={!changed || dirty || busy}
            onClick={() => apply(order)}
          >
            Apply to plan
          </button>
        ) : (
          <button className="button primary" disabled={!dirty || busy} onClick={() => save(draft)}>
            {!draft.length && saved.length ? 'Withdraw ranking' : 'Save ranking'}
          </button>
        )}
      </footer>
    </Dialog>
  )
}
