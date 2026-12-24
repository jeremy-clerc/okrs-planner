import { test } from 'node:test'
import assert from 'node:assert/strict'
import { availableFor, currentQuarter, planFor, summarize, roundedMean } from '../src/planning.ts'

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
    reserved: 1,
    planned: 4,
    used: 5,
    remaining: 2.75,
    count: 1,
    backlog: 3.5,
    below: 2,
    percent: 65,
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
test('quarters inherit roster and sprint count without reusing holidays, requests, or estimates', () => {
  const team = { plans: { '2026-Q3': base, '2027-Q2': { ...base, members: [] } } }
  const next = planFor(team, '2027-Q1')
  assert.deepEqual(next, {
    members: base.members.map((m) => ({ ...m, holidays: 0 })),
    sprints: 6,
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
