export type Member = { id: string; name: string; capacity: number; holidays: number }
export type Sizing = {
  id: string
  title: string
  size?: number
  estimates?: Record<string, number>
  override?: number
}
export type SizingEdit = { id: string; estimate?: number; override?: number; clearOverride?: boolean }

export function roundedMean(estimates: number[]) {
  if (!estimates.length) return undefined
  const sum = estimates.reduce((total, x) => total + Math.round(x * 100), 0)
  return Math.max(1, Math.round(sum / (50 * estimates.length))) / 2
}

export type Objective = Sizing & { jira: string; icon: string; description?: string }
export type Decision = 'pending' | 'accepted' | 'refused'
export type Dependency = Sizing & { size: number; from: string; status: Decision }
export type TimeBlock = { name: string; unit: 'people' | 'percent' | 'sprints'; amount: number }
export function defaultBlocks(): TimeBlock[] {
  return [
    { name: 'Interrupt / MRO', unit: 'people', amount: 1 },
    { name: 'Fun / Innovation', unit: 'percent', amount: 10 },
  ]
}
export type Period = { start: string; end: string; manual: boolean }
export type Plan = {
  names?: Record<string, string>
  period?: Period
  blocks?: TimeBlock[] | null
  rankings?: Record<string, string[]>
  sprints: number
  members: Member[]
  objectives: Objective[]
  dependencies: Dependency[]
}
export type TeamRef = { id: string; name: string; revision: number }
export type Idea = Pick<Objective, 'id' | 'title' | 'description' | 'jira'> & {
  preferences?: Record<string, boolean>
}
export type IdeaEdit =
  | { action: 'prefer' | 'unprefer' | 'remove'; id: string }
  | ({ action: 'create' | 'edit'; id?: string } & Pick<Idea, 'title' | 'description' | 'jira'>)

export function preferredIdeas(ideas: Idea[], userId: string) {
  return ideas
    .map((idea) => ({
      idea,
      count: Object.keys(idea.preferences ?? {}).length,
      preferred: idea.preferences?.[userId] === true,
    }))
    .sort((a, b) => b.count - a.count)
}

export type Team = TeamRef & { ideas?: Idea[]; plans: Record<string, Plan>; updatedBy: string }

// A partial list gets the same points for its first pick as a full one.
// The current order breaks ties, including between unranked objectives.
export function teamProposal({ objectives, rankings }: Plan) {
  const scores = new Map<string, number>()
  for (const picks of Object.values(rankings ?? {})) {
    picks.forEach((id, index) => scores.set(id, (scores.get(id) ?? 0) + objectives.length - index))
  }
  return objectives
    .map((item, index) => ({ item, index, points: scores.get(item.id) ?? 0 }))
    .sort((a, b) => b.points - a.points || a.index - b.index)
}

export function currentQuarter(d = new Date()) {
  return d.getUTCFullYear() + '-Q' + (Math.floor(d.getUTCMonth() / 3) + 1)
}
export function quarterLabel(q: string) {
  return q.slice(-2) + ' ' + q.slice(0, 4)
}

// Calendar dates are inclusive. UTC arithmetic avoids daylight-saving shifts.
export function calendarPeriod(quarter: string): Period {
  const year = Number(quarter.slice(0, 4))
  const month = (Number(quarter.at(-1)) - 1) * 3
  const date = (offset: number, day: number) =>
    new Date(Date.UTC(year, month + offset, day)).toISOString().slice(0, 10)
  return { start: date(0, 1), end: date(3, 0), manual: false }
}

export function periodDays({ start, end }: Period) {
  return 1 + (Date.parse(end + 'T00:00:00Z') - Date.parse(start + 'T00:00:00Z')) / 86400000
}
// Every complete week counts as half a sprint.
export const automaticSprints = (days: number) => Math.floor(days / 7) / 2

export function weekLabel(days: number) {
  const weeks = Math.floor(days / 7)
  const extra = days % 7
  return [
    weeks ? weeks + (weeks === 1 ? ' week' : ' weeks') : '',
    extra ? extra + (extra === 1 ? ' day' : ' days') : '',
  ]
    .filter(Boolean)
    .join(' ')
}
export const displayAmount = (amount: number) => Number(amount.toFixed(2))
export function holidayLimit(sprintCount: number, period?: Period) {
  const weeks = period && !period.manual ? periodDays(period) / 7 : sprintCount * 2
  return Math.floor(weeks * 100 + 1e-9) / 100
}

export function planFor(team: Team, quarter: string): Plan {
  if (team.plans[quarter]) return team.plans[quarter]
  const keys = Object.keys(team.plans).sort()
  const previous = team.plans[keys.filter((q) => q < quarter).at(-1) ?? keys[0]]
  const period = calendarPeriod(quarter)
  return {
    period,
    sprints: automaticSprints(periodDays(period)),
    blocks: defaultBlocks(),
    members: previous?.members.map((m) => ({ ...m, holidays: 0 })) ?? [],
    objectives: [],
    dependencies: [],
  }
}

