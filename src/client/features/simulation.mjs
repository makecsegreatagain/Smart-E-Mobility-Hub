export function initializeSimulation({ document, state, domain, networkSnapshot }) {
  document.addEventListener('change', event => {
    if (event.target.matches('#simulationHub')) document.getElementById('scenarioVehicles').value = state.hubSettings[event.target.value]?.availableVehicles || 0;
  });
  document.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (button?.closest('.scenario')) {
      document.querySelectorAll('.scenario button').forEach(item => item.classList.remove('chosen'));
      button.classList.add('chosen');
      return;
    }
    if (button?.id !== 'simulate') return;
    const fields = ['scenarioVehicles', 'averageSpeed', 'bookingDelta'].map(id => document.getElementById(id));
    const [vehiclesField, speedField, deltaField] = fields;
    const vehicles = Number(vehiclesField.value), speed = Number(speedField.value), delta = Number(deltaField.value), hubName = document.getElementById('simulationHub').value, weather = document.getElementById('scenarioWeather').value;
    const invalid = [!Number.isFinite(vehicles) || vehicles < 0, !Number.isFinite(speed) || speed < 1 || speed > 100, !Number.isFinite(delta)];
    fields.forEach((field, index) => invalid[index] ? field.setAttribute('aria-invalid', 'true') : field.removeAttribute('aria-invalid'));
    const output = document.getElementById('simulationResult');
    if (invalid.some(Boolean)) { output.textContent = 'Check vehicle, speed, and booking inputs.'; return; }
    const scenario = document.querySelector('.scenario button.chosen b')?.textContent || 'Metro arrival surge', hub = networkSnapshot().find(item => item.name === hubName);
    if (!hub) { output.textContent = 'Select a valid hub for this simulation.'; return; }
    const bookings = state.reservations.filter(reservation => reservation.hub === hubName && reservation.status === 'Confirmed').length;
    const result = domain.simulateDemandScenario({ hub, scenario, availableVehicles: vehicles, baselineVehicles: hub.availableVehicles, baselineBookings: bookings, bookingDelta: delta, averageSpeed: speed, weather });
    document.querySelectorAll('#simulation .bar').forEach((bar, index) => { bar.style.height = `${Math.round(result.baselineUtilization + index * (result.projectedUtilization - result.baselineUtilization) / 4)}%`; });
    output.textContent = `${scenario} at ${hubName}: bookings ${result.baselineBookings} → ${result.projectedBookings}; vehicles ${result.baselineVehicles} → ${result.projectedVehicles}; capacity ${result.baselineCapacity} → ${result.projectedCapacity} trips/hour; utilization ${result.baselineUtilization}% → ${result.projectedUtilization}%; chargers available ${result.projectedAvailableChargers}. ${result.recommendation} Weather: ${weather}; speed: ${speed} km/h.`;
  });
}
