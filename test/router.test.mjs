/**
 * Standalone tests for dsh-model-router's routing logic.
 * Run: node test/router.test.mjs
 */
import assert from 'node:assert/strict'
import {
  collectText,
  createRouter,
  decideTier,
  gatherUserMessages,
  hasImageBlocks,
  normalizeConfig,
  scoreTask,
} from '../lib/index.js'

let passed = 0
const pending = []
function check(name, fn) {
  pending.push((async () => {
    try {
      await fn()
      passed += 1
      console.log('  ✓ ' + name)
    } catch (error) {
      console.error('  ✗ ' + name)
      console.error('    ' + (error && error.message ? error.message : String(error)))
      process.exitCode = 1
    }
  })())
}

const cfg = normalizeConfig(undefined)

// ---------------------------------------------------------------------------
console.log('normalizeConfig')
check('defaults applied', () => {
  assert.equal(cfg.provider, 'deepseek-official')
  assert.equal(cfg.fastModel, 'deepseek-v4-flash')
  assert.equal(cfg.proModel, 'deepseek-v4-pro')
  assert.equal(cfg.visionModel, 'deepseek-v4-flash-vision-exp')
  assert.equal(cfg.complexityThreshold, 2)
  assert.equal(cfg.toolName, 'switch_model')
  assert.equal(cfg.enabled, true)
})
check('overrides win, empty values ignored', () => {
  const c = normalizeConfig({ proModel: 'deepseek-v4-pro', fastModel: '', toolName: 'x', enabled: false })
  assert.equal(c.proModel, 'deepseek-v4-pro')
  assert.equal(c.fastModel, 'deepseek-v4-flash')
  assert.equal(c.toolName, 'x')
  assert.equal(c.enabled, false)
})

// ---------------------------------------------------------------------------
console.log('message helpers')
const textMsg = { role: 'user', content: [{ type: 'text', text: '你好' }] }
const imageMsg = { role: 'user', content: [{ type: 'text', text: '看图' }, { type: 'image', attachment: { id: 'x' } }] }
const toolImageMsg = { role: 'user', content: [{ type: 'text', text: '工具结果' }, { type: 'tool-result', content: [{ type: 'image', attachment: { id: 'y' } }] }] }
check('collectText joins text blocks only', () => {
  assert.equal(collectText(imageMsg.content), '看图\n')
  assert.equal(collectText(toolImageMsg.content), '工具结果\n')
})
check('hasImageBlocks detects top-level and nested tool-result images', () => {
  assert.equal(hasImageBlocks(textMsg.content), false)
  assert.equal(hasImageBlocks(imageMsg.content), true)
  assert.equal(hasImageBlocks(toolImageMsg.content), true)
})
check('gatherUserMessages collects texts + image flag', () => {
  const agent = { session: { deriveMessages: () => [textMsg, imageMsg, { role: 'assistant', content: [{ type: 'text', text: 'ok' }] }] } }
  const state = gatherUserMessages(agent)
  assert.deepEqual(state.userTexts.map((t) => t.trim()), ['你好', '看图'])
  assert.equal(state.images, true)
})
check('gatherUserMessages tolerates a broken session', () => {
  const agent = { session: { deriveMessages: () => { throw new Error('boom') } } }
  const state = gatherUserMessages(agent)
  assert.deepEqual(state.userTexts, [])
  assert.equal(state.images, false)
  assert.deepEqual(gatherUserMessages(undefined), { images: false, userTexts: [] })
})

// ---------------------------------------------------------------------------
console.log('complexity scoring')
check('greeting is simple', () => {
  assert.equal(scoreTask(['你好']), 0)
  assert.equal(scoreTask(['ok']), 0)
})
check('short chat stays simple', () => {
  assert.equal(scoreTask(['今天天气怎么样？']), 0)
})
check('medium request with analysis keyword -> >=1', () => {
  assert.ok(scoreTask(['请分析一下这个问题。']) >= 1)
})
check('code block request -> heavy', () => {
  assert.ok(scoreTask(['```js\nconst x = 1\n```']) >= 2)
})
check('long request -> heavy', () => {
  assert.ok(scoreTask(['x'.repeat(1100)]) >= 2)
})
check('empty input -> 0', () => {
  assert.equal(scoreTask([]), 0)
  assert.equal(scoreTask(undefined), 0)
})

// ---------------------------------------------------------------------------
console.log('tier decision')
check('no images + simple -> fast', () => {
  assert.equal(decideTier(cfg, { images: false, userTexts: ['你好'] }).tier, 'fast')
})
check('no images + heavy -> pro', () => {
  assert.equal(decideTier(cfg, { images: false, userTexts: ['请设计并实现一个算法来求解这个问题并证明其复杂度。'] }).tier, 'pro')
})
check('images -> vision', () => {
  assert.equal(decideTier(cfg, { images: true, userTexts: ['看图'] }).tier, 'vision')
  assert.equal(decideTier(cfg, { images: true, userTexts: [] }).model, cfg.visionModel)
})

// ---------------------------------------------------------------------------
console.log('router overrides + applyDecision')
function agentOf(userTexts, images = false) {
  return {
    id: 'session-1',
    session: {
      deriveMessages: () => [
        ...userTexts.map((text) => ({ role: 'user', content: [{ type: 'text', text }] })),
        ...(images ? [{ role: 'user', content: [{ type: 'image', attachment: { id: 'i' } }] }] : []),
      ],
    },
  }
}

