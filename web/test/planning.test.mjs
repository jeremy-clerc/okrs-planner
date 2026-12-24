import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  availableFor,
  automaticSprints,
  currentQuarter,
  calendarPeriod,
  holidayLimit,
  periodDays,
  weekLabel,
  planFor,
  summarize,
  roundedMean,
  defaultBlocks,
  teamProposal,
} from '../src/planning.ts'

const base = {
  sprints: 6,
  members: [
    { capacity: 1, holidays: 2 },
    { capacity: 0.5, holidays: 1 },
    { capacity: 0, holidays: 4 },
  ],
  objectives: [{ size: 4 }, { size: 3 }, { size: 0.5 }],
  dependencies: [
    { size: 1, status: 'accepted' },
    { size: 4, status: 'refused' },
    { size: 3, status: 'pending' },
  ],
}

test('two weeks per sprint, holidays prorated by individual capacity', () => {
  assert.equal(availableFor(base.members[1], 6), 2.75)
  assert.equal(summarize(base).total, 7.75)
})
test('accepted work comes first and the first oversized objective sets the cutoff', () => {
  assert.deepEqual(summarize(base), {
    total: 7.75,
    blocked: 0,
    objectiveBudget: 6.75,
    reserved: 1,
    planned: 4,
    used: 5,
    remaining: 2.75,
    count: 1,
    backlog: 3.5,
    below: 2,
    percent: 64.5,
  })
  const reordered = { ...base, objectives: [base.objectives[0], base.objectives[2], base.objectives[1]] }
  assert.equal(summarize(reordered).count, 2)
  assert.equal(summarize({ ...base, dependencies: [] }).count, 3)
})
test('decisions can overcommit the quarter, even without any members', () => {
  const stats = summarize({ ...base, members: [] })
  assert.equal(stats.remaining, -1)
  assert.equal(stats.used, 1)
  assert.equal(stats.count, 0)
  assert.equal(stats.percent, 0)
})
test('a decimal exact fit stays above the line', () => {
  const stats = summarize({
    ...base,
    sprints: 1,
    members: [{ capacity: 0.3, holidays: 0 }],
    dependencies: [{ size: 0.1, status: 'accepted' }],
    objectives: [{ size: 0.2 }],
  })
  assert.equal(stats.count, 1)
  assert.equal(stats.remaining, 0)
  assert.equal(stats.percent, 100)
})
test('quarters inherit the roster and calculate their own sprint count without reusing holidays, requests, or estimates', () => {
  const team = { plans: { '2026-Q3': base, '2027-Q2': { ...base, members: [] } } }
  const next = planFor(team, '2027-Q1')
  assert.deepEqual(next, {
    members: base.members.map((m) => ({ ...m, holidays: 0 })),
    period: { start: '2027-01-01', end: '2027-03-31', manual: false },
    sprints: 6,
    blocks: defaultBlocks(),
    dependencies: [],
    objectives: [],
  })
  next.members[0].capacity = 0
  assert.equal(base.members[0].capacity, 1)
  assert.equal(planFor(team, '2026-Q3'), base)
  assert.equal(currentQuarter(new Date('2027-01-01T00:00:00Z')), '2027-Q1')
})

test('estimate preview rounds the mean once to a positive half sprint', () => {
  assert.equal(roundedMean([]), undefined)
  assert.equal(roundedMean([3, 4.5]), 4)
  assert.equal(roundedMean([3.24, 3.74, 2.7]), 3)
  assert.equal(roundedMean([2.4, 6]), 4)
  assert.equal(roundedMean([0.1]), 0.5)
})

test('partial ballots score the same first place and ties retain manual order', () => {
  const objectives = ['B', 'A', 'C', 'E', 'D'].map((id) => ({ id, size: 1 }))
  const rankings = { Ari: ['C', 'A', 'B'], Bo: ['B', 'A', 'C'] }
  const result = teamProposal({ objectives, rankings })
  assert.deepEqual(
    result.map((r) => [r.item.id, r.points]),
    [
      ['B', 8],
      ['A', 8],
      ['C', 8],
      ['E', 0],
      ['D', 0],
    ],
  )
  const proposed = teamProposal({ objectives, rankings: { ...rankings, Cam: ['C'] } })
  assert.equal(proposed[0].points, 13)
  assert.equal(proposed[0].item.id, 'C')
  assert.equal(objectives[0].id, 'B')
  assert.deepEqual(
    teamProposal({ objectives }).map((r) => r.item),
    objectives,
  )
})

