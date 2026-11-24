export function initializeAddressFlows({ document, window, state, addressSearch, domain, esc, freeParking, chargerCount, availableChargingSlots, openCharging, showPage, filterVehicles, message, initJourneyMap, getJourneyMap, getJourneyOverlays }) {
  let selectedVehicleHub = '', vehicleJourney = null;
  let journeyOrigin = null, journeyDestination = null, journeyHubs = null, mapSelection = null, mapClickBound = false;
  const nearestHubs = (point, predicate) => addressSearch.nearestHubs(point, predicate);

  function renderJourneyPoints() {
    const overlays = getJourneyOverlays(), L = window.L;
    if (!overlays || !L) return;
    overlays.clearLayers();
    if (journeyOrigin) L.marker([journeyOrigin.lat, journeyOrigin.lon]).bindPopup(`Point A: ${esc(journeyOrigin.label)}`).addTo(overlays);
    if (journeyDestination) L.marker([journeyDestination.lat, journeyDestination.lon]).bindPopup(`Point B: ${esc(journeyDestination.label)}`).addTo(overlays);
  }

  function confirmPoint(which, point) {
    const origin = which === 'origin', input = document.getElementById(origin ? 'routeOrigin' : 'routeDestination'), button = document.getElementById(origin ? 'confirmRouteOrigin' : 'confirmRouteDestination'), status = document.getElementById(origin ? 'routeOriginStatus' : 'routeDestinationStatus');
    if (origin) {
      journeyOrigin = point; journeyDestination = null; journeyHubs = null;
      const destination = document.getElementById('routeDestination'), destinationButton = document.getElementById('confirmRouteDestination');
      destination.value = ''; destination.disabled = false; destinationButton.disabled = false; destinationButton.textContent = 'Confirm destination';
      document.getElementById('routeDestinationGroup').hidden = false; document.getElementById('routeDestinationStatus').textContent = '';
      document.getElementById('journeyResult').textContent = 'Starting point A confirmed. Choose destination B, then find your route.';
      document.getElementById('routeBtn').disabled = true;
    } else {
      if (!journeyOrigin) { status.textContent = 'Confirm starting point A first.'; return false; }
      journeyDestination = point; journeyHubs = null;
      document.getElementById('journeyResult').textContent = 'Points A and B confirmed. Find your route.';
      document.getElementById('routeBtn').disabled = false;
    }
    input.value = point.label; input.disabled = true; input.removeAttribute('aria-invalid');
    button.textContent = origin ? 'Change starting point' : 'Change destination';
    status.textContent = `Confirmed: ${point.label}`;
    document.getElementById('journeyFindVehicle').hidden = true;
    renderJourneyPoints();
    return true;
  }

  function handleJourneyMapClick(event) {
    if (!mapSelection) return;
    const which = mapSelection, point = { lat: event.latlng.lat, lon: event.latlng.lng, label: `Map pin (${event.latlng.lat.toFixed(5)}, ${event.latlng.lng.toFixed(5)})` };
    mapSelection = null;
    getJourneyMap()?.getContainer?.().classList.remove('map-picking');
    document.getElementById(which === 'origin' ? 'pickOriginOnMap' : 'pickDestinationOnMap').setAttribute('aria-pressed', 'false');
    const status = document.getElementById(which === 'origin' ? 'routeOriginStatus' : 'routeDestinationStatus');
    if (domain.isCampusPoint && !domain.isCampusPoint(point)) { status.textContent = 'Choose a point inside the VNU-HCM campus.'; return; }
    confirmPoint(which, point);
  }

  function chooseJourneyPoint(which) {
    if (which === 'destination' && !journeyOrigin) { document.getElementById('routeDestinationStatus').textContent = 'Confirm starting point A first.'; return; }
    initJourneyMap();
    const map = getJourneyMap();
    if (!map) { document.getElementById(which === 'origin' ? 'routeOriginStatus' : 'routeDestinationStatus').textContent = 'The map is unavailable. Try again.'; return; }
    if (!mapClickBound) { map.on('click', handleJourneyMapClick); mapClickBound = true; }
    mapSelection = which; journeyHubs = null;
    map.getContainer?.().classList.add('map-picking');
    renderJourneyPoints();
    document.getElementById('journeyFindVehicle').hidden = true;
    document.getElementById('routeBtn').disabled = true;
    document.getElementById(which === 'origin' ? 'pickOriginOnMap' : 'pickDestinationOnMap').setAttribute('aria-pressed', 'true');
    document.getElementById(which === 'origin' ? 'routeOriginStatus' : 'routeDestinationStatus').textContent = `Click the map to set point ${which === 'origin' ? 'A' : 'B'}.`;
  }

  function continueToFindVehicle() {
    if (!journeyHubs || !journeyOrigin || !journeyDestination) return;
    selectedVehicleHub = journeyHubs.pickup.hub.name;
    vehicleJourney = { returnHub: journeyHubs.arrival.hub.name, rangeKm: journeyHubs.rangeKm };
    document.getElementById('findAddress').value = journeyOrigin.label;
    document.getElementById('findDestination').value = journeyDestination.label;
    document.getElementById('vehicleTypeFilter').value = document.getElementById('journeyVehicleType').value === 'Any suitable vehicle' ? 'All vehicle types' : document.getElementById('journeyVehicleType').value;
    document.getElementById('minimumBattery').value = '0'; document.getElementById('minimumRange').value = '0';
    document.getElementById('findHubResults').hidden = false;
    document.getElementById('findHubResults').textContent = `A: ${journeyOrigin.label} · A′ pickup hub: ${journeyHubs.pickup.hub.name} · B: ${journeyDestination.label} · B′ arrival hub: ${journeyHubs.arrival.hub.name}`;
    showPage('find'); filterVehicles(selectedVehicleHub);
  }

  function selectHub(name) {
    if (!state.hubs.some(hub => hub.name === name)) return;
    selectedVehicleHub = name;
    vehicleJourney = null;
    document.querySelector('#find .filters .search').value = '';
    document.querySelector('#find .filters select').value = 'All vehicle types';
    showPage('find');
    filterVehicles(selectedVehicleHub);
  }

  function renderNearbyHubs(origin, destination) {
    const available = hub => (state.hubSettings[hub.name]?.availableVehicles || 0) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended' && state.hubSettings[hub.name]?.service !== 'Restrict vehicle rentals';
    const start = nearestHubs(origin, available).slice(0, 3);
    const end = destination ? nearestHubs(destination, hub => freeParking(hub.name) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended' && state.hubSettings[hub.name]?.service !== 'Restrict parking')[0] : null;
    const list = rows => rows.length ? rows.map(({ hub, distance }) => `<button class="link" data-near-hub="${esc(hub.name)}">${esc(hub.name)} · ${distance.toFixed(1)} km · ${state.hubSettings[hub.name]?.availableVehicles || 0} vehicles</button>`).join('<br>') : '<span>No hubs with coordinates.</span>';
    const output = document.getElementById('findHubResults');
    output.hidden = false;
    output.innerHTML = `<b>Start A:</b> ${esc(origin.label)}<br><b>Nearest pickup hubs A′</b><br>${list(start)}${destination ? `<br><br><b>Destination B:</b> ${esc(destination.label)}<br><b>Nearest arrival hub B′:</b> ${end ? `${esc(end.hub.name)} · ${end.distance.toFixed(1)} km` : 'No available arrival hub nearby.'}` : ''}`;
    if (start[0]) { selectedVehicleHub = start[0].hub.name; filterVehicles(selectedVehicleHub); }
  }

  function selectCampusHub(name) {
    const hub = domain.campusHubs(state.hubs).find(item => item.name === name), output = document.getElementById('findHubResults');
    if (!hub) { output.hidden = false; output.textContent = 'Select a National University campus hub.'; return; }
    selectedVehicleHub = hub.name;
    document.querySelector('#find .filters .search').value = '';
    document.querySelector('#find .filters select').value = 'All vehicle types';
    filterVehicles(selectedVehicleHub);
    output.hidden = false;
    output.innerHTML = `<b>Selected campus hub</b><br>${esc(hub.name)} · ${state.hubSettings[hub.name]?.availableVehicles || 0} vehicles available. Vehicle list filtered below.`;
  }

  function populateCampusPicker() {
    const select = document.getElementById('findHubPicker');
    select.replaceChildren(new Option('Select a campus hub', ''), ...domain.campusHubs(state.hubs).map(hub => new Option(hub.name, hub.name)));
  }

  document.addEventListener('input', event => {
    if (event.target.matches('#findAddress, #findDestination')) vehicleJourney = null;
    if (event.target.matches('#findAddress')) addressSearch.suggestFindAddresses(event.target.value.trim(), labels => {
      document.getElementById('findAddressSuggestions').replaceChildren(...labels.map(label => new Option(label, label)));
    }, unavailable => { document.getElementById('findHubFallback').hidden = !unavailable; });
    if (event.target.matches('#routeOrigin')) {
      addressSearch.suggestFindAddresses(event.target.value.trim(), labels => document.getElementById('routeOriginSuggestions').replaceChildren(...labels.map(label => new Option(label, label))), () => {});
      journeyOrigin = journeyDestination = journeyHubs = mapSelection = null;
      event.target.removeAttribute('aria-invalid');
      document.getElementById('routeOriginStatus').textContent = '';
      document.getElementById('confirmRouteOrigin').textContent = 'Confirm starting point';
      document.getElementById('routeDestinationGroup').hidden = true;
      document.getElementById('routeDestination').value = '';
      document.getElementById('routeDestination').disabled = true;
      document.getElementById('confirmRouteDestination').disabled = true;
      document.getElementById('confirmRouteDestination').textContent = 'Confirm destination';
      document.getElementById('routeDestinationStatus').textContent = '';
      document.getElementById('routeBtn').disabled = true;
      document.getElementById('journeyFindVehicle').hidden = true;
      document.getElementById('pickOriginOnMap').setAttribute('aria-pressed', 'false');
      document.getElementById('pickDestinationOnMap').setAttribute('aria-pressed', 'false');
      getJourneyMap()?.getContainer?.().classList.remove('map-picking');
      renderJourneyPoints();
    }
    if (event.target.matches('#routeDestination')) {
      addressSearch.suggestFindAddresses(event.target.value.trim(), labels => document.getElementById('routeDestinationSuggestions').replaceChildren(...labels.map(label => new Option(label, label))), () => {});
      journeyDestination = journeyHubs = mapSelection = null;
      event.target.removeAttribute('aria-invalid');
      document.getElementById('routeDestinationStatus').textContent = '';
      document.getElementById('confirmRouteDestination').textContent = 'Confirm destination';
      document.getElementById('routeBtn').disabled = true;
      document.getElementById('journeyFindVehicle').hidden = true;
      document.getElementById('pickDestinationOnMap').setAttribute('aria-pressed', 'false');
      getJourneyMap()?.getContainer?.().classList.remove('map-picking');
      renderJourneyPoints();
    }
  });

  document.addEventListener('click', async event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'pickOriginOnMap' || button.id === 'pickDestinationOnMap') { event.stopImmediatePropagation(); chooseJourneyPoint(button.id === 'pickOriginOnMap' ? 'origin' : 'destination'); return; }
    if (button.id === 'journeyFindVehicle') { event.stopImmediatePropagation(); continueToFindVehicle(); return; }
    if (button.id === 'findNearbyBtn' || button.id === 'parkingSearchBtn' || button.id === 'chargingSearchBtn') {
      event.stopImmediatePropagation();
      button.disabled = true;
      const find = button.id === 'findNearbyBtn', parking = button.id === 'parkingSearchBtn';
      const input = document.getElementById(find ? 'findAddress' : parking ? 'parkingAddress' : 'chargingAddress');
      const output = document.getElementById(find ? 'findHubResults' : parking ? 'parkingHubResults' : 'chargingResults');
      try {
        if (find && !input.value.trim()) {
          document.getElementById('findHubFallback').hidden = false;
          if (document.getElementById('findHubPicker').value) selectCampusHub(document.getElementById('findHubPicker').value);
          else { output.hidden = false; output.textContent = 'Enter an address or select a campus hub.'; }
          return;
        }
        const point = find ? await addressSearch.pointForAddress(input.value) : await addressSearch.geocodeAddress(input.value);
        if (find) renderNearbyHubs(point, document.getElementById('findDestination').value.trim() ? await addressSearch.geocodeAddress(document.getElementById('findDestination').value) : null);
        if (parking) {
          const matches = nearestHubs(point, hub => freeParking(hub.name) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended' && state.hubSettings[hub.name]?.service !== 'Restrict parking').slice(0, 5);
          output.hidden = false;
          output.innerHTML = matches.length ? `<b>Nearest parking hubs</b><br>${matches.map(({ hub, distance }) => `<button class="link" data-parking-hub="${esc(hub.name)}">${esc(hub.name)} · ${distance.toFixed(1)} km · ${freeParking(hub.name)} spaces free</button>`).join('<br>')}` : 'No parking capacity near this address.';
        }
        if (!find && !parking) {
          const vehicle = document.getElementById('chargingVehicleType').value, connector = 'Type 2', matches = nearestHubs(point, hub => chargerCount(hub.name, connector) > 0).slice(0, 3);
          output.hidden = false;
          output.innerHTML = matches.length ? `<b>Compatible charging hubs · ${esc(vehicle)}</b><br>${matches.map(({ hub, distance }) => { const slots = availableChargingSlots(hub.name, connector); return `<div><b>${esc(hub.name)}</b> · ${distance.toFixed(1)} km · ${connector}<br>${slots.length ? slots.slice(0, 4).map(slot => `<button class="link" data-charge-choice="${esc(hub.name)}|${slot.toISOString()}|${connector}|${esc(vehicle)}">${slot.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</button>`).join(' ') : 'No available slots in the next 12 hours.'}</div>`; }).join('<br>')}` : 'No nearby Type 2 charger is available.';
        }
      } catch (error) {
        output.hidden = false;
        output.textContent = find ? `${error.message} Select a campus hub below.` : error.message;
        if (find) document.getElementById('findHubFallback').hidden = false;
      } finally { button.disabled = false; }
      return;
    }
    if (button.id === 'findHubFallbackBtn') { event.stopImmediatePropagation(); selectCampusHub(document.getElementById('findHubPicker').value); return; }
    if (button.id === 'confirmRouteOrigin') {
      event.stopImmediatePropagation();
      const input = document.getElementById('routeOrigin'), status = document.getElementById('routeOriginStatus');
      if (journeyOrigin) {
        journeyOrigin = journeyDestination = journeyHubs = mapSelection = null; input.disabled = false; button.textContent = 'Confirm starting point'; status.textContent = '';
        document.getElementById('routeDestinationGroup').hidden = true; document.getElementById('routeDestination').disabled = true; document.getElementById('routeDestination').value = '';
        document.getElementById('confirmRouteDestination').disabled = true; document.getElementById('confirmRouteDestination').textContent = 'Confirm destination'; document.getElementById('routeDestinationStatus').textContent = '';
        document.getElementById('routeBtn').disabled = true; document.getElementById('journeyFindVehicle').hidden = true;
        document.getElementById('pickOriginOnMap').setAttribute('aria-pressed', 'false'); document.getElementById('pickDestinationOnMap').setAttribute('aria-pressed', 'false'); getJourneyMap()?.getContainer?.().classList.remove('map-picking'); renderJourneyPoints(); input.focus(); return;
      }
      if (!input.value.trim()) { status.textContent = 'Enter an address or choose a suggested campus Hub.'; input.setAttribute('aria-invalid', 'true'); return; }
      button.disabled = true;
      try {
        confirmPoint('origin', await addressSearch.pointForAddress(input.value.trim()));
        document.getElementById('routeDestination').focus();
      } catch (error) { status.textContent = error.message; input.setAttribute('aria-invalid', 'true'); }
      finally { button.disabled = false; }
      return;
    }
    if (button.id === 'confirmRouteDestination') {
      event.stopImmediatePropagation();
      const input = document.getElementById('routeDestination'), status = document.getElementById('routeDestinationStatus');
      if (journeyDestination) {
        journeyDestination = journeyHubs = mapSelection = null; input.disabled = false; button.textContent = 'Confirm destination'; status.textContent = '';
        document.getElementById('routeBtn').disabled = true; document.getElementById('journeyFindVehicle').hidden = true; document.getElementById('pickDestinationOnMap').setAttribute('aria-pressed', 'false'); getJourneyMap()?.getContainer?.().classList.remove('map-picking'); renderJourneyPoints(); input.focus(); return;
      }
      if (!journeyOrigin) { status.textContent = 'Confirm your starting point first.'; return; }
      if (!input.value.trim()) { status.textContent = 'Enter an address or choose a suggested campus Hub.'; input.setAttribute('aria-invalid', 'true'); return; }
      button.disabled = true;
      try {
        confirmPoint('destination', await addressSearch.pointForAddress(input.value.trim()));
      } catch (error) { status.textContent = error.message; input.setAttribute('aria-invalid', 'true'); }
      finally { button.disabled = false; }
      return;
    }
    if (button.dataset.nearHub || button.dataset.viewHub) { event.stopImmediatePropagation(); selectHub(button.dataset.nearHub || button.dataset.viewHub); return; }
    if (button.dataset.parkingHub) { event.stopImmediatePropagation(); document.querySelector('#parkingForm select[name="hub"]').value = button.dataset.parkingHub; return; }
    if (button.dataset.chargeChoice) {
      event.stopImmediatePropagation();
      const [hub, start, , vehicle] = button.dataset.chargeChoice.split('|');
      openCharging({ hub, start, vehicle });
      return;
    }
    if (button.id !== 'routeBtn') return;
    event.stopImmediatePropagation();
    const originInput = document.getElementById('routeOrigin'), destinationInput = document.getElementById('routeDestination'), output = document.getElementById('journeyResult');
    if (!journeyOrigin || !journeyDestination) { output.textContent = 'Confirm both locations before finding a route.'; return; }
    const origin = journeyOrigin, destination = journeyDestination;
    button.disabled = true; button.textContent = 'Finding route…';
    journeyHubs = null; document.getElementById('journeyFindVehicle').hidden = true;
    const input = destinationInput;
    try {
      const vehicleType = document.getElementById('journeyVehicleType').value;
      const pickup = nearestHubs(origin, hub => (state.hubSettings[hub.name]?.availableVehicles || 0) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended' && state.hubSettings[hub.name]?.service !== 'Restrict vehicle rentals')[0];
      const arrival = nearestHubs(destination, hub => freeParking(hub.name) > 0 && state.hubSettings[hub.name]?.status !== 'Suspended' && state.hubSettings[hub.name]?.service !== 'Restrict parking')[0];
      if (!pickup || !arrival) throw new Error('No suitable pickup or arrival hub found.');
      const route = await addressSearch.getRoadRoute([origin, pickup.hub, arrival.hub, destination]);
      journeyHubs = { pickup, arrival, rangeKm: route.distance / 1000 };
      initJourneyMap();
      const map = getJourneyMap(), overlays = getJourneyOverlays(), L = window.L;
      if (!map || !overlays || !L) throw new Error('The route map is unavailable. Try again later.');
      overlays.clearLayers();
      const coordinates = route.geometry.coordinates.map(([lon, lat]) => [lat, lon]);
      L.polyline(coordinates, { color: '#1488db', weight: 5 }).addTo(overlays);
      L.marker([origin.lat, origin.lon]).bindPopup(`Point A: ${esc(origin.label)}`).addTo(overlays);
      L.marker([pickup.hub.lat, pickup.hub.lon]).bindPopup(`A′ · Pickup hub: ${esc(pickup.hub.name)}`).addTo(overlays);
      L.marker([arrival.hub.lat, arrival.hub.lon]).bindPopup(`B′ · Arrival hub: ${esc(arrival.hub.name)}`).addTo(overlays);
      L.marker([destination.lat, destination.lon]).bindPopup(`Point B: ${esc(destination.label)}`).addTo(overlays);
      map.fitBounds(coordinates, { padding: [28, 28] });
      output.textContent = `A · ${origin.label} → A′ · pickup at ${pickup.hub.name} (${pickup.distance.toFixed(1)} km away) → B′ · arrive at ${arrival.hub.name} (${arrival.distance.toFixed(1)} km from B) → B · ${destination.label}. ${vehicleType}: ${(route.distance / 1000).toFixed(1)} km · about ${Math.ceil(route.duration / 60)} min · estimated battery ${Math.ceil(route.distance / 1000 * 5)}%. Route by OpenStreetMap/OSRM.`;
      document.getElementById('journeyFindVehicle').hidden = false;
    } catch (error) { journeyHubs = null; input.setAttribute('aria-invalid', 'true'); output.textContent = error.message; }
    finally { button.disabled = false; button.textContent = 'Find a route →'; }
  });

  return {
    populateCampusPicker, selectHub, selectedVehicleHub: () => selectedVehicleHub,
    preferredReturnHub: () => vehicleJourney?.returnHub || '',
    requiredJourneyRange: () => vehicleJourney?.rangeKm || 0
  };
}
