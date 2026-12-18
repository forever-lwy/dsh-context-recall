import { ModelController } from '@deepseek-ai/dsh-api-settings-controller'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { Context, symbols } from '@deepseek-ai/cordis'
import Loader, { Group } from '@deepseek-ai/cordis-plugin-loader'
import { composeEntries, loadOverlayPatches } from '@deepseek-ai/dsh-app-boot'
import { SessionController } from '@deepseek-ai/dsh-api-session-controller'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createSession, installSessions } from './session-fixture.mjs'
import { AgentRegistry } from '@deepseek-ai/dsh-agent'
import SessionQuerySqlite from '@deepseek-ai/dsh-session-query-sqlite'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import { HostConnectionService } from '@deepseek-ai/dsh-client-connection'
import { FileUploads } from '@deepseek-ai/dsh-client-file-upload'
import { LlmRuntime, LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'
import { AgentLoop } from '@deepseek-ai/dsh-agent-loop'
import * as JsonlPersistence from '@deepseek-ai/dsh-session-persistence-jsonl'
import { SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { ToolRuntime } from '@deepseek-ai/dsh-tools'
import * as Plugin from '../lib/index.js'

const implementation = service => service?.[symbols.original] ?? service
const patchFile = new URL('../cordis.patch.yml', import.meta.url).pathname

test('bundle owns an isolated search service and leaves all native query/controller rows unchanged', () => {
  const native = [
    { id: 'session-query-sqlite', name: '@deepseek-ai/dsh-session-query-sqlite', config: { path: ':memory:', openAt: 'never' } },
    { id: 'session-controller', name: '@deepseek-ai/dsh-api-session-controller' },
    { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic', disabled: true },
  ]
  const warnings = []
  const result = composeEntries([[{ insert: native }], loadOverlayPatches('activation-test', patchFile)], message => warnings.push(message))
  assert.deepEqual(warnings, [])
  for (const entry of native) assert.deepEqual(result.find(row => row.id === entry.id), entry)
  const scope = result.find(row => row.id === 'context-recall-scope')
  assert.equal(scope?.name, 'cordis:group')
  assert.equal(scope?.group, true)
  assert.equal(scope?.isolate.sessionQuery, true)
  assert.ok(scope.config.some(row => row.name === '@deepseek-ai/dsh-session-query-sqlite' && row.id !== 'session-query-sqlite'))
  assert.ok(scope.config.some(row => row.name === '@forever-lwy/dsh-context-recall'))
})

class CatalogAdapter extends LlmAdapter {
  providerInfo(id) { return { id, name: 'Synthetic activation provider' } }
  async listModels(provider) { return [{ provider, id: 'small', name: 'Synthetic model' }] }
  async *stream() { throw new Error('Activation checks must not generate model output') }
}

function unwrapReply(reply) {
  let value = reply.result ?? reply
  for (let i = 0; i < 3 && value && typeof value === 'object' && 'ok' in value; i++) {
    assert.equal(value.ok, true, JSON.stringify(value.error))
    value = value.value
  }
  return value
}

test('enabling and disabling the real isolated bundle preserves native SessionController and its HTTP model catalog', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'context-recall-activation-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = directory
  const ctx = new Context()
  try {
    await installSessions(ctx)
    for (const service of [TypertRegistry, AgentRegistry, LlmRuntime]) await ctx.plugin(service)
    await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false, includeRuntimeContext: false })
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    ctx.llm.registerAdapter(['synthetic-activation'], new CatalogAdapter())
    ctx.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'synthetic-activation', model: 'small' }) })
    ctx.provide('attachments', { imageLimits: { maxImageBytes: 1048576 } })
    ctx.provide('fs', { resolve: async path => path, processPath: path => path })
    ctx.provide('fileReferences', {})
    ctx.provide('workingDirectory', {})
    ctx.provide('workspaceRegistry', { archivedSessionIds: [], list: () => [] })
    ctx.provide('sessionPersistence', { list: async () => [] })
    ctx.provide('credentials', { describe: async () => ({ configured: false, writable: true }), resolve: async () => undefined })
    ctx.provide('remoteAccess', { decide: () => { throw new Error('Owner must bypass access policy') }, allows: () => true })
    // Use the real traced service. Borrowing its prototype on a plain object
    // hides the callback-identity cleanup defect exercised below.
    ctx.provide('commands', { registerFileReceiptResolver: () => () => {} })
    new HostConnectionService(ctx, [], {})
    await ctx.plugin(FileUploads)
    new TypertGatewayService(ctx, {})
    await ctx.plugin(ModelController)
    const peer = ctx.connection.createPeer({ principal: { kind: 'owner' }, interactions: 'none' })
    const handler = ctx.connection.createSharedFetchHandler('/api')
    const readCatalog = async () => {
      const method = 'models/catalog'
      const response = await handler.fetch(new Request(`http://localhost/api/${method}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload: { args: {} } }),
      }), peer)
      assert.equal(response.status, 200)
      return unwrapReply(await response.json())
    }

    const nativeQueryFiber = await ctx.plugin(SessionQuerySqlite, { path: ':memory:', openAt: 'never' })
    const controllerFiber = await ctx.plugin(SessionController, {})
    const nativeQuery = implementation(ctx.sessionQuery)
    const controller = implementation(ctx.sessionController)
    const resourceBefore = ctx.typert.resources.get('session')
    assert.equal((await readCatalog()).groups[0].models[0].id, 'small')

    const loader = new Loader(ctx, { baseUrl: new URL('../package.json', import.meta.url).href })
    loader.builtins.group = Group
    // Loader installs its context-isolation hooks through a child plugin.
    await new Promise(resolve => setImmediate(resolve))
    const originalImport = loader.import.bind(loader)
    // Keep production module identities, replacing only bare module resolution
    // with these already imported, exact SDK exports in the isolated test host.
    loader.import = (name, ...args) => name === '@forever-lwy/dsh-context-recall' ? Plugin
      : name === '@deepseek-ai/dsh-session-query-sqlite' ? { default: SessionQuerySqlite } : originalImport(name, ...args)
    ctx.provide('dshHomePath', path => join(directory, path))
    const rows = composeEntries([loadOverlayPatches('activation-test', patchFile)])
    await loader.root.update(rows)
    await loader.await()
    const main = [...loader.entries()].find(entry => entry.options.name === '@forever-lwy/dsh-context-recall')
    assert.equal(main?.fiber?.state, 2)
    assert.ok(implementation(main.fiber.ctx.sessionQuery) !== nativeQuery, 'recall query must have its own service instance')
    assert.ok(implementation(ctx.sessionQuery) === nativeQuery, 'native query identity must stay unchanged')
    assert.ok(implementation(ctx.sessionController) === controller, 'native controller identity must stay unchanged')
    assert.equal(controllerFiber.state, 2)
    assert.equal(nativeQueryFiber.state, 2)
    assert.ok(ctx.typert.resources.get('session') === resourceBefore, 'native resource registration must stay unchanged')
    assert.equal(ctx.tools.get('recall').name, 'recall')
    assert.equal((await readCatalog()).groups[0].models[0].id, 'small')

    await loader.root.update([])
    await loader.await()
    assert.equal(ctx.get('contextRecall'), undefined)
    assert.equal(ctx.tools.get('recall'), undefined)
    assert.ok(implementation(ctx.sessionQuery) === nativeQuery, 'native query identity must stay unchanged')
    assert.ok(implementation(ctx.sessionController) === controller, 'native controller identity must stay unchanged')
    assert.equal(controllerFiber.state, 2)
    assert.ok(ctx.typert.resources.get('session') === resourceBefore, 'native resource registration must stay unchanged')
    assert.equal((await readCatalog()).groups[0].models[0].id, 'small')
  } finally {
    await ctx.fiber.dispose()
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    await rm(directory, { recursive: true, force: true })
  }
})

test('session controller reloads with recall installed; HTTP list/create work without changing history', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'context-recall-controller-recovery-'))
  const previousHome = process.env.DSH_HOME
  process.env.DSH_HOME = directory
  const ctx = new Context()
  try {
    await installSessions(ctx)
    for (const service of [TypertRegistry, AgentRegistry, LlmRuntime]) await ctx.plugin(service)
    await ctx.plugin(SystemPrompt, { includeHarnessIdentity: false, includeRuntimeContext: false })
    await ctx.plugin(ToolRuntime)
    await ctx.plugin(NativeToolRegistry)
    await ctx.plugin(AgentLoop, {})
    ctx.llm.registerAdapter(['synthetic-recovery'], new CatalogAdapter())
    ctx.provide('agentDefaultModel', { currentSelection: () => ({ provider: 'synthetic-recovery', model: 'small' }) })
    ctx.provide('attachments', { imageLimits: { maxImageBytes: 1048576 } })
    ctx.provide('fs', { resolve: async path => path, processPath: path => path })
    ctx.provide('fileReferences', {})
    ctx.provide('workingDirectory', {})
    ctx.provide('workspaceRegistry', { archivedSessionIds: [], list: () => [] })
    await ctx.plugin(JsonlPersistence, { root: join(directory, 'sessions'), compression: 'none' })
    ctx.provide('credentials', { describe: async () => ({ configured: false, writable: true }), resolve: async () => undefined })
    ctx.provide('remoteAccess', { decide: () => { throw new Error('Owner must bypass access policy') }, allows: () => true })
    ctx.provide('commands', { registerFileReceiptResolver: () => () => {} })
    new HostConnectionService(ctx, [], {})
    new TypertGatewayService(ctx, {})
    await ctx.plugin(ModelController)
    const peer = ctx.connection.createPeer({ principal: { kind: 'owner' }, interactions: 'none' })
    const handler = ctx.connection.createSharedFetchHandler('/api')
    const rpc = async (method, args = {}, expectUnavailable = false) => {
      const response = await handler.fetch(new Request(`http://localhost/api/${method}`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'client-request', rpcId: randomUUID(), method, payload: { args } }),
      }), peer)
      if (expectUnavailable) { assert.equal(response.status, 404); return { unavailable: true } }
      assert.equal(response.status, 200)
      return response.json()
    }
    const retained = await Promise.all(['retained-session-one', 'retained-session-two'].map(async id => {
      const session = await createSession(ctx, SessionId(id))
      session.append('user/message', createUserMessage({
        content: [{ type: 'text', text: `Original retained history ${id}` }], source: { kind: 'user' },
      }), { surfaceOp: 'append' })
      return { session, events: session.snapshotEvents() }
    }))
    for (const { session, events } of retained) {
      const handle = await ctx.sessionPersistence.create(session.header)
      await handle.append(events)
      await handle.flush()
      await handle.close()
    }
    const loader = new Loader(ctx, { baseUrl: new URL('../package.json', import.meta.url).href })
    loader.builtins.group = Group
    await new Promise(resolve => setImmediate(resolve))
    const originalImport = loader.import.bind(loader)
    loader.import = (name, ...args) => name === '@forever-lwy/dsh-context-recall' ? Plugin
      : name === '@deepseek-ai/dsh-session-query-sqlite' ? { default: SessionQuerySqlite }
        : name === '@deepseek-ai/dsh-api-session-controller' ? { default: SessionController }
          : name === '@deepseek-ai/dsh-client-file-upload' ? { default: FileUploads }
            : originalImport(name, ...args)
    ctx.provide('dshHomePath', path => join(directory, path))
    const nativeRows = [
      { id: 'session-query-sqlite', name: '@deepseek-ai/dsh-session-query-sqlite', config: { path: ':memory:', openAt: 'never' } },
      { id: 'file-upload', name: '@deepseek-ai/dsh-client-file-upload' },
      { id: 'session-controller', name: '@deepseek-ai/dsh-api-session-controller', config: {} },
    ]
    await loader.root.update(nativeRows)
    await loader.await()
    assert.equal(loader.resolve('session-controller').fiber.state, 2)
    assert.equal(unwrapReply(await rpc('models/catalog')).groups[0].models[0].id, 'small')
    // Exercise the actual SDK service, not a prototype method borrowed onto a
    // plain object: caller-bound service tracing changes callback identities.
    await loader.update('session-controller', { disabled: true })
    await loader.await()
    await loader.update('session-controller', { disabled: false })
    await loader.await()
    // 0.2.2 fixed the rc.5 duplicate file-upload resolver: a controller-only
    // reload now recovers by itself, with and without the recall bundle.
    assert.equal(loader.resolve('session-controller').fiber.state, 2)
    assert.equal(unwrapReply(await rpc('models/catalog')).groups[0].models[0].id, 'small')
    const bundleRows = composeEntries([loadOverlayPatches('recovery-test', patchFile)])
    await loader.root.update([...nativeRows, ...bundleRows])
    await loader.await()
    assert.equal(loader.resolve('session-controller').fiber.state, 2)
    await loader.root.update(nativeRows)
    await loader.await()
    for (const { session, events } of retained) assert.deepEqual(session.snapshotEvents(), events)

    // Resetting the file-upload provider (the rc.5 recovery path) stays harmless.
    await loader.update('session-controller', { disabled: true })
    await loader.await()
    await loader.update('file-upload', { disabled: true })
    await loader.await()
    await loader.update('file-upload', { disabled: false })
    await loader.await()
    await loader.update('session-controller', { disabled: false })
    await loader.await()
    assert.equal(loader.resolve('session-controller').fiber.state, 2)
    assert.equal(unwrapReply(await rpc('models/catalog')).groups[0].models[0].id, 'small')
    const before = unwrapReply(await rpc('session/list', { _request: {} }))
    for (const { session } of retained) assert.ok(before.items.some(item => item.sessionId === session.id))
    const created = unwrapReply(await rpc('session/create', { request: { cwd: directory } }))
    assert.ok(typeof created.sessionId === 'string' && created.sessionId.length > 0)
    const after = unwrapReply(await rpc('session/list', { _request: {} }))
    assert.ok(after.items.some(item => item.sessionId === created.sessionId))
    for (const { session, events } of retained) {
      assert.ok(after.items.some(item => item.sessionId === session.id))
      assert.deepEqual(session.snapshotEvents(), events)
      const handle = await ctx.sessionPersistence.open(session.id, 'read')
      try { assert.deepEqual((await handle.read()).events, events) }
      finally { await handle.close() }
    }
  } finally {
    await ctx.fiber.dispose()
    if (previousHome === undefined) delete process.env.DSH_HOME
    else process.env.DSH_HOME = previousHome
    await rm(directory, { recursive: true, force: true })
  }
})