// Keep member capacity and percentage calculations exact. One day is
// 100^4 units for hundredth-week holidays, hundredth-person allocations and
// hundredth-of-a-percent blocks. One sprint is exactly fourteen days.
const scale = 14 * 100 ** 4
const ticks = (size: number) => Math.round(size * scale)
const memberTicks = (member: Member, sprints: number) =>
  Math.round(member.capacity * 100) *
  Math.max(0, Math.round(sprints * 1400) - 7 * Math.round(member.holidays * 100)) *
  10000
export const availableFor = (member: Member, sprints: number) => memberTicks(member, sprints) / scale

function blockTicks(block: TimeBlock, totalTicks: number, sprintCount: number) {
  if (block.unit === 'percent') return (totalTicks / 10000) * Math.round(block.amount * 100)
  if (block.unit === 'people') return (ticks(sprintCount) / 100) * Math.round(block.amount * 100)
  return ticks(block.amount)
}
export function blockCost(block: TimeBlock, total: number, sprintCount: number) {
  // Round each reservation once, while still in integer units, so ties round up.
  const cost = blockTicks(block, ticks(total), sprintCount)
  return Math.round(cost / (scale / 100)) / 100
}

export type ObjectiveStatus = 'In plan' | 'Below the line' | 'Unsized'

export function summarize(plan: Plan) {
  const total = plan.members.reduce((sum, m) => sum + memberTicks(m, plan.sprints), 0)
  const blockCosts = (plan.blocks ?? []).map((block) => blockCost(block, total / scale, plan.sprints))
  const blocked = blockCosts.reduce((sum, cost) => sum + ticks(cost), 0)
  const reserved = plan.dependencies.reduce(
    (sum, d) => sum + (d.status === 'accepted' ? ticks(d.size) : 0),
    0,
  )
  const budget = total - blocked - reserved
  let planned = 0
  let count = 0
  let backlog = 0
  let unsized = 0
  let cutoff = -1
  // Unsized objectives keep their rank without reserving capacity or counting as a fit.
  const statuses = plan.objectives.map((item, index): ObjectiveStatus => {
    if (item.size == null) {
      unsized++
      return 'Unsized'
    }
    const cost = ticks(item.size)
    if (cutoff < 0 && planned + cost > budget) cutoff = index
    if (cutoff >= 0) {
      backlog += cost
      return 'Below the line'
    }
    planned += cost
    count++
    return 'In plan'
  })
  return {
    total: total / scale,
    blockCosts,
    blocked: blocked / scale,
    objectiveBudget: Math.max(0, budget) / scale,
    reserved: reserved / scale,
    planned: planned / scale,
    used: (blocked + reserved + planned) / scale,
    remaining: (budget - planned) / scale,
    count,
    backlog: backlog / scale,
    statuses,
    cutoff,
    unsized,
    below: plan.objectives.length - count - unsized,
    percent: total ? Math.round(((blocked + reserved + planned) * 1000) / total) / 10 : 0,
  }
}
export type Summary = ReturnType<typeof summarize>
export const sprints = (n: number) =>
  displayAmount(n) + (displayAmount(n) === 1 ? ' sprint' : ' sprints')
export function jiraKey(link: string) {
  const match = link.match(/\b[A-Z][A-Z_0-9]+-\d+\b/i)
  return match ? match[0].toUpperCase() : 'Jira issue'
}
export function exportCSV(team: Team, quarter: string, plan: Plan, stats: Summary) {
  const rows = [
    ['Team', team.name, 'Quarter', quarterLabel(quarter)],
    [
      'Start date',
      plan.period?.start ?? '',
      'End date',
      plan.period?.end ?? '',
      'Sprint count',
      plan.period && !plan.period.manual ? 'Automatic' : 'Manual',
    ],
    [
      'Sprints per person',
      plan.sprints,
      'Total capacity',
      stats.total,
      'Blocked time',
      stats.blocked,
      'Capacity for objectives',
      stats.objectiveBudget,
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
    [
      'Priority',
      'Objective',
      'Size (sprints)',
      'Status',
      'Jira',
      'Rounded average',
      'Manual override',
      'Description',
    ],
    ...plan.objectives.map((o, i) => [
      i + 1,
      o.title,
      o.size ?? '',
      stats.statuses[i],
      o.jira,
      roundedMean(Object.values(o.estimates ?? {})) ?? '',
      o.override ?? '',
      o.description ?? '',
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
    ['Blocked time', 'Amount', 'Unit', 'Cost (sprints)'],
    ...(plan.blocks ?? []).map((b, i) => [b.name, b.amount, b.unit, stats.blockCosts[i]]),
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
