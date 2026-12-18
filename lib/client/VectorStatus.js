import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
import { useEffect, useRef, useState } from 'react';
export function translator(t) {
    return (key, params) => String(t(key, params)).replace(/\{(\w+)\}/g, (match, name) => params && name in params ? String(params[name]) : match);
}
/** Only refresh metadata. Never repeat a search, test, or settings read when polling. */
export function useIndexStatus(read, revision = 0) {
    const load = useRef(read);
    load.current = read;
    const [status, setStatus] = useState();
    const [failed, setFailed] = useState(false);
    const enabled = !!read;
    useEffect(() => {
        if (!enabled)
            return;
        let timer;
        let active;
        const refresh = async () => {
            clearTimeout(timer);
            active?.abort();
            if (document.visibilityState === 'hidden')
                return;
            const controller = active = new AbortController();
            let delay = 10_000;
            try {
                const next = await load.current(controller.signal);
                if (controller.signal.aborted)
                    return;
                setStatus(next);
                setFailed(false);
                const job = next.vectorization;
                if (job?.state === 'running' || job?.state === 'waiting')
                    delay = 1500;
                if (job?.nextAt)
                    delay = Math.min(delay, Math.max(500, job.nextAt - Date.now() + 250));
            }
            catch {
                if (!controller.signal.aborted)
                    setFailed(true);
            }
            if (!controller.signal.aborted)
                timer = setTimeout(refresh, delay);
        };
        void refresh();
        document.addEventListener('visibilitychange', refresh);
        return () => {
            document.removeEventListener('visibilitychange', refresh);
            clearTimeout(timer);
            active?.abort();
        };
    }, [enabled, revision]);
    return { status, failed };
}
const time = (at) => new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
const percent = (ratio) => Number((ratio * 100).toFixed(2));
export function VectorStatus({ status, failed, t }) {
    if (failed)
        return _jsx("div", { className: "dcr-error", role: "alert", children: t('statusUnavailable') });
    if (!status)
        return null;
    const { vectorization: job, semantic } = status;
    const coverage = percent(semantic.coverage);
    if (!job)
        return _jsx("span", { className: "dcr-hint", children: semantic.enabled ? t('vectorCoverage', { coverage }) : t('vectorOff') });
    const { state, pending, active, nextAt, lastCompletedAt } = job;
    const detail = state === 'running' ? t('batchSizeNow', { count: active })
        : state === 'failed' ? (nextAt ? t('retryAt', { time: time(nextAt) }) : t('manualRetry'))
            : state === 'waiting' && nextAt ? t('nextBatch', { time: time(nextAt) })
                : state === 'complete' && lastCompletedAt ? t('completedAt', { time: time(lastCompletedAt) }) : '';
    return _jsxs("div", { className: "dcr-vectors", "data-state": state, "data-role": "vectorization", children: [_jsxs("div", { className: "dcr-vector-line", role: "status", children: [_jsxs("strong", { className: "dcr-vector-label", children: [_jsx("span", { className: "dcr-indicator", "aria-hidden": "true" }), t(state === 'waiting' && lastCompletedAt ? 'betweenBatches' : `vectors_${state}`)] }), detail && _jsx("span", { children: detail }), semantic.enabled && status.docs > 0 && _jsxs(_Fragment, { children: [_jsx("progress", { "aria-label": t('vectorCoverage', { coverage }), value: status.vectors, max: status.docs }), _jsx("span", { children: t('vectorCounts', { done: status.vectors, total: status.docs, coverage }) }), pending > 0 && _jsx("span", { children: t('pendingCount', { pending }) }), !semantic.ready && semantic.coverage < job.threshold && _jsx("span", { children: t('requiredCoverage', { threshold: percent(job.threshold) }) })] })] }), job.error && _jsx("div", { className: "dcr-error", role: "alert", children: job.error })] });
}
