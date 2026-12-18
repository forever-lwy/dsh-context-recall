import { buildSessionHeader, checkSessionLog } from '@deepseek-ai/dsh-session'
import { ArraySessionData } from '@deepseek-ai/dsh-session-data'
import { PersistedSessionDataService } from '@deepseek-ai/dsh-session-data-persisted'
import { SessionStore, Session } from '@deepseek-ai/dsh-session-store'
import { SessionProjectionRegistry } from '@deepseek-ai/dsh-session-projection'

export async function installSessions(ctx) {
  await ctx.plugin(PersistedSessionDataService)
  await ctx.plugin(SessionStore)
  await ctx.plugin(SessionProjectionRegistry)
}

// Keep synthetic live sessions in memory even in tests that mount cold storage.
export async function createSession(ctx, id, meta, detached = false) {
  const log = checkSessionLog(id, buildSessionHeader(id, meta), [], 0, 'snapshot')
  const data = new ArraySessionData(log, ctx.sessionData)
  if (detached) return Session.fromData(data, { mode: 'create' })
  const session = ctx.sessions.prepare(data, { mode: 'create' })
  await data.flush()
  ctx.effect(() => {
    const leave = ctx.sessions.enter(session)
    ctx.sessions.announce(session)
    return leave
  })
  return session
}
