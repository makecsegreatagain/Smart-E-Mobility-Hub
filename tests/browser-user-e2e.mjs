import assert from 'node:assert/strict'
import { setTimeout as delay } from 'node:timers/promises'
import { withBrowser } from './browser-support.mjs'

await withBrowser(async (browser) => {
  const {
    assertFits, click, evaluate, fetchApi, fetchData, go, has, login, logout, operatorEmail, password,
    path, resize, select, setField, text, until, useLabel,
  } = browser
  const email = 'user-e2e@example.test'
  const metro = 'metro-dhqg'
  const parkingHub = 'dai-hoc-bach-khoa'
  const rentalDestination = 'dai-hoc-khoa-hoc-tu-nhien'

  async function resource(hubSlug, collection, id) {
    const hub = await fetchData(`/api/hubs/${hubSlug}`)
    const result = hub[collection].find((item) => item.id === id)
    assert(result, `Missing ${id} in ${hubSlug}`)
    return result
  }

  async function account(displayName, email) {
    await go('/register')
    await setField('input[name=displayName]', displayName)
    await setField('input[name=email]', email)
    await setField('input[name=password]', password)
    await useLabel('Tạo tài khoản')
    await text('Đã tạo tài khoản. Hãy đăng nhập để tiếp tục.')
    await login(email)
  }

  async function detailPath(collection) {
    const url = await evaluate('location.pathname')
    assert.match(url, new RegExp(`^${collection}/[^/]+$`))
    return { url, id: url.split('/').at(-1) }
  }

  async function planReservation(destination) {
    await go('/user/journey')
    await select('.planner-locations .location-picker:nth-of-type(1) select', metro)
    await select('.planner-locations .location-picker:nth-of-type(2) select', destination)
    await useLabel('Tìm hành trình')
    await text('Chi tiết hành trình')
    await has('.leaflet-container')
    await useLabel('Đặt xe theo phương án')
    await path('/user/bookings/new')
    await until(() => evaluate('Boolean(document.querySelector("select[name=vehicleId]")?.value)'), 'journey reservation prefilled')
    assert.equal(await evaluate('document.querySelector("select[name=pickupHubId]").value'), metro)
    assert.equal(await evaluate('document.querySelector("select[name=returnHubId]").value'), destination)
    await useLabel('Kiểm tra lựa chọn')
    await has('main .rental-panel')
    await text('Giá thuê mô phỏng')
    await useLabel('Xác nhận đặt xe')
    await text('Đã xác nhận')
    return detailPath('/user/bookings')
  }

  async function rentalAction(label, button, vehicleCode) {
    await useLabel(label)
    await setField('.rental-action-form input[name=vehicleCode]', vehicleCode)
    await click('.rental-action-form input[name=confirmed]')
    await useLabel(button)
  }

  async function payment(service, id, firstFails = false) {
    await useLabel('Xem khoản thu demo')
    await path(`/user/payments/${service.toLowerCase()}/${id}`)
    await useLabel('Khởi tạo thanh toán mô phỏng')
    if (firstFails) {
      await select('select[name=outcome]', 'FAILURE')
      await useLabel('Xác nhận thanh toán mô phỏng')
      await until(async () => (await fetchData('/api/payments')).some((row) => row.service === service && row.status === 'FAILED'), 'failed mock payment')
      await useLabel('Thử thanh toán lại')
    }
    await select('select[name=outcome]', 'SUCCESS')
    await useLabel('Xác nhận thanh toán mô phỏng')
    await until(async () => (await fetchData('/api/payments')).some((row) => row.service === service && row.status === 'PAID'), 'paid mock payment')
  }

  async function openNotification(title) {
    await until(() => evaluate(`(() => {
      const link = [...document.querySelectorAll('.notification-list a')]
        .find((item) => item.querySelector('strong')?.textContent === ${JSON.stringify(title)});
      if (!link) return false;
      link.click();
      return true;
    })()`), title)
  }

  await go('/user/bookings')
  await path('/login')
  await account('User E2E', email)
  assert.equal((await fetchData('/api/auth/me')).role, 'USER')
  assert.equal((await fetchApi('/api/operator/overview')).status, 403)
  await go('/operator/charging')
  await path('/unauthorized')
  await go('/profile/edit')
  await setField('input[name=displayName]', 'Sinh viên kiểm thử')
  await useLabel('Lưu thay đổi')
  await text('Đã lưu thay đổi.')
  assert.equal((await fetchData('/api/auth/me')).displayName, 'Sinh viên kiểm thử')

  await go(`/user/vehicles?hub=${metro}`)
  await text('METRO-V1')
  await has('.vehicle-card')
  const booking = await planReservation(rentalDestination)
  const bookingRoute = `/api/bookings/${booking.id}`
  let bookingState = await fetchData(bookingRoute)
  const { vehicle, returnBay } = bookingState
  assert.equal(bookingState.status, 'CONFIRMED')
  assert.equal((await resource(metro, 'vehicles', vehicle.id)).status, 'RESERVED')
  assert.equal((await resource(rentalDestination, 'parkingBays', returnBay.id)).status, 'RESERVED')

  await logout()
  const secondEmail = 'user-e2e-second@example.test'
  await account('User E2E khác', secondEmail)
  assert.equal((await fetchApi(bookingRoute)).status, 404)
  await go(`/user/parking?hub=${rentalDestination}`)
  await useLabel('Kiểm tra khung giờ')
  await click(`button[aria-label="Chỗ đỗ ${returnBay.code}"]`)
  await text('Chỗ đỗ đã được giữ cho lượt thuê')
  assert.equal((await fetchData('/api/parking')).length, 0)
  await logout()
  await login(email)
  await go(booking.url)
  await rentalAction('Nhận xe', 'Xác nhận nhận xe', vehicle.code)
  await text('Lượt thuê đang hoạt động')
  bookingState = await fetchData(bookingRoute)
  assert.equal(bookingState.status, 'ACTIVE')
  assert.equal((await resource(metro, 'vehicles', vehicle.id)).status, 'IN_USE')
  await useLabel('Gia hạn lượt thuê')
  await useLabel('Xác nhận gia hạn')
  await text('Đã cập nhật thời gian trả xe.')
  assert(Date.parse((await fetchData(bookingRoute)).endsAt) > Date.parse(bookingState.endsAt))
  await resize(390, 844)
  await assertFits()
  await rentalAction('Trả xe', 'Xác nhận trả xe', vehicle.code)
  await text('Đã hoàn thành')
  assert.equal((await fetchData(bookingRoute)).status, 'COMPLETED')
  assert.equal((await resource(rentalDestination, 'vehicles', vehicle.id)).status, 'AVAILABLE')
  assert.equal((await resource(rentalDestination, 'parkingBays', returnBay.id)).status, 'OCCUPIED')
  await payment('RENTAL', booking.id)
  assert.equal((await fetchData(bookingRoute)).status, 'COMPLETED')
  await go('/user/payments')
  await text('Đã thanh toán')
  await go('/user/notifications?topic=BOOKING')
  await text('Đã hoàn tất trả xe')
  await go('/user/bookings')
  await text('Đã hoàn thành')
  await assertFits()

  const cancelled = await planReservation(parkingHub)
  const cancelRoute = `/api/bookings/${cancelled.id}`
  const cancelledBefore = await fetchData(cancelRoute)
  await useLabel('Hủy đặt xe')
  await useLabel('Xác nhận hủy')
  await text('Đã hủy và giải phóng')
  assert.equal((await fetchData(cancelRoute)).status, 'CANCELLED')
  assert.equal((await resource(parkingHub, 'parkingBays', cancelledBefore.returnBay.id)).status, 'AVAILABLE')
  console.log('PASS User A: registration, profile, Find, Journey, reserve, ownership, pickup, extension, return, cancellation, history, mock payment and notifications.')

  await go(`/user/parking?hub=${parkingHub}`)
  await useLabel('Kiểm tra khung giờ')
  await click('button[aria-label="Chỗ đỗ P1"]')
  await useLabel('Kiểm tra lựa chọn')
  await useLabel('Xác nhận đặt chỗ')
  await text('Chi tiết đặt chỗ đỗ')
  const parking = await detailPath('/user/parking/reservations')
  const bayStatus = async () => (await resource(parkingHub, 'parkingBays', 'HCMUT-P1')).status
  assert.equal(await bayStatus(), 'RESERVED')
  await useLabel('Check-in')
  await useLabel('Xác nhận check-in')
  await text('Đang đỗ')
  assert.equal(await bayStatus(), 'OCCUPIED')
  await assertFits()
  await go(`/user/charging?hub=${parkingHub}`)
  await useLabel('Kiểm tra khung giờ')
  await click('button[aria-label="Bộ sạc C1"]')
  await text('Chỗ đỗ đang bị chiếm dụng.')
  await useLabel('Tìm phương án khác')
  await has('.facility-alternatives li button')
  assert.equal((await fetchData('/api/charging')).length, 0)
  await go(parking.url)
  await useLabel('Check-out')
  await useLabel('Xác nhận check-out')
  await text('Đã hoàn thành')
  assert.equal(await bayStatus(), 'AVAILABLE')
  await payment('PARKING', parking.id, true)
  await go('/user/parking/reservations')
  await text('Đã hoàn thành')
  await resize(768, 1024)
  await assertFits()
  console.log('PASS User B: parking search, reserve, check-in, coupled charging conflict, check-out, history, fail/retry/pay.')

  const fromTime = Math.ceil((Date.now() + 20_000) / 60_000) * 60_000
  const vietnamInput = (timestamp) => new Date(timestamp + 7 * 3_600_000).toISOString().slice(0, 16)
  await go(`/user/charging?hub=${parkingHub}`)
  await setField('input[name=startsAt]', vietnamInput(fromTime))
  await setField('input[name=endsAt]', vietnamInput(fromTime + 90 * 60_000))
  await useLabel('Kiểm tra khung giờ')
  await click('button[aria-label="Bộ sạc C1"]')
  await text('Loại xe tương thích')
  await useLabel('Kiểm tra lựa chọn')
  await useLabel('Xác nhận đặt lịch sạc')
  await text('Chi tiết lịch sạc')
  const charging = await detailPath('/user/charging/reservations')
  assert.equal(await bayStatus(), 'RESERVED')
  await text('Chưa bắt đầu phiên sạc')
  await logout()
  await login(operatorEmail)
  await resize(1440, 1020)
  await go(`/operator/charging?hubId=${parkingHub}&view=plan`)
  await useLabel('Xem trước phân bổ')
  await text('Xem xét phương án phân bổ')
  await has('.recharts-surface')
  await useLabel('Xác nhận lưu lịch sạc')
  await text('Đã lưu lịch phân bổ công suất.')
  await delay(Math.max(0, fromTime - Date.now()) + 500)
  await useLabel('Phiên sạc')
  await useLabel('Bắt đầu sạc')
  await useLabel('Xác nhận thao tác sạc')
  await text('Đã bắt đầu phiên sạc mô phỏng.')
  assert.equal(await bayStatus(), 'OCCUPIED')
  await logout()
  await login(email)
  await go(charging.url)
  await text('Đang sạc')
  await text('Công suất hiện tại')
  const sessionRoute = `/api/charging/${charging.id}/session`
  assert.equal((await fetchData(sessionRoute)).currentPowerWatts, 1500)
  await resize(390, 844)
  await assertFits()
  await logout()
  await login(operatorEmail)
  await go(`/operator/charging?hubId=${parkingHub}&view=sessions`)
  await useLabel('Kết thúc sạc')
  await useLabel('Xác nhận thao tác sạc')
  await text('Đã kết thúc phiên sạc.')
  assert.equal(await bayStatus(), 'OCCUPIED')
  await useLabel('Xác nhận xe đã rời')
  await useLabel('Xác nhận thao tác sạc')
  await text('Đã ghi nhận xe rời chỗ đỗ.')
  assert.equal(await bayStatus(), 'AVAILABLE')
  await go('/operator/statistics')
  await text('Đã bắt đầu sạc')
  const range = new URLSearchParams({
    startsAt: new Date(fromTime - 3_600_000).toISOString(),
    endsAt: new Date(fromTime + 3_600_000).toISOString(),
    hubId: parkingHub,
  })
  const statistics = await fetchData(`/api/operator/statistics?${range}`)
  assert.equal(statistics.totals.chargingSessionsStarted, 1)
  assert(statistics.totals.chargingMinutes > 0)
  await logout()
  await login(email)
  await go(charging.url)
  await text('Đã kết thúc sạc')
  const finished = await fetchData(sessionRoute)
  assert.equal(finished.status, 'COMPLETED')
  assert(finished.releasedAt && finished.energyKWh > 0)
  console.log('PASS User C: compatible charger selection and booking, Operator preview/save/start, User progress, stop versus physical release, session history.')

  await go('/user/incidents/new')
  await select('select[name=resourceKind]', 'VEHICLE')
  await select('select[name=resourceId]', vehicle.id)
  await setField('textarea[name=description]', 'Phanh trước phát tiếng động khi sử dụng.')
  await useLabel('Gửi báo cáo')
  await text('Đã ghi nhận báo cáo sự cố.')
  const incident = await detailPath('/user/incidents')
  await logout()
  await login(operatorEmail)
  await go('/operator/incidents')
  await useLabel('Xem chi tiết')
  await path(`/operator/incidents/${incident.id}`)
  await select('select[name=category]', 'EQUIPMENT')
  await select('select[name=status]', 'IN_PROGRESS')
  await setField('textarea[name=note]', 'Đang kiểm tra bộ phanh.')
  await useLabel('Lưu cập nhật')
  await text('Đã lưu cập nhật sự cố.')
  await select('select[name=status]', 'RESOLVED')
  const resolution = 'Đã điều chỉnh và chạy thử bộ phanh.'
  await setField('textarea[name=resolution]', resolution)
  await useLabel('Lưu cập nhật')
  await text('Hồ sơ đã có kết quả giải quyết.')
  await assertFits()
  await logout()
  await login(email)
  await go('/user/notifications?topic=INCIDENT')
  await text('Sự cố đang được xử lý')
  await openNotification('Sự cố đã có kết quả')
  await useLabel('Mở dịch vụ liên quan')
  await path(incident.url)
  await text(resolution)
  assert.equal((await fetchData(`/api/incidents/${incident.id}`)).status, 'RESOLVED')
  await assertFits()
  console.log('PASS User D: incident report, Operator classification/progress/resolution, personal notification and final result.')
  console.log('Chrome end-to-end passed at 1440×1020, 768×1024 and 390×844.')
})