check('auto routes a heavy task to pro', async () => {
  const router = createRouter(cfg)
  const resolved = await router.applyDecision(agentOf(['你好']), { provider: 'deepseek-official', model: 'deepseek-v4-flash' })
  assert.equal(resolved.model, cfg.fastModel)
  const heavy = await router.applyDecision(agentOf(['请分析这段代码并优化性能，给出重构方案']), { provider: 'deepseek-official', model: 'deepseek-v4-flash' })
  assert.equal(heavy.model, cfg.proModel)
})

check('images route to vision model', async () => {
  const router = createRouter(cfg)
  const resolved = await router.applyDecision(agentOf(['看图'], true), { provider: 'deepseek-official', model: 'deepseek-v4-flash' })
  assert.equal(resolved.model, cfg.visionModel)
})

check('non-deepseek provider passes through', async () => {
  const router = createRouter(cfg)
  const resolved = await router.applyDecision(agentOf(['请分析一个超长的复杂任务'], true), { provider: 'other-provider', model: 'whatever' })
  assert.equal(resolved.model, 'whatever')
  assert.equal(resolved.provider, 'other-provider')
})

check('manual override fast/pro/vision/auto', async () => {
  const router = createRouter(cfg)
  const agent = agentOf(['请设计一个完整的系统架构并实现它'], true) // would otherwise be vision
  router.overrides.set(agent.id, 'fast')
  assert.equal((await router.applyDecision(agent, { provider: 'deepseek-official', model: 'deepseek-v4-flash' })).model, cfg.fastModel)
  router.overrides.set(agent.id, 'pro')
  assert.equal((await router.applyDecision(agent, { provider: 'deepseek-official', model: 'deepseek-v4-flash' })).model, cfg.proModel)
  router.overrides.set(agent.id, 'vision')
  assert.equal((await router.applyDecision(agent, { provider: 'deepseek-official', model: 'deepseek-v4-flash' })).model, cfg.visionModel)
  router.overrides.set(agent.id, 'auto')
  assert.equal((await router.applyDecision(agent, { provider: 'deepseek-official', model: 'deepseek-v4-flash' })).model, cfg.visionModel)
})

check('unchanged model returns same config without churn', async () => {
  const router = createRouter(cfg)
  const agent = agentOf(['你好'])
  const resolved = await router.applyDecision(agent, { provider: 'deepseek-official', model: 'deepseek-v4-flash' })
  assert.equal(resolved.model, cfg.fastModel)
})

check('vision route kept when catalog lacks an image-capable model', async () => {
  const llm = { resolveModelInfo: async () => ({ inputModalities: ['text'] }) }
  const router = createRouter(cfg, { llm })
  const resolved = await router.applyDecision(agentOf(['看图'], true), { provider: 'deepseek-official', model: 'deepseek-v4-flash' })
  assert.equal(resolved.model, 'deepseek-v4-flash') // falls back to current model
})

// ---------------------------------------------------------------------------
console.log('waterfall ordering: root-registered router is outermost and wins')
check('router (first) post-processes after built-in selection (second)', async () => {
  const router = createRouter(cfg)
  const agent = agentOf(['请设计并实现一个算法，并证明其时间复杂度。']) // heavy -> pro
  const builtInSelection = { assembled: { provider: 'deepseek-official', model: 'deepseek-v4-flash' } }
  // Real deployment order: the router registers at boot (ROOT, outermost),
  // the built-in model selection registers during agent setup (inner).
  const listeners = [
    // 1) our router — outermost: post-processes last, its return is final
    async (payload, next) => {
      const resolved = await next()
      return router.applyDecision(payload.agent, resolved)
    },
    // 2) built-in model selection — inner: re-applies selection.assembled
    async (payload, next) => {
      const resolved = await next()
      const selected = builtInSelection.assembled
      if (!selected) return resolved
      const { reasoningEffort: _drop, ...rest } = resolved
      return { ...rest, provider: selected.provider, model: selected.model }
    },
  ]
  const seed = { provider: 'deepseek-official', model: 'deepseek-v4-flash', temperature: 0.5 }
  // Mirror Cordis' waterfall: shift one callback per next(), innermost = seed.
  const runWaterfall = async () => {
    const cbs = [...listeners]
    const inner = () => seed
    const args = [{ agent }]
    const next = () => (cbs.shift() ?? inner)(...args)
    args.push(next)
    return next()
  }
  const final = await runWaterfall()
  assert.equal(final.model, cfg.proModel) // router's decision survives the built-in listener
})

await (async () => {
  // Re-run the ordering check with images: the router must still win with vision.
  const router = createRouter(cfg)
  const agent = agentOf(['看图'], true)
  const listeners = [
    async (payload, next) => {
      const resolved = await next()
      return router.applyDecision(payload.agent, resolved)
    },
    async (payload, next) => {
      const resolved = await next()
      return { ...resolved, model: 'deepseek-v4-flash' }
    },
  ]
  const seed = { provider: 'deepseek-official', model: 'deepseek-v4-flash' }
  const cbs = [...listeners]
  const inner = () => seed
  const args = [{ agent }]
  const next = () => (cbs.shift() ?? inner)(...args)
  args.push(next)
  const final = await next()
  assert.equal(final.model, cfg.visionModel)
  console.log('  ✓ router wins for vision tier too')
  passed += 1
})()

await Promise.all(pending)
console.log(`\n${passed} checks passed`)