test('fixed MRO and innovation use separate bases before dependency and objective allocation', () => {
  const plan = { ...base, blocks: defaultBlocks() }
  const stats = summarize(plan)
  assert.equal(stats.blocked, 6.775)
  assert.equal(stats.reserved, 1)
  assert.equal(stats.remaining, -0.025)
  assert.equal(stats.objectiveBudget, 0)
  assert.equal(stats.count, 0)
  const bigger = {
    ...plan,
    members: Array(5).fill({ capacity: 1, holidays: 0 }),
    dependencies: [{ size: 5, status: 'accepted' }],
  }
  assert.equal(summarize(bigger).objectiveBudget, 16)
  assert.equal(summarize({ ...bigger, sprints: 4 }).blocked, 6)
  const custom = [
    { unit: 'people', amount: 0.5 },
    { unit: 'percent', amount: 15 },
    { unit: 'sprints', amount: 1 },
  ]
  assert.equal(summarize({ ...bigger, blocks: custom }).objectiveBudget, 16.5)
  assert.equal(summarize({ ...bigger, blocks: [] }).blocked, 0)
})

test('team proposal forecasts the same cutoff as applying the order', () => {
  const plan = {
    ...base,
    blocks: [{ unit: 'sprints', amount: 3 }],
    objectives: [
      { id: 'large', size: 4 },
      { id: 'small', size: 1 },
    ],
    rankings: { Ana: ['small'] },
  }
  assert.equal(summarize(plan).count, 0)
  const objectives = teamProposal(plan).map((row) => row.item)
  assert.equal(summarize({ ...plan, objectives }).count, 1)
  assert.equal(plan.objectives[0].id, 'large')
})

test('inclusive calendar periods round down to half sprints, including leap years', () => {
  for (const [quarter, days, expected] of [
    ['2027-Q1', 90, 6],
    ['2028-Q1', 91, 6.5],
    ['2027-Q2', 91, 6.5],
    ['2027-Q3', 92, 6.5],
    ['2027-Q4', 92, 6.5],
  ]) {
    const period = calendarPeriod(quarter)
    assert.equal(periodDays(period), days)
    assert.equal(planFor({ plans: {} }, quarter).sprints, expected)
  }
  assert.deepEqual([6, 7, 13, 14, 15, 20, 21].map(automaticSprints), [0, 0.5, 0.5, 1, 1, 1, 1.5])
  assert.equal(weekLabel(91), '13 weeks')
  assert.equal(weekLabel(92), '13 weeks 1 day')
  assert.equal(periodDays({ start: '2027-03-10', end: '2027-03-23' }), 14)
})
test('rounded sprint count drives holiday-adjusted capacity, blocked time and the cutoff', () => {
  const plan = {
    ...planFor({ plans: {} }, '2027-Q3'),
    members: [
      { capacity: 1, holidays: 0 },
      { capacity: 0.5, holidays: 1 },
    ],
  }
  const stats = summarize(plan)
  assert.equal(stats.total, 9.5)
  assert.equal(stats.blocked, 7.45)
  assert.equal(stats.objectiveBudget, 2.05)
  const shorter = {
    ...planFor({ plans: {} }, '2027-Q1'),
    members: [{ capacity: 1, holidays: 0 }],
    blocks: [],
    objectives: [{ size: 6.01 }],
  }
  assert.equal(summarize(shorter).count, 0)
  assert.equal(
    summarize({ ...shorter, sprints: 6.37, period: { ...shorter.period, manual: true } }).count,
    1,
  )
  assert.equal(holidayLimit(shorter.sprints, shorter.period), 12.85)
  assert.equal(availableFor({ capacity: 1, holidays: 12.5 }, shorter.sprints), 0)
})
