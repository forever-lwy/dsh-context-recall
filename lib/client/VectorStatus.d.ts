import type { StatusResult } from '../remote.js';
export type ReadStatus = (signal: AbortSignal) => Promise<StatusResult>;
type Translate = (key: string, params?: Record<string, unknown>) => string;
export declare function translator(t: Translate): (key: string, params?: Record<string, unknown>) => string;
/** Only refresh metadata. Never repeat a search, test, or settings read when polling. */
export declare function useIndexStatus(read: ReadStatus | undefined, revision?: number): {
    status: {
        ok: boolean;
        sessions: number;
        docs: number;
        vectors: number;
        semantic: {
            enabled: boolean;
            ready: boolean;
            coverage: number;
        };
        workspaces: {
            cwd: string;
            sessions: number;
        }[];
        lastReconcileAt?: number | undefined;
        vectorization?: {
            state: "off" | "manual" | "semanticOff" | "empty" | "waiting" | "running" | "failed" | "complete";
            pending: number;
            active: number;
            threshold: number;
            error?: string | undefined;
            nextAt?: number | undefined;
            lastCompletedAt?: number | undefined;
        } | undefined;
    } | undefined;
    failed: boolean;
};
export declare function VectorStatus({ status, failed, t }: {
    status?: StatusResult;
    failed: boolean;
    t: Translate;
}): import("react").JSX.Element | null;
export {};
