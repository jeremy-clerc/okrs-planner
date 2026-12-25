import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  CircleHelp,
  ChevronDown,
  Download,
  GitPullRequest,
  LayoutDashboard,
  Lightbulb,
  LogOut,
  Plus,
  UserRound,
  UsersRound,
  X,
} from 'lucide-react'
import '@fontsource-variable/inter'
import './styles.css'
import { api, APIError, type Account } from './api'
import { SignIn } from './SignIn'
import {
  currentQuarter,
  exportCSV,
  planFor,
  summarize,
  type IdeaEdit,
  type Idea,
  type Plan,
  type SizingEdit,
  type Team,
  type TeamRef,
} from './planning'
import { Avatar, Dialog, Form, Menu, Teams, QuarterPicker, field } from './ui'
import { EditorDialog, type Editor } from './Editors'
import { BlockedTime, BlockedTimeDialog } from './BlockedTime'
import { Overview } from './Overview'
import { RankingDialog } from './Ranking'
import { Ideas, IdeaDialog, MoveIdeasDialog, type IdeaPopup } from './Ideas'
import { Objectives } from './Objectives'
import { CapacityView, DependenciesView } from './TeamViews'

const tabs = [
  {
    id: 'planner',
    name: 'Planner',
    title: 'Quarterly plan',
    icon: LayoutDashboard,
    action: 'Choose ideas',
    kind: 'choose',
  },
  {
    id: 'ideas',
    name: 'Ideas',
    title: 'Pool of ideas',
    icon: Lightbulb,
    action: 'Add idea',
    kind: 'idea',
  },
  {
    id: 'capacity',
    name: 'Team capacity',
    title: 'Team capacity',
    icon: UsersRound,
    action: 'Add member',
    kind: 'member',
  },
  {
    id: 'dependencies',
    name: 'Dependencies',
    title: 'Dependencies',
    icon: GitPullRequest,
    action: 'Add dependency',
    kind: 'dependency',
  },
] as const

type Tab = (typeof tabs)[number]
type Operation = () => Promise<Team>
type Popup =
  | Editor
  | IdeaPopup
  | { kind: 'moveIdeas'; ideas: Idea[] }
  | { kind: 'blocks' }
  | { kind: 'ranking'; teamView: boolean; justSaved?: boolean }
  | { kind: 'newTeam' }
  | { kind: 'rename' }
  | { kind: 'help' }

