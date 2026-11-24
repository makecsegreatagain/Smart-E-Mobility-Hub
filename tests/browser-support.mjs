import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const chrome = process.env.CHROME_PATH ?? (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : 'google-chrome')

async function freePort() {
  const server = createServer()
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', resolve)
  })
  const { port } = server.address()
  await new Promise((resolve) => server.close(resolve))
  return port
}

export async function withBrowser(run) {
  const directory = await mkdtemp(join(tmpdir(), 'emobility-browser-'))
  const database = join(directory, 'e2e.db')
  const profile = join(directory, 'chrome')
  const password = randomBytes(18).toString('hex')
  const operatorEmail = 'operator-e2e@example.test'
  const output = []
  const exceptions = []
  const requests = new Map()
  const children = []
  let page
  let id = 0
  let base

  function launch(binary, args, env) {
    const child = spawn(binary, args, {
      cwd: root, env, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'],
    })
    children.push(child)
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => {
      output.push(String(chunk))
      if (output.length > 25) output.shift()
    })
    child.on('error', (error) => output.push(error.message))
    return child
  }

  async function stop(child) {
    if (!child.pid || child.exitCode !== null || child.signalCode !== null) return
    const exited = once(child, 'exit').then(() => true)
    function signal(name) {
      try {
        if (process.platform === 'win32') child.kill(name)
        else process.kill(-child.pid, name)
      } catch (error) {
        if (error.code !== 'ESRCH') throw error
      }
    }
    signal('SIGTERM')
    if (await Promise.race([exited, delay(3000, false, { ref: false })])) return
    signal('SIGKILL')
    await exited
  }

  function command(method, params = {}) {
    const sequence = ++id
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        requests.delete(sequence)
        reject(new Error(`Chrome command timed out: ${method}`))
      }, 7500)
      requests.set(sequence, (message) => {
        clearTimeout(timer)
        if (message.error) reject(new Error(message.error.message))
        else resolve(message.result)
      })
      page.send(JSON.stringify({ id: sequence, method, params }))
    })
  }

  async function evaluate(expression) {
    const result = await command('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text)
    return result.result.value
  }

  async function until(check, label) {
    for (let attempt = 0; attempt < 150; attempt++) {
      try {
        const value = await check()
        if (value) return value
      } catch (error) {
        if (!/execution context|cannot find context|target navigated/i.test(error.message)) throw error
      }
      await delay(100)
    }
    const screen = page ? await evaluate('({ url: location.href, ready: document.readyState, title: document.title, text: document.body?.innerText.slice(0, 2000) })') : null
    throw new Error(`Did not observe ${label}\n${JSON.stringify(screen)}\n${exceptions.join('\n')}\n${output.join('')}`)
  }

  const has = (selector) => until(() => evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`), selector)
  const text = (value) => until(() => evaluate(`document.querySelector('main')?.innerText.includes(${JSON.stringify(value)})`), value)
  const path = (value) => until(() => evaluate(`location.pathname === ${JSON.stringify(value)}`), value)
  const useLabel = (label) => until(() => evaluate(`(() => {
    const match = [...document.querySelectorAll('main button, main a')].find(
      (node) => node.textContent.trim() === ${JSON.stringify(label)} && !node.matches(':disabled') && node.getClientRects().length,
    );
    if (!match) return false;
    match.click();
    return true;
  })()`), label)
  const click = (selector) => until(() => evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element || element.matches(':disabled') || !element.getClientRects().length) return false;
    element.click();
    return true;
  })()`), selector)
  const select = (selector, value) => until(() => evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element || ![...element.options].some((option) => option.value === ${JSON.stringify(value)})) return false;
    element.value = ${JSON.stringify(value)};
    element.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`), `${selector} option ${value}`)
  const setField = (selector, value) => until(() => evaluate(`(() => {
    const element = document.querySelector(${JSON.stringify(selector)});
    if (!element) return false;
    const type = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(element, ${JSON.stringify(value)});
    element.dispatchEvent(new Event('input', { bubbles: true }));
    return true;
  })()`), selector)
  const resize = (width, height, mobile = width < 600) => command('Emulation.setDeviceMetricsOverride', {
    width, height, deviceScaleFactor: 1, mobile,
  })
  const assertFits = async () => {
    assert(await evaluate('document.documentElement.scrollWidth <= window.innerWidth + 1'), 'Page exceeds viewport width')
  }
  const fetchApi = (endpoint) => evaluate(`(async () => {
    const response = await fetch(${JSON.stringify(endpoint)});
    return { status: response.status, payload: await response.json() };
  })()`)
  async function fetchData(endpoint) {
    const { status, payload } = await fetchApi(endpoint)
    assert.equal(status, 200, `GET ${endpoint}: ${JSON.stringify(payload)}`)
    return payload.data
  }
  async function login(email, destination) {
    await path('/login')
    await setField('input[name=email]', email)
    await setField('input[name=password]', password)
    await useLabel('Đăng nhập')
    await path(destination ?? (email === operatorEmail ? '/operator' : '/user'))
  }
  async function logout() {
    await click('.main-nav button')
    await path('/login')
  }
  async function go(url) {
    const result = await command('Page.navigate', { url: base + url })
    if (result.errorText) throw new Error(`Could not navigate to ${url}: ${result.errorText}`)
  }
  async function pressKey(key, code, virtualKeyCode) {
    const keyEvent = { key, code, windowsVirtualKeyCode: virtualKeyCode }
    await command('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...keyEvent })
    await command('Input.dispatchKeyEvent', { type: 'keyUp', ...keyEvent })
  }

  try {
    const apiPort = await freePort()
    let webPort = await freePort()
    while (webPort === apiPort) webPort = await freePort()
    base = `http://127.0.0.1:${webPort}`
    const env = {
      ...process.env, DATABASE_URL: `file:${database}`, PORT: String(apiPort),
      API_PROXY_TARGET: `http://127.0.0.1:${apiPort}`, NODE_ENV: 'development', SESSION_COOKIE_SECURE: 'false',
    }
    execFileSync('npm', ['run', 'db:setup'], { cwd: root, env, stdio: 'pipe' })
    execFileSync('npm', ['run', 'operator:create'], {
      cwd: root, stdio: 'pipe',
      env: { ...env, OPERATOR_EMAIL: operatorEmail, OPERATOR_DISPLAY_NAME: 'E2E Operator', OPERATOR_PASSWORD: password },
    })
    launch('npm', ['run', 'start', '--workspace', 'backend'], env)
    launch('npm', ['run', 'preview', '--workspace', 'frontend', '--', '--port', String(webPort)], env)
    await until(async () => {
      const response = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(500) }).catch(() => undefined)
      return response?.ok
    }, 'built application ready')

    launch(chrome, [
      '--headless=new', '--disable-gpu', '--disable-background-networking', '--no-first-run', '--no-default-browser-check',
      '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank',
    ], env)
    const debugPort = await until(async () => {
      try { return (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0] } catch { return undefined }
    }, 'Chrome debugger (set CHROME_PATH to the Chrome executable if needed)')
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json()
    const target = targets.find(({ type }) => type === 'page')
    assert(target, 'Chrome has no page target')
    page = new WebSocket(target.webSocketDebuggerUrl)
    page.addEventListener('message', ({ data }) => {
      const message = JSON.parse(data)
      if (message.method === 'Runtime.exceptionThrown') {
        const details = message.params.exceptionDetails
        exceptions.push(details.exception?.description ?? details.text)
      }
      if (message.method === 'Fetch.requestPaused') {
        void command('Fetch.failRequest', { requestId: message.params.requestId, errorReason: 'InternetDisconnected' })
          .catch((error) => exceptions.push(error.message))
      }
      const pending = requests.get(message.id)
      if (!pending) return
      requests.delete(message.id)
      pending(message)
    })
    await new Promise((resolve, reject) => {
      page.addEventListener('open', resolve, { once: true })
      page.addEventListener('error', reject, { once: true })
    })
    await command('Page.enable')
    await command('Runtime.enable')
    await command('Fetch.enable', { patterns: [{ urlPattern: 'https://tile.openstreetmap.org/*' }] })
    await resize(1440, 1020)
    await run({
      database, operatorEmail, password, evaluate, has, text, path, until, useLabel, click, select, setField,
      resize, assertFits, fetchApi, fetchData, login, logout, go, pressKey,
    })
    assert.deepEqual(exceptions, [], 'Unhandled exceptions in Chrome')
  } finally {
    page?.close()
    await Promise.all(children.map(stop))
    await rm(directory, { recursive: true, force: true, maxRetries: 6, retryDelay: 120 })
  }
}
