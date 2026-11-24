const inputsInVietnam = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
})

const displayInVietnam = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
})

export function bookingDateInput(value: string | number) {
  const fields = Object.fromEntries(inputsInVietnam.formatToParts(new Date(value)).map(({ type, value }) => [type, value]))
  return `${fields.year}-${fields.month}-${fields.day}T${fields.hour}:${fields.minute}`
}

export function bookingTimestamp(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const timestamp = `${value}:00+07:00`
  const parsed = Date.parse(timestamp)
  return Number.isFinite(parsed) && bookingDateInput(parsed) === value ? timestamp : null
}

export function formatBookingTime(value: string) {
  return displayInVietnam.format(new Date(value))
}
