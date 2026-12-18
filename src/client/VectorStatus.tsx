import { useEffect, useRef, useState } from 'react'
import type { StatusResult } from '../remote.js'

export type ReadStatus = (signal: AbortSignal) => Promise<StatusResult>
type Translate = (key: string, params?: Record<string, unknown>) => string

export function translator(t: Translate) {
  return (key: string, params?: Record<string, unknown>) =>
    String(t(key, params)).replace(/\{(\w+)\}/g, (match, name) => params && name in params ? String(params[name]) : match)
}

/** Only refresh metadata. Never repeat a search, test, or settings read when polling. */
export function useIndexStatus(read: ReadStatus | undefined, revision = 0) {
  const load = useRef(read)
  load.current = read
  const [status, setStatus] = useState<StatusResult>()
  const [failed, setFailed] = useState(false)
  const enabled = !!read
  useEffect(() => {
    if (!enabled) return
    let timer: ReturnType<typeof setTimeout>
    let active: AbortController | undefined
    const refresh = async () => {
      clearTimeout(timer)
      active?.abort()
      if (document.visibilityState === 'hidden') return
      const controller = active = new AbortController()
      let delay = 10_000
      try {
        const next = await load.current!(controller.signal)
        if (controller.signal.aborted) return
        setStatus(next)
        setFailed(false)
        const job = next.vectorization
        if (job?.state === 'running' || job?.state === 'waiting') delay = 1500
        if (job?.nextAt) delay = Math.min(delay, Math.max(500, job.nextAt - Date.now() + 250))
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      }
      if (!controller.signal.aborted) timer = setTimeout(refresh, delay)
    }
    void refresh()
    document.addEventListener('visibilitychange', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      clearTimeout(timer)
      active?.abort()
    }
  }, [enabled, revision])
  return { status, failed }
}

const time = (at: number) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
const percent = (ratio: number) => Number((ratio * 100).toFixed(2))

export function VectorStatus({ status, failed, t }: { status?: StatusResult; failed: boolean; t: Translate }) {
  if (failed) return <div className="dcr-error" role="alert">{t('statusUnavailable')}</div>
  if (!status) return null
  const { vectorization: job, semantic } = status
  const coverage = percent(semantic.coverage)
  if (!job) return <span className="dcr-hint">{semantic.enabled ? t('vectorCoverage', { coverage }) : t('vectorOff')}</span>
  const { state, pending, active, nextAt, lastCompletedAt } = job
  const detail = state === 'running' ? t('batchSizeNow', { count: active })
    : state === 'failed' ? (nextAt ? t('retryAt', { time: time(nextAt) }) : t('manualRetry'))
    : state === 'waiting' && nextAt ? t('nextBatch', { time: time(nextAt) })
    : state === 'complete' && lastCompletedAt ? t('completedAt', { time: time(lastCompletedAt) }) : ''
  return <div className="dcr-vectors" data-state={state} data-role="vectorization">
    <div className="dcr-vector-line" role="status">
      <strong className="dcr-vector-label"><span className="dcr-indicator" aria-hidden="true" />{t(state === 'waiting' && lastCompletedAt ? 'betweenBatches' : `vectors_${state}`)}</strong>
      {detail && <span>{detail}</span>}
      {semantic.enabled && status.docs > 0 && <>
        <progress aria-label={t('vectorCoverage', { coverage })} value={status.vectors} max={status.docs} />
        <span>{t('vectorCounts', { done: status.vectors, total: status.docs, coverage })}</span>
        {pending > 0 && <span>{t('pendingCount', { pending })}</span>}
        {!semantic.ready && semantic.coverage < job.threshold && <span>{t('requiredCoverage', { threshold: percent(job.threshold) })}</span>}
      </>}
    </div>
    {job.error && <div className="dcr-error" role="alert">{job.error}</div>}
  </div>
}
