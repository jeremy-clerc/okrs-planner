import { useState, type ReactNode } from 'react'
import { ArrowRight, Heart, Lightbulb, Plus, Search, X } from 'lucide-react'
import { DraftFields, JiraField } from './Editors'
import { Jira } from './Objectives'
import { optionalEstimate } from './Sizing'
import { EditMenu } from './TeamViews'
import { preferredIdeas, quarterLabel, type Idea, type IdeaEdit, type Plan } from './planning'
import { Dialog, Form, field, ObjectiveDescription, type Close } from './ui'

type Props = {
  ideas: Idea[]
  userId: string
  quarter: string
  edit: (idea?: Idea) => void
  remove: (idea: Idea) => void
  moveMany: (ideas: Idea[]) => void
  promote: (idea: Idea) => void
  save: (change: IdeaEdit) => void
}

export function Ideas({ ideas, userId, quarter, edit, remove, promote, moveMany, save }: Props) {
  const [query, setQuery] = useState('')
  const [mine, setMine] = useState(false)
  const search = query.trim().toLowerCase()
  const [selection, setSelected] = useState<string[]>()
  const ordered = preferredIdeas(ideas, userId)
  const picks = ordered.filter(({ idea }) => selection?.includes(idea.id)).map(({ idea }) => idea)
  // Leave selection mode when the chosen ideas have moved or been removed.
  const selected = selection?.length && !picks.length ? undefined : selection
  const visible = ordered.filter(
    ({ idea, preferred }) =>
      (!mine || preferred) &&
      (!search ||
        [idea.title, idea.description, idea.jira].some((text) => text?.toLowerCase().includes(search))),
  )
  return (
    <>
      <p className="ideas-intro">
        Shared across quarters. Mark your favorites to help the team decide what to move into{' '}
        <strong>{quarterLabel(quarter)}</strong>.
      </p>
      <section className="panel idea-pool">
        <div className="table-controls row spread">
          <div className="row idea-heading">
            <h2 className="row">
              Most preferred <span className="count">{visible.length}</span>
            </h2>
            {ideas.length > 1 && !selected && (
              <button className="text-button" onClick={() => setSelected([])}>
                Select multiple
              </button>
            )}
          </div>
          <div className="tools row">
            <label className="search">
              <Search size={16} />
              <input
                aria-label="Search ideas"
                value={query}
                placeholder="Search ideas..."
                onChange={(e) => setQuery(e.target.value)}
              />
              {query && (
                <button className="icon-button" aria-label="Clear search" onClick={() => setQuery('')}>
                  <X size={15} />
                </button>
              )}
            </label>
            <button
              className="button compact preference"
              aria-pressed={mine}
              onClick={() => setMine(!mine)}
            >
              <Heart /> My favorites
            </button>
          </div>
        </div>
        {selected && (
          <div className="row spread selection">
            <button className="text-button" onClick={() => setSelected(undefined)}>
              Cancel
            </button>
            <button
              className="button compact primary"
              disabled={!picks.length}
              onClick={() => moveMany(picks)}
            >
              Move selected ({picks.length}) <ArrowRight />
            </button>
          </div>
        )}
        {visible.map(({ idea, count, preferred }) => (
          <article className="idea-row" key={idea.id}>
            <button
              className="button preference"
              aria-pressed={preferred}
              aria-label={'Prefer ' + idea.title}
              title={preferred ? 'Remove preference' : 'Prefer this idea'}
              onClick={() => save({ action: preferred ? 'unprefer' : 'prefer', id: idea.id })}
            >
              <Heart /> {count}
            </button>
            <div className="idea-copy">
              <button className="item-title" onClick={() => edit(idea)}>
                {idea.title}
              </button>
              <ObjectiveDescription item={idea} />
            </div>
            {idea.jira && <Jira url={idea.jira} />}
            {selected ? (
              <label className="select-idea row">
                <input
                  type="checkbox"
                  aria-label={'Select ' + idea.title}
                  checked={selected.includes(idea.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, idea.id]
                        : selected.filter((id) => id !== idea.id),
                    )
                  }
                />
                Select
              </label>
            ) : (
              <button className="text-button move-idea" onClick={() => promote(idea)}>
                Move to objectives <ArrowRight size={16} />
              </button>
            )}
            <EditMenu name={idea.title} edit={() => edit(idea)} remove={() => remove(idea)} />
          </article>
        ))}
        {!visible.length && (
          <div className="empty">
            {ideas.length ? (
              <>
                <strong>No matching ideas</strong>
                <button
                  className="text-button"
                  onClick={() => {
                    setMine(false)
                    setQuery('')
                  }}
                >
                  Clear filters
                </button>
              </>
            ) : (
              <>
                <Lightbulb className="idea-bulb" size={40} />
                <strong>What should the team explore?</strong>
                <p>Start with a title. You can add estimates when you move it to the plan.</p>
                <button className="text-button" onClick={() => edit()}>
                  <Plus size={16} /> Add an idea
                </button>
              </>
            )}
          </div>
        )}
      </section>
    </>
  )
}

