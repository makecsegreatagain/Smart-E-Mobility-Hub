import assert from 'node:assert/strict'
import { withBrowser } from './browser-support.mjs'

await withBrowser(async (browser) => {
  const { click, evaluate, fetchData, go, has, login, logout, operatorEmail, password, path, pressKey, resize, select, setField, text, until, useLabel } = browser
  const email = 'ui-e2e@example.test'
  const hubId = 'dai-hoc-bach-khoa'
  const viewports = [[1440, 1020], [768, 1024], [390, 844], [320, 800]]
  const publicRoutes = ['/', '/user', `/user/hubs/${hubId}`, '/user/vehicles', '/user/journey', '/register', '/login']
  const userRoutes = [
    '/profile', '/profile/edit', '/user/bookings', '/user/bookings/new',
    `/user/parking?hub=${hubId}`, `/user/charging?hub=${hubId}`,
    '/user/parking/reservations', '/user/charging/reservations', '/user/payments',
    '/user/notifications', '/user/incidents', '/user/incidents/new',
  ]
  const operatorRoutes = [
    '/operator', '/operator/statistics', '/operator/hubs', `/operator/hubs/${hubId}`,
    '/operator/resources', '/operator/resources/vehicle/HCMUT-V1', '/operator/tariffs',
    '/operator/transfers', '/operator/charging', '/operator/notices', '/operator/notices/new',
    '/operator/simulation', '/operator/incidents',
  ]

  async function inspect(routes) {
    for (const route of routes) {
      await go(route)
      await path(route.split('?')[0])
      await has('main h1')
      await until(() => evaluate("!document.querySelector('main .spinner')"), `${route} loaded`)
      const state = await evaluate(`({
        title: document.querySelector('main h1')?.textContent,
        error: document.querySelector('main .state-error')?.textContent,
      })`)
      assert.notEqual(state.title, 'Không tìm thấy trang', route)
      assert.equal(state.error, undefined, `${route}: ${state.error}`)
      for (const [width, height] of viewports) {
        await resize(width, height)
        const size = await evaluate(`(async () => {
          const root = document.documentElement;
          // Recharts updates its SVG through ResizeObserver after the viewport changes.
          for (let frame = 0; frame < 8; frame += 1) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
            if (root.clientWidth === ${width} && root.scrollWidth <= root.clientWidth + 1) break;
          }
          return { content: root.scrollWidth, viewport: root.clientWidth };
        })()`)
        assert.equal(size.viewport, width, `${route} has an unexpected viewport width`)
        assert(size.content <= size.viewport + 1, `${route} overflows at ${width}px: ${JSON.stringify(size)}`)
      }
    }
  }

  async function post(endpoint, body) {
    return evaluate(`(async () => {
      const response = await fetch(${JSON.stringify(endpoint)}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Protection': '1', 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify(${JSON.stringify(body)}),
      });
      return { status: response.status, payload: await response.json() };
    })()`)
  }

  await inspect(publicRoutes)
  await go('/')
  await has('.hub-map .leaflet-marker-icon')
  await evaluate("document.querySelector('.hub-map .leaflet-marker-icon').focus()")
  await pressKey('Enter', 'Enter', 13)
  await until(() => evaluate("location.pathname.startsWith('/user/hubs/')"), 'map pin navigation with Enter')

  await go('/user/vehicles')
  await has('.mobility-map .leaflet-marker-icon')
  await text('Một số ô nền bản đồ chưa tải được')
  await has('.mobility-map[data-basemap="campus"] canvas')
  await useLabel('Tải lại nền')
  await text('Một số ô nền bản đồ chưa tải được')
  await has('.mobility-map[data-basemap="campus"] canvas')
  await evaluate("document.querySelector('.mobility-map .leaflet-marker-icon').focus()")
  await pressKey(' ', 'Space', 32)
  await until(() => evaluate("new URLSearchParams(location.search).has('hub')"), 'map pin selection with Space')
  await has('.mobility-map .leaflet-marker-icon[aria-pressed="true"]')

  const registered = await post('/api/auth/register', { email, password, displayName: 'UI E2E' })
  assert.equal(registered.status, 201)
  await go('/login')
  await login(email)
  await inspect(userRoutes)
  await logout()
  await login(email)

  await go(`/user/charging?hub=${hubId}`)
  await select('select[name=vehicleType]', 'ELECTRIC_BICYCLE')
  await useLabel('Kiểm tra khung giờ')
  await click('button[aria-label="Bộ sạc C1"]')
  await useLabel('Tìm phương án khác')
  await has('.facility-alternatives .discovery-hub')
  await evaluate(`(() => {
    const request = window.fetch.bind(window);
    window.fetch = async (...args) => {
      if (String(args[0]).endsWith('/charging/preview')) {
        await new Promise((resolve) => { window.releaseChargingPreview = resolve; });
      }
      return request(...args);
    };
  })()`)
  await useLabel('Kiểm tra lựa chọn')
  await until(() => evaluate("typeof window.releaseChargingPreview === 'function'"), 'preview held in flight')
  assert(await evaluate("[...document.querySelectorAll('.facility-alternatives .discovery-hub')].every(button => button.disabled)"))
  await evaluate('window.releaseChargingPreview()')
  await text('Xem lại yêu cầu đặt lịch sạc')
  await text('Bộ sạc C1')

  const begins = Date.now() + 12_000
  const allocationEnds = begins + 3_000
  const startsAt = new Date(begins).toISOString()
  const appointment = await post('/api/charging', {
    hubId, startsAt, endsAt: new Date(begins + 30 * 60_000).toISOString(),
    chargerId: 'HCMUT-C2', vehicleType: 'ELECTRIC_MOTORCYCLE',
  })
  assert.equal(appointment.status, 201, JSON.stringify(appointment.payload))
  await logout()
  await login(operatorEmail)
  const overview = await fetchData(`/api/operator/charging?hubId=${hubId}`)
  const plan = await post('/api/operator/charging/plan', {
    hubId, startsAt, endsAt: new Date(allocationEnds).toISOString(), expectedVersion: overview.hub.chargingPlanVersion,
  })
  assert.equal(plan.status, 200, JSON.stringify(plan.payload))
  await go(`/operator/charging?hubId=${hubId}&view=plan`)
  await has('main summary')
  await click('main summary')
  await has(`input[name="power-${appointment.payload.data.id}"]`)

  await go(`/operator/charging?hubId=${hubId}&view=sessions`)
  await text(appointment.payload.data.id)
  const startButton = () => evaluate("[...document.querySelectorAll('main button')].some((button) => button.textContent.trim() === 'Bắt đầu sạc')")
  assert(Date.now() < begins, 'The fixture must arrive before the scheduled allocation opens')
  assert.equal(await startButton(), false)
  await useLabel('Bắt đầu sạc')
  await has('.operations-card .operator-affected')
  await until(() => evaluate("[...document.querySelectorAll('main button')].some((button) => button.textContent.trim() === 'Xác nhận thao tác sạc' && button.disabled)"),
    'start confirmation becomes disabled at the end of the allocation')

  await inspect(operatorRoutes)
  console.log(`Chrome UI passed ${publicRoutes.length + userRoutes.length + operatorRoutes.length} routes at ${viewports.length} viewport sizes, keyboard maps, offline map fallback, asynchronous alternative selection, and charging boundaries.`)
})
