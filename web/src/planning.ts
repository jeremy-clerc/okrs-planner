export type Member = { id: string; name: string; capacity: number; holidays: number }
export type Sizing = {
  id: string
  title: string
  size: number
  estimates?: Record<string, number>
  override?: number
}
export type SizingEdit = { id: string; estimate?: number; override?: number; clearOverride?: boolean }

export function roundedMean(estimates: number[]) {
  if (!estimates.length) return undefined
  const sum = estimates.reduce((total, x) => total + Math.round(x * 100), 0)
  return Math.max(1, Math.round(sum / (50 * estimates.length))) / 2
}

export type Objective = Sizing & { jira: string; icon: string }
export type Decision = 'pending' | 'accepted' | 'refused'
export type Dependency = Sizing & { from: string; status: Decision }
export type Plan = {
  sprints: number
  members: Member[]
  objectives: Objective[]
  dependencies: Dependency[]
}
export type TeamRef = { id: string; name: string; revision: number }
export type Team = TeamRef & { plans: Record<string, Plan>; updatedBy: string }

export function currentQuarter(d = new Date()) {
  return d.getUTCFullYear() + '-Q' + (Math.floor(d.getUTCMonth() / 3) + 1)
}
export function quarterLabel(q: string) {
  return q.slice(-2) + ' ' + q.slice(0, 4)
}

export function planFor(team: Team, quarter: string): Plan {
  if (team.plans[quarter]) return team.plans[quarter]
  const keys = Object.keys(team.plans).sort()
  const previous = team.plans[keys.filter((q) => q < quarter).at(-1) ?? keys[0]]
  return {
    sprints: previous?.sprints ?? 6,
    members: previous?.members.map((m) => ({ ...m, holidays: 0 })) ?? [],
    objectives: [],
    dependencies: [],
  }
}

// Work with integer ticks. The finest possible increment is 0.01 capacity
// multiplied by 0.01 weeks and divided by two weeks per sprint.
const scale = 20000
const ticks = (size: number) => Math.round(size * scale)
const memberTicks = (member: Member, sprints: number) =>
  Math.round(member.capacity * 100) * (sprints * 200 - Math.round(member.holidays * 100))
export const availableFor = (member: Member, sprints: number) => memberTicks(member, sprints) / scale

export function summarize(plan: Plan) {
  const total = plan.members.reduce((sum, m) => sum + memberTicks(m, plan.sprints), 0)
  const reserved = plan.dependencies.reduce(
    (sum, d) => sum + (d.status === 'accepted' ? ticks(d.size) : 0),
    0,
  )
  let planned = 0
  let count = 0
  for (const item of plan.objectives) {
    if (planned + ticks(item.size) + reserved > total) break
    planned += ticks(item.size)
    count++
  }
  const backlog = plan.objectives.slice(count).reduce((sum, o) => sum + ticks(o.size), 0)
  return {
    total: total / scale,
    reserved: reserved / scale,
    planned: planned / scale,
    used: (reserved + planned) / scale,
    remaining: (total - reserved - planned) / scale,
    count,
    backlog: backlog / scale,
    below: plan.objectives.length - count,
    percent: total ? Math.round(((reserved + planned) * 100) / total) : 0,
  }
}
export type Summary = ReturnType<typeof summarize>
export const sprints = (n: number) => n + (n === 1 ? ' sprint' : ' sprints')
export function jiraKey(link: string) {
  const match = link.match(/\b[A-Z][A-Z_0-9]+-\d+\b/i)
  return match ? match[0].toUpperCase() : 'Jira issue'
}
export function exportCSV(team: Team, quarter: string, plan: Plan, stats: Summary) {
  const rows = [
    ['Team', team.name, 'Quarter', quarterLabel(quarter)],
    [
      'Sprints per person',
      plan.sprints,
      'Total capacity',
      stats.total,
      'Accepted dependencies',
      stats.reserved,
      'Planned objectives',
      stats.planned,
      'Remaining',
      stats.remaining,
      'Below the line (sprints)',
      stats.backlog,
    ],
    [],
    ['Priority', 'Objective', 'Size (sprints)', 'Status', 'Jira', 'Rounded average', 'Manual override'],
    ...plan.objectives.map((o, i) => [
      i + 1,
      o.title,
      o.size,
      i < stats.count ? 'In plan' : 'Below the line',
      o.jira,
      roundedMean(Object.values(o.estimates ?? {})) ?? '',
      o.override ?? '',
    ]),
    [],
    [
      'Dependency',
      'Requesting team',
      'Size (sprints)',
      'Decision',
      'Rounded average',
      'Manual override',
    ],
    ...plan.dependencies.map((d) => [
      d.title,
      d.from,
      d.size,
      d.status,
      roundedMean(Object.values(d.estimates ?? {})) ?? '',
      d.override ?? '',
    ]),
    [],
    ['Member', 'Capacity', 'Holiday weeks', 'Available sprints'],
    ...plan.members.map((m) => [m.name, m.capacity, m.holidays, availableFor(m, plan.sprints)]),
  ]
  function field(value: string | number) {
    const text = typeof value === 'string' && /^[=+@-]/.test(value) ? "'" + value : String(value)
    return '"' + text.replaceAll('"', '""') + '"'
  }
  const csv = rows.map((row) => row.map(field).join(',')).join('\r\n')
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }))
  a.download = team.name + ' ' + quarter + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