export type IdeaPopup = { kind: 'idea'; item?: Idea } | { kind: 'removeIdea'; item: Idea }

export function IdeaDialog({
  modal,
  busy,
  error,
  onClose,
  save,
}: Close & { modal: IdeaPopup; busy: boolean; error: ReactNode; save: Props['save'] }) {
  const item = modal.item
  if (modal.kind === 'removeIdea')
    return (
      <Dialog title="Remove idea" onClose={onClose}>
        <Form
          busy={busy}
          onClose={onClose}
          danger
          submit="Remove"
          onSave={() => save({ action: 'remove', id: modal.item.id })}
        >
          {error}
          <p>
            Remove <strong>{modal.item.title}</strong> and its preferences from this team's pool?
          </p>
        </Form>
      </Dialog>
    )
  return (
    <Dialog title={item ? 'Edit idea' : 'Add idea'} onClose={onClose}>
      <Form
        busy={busy}
        onClose={onClose}
        submit={item ? 'Save changes' : 'Add idea'}
        onSave={(form) =>
          save({
            action: item ? 'edit' : 'create',
            id: item?.id,
            title: field(form, 'title'),
            description: field(form, 'description'),
            jira: field(form, 'jira'),
          })
        }
      >
        {error}
        <DraftFields label="Idea" initial={item} />
        <JiraField initial={item} />
      </Form>
    </Dialog>
  )
}

export function MoveIdeasDialog({
  ideas,
  plan,
  quarter,
  busy,
  error,
  onClose,
  save,
}: Close & {
  ideas: Idea[]
  plan: Plan
  quarter: string
  busy: boolean
  error: ReactNode
  save: (changes: Partial<Plan>) => void
}) {
  return (
    <Dialog title={'Move to ' + quarterLabel(quarter)} onClose={onClose}>
      <Form
        busy={busy}
        onClose={onClose}
        submit="Move to objectives"
        onSave={(form) => {
          const additions = ideas.map(({ id, title, description, jira }) => ({
            id,
            title,
            description,
            jira,
            icon: 'target',
            size: optionalEstimate(form, id),
          }))
          save({ objectives: [...plan.objectives, ...additions] })
        }}
      >
        {error}
        <p>
          These ideas join the end of the plan in preference order. Estimates are optional. Leave any
          field blank to estimate later.
        </p>
        {ideas.map((idea, index) => (
          <label key={idea.id} className="batch-estimate">
            <span>
              {plan.objectives.length + index + 1}. {idea.title}
            </span>
            <input
              data-focus={index === 0 ? '' : undefined}
              type="number"
              name={idea.id}
              min=".01"
              max="10000"
              step=".01"
              placeholder="Sprints"
            />
          </label>
        ))}
        <p>
          Unsized objectives stay out of capacity calculations. Estimates round to the nearest half
          sprint.
        </p>
      </Form>
    </Dialog>
  )
}
