/**
 * dsh-model-router
 *
 * Automatically switches DeepSeek models for DeepSeek Harness agents.
 *
 * Every agent step goes through the `agent/request` waterfall, which freezes
 * the provider/model for that call. This plugin listens there (at the root
 * context, registered at boot — i.e. BEFORE the built-in model-selection
 * listener installed per agent during setup) and replaces the frozen
 * configuration before the request is dispatched:
 *
 *   - the conversation contains image blocks  -> vision model (default deepseek-v4-flash-vision-exp)
 *   - the task complexity score >= threshold  -> pro model    (default deepseek-v4-pro)
 *   - otherwise                                -> fast model   (default deepseek-v4-flash)
 *
 * In a Cordis waterfall the OUTERMOST listener post-processes last and its
 * return is final, so root registration makes the router the last word. A
 * matching root `system-prompt/assemble` listener keeps the prompt variables
 * in sync with the model actually used.
 *
 * A `switch_model` tool provides manual per-session overrides:
 *   switch_model(mode: auto | fast | pro | vision)
 *
 * The plugin consumes only host services (`tools`, `llm`) and events, so no
 * isolate realm is needed. Every contribution is fiber-owned: stopping or
 * updating the plugin removes the tool and the listeners.
 *
 * Configuration (defaults, overridable via the bundle patch row's `config`):
 *   provider            'deepseek-official'
 *   fastModel           'deepseek-v4-flash'
 *   proModel            'deepseek-v4-pro'
 *   visionModel         'deepseek-v4-flash-vision-exp'
 *   complexityThreshold 2
 *   toolName            'switch_model'
 *   enabled             true
 */

export const name = 'model-router'

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const DEFAULT_CONFIG = {
  provider: 'deepseek-official',
  fastModel: 'deepseek-v4-flash',
  proModel: 'deepseek-v4-pro',
  visionModel: 'deepseek-v4-flash-vision-exp',
  complexityThreshold: 2,
  toolName: 'switch_model',
  enabled: true,
}

/** Merge a raw config (bundle patch row `config`) over the defaults. */
export function normalizeConfig(raw) {
  const cfg = { ...DEFAULT_CONFIG }
  if (raw && typeof raw === 'object') {
    for (const key of Object.keys(DEFAULT_CONFIG)) {
      const value = raw[key]
      if (value !== undefined && value !== null && value !== '') cfg[key] = value
    }
  }
  return cfg
}

// ---------------------------------------------------------------------------
// Message helpers (read-only projection of the frozen session messages)
// ---------------------------------------------------------------------------

/** Whether a content-block list contains an image, including inside tool results. */
export function hasImageBlocks(blocks) {
  if (!Array.isArray(blocks)) return false
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue
    if (block.type === 'image') return true
    if (block.type === 'tool-result' && hasImageBlocks(block.content)) return true
  }
  return false
}

/** Join every text block of a content-block list. */
export function collectText(blocks) {
  if (!Array.isArray(blocks)) return ''
  let out = ''
  for (const block of blocks) {
    if (!block || typeof block !== 'object') continue
    if (block.type === 'text' && typeof block.text === 'string') out += block.text + '\n'
  }
  return out
}

/**
 * Project the signals the router needs from an Agent's derived messages:
 * whether any image is present, and the text of every user message.
 * Best-effort: a session shape we do not expect must never break routing.
 */
export function gatherUserMessages(agent) {
  const userTexts = []
  let images = false
  try {
    const messages = agent?.session?.deriveMessages?.() ?? []
    for (const message of messages) {
      if (!message || typeof message !== 'object') continue
      if (!images && hasImageBlocks(message.content)) images = true
      if (message.role === 'user') {
        const text = collectText(message.content)
        if (text.length > 0) userTexts.push(text)
      }
    }
  } catch {
    // ignore — fall through with whatever was collected
  }
  return { images, userTexts }
}

// ---------------------------------------------------------------------------
// Task complexity scoring (deterministic, no extra model calls)
// ---------------------------------------------------------------------------

