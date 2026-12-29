/**
 * 离线冒烟验证：真实 client.js + 真 React 19（从本机 DSH checkout 的 pnpm 虚拟仓解析）
 * 配合假 ctx / 假 ConfigForm，SSR 出标记并走一遍读写状态机。
 *
 * 用途：改完 client.js 后，不打开浏览器就能确认槽位登记、markup、写入/回退逻辑没坏。
 * 运行：node tests/client-render.check.mjs
 *       DSH_CHECKOUT=<checkout 根目录> 可覆盖默认的 E:/Work/Git/deepseek-harness
 *
 * 针对 DSH 0.4.0-rc.1 的契约：
 *  - 模块装载：window.__ModuleLoader__.load({ id, factory })；plugin.inject = ['slots','locale','configForms']。
 *  - 槽位：conversation.composer.dock 是 list 槽，登记带自己的 id / order / locale 命名空间。
 *  - 本地化：locale.register(ns, 'zh'|'en', dict) 与 locale.bind(ns)。
 *  - 设置：ctx.configForms.whileServed(['ui-chat'], …) → get('ui-chat') 共享 ConfigForm；
 *    snapshot = { status: 'loading'|'ready'|'unavailable', value, writable, … }；
 *    set('transcriptView', mode) 返回 Promise<boolean>（false=宿主拒绝，reject=传输失败）。
 *  - 四档仍是 compact/standard/detailed/verbose；旧值 normal/expanded 读作 detailed，不写回；
 *    缺省 Web=detailed、Desktop=standard（与 ui-chat TranscriptViewPolicy 一致）；
 *    0.4 的 ChatSettings 还带 collapseTiming / foldedReplies / linkOpening 等字段，本插件只读写 transcriptView。
 */
import { createRequire } from 'node:module'
import { readFileSync, readdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = dirname(fileURLToPath(import.meta.url))
const checkout = process.env.DSH_CHECKOUT ?? 'E:/Work/Git/deepseek-harness'
const pnpmStore = join(checkout, 'node_modules', '.pnpm')
const find = (pattern) => {
  const hit = readdirSync(pnpmStore).filter(name => pattern.test(name)).sort()[0]
  if (hit === undefined) throw new Error(`找不到匹配 ${pattern} 的包，检查 DSH_CHECKOUT`)
  return hit
}
// DSH 0.2.3-alpha.2 起 Web/Desktop 外壳提供 React 19，客户端插件运行在 React 19 上，测试也用 React 19。
const requireReact = createRequire(join(pnpmStore, find(/^react@19\./), 'node_modules/react/index.js'))
const requireReactDom = createRequire(join(pnpmStore, find(/^react-dom@19\./), 'node_modules/react-dom/index.js'))
const React = requireReact('react')
const { renderToStaticMarkup } = requireReactDom('react-dom/server')

const code = readFileSync(join(here, '..', 'client.js'), 'utf8')

const failures = []
const check = (ok, label, detail) => {
  if (ok) console.log('PASS', label)
  else { failures.push(label + (detail ? ` :: ${detail}` : '')); console.log('FAIL', label, detail ?? '') }
}

/**
 * 在新沙箱里装载一次真实 client.js 并 apply，返回插件对象、登记项、假 Host 设置段与操作函数。
 * @param {{ served?: boolean, desktop?: boolean, value?: object, writable?: boolean }} [options]
 */
function boot({
  served = true,
  desktop = false,
  value = {
    transcriptView: 'detailed',
    collapseTiming: 'completion',
    foldedReplies: 'all',
    performanceUsage: 'detailed',
    linkOpening: 'sidebar',
  },
  writable = true,
} = {}) {
  const settings = {
    value: { ...value },
    writable,
    status: 'ready',
    revision: 1,
    base: undefined,
    user: undefined,
    writes: [],
    refuse: false,
    fail: false,
  }
  const listeners = new Set()
  const form = {
    getSnapshot: () => ({
      status: settings.status,
      value: settings.status === 'ready' ? settings.value : undefined,
      base: settings.base,
      user: settings.user,
      revision: settings.revision,
      writable: settings.writable,
    }),
    subscribe: (fn) => { listeners.add(fn); return () => listeners.delete(fn) },
    set: async (field, v) => {
      settings.writes.push([field, v])
      if (settings.fail) throw new Error('transport down')
      if (settings.refuse) return false
      settings.value = { ...settings.value, [field]: v }
      settings.revision += 1
      for (const fn of [...listeners]) fn()
      return true
    },
  }
  const publishHostValue = (patch) => {
    settings.value = { ...settings.value, ...patch }
    settings.revision += 1
    for (const fn of [...listeners]) fn()
  }
  const republish = () => { for (const fn of [...listeners]) fn() }

  let captured = null
  const registry = {
    dict: {},
    currentRegistration: null,
    registrations: [],
    localeCalls: [],
    boundNs: undefined,
    slotInjections: [],
    whileServedCalls: [],
    formGetCalls: [],
  }
  const ctx = {
    effect: (fn) => { const off = fn(); return () => { if (typeof off === 'function') off() } },
    locale: {
      register: (ns, localeId, dict) => {
        registry.localeCalls.push([ns, localeId])
        if (localeId === 'zh') Object.assign(registry.dict, dict)
        return () => {}
      },
      bind: (ns) => {
        registry.boundNs = ns
        return (key, params) => {
          const template = registry.dict[key]
          if (template === undefined) return `«${key}»`
          if (!params) return template
          return template.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match))
        }
      },
    },
    configForms: {
      whileServed: (namespaces, register) => {
        registry.whileServedCalls.push([...namespaces])
        const off = served ? register(new Set(namespaces)) : undefined
        return typeof off === 'function' ? off : () => {}
      },
      get: (namespace) => {
        registry.formGetCalls.push(namespace)
        return form
      },
    },
    slots: {
      inject: (name, callback) => {
        registry.slotInjections.push(name)
        const off = callback()
        return typeof off === 'function' ? off : () => {}
      },
      register: (options, Component) => {
        registry.currentRegistration = { options, Component }
        registry.registrations.push(registry.currentRegistration)
        return () => {}
      },
    },
  }

  const fakeWindow = { __ModuleLoader__: { load: (registration) => { captured = registration } } }
  const sandbox = { window: fakeWindow, console }
  if (desktop) sandbox.dshDesktop = {}
  sandbox.globalThis = sandbox
  vm.runInNewContext(code, sandbox, { filename: 'client.js' })

  const plugin = captured.factory((specifier) => {
    if (specifier === 'react') return React
    throw new Error('unexpected require ' + specifier)
  })
  plugin.apply(ctx)
  const render = () => renderToStaticMarkup(React.createElement(registry.currentRegistration.Component))
  return { plugin, captured, registry, settings, publishHostValue, republish, render }
}