function App() {
  const [team, setTeam] = useState<Team>()
  const [teams, setTeams] = useState<TeamRef[]>([])
  const [account, setAccount] = useState<Account>({ username: '', userId: '', oidc: false })
  const { username, userId, oidc } = account
  const [signIn, setSignIn] = useState(false)
  function setDemoName(name: string) {
    setAccount({ username: name, userId: name, oidc: false })
  }
  const [tab, setTab] = useState<Tab>(tabs[0])
  const [quarter, setQuarter] = useState(() => localStorage.getItem('quarter') || currentQuarter())
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [modal, setModal] = useState<Popup>()
  const [moved, setMoved] = useState('')
  const [profile, setProfile] = useState(false)
  const pending = useRef<Operation | null>(null)
  const sequence = useRef(0)

  function setCurrent(next: Team) {
    localStorage.setItem('team', next.id)
    setTeam(next)
    setTeams((list) =>
      [
        ...list.filter((t) => t.id !== next.id),
        { id: next.id, name: next.name, revision: next.revision },
      ].sort((a, b) => a.name.localeCompare(b.name)),
    )
  }

  function report(e: unknown) {
    setError(e instanceof Error ? e.message : 'Something went wrong. Please retry.')
  }

  async function load(id?: string, background = false) {
    const seq = ++sequence.current
    if (!background) {
      setMoved('')
      setBusy(true)
      setError('')
    }
    try {
      const data = await api.list()
      const key = id ?? team?.id ?? localStorage.getItem('team')
      const next = data.teams.find((t) => t.id === key) ?? data.teams[0]
      const full = !next
        ? undefined
        : next.id !== team?.id || next.revision !== team.revision || userId !== data.userId
          ? await api.get(next.id)
          : team
      if (seq !== sequence.current) return
      setAccount({ username: data.username, userId: data.userId, oidc: data.oidc })
      setTeams(data.teams)
      if (full) setCurrent(full)
      else setTeam(undefined)
      setReady(true)
    } catch (e) {
      if (seq !== sequence.current) return
      if (e instanceof APIError && e.status === 401) setSignIn(true)
      else report(e)
    } finally {
      if (seq === sequence.current) setBusy(false)
    }
  }
  useEffect(() => {
    void load()
  }, [])
  // Do not change the snapshot underneath an open form or a pending save.
  useEffect(() => {
    if (!ready || busy || modal || profile || signIn) return
    function refresh() {
      if (!document.hidden) void load(undefined, true)
    }
    const timer = setInterval(refresh, 15000)
    window.addEventListener('focus', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [ready, busy, modal, profile, team, signIn, userId])

  function show(dialog: Popup) {
    sequence.current++
    setError('')
    setModal(dialog)
  }
  function close() {
    if (!busy) {
      setModal(undefined)
      setError('')
    }
  }
  function changeQuarter(q: string) {
    localStorage.setItem('quarter', q)
    setMoved('')
    setQuarter(q)
  }
  function switchTab(t: Tab) {
    setMoved('')
    setTab(t)
    setError('')
  }

  async function persist(operation: Operation) {
    if (busy) return
    if (!username) {
      pending.current = operation
      setProfile(true)
      return
    }
    await run(operation)
  }

  async function run(operation?: Operation, newName?: string) {
    sequence.current++
    setBusy(true)
    setError('')
    try {
      if (newName !== undefined) {
        const result = await api.identify(newName)
        setDemoName(result.username)
        setProfile(false)
        pending.current = null
      }
      if (operation) {
        const next = await operation()
        if (next.id !== team?.id) switchTab(tabs[0])
        if (modal?.kind === 'moveIdeas') setMoved(modal.ideas.length + ' ideas')
        else if (modal?.kind === 'objective' && modal.idea) setMoved(modal.idea.title)
        else if (modal?.kind === 'objective' && !modal.item) switchTab(tabs[0])
        else setMoved('')
        setCurrent(next)
        setModal((current) =>
          current?.kind === 'ranking' && !current.teamView
            ? { kind: 'ranking', teamView: true, justSaved: true }
            : undefined,
        )
      }
    } catch (e) {
      if (e instanceof APIError && e.status === 409 && team) {
        setModal(undefined)
        await load(team.id)
      }
      if (e instanceof APIError && e.status === 401 && operation) {
        if (oidc) {
          setSignIn(true)
          return
        }
        pending.current = operation
        setDemoName('')
        setProfile(true)
      }
      report(e)
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    if (!oidc) return run(undefined, '')
    setBusy(true)
    try {
      await api.logout()
      location.replace('/?signin=out')
    } catch (e) {
      report(e)
      setBusy(false)
    }
  }

  if (signIn) return <SignIn expired={ready} />
  const alert = error && (
    <div role="alert" className="alert">
      {error}
      <button className="icon-button" aria-label="Dismiss" onClick={() => setError('')}>
        <X size={15} />
      </button>
    </div>
  )
  if (!ready)
    return (
      <main className="loading">
        {error ? (
          <>
            {alert}
            <button className="button" onClick={() => load()}>
              Retry
            </button>
          </>
        ) : (
          'Loading your plan…'
        )}
      </main>
    )
  const profileDialog = !oidc && profile && (
    <Dialog
      title={username ? 'Change username' : 'Choose a username'}
      onClose={() => {
        if (!busy) {
          setProfile(false)
          pending.current = null
          setError('')
        }
      }}
    >
      <Form
        busy={busy}
        onClose={() => {
          setProfile(false)
          pending.current = null
          setError('')
        }}
        onSave={(form) => run(pending.current ?? undefined, field(form, 'username'))}
        submit={pending.current ? 'Continue and save' : 'Save username'}
      >
        <p>
          Changes are shared with the team. This name is saved in a cookie on this browser and identifies
          your edits.
        </p>
        <label>
          Username
          <input
            name="username"
            required
            data-focus
            placeholder="Your name"
            maxLength={50}
            pattern=".*\S.*"
            defaultValue={username}
          />
        </label>
        {alert}
      </Form>
    </Dialog>
  )
  const teamDialog = (modal?.kind === 'newTeam' || modal?.kind === 'rename') && (
    <Dialog title={modal.kind === 'rename' ? 'Rename team' : 'Create team'} onClose={close}>
      <Form
        onClose={close}
        busy={busy}
        submit={modal.kind === 'rename' ? 'Save changes' : 'Create team'}
        onSave={(form) => {
          const name = field(form, 'name')
          persist(() =>
            modal.kind === 'rename' && team ? api.update(team, { name }) : api.create(name),
          )
        }}
      >
        <label>
          Team name
          <input
            name="name"
            required
            data-focus
            pattern=".*\S.*"
            maxLength={60}
            placeholder="e.g. Infrastructure"
            defaultValue={modal.kind === 'rename' ? team?.name : ''}
          />
        </label>
        {!profile && alert}
      </Form>
    </Dialog>
  )
  if (!team)
    return (
      <main className="loading">
        <h1>OKR Planner</h1>
        <p>Create a team to start your first quarterly plan.</p>
        {!modal && !profile && alert}
        <button className="button primary" onClick={() => show({ kind: 'newTeam' })}>
          <Plus />
          Create team
        </button>
        {oidc && (
          <button className="text-button" onClick={signOut}>
            <LogOut size={15} /> Sign out
          </button>
        )}
        {teamDialog}
        {profileDialog}
      </main>
    )

  const plan = planFor(team, quarter)
  const stats = summarize(plan)
  const save = (change?: Partial<Plan>, sizing?: SizingEdit) =>
    persist(() =>
      api.update(team, {
        quarter,
        plan: change ? { ...plan, ...change } : undefined,
        sizing,
        promoteIdeas:
          modal?.kind === 'moveIdeas'
            ? modal.ideas.map((i) => i.id)
            : modal?.kind === 'objective' && modal.idea
              ? [modal.idea.id]
              : undefined,
      }),
    )
  const saveIdea = (idea: IdeaEdit) => persist(() => api.update(team, { idea }))
  const add = () => (tab.kind === 'choose' ? switchTab(tabs[1]) : show({ kind: tab.kind }))
  const canReuse =
    tab.id === 'ideas' &&
    Object.values(team.plans).some((p) =>
      p.objectives.some((o) => !plan.objectives.some((current) => current.id === o.id)),
    )
  const pendingCount = plan.dependencies.filter((d) => d.status === 'pending').length
  return (
    <>
      <div inert={busy} className="app">
        <header className="top">
          <div className="nav-wrap">
            <div className="brand-group row">
              <button className="brand" onClick={() => switchTab(tabs[0])}>
                <img src="/mark.svg" alt="" width="34" height="34" />
                OKR Planner
              </button>
              <div className="separator" />
              <Teams
                current={team}
                teams={teams}
                onChange={(id) => load(id)}
                onCreate={() => show({ kind: 'newTeam' })}
                onRename={() => show({ kind: 'rename' })}
              />
            </div>
            <nav>
              {tabs.map((t) => (
                <button
                  key={t.id}
                  aria-current={tab === t ? 'page' : undefined}
                  onClick={() => switchTab(t)}
                >
                  <t.icon size={17} />
                  {t.name}
                  {t.id === 'dependencies' && pendingCount > 0 && (
                    <span className="pending-count" title={pendingCount + ' pending'}>
                      {pendingCount}
                    </span>
                  )}
                </button>
              ))}
            </nav>
            <div className="account row">
              <button
                aria-label="Planning guide"
                className="icon-button"
                onClick={() => show({ kind: 'help' })}
              >
                <CircleHelp size={20} />
              </button>
              <div className="separator" />
              <Menu
                label="User menu"
                buttonClass="profile"
                trigger={
                  <>
                    {username ? (
                      <Avatar name={username} />
                    ) : (
                      <span className="avatar guest">
                        <UserRound size={18} />
                      </span>
                    )}
                    <ChevronDown size={14} />
                  </>
                }
              >
                {(dismiss) => (
                  <>
                    <div className="profile-name">{username || 'Guest'}</div>
                    {!oidc && (
                      <button
                        onClick={() => {
                          dismiss()
                          setProfile(true)
                        }}
                      >
                        <UserRound />
                        {username ? 'Change username' : 'Choose username'}
                      </button>
                    )}
                    {username && (
                      <button
                        onClick={() => {
                          dismiss()
                          void signOut()
                        }}
                      >
                        <LogOut />
                        Sign out
                      </button>
                    )}
                  </>
                )}
              </Menu>
            </div>
          </div>
        </header>
        <main>
          {error && !modal && !profile && alert}
          <div className="page-title row spread">
            <div className="row heading">
              <h1>{tab.title}</h1>
              <QuarterPicker value={quarter} change={changeQuarter} />
            </div>
            <div className="row page-actions">
              {tab.id === 'planner' && (
                <button className="button" onClick={() => exportCSV(team, quarter, plan, stats)}>
                  <Download />
                  Export
                </button>
              )}
              {canReuse && (
                <button className="button" onClick={() => show({ kind: 'objective' })}>
                  Reuse objective
                </button>
              )}
              <button className="button primary" onClick={add}>
                {tab.id === 'planner' ? <Lightbulb /> : <Plus />}
                {tab.action}
              </button>
            </div>
          </div>
          {tab.id === 'planner' ? (
            <>
              <Overview
                plan={plan}
                stats={stats}
                capacity={() => switchTab(tabs[2])}
                help={() => show({ kind: 'help' })}
              />
              <BlockedTime plan={plan} stats={stats} edit={() => show({ kind: 'blocks' })} />
              <Objectives
                key={team.id + quarter}
                items={plan.objectives}
                rank={() => show({ kind: 'ranking', teamView: false })}
                estimate={(item) => show({ kind: 'estimate', item })}
                stats={stats}
                add={add}
                edit={(item) => show({ kind: 'objective', item })}
                remove={(o) => show({ kind: 'delete', list: 'objectives', id: o.id, name: o.title })}
                reorder={(objectives) => save({ objectives })}
                busy={busy}
              />
            </>
          ) : tab.id === 'ideas' ? (
            <>
              {moved && (
                <div className="move-notice row spread" role="status">
                  <span>
                    Moved <strong>{moved}</strong> to the objective pool.
                  </span>
                  <button className="text-button" onClick={() => switchTab(tabs[0])}>
                    View plan
                  </button>
                </div>
              )}
              <Ideas
                key={team.id + quarter}
                ideas={team.ideas ?? []}
                quarter={quarter}
                userId={userId}
                save={saveIdea}
                edit={(item) => show({ kind: 'idea', item })}
                remove={(item) => show({ kind: 'removeIdea', item })}
                moveMany={(ideas) => show({ kind: 'moveIdeas', ideas })}
                promote={(idea) => show({ kind: 'objective', idea })}
              />
            </>
          ) : tab.id === 'capacity' ? (
            <CapacityView
              editBlocks={() => show({ kind: 'blocks' })}
              plan={plan}
              stats={stats}
              add={add}
              edit={(item) => show({ kind: 'member', item })}
              settings={() => show({ kind: 'length' })}
              remove={(m) => show({ kind: 'delete', list: 'members', id: m.id, name: m.name })}
            />
          ) : (
            <DependenciesView
              estimate={(item) => show({ kind: 'estimate', item })}
              plan={plan}
              stats={stats}
              add={add}
              edit={(item) => show({ kind: 'dependency', item })}
              remove={(d) => show({ kind: 'delete', list: 'dependencies', id: d.id, name: d.title })}
              decide={(item, status) =>
                save({
                  dependencies: plan.dependencies.map((d) => (d.id === item.id ? { ...d, status } : d)),
                })
              }
            />
          )}
          <div className="credit">Last edited by {team.updatedBy}</div>
        </main>
      </div>
      {modal?.kind === 'help' && (
        <Dialog title="Planning guide" onClose={close}>
          <div className="guide">
            <h3>Set team capacity</h3>
            <p>
              A sprint is two weeks. Each member contributes their capacity fraction × (quarter sprints −
              holiday weeks ÷ 2). Automatic sprint counts round down to the nearest half sprint. Open
              Quarter length to change dates or override the count. The nearest prior roster, or first
              available roster, is copied with holidays reset to zero.
            </p>
            <h3>Reserve blocked time</h3>
            <p>
              Edit Blocked time to reserve full-time people, a percentage of capacity after holidays or a
              fixed number of sprints. All categories are separate from accepted dependencies. Set a
              category to zero or remove it to release the time.
            </p>
            <h3>Review dependencies</h3>
            <p>
              Accepted requests reserve their full size first, even if they exceed team capacity. Refused
              and pending requests cost nothing.
            </p>
            <h3>Choose ideas</h3>
            <p>
              Use Ideas to suggest work for any quarter. Select a heart to mark a favorite. The most
              preferred ideas appear first. Choose Move to objectives to add an idea to the selected
              quarter. Use Select multiple to move several ideas in preference order.
            </p>
            <h3>Estimate together</h3>
            <p>
              You can move ideas without estimates. Unsized objectives keep their priority and use no
              capacity until sized. Click Estimate in the planner to add the first estimate or override
              the size. Click an existing sprint size to change your estimate. Each person counts once.
              The plan uses the average rounded to the nearest half sprint, with a minimum of 0.5.
              Override fixes the size while teammates continue estimating. Use average restores the
              calculation.
            </p>
            <h3>Prioritize objectives</h3>
            <p>
              Use Rank objectives to save your own favorites. Under Team proposal, Apply to plan makes
              the suggested order the shared priority. Later votes leave it in place. Drag the handles or
              edit the priority number to adjust it. On the keyboard, focus a handle, press Space, use
              the arrows and press Space again. The first sized objective that does not fit and all
              lower-priority sized objectives fall below the line.
            </p>
            <h3>Plan another quarter</h3>
            <p>
              Use the quarter picker, then Ideas and Reuse objective to bring in work from other
              quarters. Each quarter keeps its own estimates and priorities.
            </p>
            <h3>Shared workspace</h3>
            <p>
              {oidc
                ? 'Your organization manages sign-in. You can edit the teams available to your account.'
                : 'Choose your username from the user menu or at your first save. Anyone with access can edit every team.'}{' '}
              Jira links open in a new tab.
            </p>
          </div>
        </Dialog>
      )}
      {teamDialog}
      {modal?.kind === 'blocks' && (
        <BlockedTimeDialog
          plan={plan}
          busy={busy}
          error={profile ? null : alert}
          onClose={close}
          save={(blocks) => save({ blocks })}
        />
      )}
      {modal?.kind === 'ranking' && (
        <RankingDialog
          plan={plan}
          userId={userId}
          busy={busy}
          onClose={close}
          teamView={modal.teamView}
          justSaved={!!modal.justSaved}
          error={profile ? null : alert}
          changeView={(teamView) => show({ kind: 'ranking', teamView })}
          save={(ranking) => persist(() => api.update(team, { quarter, ranking }))}
          apply={(objectives) => save({ objectives })}
        />
      )}
      {(modal?.kind === 'idea' || modal?.kind === 'removeIdea') && (
        <IdeaDialog
          modal={modal}
          save={saveIdea}
          busy={busy}
          onClose={close}
          error={profile ? null : alert}
        />
      )}
      {modal?.kind === 'moveIdeas' && (
        <MoveIdeasDialog
          ideas={modal.ideas}
          plan={plan}
          quarter={quarter}
          busy={busy}
          error={profile ? null : alert}
          onClose={close}
          save={save}
        />
      )}
      {modal &&
        modal.kind !== 'moveIdeas' &&
        modal.kind !== 'idea' &&
        modal.kind !== 'removeIdea' &&
        modal.kind !== 'blocks' &&
        modal.kind !== 'ranking' &&
        modal.kind !== 'newTeam' &&
        modal.kind !== 'rename' &&
        modal.kind !== 'help' && (
          <EditorDialog
            error={profile ? null : alert}
            editor={modal}
            account={account}
            plan={plan}
            quarter={quarter}
            team={team}
            busy={busy}
            save={save}
            onClose={close}
          />
        )}
      {profileDialog}
    </>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