const HEAVY_KEYWORDS = [
  // 中文
  '分析', '设计', '实现', '开发', '调试', '优化', '重构', '测试', '算法', '数学',
  '证明', '架构', '方案', '排查', '性能', '安全', '并发', '部署', '编译', '构建',
  '迁移', '解析', '推导', '论证', '评审', '规划', '研究', '对比', '评估', '验证',
  // English
  'analyze', 'design', 'implement', 'develop', 'debug', 'refactor', 'optimize',
  'test', 'algorithm', 'math', 'proof', 'architecture', 'migrate', 'compile',
  'concurrency', 'deploy', 'parse', 'benchmark', 'evaluate', 'investigate',
]

const CODE_MARKER = /```|`[^`\n]{20,}`/
const CODE_IDENTIFIER = /\b(import|export|function|class|const|let|var|def|async|await|return|interface|type)\b/
const GREETING = /^(你好|您好|hi|hello|hey|ok|好的|嗯|谢谢|感谢|thanks|thank you|bye|再见|yes|no|是|对|好|行)[\s\S]{0,30}$/i

/**
 * Score the routing-relevant complexity of a conversation (list of user-message
 * texts, newest last). Returns an integer >= 0.
 */
export function scoreTask(userTexts) {
  if (!Array.isArray(userTexts) || userTexts.length === 0) return 0
  const latest = String(userTexts[userTexts.length - 1] ?? '')
  const recent = userTexts.slice(-3).join('\n')
  let score = 0

  const length = latest.length
  if (length >= 3000) score += 3
  else if (length >= 1000) score += 2
  else if (length >= 300) score += 1

  if (CODE_MARKER.test(recent)) score += 2
  if (CODE_IDENTIFIER.test(recent)) score += 1

  const lower = recent.toLowerCase()
  let hits = 0
  for (const keyword of HEAVY_KEYWORDS) {
    if (lower.includes(keyword)) {
      hits += 1
      if (hits >= 3) break
    }
  }
  score += hits

  const trimmed = latest.trim()
  if (trimmed.length < 60 && GREETING.test(trimmed)) score -= 2

  return Math.max(0, score)
}

/** Pick the tier for a conversation snapshot: vision / pro / fast. */
export function decideTier(cfg, state) {
  if (state.images) return { tier: 'vision', model: cfg.visionModel }
  const score = scoreTask(state.userTexts)
  if (score >= cfg.complexityThreshold) return { tier: 'pro', model: cfg.proModel }
  return { tier: 'fast', model: cfg.fastModel }
}

// ---------------------------------------------------------------------------
// Router state and decision application
// ---------------------------------------------------------------------------

const imageCapability = new Map() // `${provider}/${model}` -> boolean

async function isImageCapable(llm, provider, model) {
  if (llm === undefined) return true
  const key = provider + '/' + model
  if (imageCapability.has(key)) return imageCapability.get(key)
  let capable = false
  try {
    const info = await llm.resolveModelInfo(provider, model, undefined)
    capable = Array.isArray(info?.inputModalities) && info.inputModalities.includes('image')
  } catch {
    capable = false
  }
  imageCapability.set(key, capable)
  return capable
}

/**
 * Create the router: per-session override map plus the decision/apply steps.
 * Kept a pure factory so tests can exercise the logic without a live harness.
 */
export function createRouter(cfg, deps = {}) {
  const overrides = new Map() // sessionId -> 'auto' | 'fast' | 'pro' | 'vision'
  const llm = deps.llm

  /** Resolve the target decision for an agent (override first, then auto). */
  function routeFor(agent) {
    const sessionId = agent?.id
    const override = sessionId !== undefined ? overrides.get(sessionId) : undefined
    if (override !== undefined && override !== 'auto') {
      if (override === 'fast') return { tier: 'fast', model: cfg.fastModel, forced: true }
      if (override === 'pro') return { tier: 'pro', model: cfg.proModel, forced: true }
      if (override === 'vision') return { tier: 'vision', model: cfg.visionModel, forced: true }
    }
    return decideTier(cfg, gatherUserMessages(agent))
  }

  /**
   * Apply the decision to a frozen call configuration. Returns the config
   * unchanged when the session is not on the routed provider, when the model
   * would not change, or when a vision route cannot be honored (the
   * configured vision model is not image-capable in this deployment).
   */
  async function applyDecision(agent, resolved) {
    if (!resolved || typeof resolved !== 'object') return resolved
    if (resolved.provider !== cfg.provider) return resolved
    const decision = routeFor(agent)
    if (decision.tier === 'vision') {
      const capable = await isImageCapable(llm, cfg.provider, decision.model)
      if (!capable) return resolved
    }
    if (resolved.model === decision.model) return resolved
    return { ...resolved, provider: cfg.provider, model: decision.model }
  }

  return { overrides, routeFor, applyDecision }
}

// ---------------------------------------------------------------------------
// Plugin
// ---------------------------------------------------------------------------

const MODES = ['auto', 'fast', 'pro', 'vision']

export function apply(ctx, rawConfig) {
  const cfg = normalizeConfig(rawConfig)
  if (!cfg.enabled) return

  const tools = ctx.get('tools')
  const llm = ctx.get('llm')
  const router = createRouter(cfg, { llm })

  // Root-level waterfall listener: registered at boot, before any agent is
  // set up, so it is the OUTERMOST `agent/request` listener and its return is
  // the final provider/model for every call.
  ctx.on('agent/request', async (payload, next) => {
    const resolved = await next()
    try {
      return await router.applyDecision(payload?.agent, resolved)
    } catch {
      return resolved
    }
  })

  // Keep prompt variables (provider/model) in sync with the routed model.
  ctx.on('system-prompt/assemble', async (assembly, context, next) => {
    const assembled = await next()
    try {
      const decision = router.routeFor(context?.agent)
      if (!decision) return assembled
      return {
        ...assembled,
        variables: {
          ...(assembled?.variables ?? {}),
          provider: cfg.provider,
          model: decision.model,
        },
      }
    } catch {
      return assembled
    }
  })

  const tool = {
    name: cfg.toolName,
    description: '切换当前会话的 DeepSeek 模型路由：auto=自动路由（按任务内容自动选择 fast/pro/vision），fast=' + cfg.fastModel + '，pro=' + cfg.proModel + '，vision=' + cfg.visionModel + '。切换从下一次模型请求生效。',
    parameters: {
      type: 'object',
      additionalProperties: true,
      properties: {
        mode: {
          type: 'string',
          enum: MODES,
          description: '路由模式：auto 恢复自动路由；fast/pro/vision 强制当前会话使用对应模型，直到再次切换。',
        },
        reason: {
          type: 'string',
          description: '可选：切换原因，会原样记录在工具结果中。',
        },
      },
      required: ['mode'],
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render(_args, value) {
        return [{ type: 'text', text: JSON.stringify(value, null, 2) }]
      },
    },
    async execute(args, exec) {
      const agent = exec?.agent
      const mode = String(args?.mode ?? '').trim()
      if (!MODES.includes(mode)) {
        return { ok: false, error: 'mode 必须是 auto/fast/pro/vision 之一。' }
      }
      if (!agent || agent.id === undefined) {
        return { ok: false, error: '无法确定当前会话，切换未生效。' }
      }
      router.overrides.set(agent.id, mode)
      const modelFor = { fast: cfg.fastModel, pro: cfg.proModel, vision: cfg.visionModel }
      return {
        ok: true,
        mode,
        effect: mode === 'auto'
          ? '已恢复自动路由：按任务内容在 ' + cfg.fastModel + ' / ' + cfg.proModel + ' / ' + cfg.visionModel + ' 之间选择。'
          : '当前会话已强制使用 ' + modelFor[mode] + '，直到再次切换。',
        ...(args?.reason ? { reason: String(args.reason) } : {}),
      }
    },
  }

  if (tools === undefined) {
    ctx.logger?.warn?.('[model-router] tools service unavailable; ' + cfg.toolName + ' not registered')
    return
  }
  ctx.effect(() => tools.register(tool))
}
