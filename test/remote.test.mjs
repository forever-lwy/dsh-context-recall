import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { Context } from '@deepseek-ai/cordis'
import { TypertRegistry } from '@deepseek-ai/dsh-typert-registry'
import { TypertGatewayService } from '@deepseek-ai/dsh-api-gateway'
import { apply as installRemote } from '@deepseek-ai/dsh-api-gateway/client'
import { HostConnectionService } from '@deepseek-ai/dsh-client-connection'
import { installConnection } from '@deepseek-ai/dsh-client-connection/client'
import { LlmRuntime, LlmAdapter } from '@deepseek-ai/dsh-llm'
import * as React from 'react'
import * as jsxRuntime from 'react/jsx-runtime'
import * as ReactDOM from 'react-dom'
import { z } from 'zod'
import { ConfigStore } from '../lib/store.js'
import { ContextRecallService } from '../lib/settings.js'
import { remoteInfo } from '../lib/remote.js'

class CatalogAdapter extends LlmAdapter {
  providerInfo(id) { return { id, name: 'Synthetic provider' } }
  async listModels(provider) { return [{ provider, id: 'summary-small', name: 'Synthetic summary model' }] }
  async *stream() { throw new Error('Settings tests must not generate model output') }
}

test('compiled GUI reads, tests and saves through HTTP Remote transport with credentials and conflicts', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'context-recall-remote-'))
  const host = new Context()
  const client = new Context()
  t.after(async () => {
    await client.fiber.dispose()
    await host.fiber.dispose()
    await rm(directory, { recursive: true, force: true })
  })
  new TypertRegistry(host)
  new TypertRegistry(client)
  new HostConnectionService(host, [], {})
  host.provide('remoteAccess', { decide: () => { throw new Error('Owner should bypass access policy') } })
  new TypertGatewayService(host, {})
  const peer = host.connection.createPeer({ principal: { kind: 'owner' }, interactions: 'none' })
  new LlmRuntime(host)
  host.llm.registerAdapter(['synthetic-provider'], new CatalogAdapter())
  const credentials = new Map()
  host.provide('credentials', {
    describe: async ref => ({ configured: credentials.has(ref), writable: true }),
    resolve: async ref => credentials.has(ref) ? { value: credentials.get(ref) } : undefined,
    set: async (ref, value) => { credentials.set(ref, value) },
    unset: async ref => { credentials.delete(ref) },
  })
  const store = new ConfigStore(join(directory, 'settings.json'))
  await store.load()
  const service = new ContextRecallService(host, store)
  host.typert.remotes.register(remoteInfo)
  const requests = []
  const handler = host.connection.createSharedFetchHandler('/api')
  installConnection(client, { interactions: 'none', transport: {
    async fetch(url, init) {
      const request = new Request(new URL(url, 'http://localhost/'), init)
      // Preserve route/envelope evidence without duplicating the secret body.
      requests.push({ path: new URL(request.url).pathname, type: (await request.clone().json()).type })
      return handler.fetch(request, peer)
    },
    openStream() { throw new Error('Configuration uses unary requests') },
  } })
  installRemote(client)
  const definitions = []
  const styles = []
  runInNewContext(await readFile(new URL('../lib/client.js', import.meta.url), 'utf8'), {
    window: { __ModuleLoader__: { load: definition => definitions.push(definition) } },
    document: { createElement: () => ({ dataset: {}, remove() {} }), head: { appendChild: element => styles.push(element) } },
  })
  const dependencies = { react: React, 'react/jsx-runtime': jsxRuntime, 'react-dom': ReactDOM, zod: { z } }
  const plugin = definitions[0].factory(specifier => {
    assert.ok(Object.hasOwn(dependencies, specifier), `Unexpected browser import: ${specifier}`)
    return dependencies[specifier]
  })
  const registrations = []
  client.provide('slots', {
    inject: (_name, callback) => callback(),
    register: (options, component) => { registrations.push({ options, component }); return () => {} },
  })
  client.provide('locale', { register: () => () => {}, bind: () => key => key })
  await client.plugin(plugin)
  const section = registrations.find(entry => entry.options.name === 'settings.section')
  assert.ok(section)
  const face = section.options.inject()
  const signal = new AbortController().signal
  const initial = await face.read(signal)
  assert.deepEqual(initial.models.map(model => [model.provider, model.model]), [['synthetic-provider', 'summary-small']])
  assert.equal(initial.credential.configured, false)
  assert.equal(initial.config.compression.thresholdRatio, null)
  assert.equal(styles.length, 1)
  assert.equal(registrations.find(entry => entry.options.key === 'recall').options.name, 'tool.call.toolview')

  const config = initial.config
  config.compression = { provider: 'synthetic-provider', model: 'summary-small' }
  const changes = []
  const stopChanges = service.onSaved(changed => changes.push(changed))
  const secret = 'synthetic-test-key-do-not-return'
  const saved = await face.save({ config, expectedRevision: initial.revision, apiKey: secret }, signal)
  assert.equal(saved.revision, initial.revision + 1)
  assert.equal(saved.credential.configured, true)
  assert.equal(JSON.stringify(saved).includes(secret), false)
  assert.equal((await readFile(store.path, 'utf8')).includes(secret), false)
  assert.equal(credentials.size, 1)
  assert.ok([...credentials.values()].includes(secret))
  assert.equal(saved.config.compression.thresholdRatio, null, 'older clients inherit the native policy')

  // Exercise the browser bundle, the actual Remote codec and the embedding adapter together.
  const outgoing = []
  const mock = t.mock.method(globalThis, 'fetch', async (url, init) => {
    outgoing.push({ url, auth: init.headers.Authorization, input: JSON.parse(init.body).input })
    if (init.headers.Authorization === 'Bearer draft-test-key') {
      return Response.json({ data: [{ index: 0, embedding: [1, 0, 0] }] })
    }
    return Response.json({ code: 30014, message: `Token is invalid. Echo: ${secret}` }, { status: 401 })
  })
  const draft = structuredClone(config)
  draft.embedding.baseURL = 'https://test.invalid/v1'
  await assert.rejects(face.test({ config: draft }, signal), error => {
    assert.match(error.message, /HTTP 401.*30014.*API Key/)
    assert.equal(error.message.includes(secret), false)
    return true
  })
  assert.equal((await face.test({ config: draft, apiKey: 'draft-test-key' }, signal)).dimensions, 3)
  await assert.rejects(face.test({ config: draft, clearApiKey: true }, signal), /未提供 API Key/)
  mock.mock.restore()
  assert.deepEqual(outgoing.map(row => row.auth), [`Bearer ${secret}`, 'Bearer draft-test-key', undefined])
  assert.ok(outgoing.every(row => row.url === 'https://test.invalid/v1/embeddings' && row.input.length === 1 && row.input[0] === 'connection test'))
  assert.equal(store.revision(), saved.revision)
  assert.deepEqual([...credentials.values()], [secret])
  const detach = service.attachSearch({
    status: async () => ({ ok: true, sessions: 3, docs: 20, vectors: 16, workspaces: [],
      semantic: { enabled: true, ready: false, coverage: 0.8 },
      vectorization: { state: 'failed', active: 0, pending: 4, threshold: 0.9, error: 'HTTP 401 · 错误码 30014', nextAt: 123456 } }),
  })
  const search = registrations.find(entry => entry.options.name === 'main').options.inject()
  for (const surface of [face, search]) {
    const status = await surface.status(signal)
    assert.equal(status.vectorization.pending, 4)
    assert.equal(status.vectorization.nextAt, 123456)
    assert.match(status.vectorization.error, /401.*30014/)
    assert.equal(JSON.stringify(status).includes(secret), false)
  }
  detach()

  await assert.rejects(face.save({ config, expectedRevision: initial.revision }, signal), /其他窗口修改/)
  assert.equal((await face.read(signal)).revision, saved.revision)
  const invalid = structuredClone(config)
  invalid.compression.model = ''
  await assert.rejects(face.save({ config: invalid, expectedRevision: saved.revision }, signal))
  assert.equal((await face.read(signal)).revision, saved.revision)
  config.compression.thresholdRatio = 0.575
  const custom = await face.save({ config, expectedRevision: saved.revision }, signal)
  assert.deepEqual(changes, [true, false], 'only the saved key resets embedding failures; tests and compression edits do not')
  stopChanges()
  assert.equal(custom.config.compression.thresholdRatio, 0.575)
  assert.equal((await face.read(signal)).config.compression.thresholdRatio, 0.575)
  assert.equal(JSON.parse(await readFile(store.path, 'utf8')).config.compression.thresholdRatio, 0.575)
  const stopValidation = service.addThresholdValidator(ratio => {
    if (ratio !== null && ratio <= 0.6) throw new Error('自动压缩比例须高于原生保留比例 60%。')
  })
  const beforeRejectedSave = await readFile(store.path, 'utf8')
  await assert.rejects(face.save({ config, expectedRevision: custom.revision, apiKey: 'must-not-replace-key' }, signal), /60%/)
  assert.equal(await readFile(store.path, 'utf8'), beforeRejectedSave)
  assert.deepEqual([...credentials.values()], [secret])
  assert.equal((await face.read(signal)).revision, custom.revision)
  stopValidation()
  config.compression.thresholdRatio = null
  const cleared = await face.save({ config, expectedRevision: custom.revision, clearApiKey: true }, signal)
  assert.equal(cleared.config.compression.thresholdRatio, null)
  assert.equal(cleared.credential.configured, false)
  assert.equal(credentials.size, 0)
  assert.ok(requests.every(request => request.type === 'client-request'))
  assert.ok(requests.some(request => request.path === '/api/contextRecall/get'))
  assert.ok(requests.some(request => request.path === '/api/contextRecall/save'))
})
