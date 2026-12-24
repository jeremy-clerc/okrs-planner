import type { Team, TeamRef, Plan, SizingEdit } from './planning'

export class APIError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request<T>(url: string, method = 'GET', body?: unknown): Promise<T> {
  const response = await fetch('/api/' + url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await response.json()
  if (!response.ok) throw new APIError(response.status, data.error ?? 'Unable to complete request.')
  return data
}

export const api = {
  list: () => request<{ teams: TeamRef[]; username: string }>('teams'),
  get: (id: string) => request<Team>('teams/' + id),
  create: (name: string) => request<Team>('teams', 'POST', { name }),
  update: (
    team: Team,
    change: { quarter: string; plan?: Plan; sizing?: SizingEdit; ranking?: string[] } | { name: string },
  ) => request<Team>('teams/' + team.id, 'PATCH', { revision: team.revision, ...change }),
  identify: (username: string) => request<{ username: string }>('session', 'POST', { username }),
}