// ---- 主场景：Web、ui-chat 已被 Host 服务 ------------------------------------------------------
const b = boot()
const { plugin, captured, registry, settings, publishHostValue, republish } = b
check(captured !== null, 'client.js 注册了模块工厂')
check(captured.id === '@jinngoo/dsh-transcript-view-dock', '模块 id 与包名一致', captured.id)
check(typeof captured.factory === 'function', '注册项带 factory(require)')
check(plugin.inject.join(',') === 'slots,locale,configForms', 'inject 声明包含 configForms', plugin.inject.join(','))
check(registry.slotInjections.join(',') === 'conversation.composer.dock', 'inject 的是 conversation.composer.dock', registry.slotInjections.join(','))
check(JSON.stringify(registry.whileServedCalls) === '[["ui-chat"]]', 'whileServed 监听 ui-chat 命名空间', JSON.stringify(registry.whileServedCalls))
check(registry.formGetCalls.join(',') === 'ui-chat', '通过 configForms.get("ui-chat") 拿共享 ConfigForm', registry.formGetCalls.join(','))
check(registry.localeCalls.map(([ns, locale]) => `${ns}:${locale}`).join(',') === 'transcript-view-dock:zh,transcript-view-dock:en', '注册 zh/en 两套字典', JSON.stringify(registry.localeCalls))
check(registry.boundNs === 'transcript-view-dock', 'locale.bind 绑定自己的命名空间', String(registry.boundNs))

check(registry.currentRegistration !== null, '注册进 dock 槽位')
const options = registry.currentRegistration.options
check(options.name === 'conversation.composer.dock', '槽位=conversation.composer.dock')
check(options.id === 'transcript-view', '槽位 id 是自己的，不顶掉宿主条目', options.id)
check(options.order === -1, 'order=-1（排在最左）', String(options.order))
check(options.locale === 'transcript-view-dock', '登记带 locale 命名空间（框架仍会合成 t seat）', String(options.locale))
check(options.priority === undefined, '不设置 priority：以独立 id 与宿主条目并列')

