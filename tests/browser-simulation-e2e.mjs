import assert from 'node:assert/strict'
import { withBrowser } from './browser-support.mjs'

await withBrowser(async (browser) => {
  const { click, evaluate, fetchData, go, has, login, operatorEmail, path, resize, assertFits, select, setField, text, until, useLabel } = browser
  const source = 'dai-hoc-kinh-te-luat'
  const destination = 'metro-dhqg'
  const scenarioBase = '/api/operator/simulation/snapshots'
  await go('/login')
  await login(operatorEmail)
  await go('/operator/simulation')
  await has('#snapshot')
  await evaluate(`(() => {
    window.scenarioRequests = [];
    const fetch = window.fetch.bind(window);
    window.fetch = async (url, options) => {
      const response = await fetch(url, options);
      if (options?.method === 'POST' && String(url).startsWith(${JSON.stringify(scenarioBase)})) {
        window.scenarioRequests.push({ url: String(url), input: JSON.parse(options.body), result: (await response.clone().json()).data });
      }
      return response;
    };
  })()`)
  const countRuns = () => evaluate("window.scenarioRequests.filter(({ url }) => url.endsWith('/run')).length")
  const rows = () => evaluate("document.querySelectorAll('#editor tbody tr[data-demand]').length")
  await useLabel('Chụp snapshot')
  await has('#editor')
  const [capture, generated] = await evaluate('window.scenarioRequests')
  assert.equal(capture.url, scenarioBase)
  assert.equal(generated.url, `${scenarioBase}/${capture.result.id}/draft`)
  assert.equal(generated.result.settings.horizonMinutes, 60)
  assert.equal(generated.result.demands.length, 20)
  assert.equal(generated.result.existing.length, 1)
  assert.equal(await countRuns(), 0, 'Capture and generation do not run the engine')
  assert.equal(await rows(), 21)
  await until(() => evaluate("document.querySelectorAll('#snapshot .mobility-pin').length === 10"), 'all ten geographic Hub markers')
  await text('Một số ô nền bản đồ chưa tải được')
  await click('#snapshot .mobility-pin')
  await has('#snapshot .leaflet-popup-content')
  assert.match(await evaluate("document.querySelector('#snapshot .leaflet-popup-content').textContent"), /Đỗ \d+\/20 · Sạc \d+\/20/)

  const [first, second] = generated.result.demands
  await click(`button[aria-label="Chỉnh thời gian ${first.id}"]`)
  await setField('#editor input[name=durationMinutes]', '23')
  await useLabel('Lưu thay đổi')
  assert.match(await evaluate(`document.querySelector('[data-demand="${first.id}"]').textContent`), /23 phút/)
  await click(`button[aria-label="Xóa ${second.id}"]`)
  assert.equal(await rows(), 20)
  await useLabel('Khôi phục bản nháp ban đầu')
  assert.equal(await rows(), 21)
  await select('#editor select[name=intensity]', 'CUSTOM')
  await setField('#editor input[name=requestsPerHubHour]', '0')
  await useLabel('Sinh lại nhu cầu')
  await until(async () => await rows() === 1, 'only the confirmed booking stays after regenerating zero hypothetical demand')

  const snapshotNetwork = await fetchData('/api/hubs')
  const availableBikes = capture.result.vehicles.filter((vehicle) => vehicle.hubId === source && vehicle.type === 'ELECTRIC_BICYCLE').length
  for (let index = 0; index <= availableBikes; index++) {
    await useLabel('Thêm nhu cầu')
    await select('#editor select[name=pickupHubId]', source)
    await select('#editor select[name=returnHubId]', destination)
    await setField('#editor input[name=durationMinutes]', '10')
    await useLabel('Lưu thay đổi')
  }
  await useLabel('Thêm điều chuyển mô phỏng')
  await select('#editor select[name=pickupHubId]', destination)
  await select('#editor select[name=returnHubId]', 'ky-tuc-xa-khu-a')
  await select('#editor select[name=vehicleId]', 'METRO-V1')
  await useLabel('Lưu thay đổi')
  assert.equal(await countRuns(), 0)
  assert.equal(await rows(), availableBikes + 3)
  await useLabel('Chạy mô phỏng')
  await has('#playback')
  const submitted = await evaluate('window.scenarioRequests.at(-1)')
  assert.equal(submitted.input.demands.length, availableBikes + 1)
  assert.equal(submitted.input.transfers.length, 1)
  assert.equal(submitted.result.totals.manual, availableBikes + 1)
  assert(submitted.result.events.some((event) => event.type === 'TRANSFER_ARRIVAL'))
  assert(submitted.result.events.some((event) => event.type === 'NO_AVAILABLE_VEHICLE'))
  assert.deepEqual(await fetchData('/api/hubs'), snapshotNetwork, 'Run leaves operational inventory intact')
  assert.equal((await fetchData('/api/operator/transfers')).length, 0)

  await useLabel('Xe rời Hub')
  await has('#playback .mobility-trip-pin')
  const firstMarker = await evaluate("document.querySelector('#playback .mobility-trip-pin').style.transform")
  await click('#playback .scenario-deck button')
  await until(() => evaluate(`document.querySelector('#playback .mobility-trip-pin')?.style.transform !== ${JSON.stringify(firstMarker)}`), 'moving marker on animated playback')
  await useLabel('Tạm dừng')
  await click('#playback input[type=checkbox]')
  await useLabel('Thiếu xe')
  await has('#playback [aria-label="Chi tiết sự kiện"]')
  await has('#playback .mobility-pin-selected')
  const rowSelector = `#playback .scenario-table tr[data-hub="${source}"]`
  const initialAvailability = capture.result.resources.hubs.find((hub) => hub.hubId === source).availableVehicles
  assert.equal(await evaluate(`document.querySelector('${rowSelector} td:nth-child(3)').textContent`), String(initialAvailability - availableBikes))
  await useLabel('Về đầu')
  assert.equal(await evaluate(`document.querySelector('${rowSelector} td:nth-child(3)').textContent`), String(initialAvailability))
  await useLabel('Đến cuối')
  await has('#results [aria-label="Khuyến nghị điều chuyển"]')
  for (const [width, height] of [[390, 844], [320, 800]]) {
    await resize(width, height)
    await assertFits()
  }
  await resize(1440, 1020)
  await click(`#editor button[aria-label="Sửa ${submitted.input.demands[0].id}"]`)
  await setField('#editor input[name=durationMinutes]', '11')
  await useLabel('Lưu thay đổi')
  await text('Kịch bản đã thay đổi. Chạy lại để cập nhật kết quả.')
  assert.equal(await countRuns(), 1)
  await useLabel('Chạy mô phỏng')
  await until(async () => await countRuns() === 2, 'rerun uses edited scenario')
  await until(() => evaluate("!document.querySelector('#results .scenario-warning')"), 'rerun clears the outdated label')
  await click('#results a[href*="sourceId="]')
  await path('/operator/transfers')
  await has('#manual-transfer-heading')
  await has('input[name=vehicleIds]')
  const proposalForm = 'form[aria-label="Tạo đề xuất điều chuyển thật"]'
  const chosen = await evaluate(`document.querySelector('${proposalForm} [name=vehicleIds]').value`)
  await click(`${proposalForm} input[name=vehicleIds]`)
  assert(await evaluate(`document.querySelector('${proposalForm} button').disabled`), 'Operator must explicitly confirm')
  await click(`${proposalForm} input[name=confirmed]`)
  await useLabel('Xác nhận tạo đề xuất')
  await text('Đã tạo 1 lượt chờ duyệt')
  const [proposal] = await fetchData('/api/operator/transfers')
  assert.equal(proposal.status, 'PROPOSED')
  assert.equal(proposal.vehicle.id, chosen)
  assert.equal(proposal.vehicle.hubId, proposal.sourceHub.id)
  assert.equal(proposal.history[0].operator.displayName, 'E2E Operator')
  assert(proposal.plannedAt)
})

console.log('Simulation browser E2E passed: capture, editor, map playback, incident seek, recommendations and confirmed manual proposal.')
