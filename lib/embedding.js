import { createHash } from 'node:crypto';
export class EmbeddingError extends Error {
    constructor(message) { super(message); this.name = 'EmbeddingError'; }
}
/** Untrusted provider bodies, transport errors and credential exceptions may contain keys or input. */
export function embeddingFailure(error) {
    return error instanceof EmbeddingError ? error.message : '向量处理出现异常，请检查向量服务与本地索引。';
}
const httpReasons = {
    400: '请求参数无效，请检查模型 ID、维度和输入长度。',
    401: '身份验证失败，API Key 无效或已失效。',
    402: '余额或可用额度不足。',
    403: '服务拒绝访问，请检查账户及模型权限。',
    404: '找不到接口或模型，请检查 Base URL 和模型 ID。',
    408: '服务端处理请求超时。',
    413: '输入过长，请降低单条文本长度或每批文本数。',
    422: '服务无法处理输入，请检查模型参数和文本长度。',
    429: '请求过于频繁或超出配额，请检查服务限额。',
    502: '上游服务响应异常。',
    503: '向量服务暂时不可用。',
    504: '网关等待向量服务响应超时。',
};
const codeReasons = {
    invalid_api_key: httpReasons[401], insufficient_quota: httpReasons[402],
    model_not_found: httpReasons[404], context_length_exceeded: httpReasons[413],
    rate_limit_exceeded: httpReasons[429],
};
// Only display bounded numeric codes and known symbolic codes, never free-form messages.
function serviceError(status, data, hasKey) {
    const code = data?.error?.code ?? data?.code ?? data?.error?.type;
    const id = typeof code === 'number' || typeof code === 'string' ? String(code) : '';
    const named = Object.hasOwn(codeReasons, id);
    const detail = named || /^\d{1,9}$/.test(id) ? ` · 错误码 ${id}` : '';
    const reason = status === 401 && !hasKey ? '未提供 API Key，请检查凭据引用或填写新密钥。'
        : named ? codeReasons[id] : httpReasons[status] ?? (status >= 500 ? '向量服务内部错误。' : '向量服务拒绝了请求。');
    return new EmbeddingError(`HTTP ${status}${detail} · ${reason}`);
}
function transportError(error, timeoutMs) {
    const code = error?.cause?.code;
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN')
        return new EmbeddingError('无法解析向量服务域名，请检查 Base URL 和 DNS。');
    if (code === 'ECONNREFUSED')
        return new EmbeddingError('向量服务拒绝连接，请检查地址、端口和服务状态。');
    if (code === 'ECONNRESET')
        return new EmbeddingError('向量服务连接被重置。');
    if (code === 'ETIMEDOUT' || code === 'UND_ERR_CONNECT_TIMEOUT' || error?.name === 'TimeoutError')
        return new EmbeddingError(`向量请求超时（超时设置 ${timeoutMs / 1000} 秒）。`);
    if (typeof code === 'string' && /CERT|TLS|SSL/.test(code))
        return new EmbeddingError('向量服务 TLS 连接或证书校验失败。');
    return new EmbeddingError('无法连接向量服务，请检查地址和网络。');
}
export function checkDimension(actual, expected) {
    if (expected && actual !== expected) {
        throw new EmbeddingError(`向量维度不匹配，期望 ${expected} 维，实际返回 ${actual} 维。请检查向量模型和输出维数。`);
    }
}
export function vectorFingerprint(config) {
    return createHash('sha256').update(JSON.stringify({ baseURL: config.baseURL.replace(/\/+$/, ''), model: config.model,
        dimensions: config.dimensions, queryPrefix: config.queryPrefix, documentPrefix: config.documentPrefix,
        maxInputChars: config.maxInputChars })).digest('hex');
}
/** Normalize and validate before any vectors can enter the persistent index. */
export function normalizeVector(value, dimension) {
    if (!Array.isArray(value) || value.length < 1 || value.length > 65536
        || value.some(v => typeof v !== 'number' || !Number.isFinite(v)))
        throw new EmbeddingError('向量服务返回的维度或数值无效。');
    checkDimension(value.length, dimension);
    const norm = Math.hypot(...value);
    if (!Number.isFinite(norm) || norm === 0)
        throw new EmbeddingError('向量服务返回了零向量或无效向量。');
    return Float32Array.from(value, v => v / norm);
}
/** OpenAI-compatible /embeddings transport; no local model or native runtime. */
export class OnlineEmbedder {
    config;
    resolveKey;
    fetcher;
    fingerprint;
    available;
    lifetime = new AbortController();
    queue = Promise.resolve();
    observedDimension;
    constructor(config, resolveKey, fetcher = fetch) {
        this.config = config;
        this.resolveKey = resolveKey;
        this.fetcher = fetcher;
        this.config = structuredClone(config);
        this.fingerprint = vectorFingerprint(config);
        this.available = config.enabled;
    }
    async ensureLoaded() { if (!this.available)
        throw new EmbeddingError('在线向量检索尚未启用。'); this.lifetime.signal.throwIfAborted(); }
    async embed(text, signal) { return (await this.run([this.config.queryPrefix + text], signal))[0]; }
    async embedBatch(texts, signal) {
        const result = [];
        for (let start = 0; start < texts.length; start += this.config.batchSize) {
            result.push(...await this.run(texts.slice(start, start + this.config.batchSize).map(v => this.config.documentPrefix + v), signal));
        }
        return result;
    }
    run(texts, signal) {
        const task = this.queue.then(() => this.request(texts, signal));
        this.queue = task.catch(() => undefined);
        return task;
    }
    async request(texts, callerSignal) {
        callerSignal?.throwIfAborted();
        await this.ensureLoaded();
        if (!texts.length)
            return [];
        const signal = AbortSignal.any([this.lifetime.signal, AbortSignal.timeout(this.config.timeoutMs), ...(callerSignal ? [callerSignal] : [])]);
        let key;
        try {
            key = await this.resolveKey();
        }
        catch {
            throw new EmbeddingError('无法读取向量服务凭据，请检查 API Key 凭据引用。');
        }
        if (signal.aborted)
            throw transportError(signal.reason, this.config.timeoutMs);
        const body = { model: this.config.model, input: texts.map(v => v.slice(0, this.config.maxInputChars)), encoding_format: 'float' };
        if (this.config.dimensions)
            body.dimensions = this.config.dimensions;
        let response;
        try {
            response = await this.fetcher(this.config.baseURL.replace(/\/+$/, '') + '/embeddings', {
                method: 'POST', headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
                body: JSON.stringify(body), signal, redirect: 'error',
            });
        }
        catch (error) {
            throw transportError(signal.reason ?? error, this.config.timeoutMs);
        }
        // Bound response allocation even if a faulty endpoint omits Content-Length.
        const reader = response.body?.getReader();
        const limit = response.ok ? 32 * 1024 * 1024 : 8192;
        let value;
        const pieces = [];
        let length = 0;
        try {
            if (!reader)
                throw new EmbeddingError('向量服务未返回数据。');
            while (true) {
                const part = await reader.read();
                if (part.done)
                    break;
                length += part.value.byteLength;
                if (length > limit) {
                    await reader.cancel();
                    throw new EmbeddingError('向量响应过大。');
                }
                pieces.push(part.value);
            }
            value = JSON.parse(Buffer.concat(pieces).toString('utf8'));
        }
        catch (error) {
            if (!response.ok)
                throw serviceError(response.status, undefined, !!key);
            if (error instanceof EmbeddingError)
                throw error;
            if (signal.aborted)
                throw transportError(signal.reason, this.config.timeoutMs);
            throw new EmbeddingError('向量响应格式无效或传输中断。');
        }
        finally {
            reader?.releaseLock();
        }
        if (!response.ok || value?.error)
            throw serviceError(response.status, value, !!key);
        if (!Array.isArray(value?.data))
            throw new EmbeddingError('向量响应格式无效，未找到 data 数组。');
        if (value.data.length !== texts.length)
            throw new EmbeddingError(`向量响应数量不匹配，发送 ${texts.length} 条，收到 ${value.data.length} 条。`);
        if (value.data.some((v) => !Number.isInteger(v?.index)))
            throw new EmbeddingError('向量响应的序号缺失或无效。');
        const rows = [...value.data].sort((a, b) => a.index - b.index);
        if (rows.some((v, i) => v.index !== i))
            throw new EmbeddingError('向量响应的序号重复或越界。');
        const dimension = this.config.dimensions || this.observedDimension || rows[0]?.embedding?.length;
        const vectors = rows.map(row => normalizeVector(row.embedding, dimension));
        this.observedDimension = vectors[0].length;
        return vectors;
    }
    async dispose() { this.lifetime.abort(); await this.queue.catch(() => { }); }
}