const render = b.render
const html1 = render()
check(html1.includes('tvd-btn'), '渲染出按钮')
check(html1.includes('tvd-icon'), '按钮带 14px 前置图标')
check(html1.includes('>详细<'), '按钮显示当前档位「详细」')
check(!html1.includes('tvd-name') && !html1.includes('tvd-dot'), '按钮不再渲染冗余文字标签（图标+当前值）')
check(html1.includes('aria-label="工作步骤展示，当前 详细"'), 'aria-label 保留完整语义')
check(html1.includes('title="工作步骤展示 · 选择希望看到多少工具调用细节"'), 'title 保留设置页文案')
check(!html1.includes('class="tvd-menu"'), '菜单默认收起')
check(html1.includes('aria-haspopup="menu"'), '按钮带 aria-haspopup=menu')
check(html1.includes('aria-expanded="false"'), '按钮带 aria-expanded=false')

// Dock() 不走 hook，返回元素的 props 里就是本次 activation 持有的 store
const dockEl = registry.currentRegistration.Component()
const store = dockEl.props.store
check(typeof store.select === 'function', '拿到共享 store')

store.select('compact')
check(
  settings.writes.length === 1 && settings.writes[0][0] === 'transcriptView' && settings.writes[0][1] === 'compact',
  '写入 ui-chat.transcriptView=compact', JSON.stringify(settings.writes),
)
check(store.get().mode === 'compact', '控件立即切到 compact')
check(render().includes('>简洁<'), '切换后按钮显示「简洁」')

publishHostValue({ transcriptView: 'verbose' })
check(store.get().mode === 'verbose', '外部改动后跟随到 verbose')
check(render().includes('>完全展开<'), '按钮显示「完全展开」')

publishHostValue({ transcriptView: 'normal' })
check(store.get().mode === 'detailed', '旧值 normal 读作 detailed')
check(settings.writes.length === 1, '旧值不会被写回', JSON.stringify(settings.writes))

publishHostValue({ transcriptView: 'expanded' })
check(store.get().mode === 'detailed', '旧值 expanded 也读作 detailed')

// 0.4.0-rc.1 的 ConfigFormSnapshot 带 status：尚未收到首个接受值时 value 为 undefined，回落到 Web 默认。
settings.status = 'loading'
settings.value = undefined
republish()
check(store.get().mode === 'detailed', 'status=loading（value undefined）时回落到 Web 默认 detailed')
settings.status = 'ready'
publishHostValue({ transcriptView: 'standard' })

settings.refuse = true
store.select('compact')
await new Promise(resolve => setTimeout(resolve, 0))
check(store.get().mode === 'standard', '宿主拒绝写入后回退到 standard', store.get().mode)
check(store.get().writable === true, '拒绝写入不改变 writable')

settings.refuse = false
settings.fail = true
store.select('verbose')
await new Promise(resolve => setTimeout(resolve, 0))
check(store.get().mode === 'standard', '传输失败后回退到 standard', store.get().mode)
settings.fail = false

settings.writable = false
republish()
const readonlyHtml = render()
check(readonlyHtml.includes('disabled'), 'settings 不可写时按钮 disabled')
check(readonlyHtml.includes('设置当前不可写'), 'disabled 时 title 解释原因')
settings.writable = true
republish()

publishHostValue({ transcriptView: 'wat' })
check(store.get().mode === 'detailed', '未知值回落到 web 默认 detailed')

// ---- Host 没有服务 ui-chat：whileServed 不应调用 register ---------------------------------
const unserved = boot({ served: false })
check(unserved.registry.whileServedCalls.length === 1, '未服务时仍注册 whileServed 监听', JSON.stringify(unserved.registry.whileServedCalls))
check(unserved.registry.currentRegistration === null, 'ui-chat 未被服务时不挂 dock 控件')
check(unserved.registry.formGetCalls.length === 0, 'ui-chat 未被服务时不调用 configForms.get')
check(unserved.registry.slotInjections.length === 0, 'ui-chat 未被服务时不注册槽位')

// ---- Desktop 缺省值：没有 transcriptView 保存值时用 standard ---------------------------------
const desktop = boot({ desktop: true, value: { collapseTiming: 'completion', foldedReplies: 'all', performanceUsage: 'detailed', linkOpening: 'sidebar' } })
const desktopHtml = desktop.render()
check(desktopHtml.includes('>标准<'), 'Desktop 缺省档位是 standard', desktopHtml.match(/>[^<]+<\/span>/)?.[0])
const webless = boot({ value: { collapseTiming: 'completion', foldedReplies: 'all', performanceUsage: 'detailed', linkOpening: 'sidebar' } })
check(webless.render().includes('>详细<'), 'Web 缺省档位是 detailed')

if (failures.length > 0) {
  console.log(`\n${failures.length} 项失败:\n- ` + failures.join('\n- '))
  process.exitCode = 1
} else {
  console.log('\n全部通过')
}
