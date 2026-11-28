import assert from 'node:assert/strict'
import { withBrowser } from './browser-support.mjs'

await withBrowser(async (browser) => {
  const { click, evaluate, fetchData, go, has, login, operatorEmail, path, resize, assertFits, select, setField, text, until, useLabel } = browser
  const source = 'dai-hoc-kinh-te-luat'
  const destination = 'metro-dhqg'
  const transferDestination = 'ky-tuc-xa-khu-a'
  const vietnamInput = (at) => new Date(at + 7 * 3_600_000).toISOString().slice(0, 16)
  const scenarioBase = '/api/operator/simulation/snapshots'
  await go('/login')
  await login(operatorEmail)
  const network = await fetchData('/api/hubs')
  assert.equal(network.length, 10)
  assert.deepEqual(await fetchData('/api/operator/hubs'), network)
  assert.equal((await fetchData('/api/operator/overview')).totals.hubs, 10)
  for (const hub of network) {
    assert(hub.counts.vehicles >= 10 && hub.counts.vehicles <= 15)
    assert.equal(hub.counts.parkingBays, 20)
    assert.equal(hub.counts.chargers, 20)
    assert.equal((await fetchData(`/api/vehicles?hub=${hub.slug}`)).length, hub.counts.vehicles)
  }
  await go('/operator/hubs')
  await until(() => evaluate("document.querySelectorAll('.operator-hub-cards .hub-card').length === 10 && document.querySelectorAll('.operator-map .mobility-pin').length === 10"), 'all ten operational Hub cards and markers')
  await go('/')
  await until(() => evaluate("document.querySelectorAll('.hub-map .mobility-pin[title*=\"Đỗ\"]').length === 10"), 'all ten homepage markers with inventory')
  await has('.hub-map [data-basemap="campus"] canvas')
  await until(() => evaluate(`(() => {
    const canvas = document.querySelector('.hub-map [data-basemap="campus"] canvas');
    const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    return pixels.some((value, i) => i % 4 === 3 && value > 0);
  })()`), 'local campus road geometry painted on the map')
  await has('.hub-map .campus-map-label')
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
  for (const hub of network) {
    const point = capture.result.hubs.find(({ id }) => id === hub.id)
    assert.deepEqual([point.latitude, point.longitude], [hub.latitude, hub.longitude])
    const stats = capture.result.resources.hubs.find(({ hubId }) => hubId === hub.id)
    assert.deepEqual([stats.totalVehicles, stats.parkingCapacity, stats.chargingCapacity],
      [hub.counts.vehicles, hub.counts.parkingBays, hub.counts.chargers])
  }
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
  await select('#editor select[name=returnHubId]', transferDestination)
  await select('#editor select[name=vehicleId]', 'METRO-V1')
  await useLabel('Lưu thay đổi')
  await useLabel('Thêm điều chuyển mô phỏng')
  await select('#editor select[name=pickupHubId]', destination)
  await select('#editor select[name=returnHubId]', transferDestination)
  await select('#editor select[name=vehicleId]', 'METRO-V1')
  await setField('#editor input[name=departure]', vietnamInput(generated.result.period.startsAt + 45 * 60_000))
  await useLabel('Lưu thay đổi')
  assert.equal(await countRuns(), 0)
  assert.equal(await rows(), availableBikes + 4)
  await useLabel('Chạy mô phỏng')
  await has('#playback')
  const submitted = await evaluate('window.scenarioRequests.at(-1)')
  assert.equal(submitted.input.demands.length, availableBikes + 1)
  assert.equal(submitted.input.transfers.length, 2)
  assert.equal(submitted.result.totals.manual, availableBikes + 1)
  assert(submitted.result.events.some((event) => event.type === 'TRANSFER_ARRIVAL'))
  assert(submitted.result.events.some((event) => event.type === 'NO_AVAILABLE_VEHICLE'))
  const [arrived, rejected] = submitted.result.transferOutcomes
  assert.equal(arrived.status, 'ARRIVED')
  assert.equal(rejected.status, 'REJECTED')
  await text('Xe không ở Hub nguồn vào giờ điều chuyển.')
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
  await until(() => evaluate("!document.querySelector('#results .scenario-chip.scenario-warning')"), 'rerun clears the outdated label')
  const rerun = await evaluate('window.scenarioRequests.at(-1).result')
  const recommendation = rerun.recommendations.items[0]
  await useLabel('Mở form điều chuyển thật')
  await path('/operator/simulation')
  await has('#manual-transfer-heading')
  const proposalForm = 'form[aria-label="Tạo đề xuất điều chuyển thật"]'
  const formValues = () => evaluate(`(() => {
    const form = document.querySelector('${proposalForm}');
    return form && { source: form.elements.sourceHubId.value, destination: form.elements.destinationHubId.value,
      count: form.elements.count.value, when: form.elements.plannedAt.value,
      ids: [...form.querySelectorAll('[name=vehicleIds]:checked')].map(input => input.value) };
  })()`)
  await has(proposalForm)
  const recommendedForm = await formValues()
  assert.equal(recommendedForm.source, recommendation.sourceHubId)
  assert.equal(recommendedForm.destination, recommendation.destinationHubId)
  assert.equal(recommendedForm.count, String(recommendation.vehicleIds.length))
  assert.equal(recommendedForm.when, vietnamInput(recommendation.departAt))
  const liveSources = await fetchData('/api/operator/transfers/manual')
  const eligible = liveSources.find((hub) => hub.id === recommendation.sourceHubId).vehicles.map(({ id }) => id)
  assert.deepEqual(recommendedForm.ids.sort(), recommendation.vehicleIds.filter((id) => eligible.includes(id)).sort())
  assert.equal((await fetchData('/api/operator/transfers')).length, 0)

  await useLabel('Tạo đề xuất điều chuyển thật')
  await until(async () => (await formValues())?.destination === transferDestination, 'prefill from the simulated transfer')
  const simulatedForm = await formValues()
  assert.deepEqual(simulatedForm, { source: destination, destination: transferDestination, count: '1',
    when: vietnamInput(arrived.at), ids: [arrived.vehicleId] })
  await path('/operator/simulation')
  await has('#editor')
  assert(await evaluate(`document.querySelector('${proposalForm} button').disabled`), 'Operator must explicitly confirm')
  await click(`${proposalForm} input[name=confirmed]`)
  await useLabel('Xác nhận tạo đề xuất')
  await text('Đã tạo 1 lượt chờ duyệt')
  const [proposal] = await fetchData('/api/operator/transfers')
  assert.equal(proposal.status, 'PROPOSED')
  assert.equal(proposal.vehicle.id, arrived.vehicleId)
  assert.equal(proposal.vehicle.hubId, proposal.sourceHub.id)
  assert.equal(proposal.history[0].operator.displayName, 'E2E Operator')
  assert.equal(Date.parse(proposal.plannedAt), arrived.at)

  await useLabel('Mở form điều chuyển thật')
  await until(async () => (await formValues())?.destination === recommendation.destinationHubId, 'recommendation reopened inline')
  await useLabel('Tạo đề xuất điều chuyển thật')
  await text('METRO-V1 hiện không đủ điều kiện tại Hub nguồn')
  await click(`${proposalForm} input[name=confirmed]`)
  assert(await evaluate(`document.querySelector('${proposalForm} button[type="submit"], ${proposalForm} button:not([type])').disabled`))
  assert.equal((await fetchData('/api/operator/transfers')).length, 1)

  await select('#editor select[name=horizon]', '30')
  await useLabel('Sinh lại nhu cầu')
  await text('Cần sửa điều chuyển')
  assert(await evaluate("[...document.querySelectorAll('#editor button')].find((button) => button.textContent === 'Chạy mô phỏng').disabled"))
  await useLabel('Sửa dòng này')
  await setField('#editor input[name=departure]', vietnamInput(generated.result.period.startsAt + 15 * 60_000))
  await useLabel('Lưu thay đổi')
  await useLabel('Chạy mô phỏng')
  await until(async () => await countRuns() === 3, 'rerun after correcting the transfer outside the shorter horizon')
})

console.log('Simulation browser E2E passed: capture, editor, map playback, incident seek, recommendations and confirmed manual proposal.')
