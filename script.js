// Arrival times come from the Cloudflare Worker in the MUNI repo's proxy/ folder,
// which holds the 511.org API key as a secret. No key belongs in this file.
// TODO(deploy): confirm this is the URL "wrangler deploy" prints before merging.
const PROXY_BASE_URL = 'https://muni-511-proxy.sup-negash.workers.dev';

let busData = {};
const STRIP_STOP_BY_BUTTON = {
    't-outbound': '17526',
    't-inbound': '13435'
};

document.addEventListener('DOMContentLoaded', () => {
    const buttons = document.querySelectorAll('.button');
    const busTimesDiv = document.getElementById('busTimes');

    async function loadForButton(button) {
        buttons.forEach(btn => btn.classList.remove('selected'));
        button.classList.add('selected');

        busTimesDiv.innerHTML = '<p>Loading...</p>';

        const stopId = button.getAttribute('data-stop-id');
        const busId = button.id;

        try {
            const stripStopId = STRIP_STOP_BY_BUTTON[busId];
            const [_, stripStopVisits] = await Promise.all([
                fetchBusTimes(stopId, busId),
                fetchStopVisits(stripStopId)
            ]);
            displayBusTimes(busData[busId], stripStopVisits);
        } catch (error) {
            console.error('Error fetching bus info:', error);
            busTimesDiv.innerHTML = '<p>Error loading bus times. Please try again.</p>';
        }
    }

    buttons.forEach(button => {
        button.addEventListener('click', () => loadForButton(button));
    });

    const currentHour = new Date().getHours();
    const defaultButtonId = currentHour >= 13 ? 't-inbound' : 't-outbound';
    const defaultButton = document.getElementById(defaultButtonId) || document.getElementById('t-outbound');
    if (defaultButton) {
        loadForButton(defaultButton);
    }
});

async function fetchBusTimes(stopId, busId) {
    const API_ENDPOINT = `${PROXY_BASE_URL}/StopMonitoring?agency=SF&stopCode=${stopId}`;
    
    try {
        const response = await fetch(API_ENDPOINT);
        if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
        }
        const data = await response.json();
        const monitoredStopVisits = data.ServiceDelivery.StopMonitoringDelivery.MonitoredStopVisit;
        busData[busId] = monitoredStopVisits;
    } catch (error) {
        console.error('Error fetching bus times:', error);
        throw error;
    }
}

async function fetchStopVisits(stopId) {
    if (!stopId) {
        return [];
    }

    const API_ENDPOINT = `${PROXY_BASE_URL}/StopMonitoring?agency=SF&stopCode=${stopId}`;

    try {
        const response = await fetch(API_ENDPOINT);
        if (!response.ok) {
            throw new Error(`HTTP error! Status: ${response.status}`);
        }
        const data = await response.json();
        return data.ServiceDelivery.StopMonitoringDelivery.MonitoredStopVisit;
    } catch (error) {
        console.error('Error fetching stop strip times:', error);
        return [];
    }
}

function getNextArrivals(monitoredStopVisits, limit = 2) {
    if (!Array.isArray(monitoredStopVisits)) {
        return [];
    }

    const now = Date.now();
    const arrivals = monitoredStopVisits
        .map((visit) => {
            const journey = visit.MonitoredVehicleJourney;
            const expectedArrival = journey?.MonitoredCall?.ExpectedArrivalTime;
            if (!expectedArrival) {
                return null;
            }

            const arrivalMs = new Date(expectedArrival).getTime();
            const minutes = Math.round((arrivalMs - now) / 60000);
            if (!Number.isFinite(minutes) || minutes < 0) {
                return null;
            }

            return {
                lineRef: journey?.LineRef || '?',
                minutes
            };
        })
        .filter(Boolean)
        .sort((a, b) => a.minutes - b.minutes);

    return arrivals.slice(0, limit);
}

function createSimpleTopStrip(monitoredStopVisits) {
    const nextArrivals = getNextArrivals(monitoredStopVisits, 2);
    if (nextArrivals.length === 0) {
        return null;
    }

    const stripElement = document.createElement('div');
    stripElement.classList.add('bus-time-entry', 'top-strip');

    const stripItems = nextArrivals.map(({ lineRef, minutes }) => `
        <div class="top-strip-item">
            <span class="top-strip-line">${lineRef}</span>
            <span class="top-strip-time">${minutes} min</span>
        </div>
    `).join('');

    stripElement.innerHTML = `<div class="top-strip-grid">${stripItems}</div>`;
    return stripElement;
}

function displayBusTimes(monitoredStopVisits, stripStopVisits) {
    const busTimesElement = document.getElementById('busTimes');
    busTimesElement.innerHTML = '';

    const stripElement = createSimpleTopStrip(stripStopVisits);
    if (stripElement) {
        busTimesElement.appendChild(stripElement);
    }

    if (!Array.isArray(monitoredStopVisits) || monitoredStopVisits.length === 0) {
        const emptyMessage = document.createElement('div');
        emptyMessage.textContent = 'No bus times available.';
        busTimesElement.appendChild(emptyMessage);
        return;
    }

    monitoredStopVisits.forEach(visit => {
        const journey = visit.MonitoredVehicleJourney;
        const lineRef = journey.LineRef;
        const destination = journey.DestinationName;
        const expectedArrival = journey.MonitoredCall.ExpectedArrivalTime;

        const arrivalTimeDate = new Date(expectedArrival);
        const timeFromNow = Math.round((arrivalTimeDate - new Date()) / 60000);
        const displayTimeFromNow = timeFromNow < 0 ? "Arrived" : `${timeFromNow} min`;

        const timeElement = document.createElement('div');
        timeElement.classList.add('bus-time-entry', 'flex', 'flex-col', 'sm:flex-row', 'items-center', 'justify-center', 'sm:justify-between', 'bg-white', 'shadow', 'rounded', 'mb-6', 'p-', 'w-full');
        timeElement.style.padding = '1.5rem'; // This applies padding to all sides

        timeElement.innerHTML = `
            <div class="line text-7xl mb-2 sm:mb-0" style="min-width: 80px;">
                <span class="font-bold">${lineRef}</span>
            </div>
            <div class="details flex-grow flex flex-col sm:flex-row items-center justify-center sm:justify-start text-center">
                <div class="destination text-5xl sm:text-5xl mb-2 sm:mb-0 sm:mr-2" style="min-width: 150px;">
                    <span>${destination}</span>
                </div>
                <div class="arrival-time text-2xl mb-2 sm:mb-0 sm:mr-2" style="min-width: 120px;">
                    <span>${arrivalTimeDate.toLocaleTimeString()}</span>
                </div>
            </div>
            <div class="time-from-now text-6xl md:text-6xl mb-2 sm:mb-0" style="min-width: 80px;">
                <span class="font-bold">${displayTimeFromNow}</span>
            </div>
        `;
        busTimesElement.appendChild(timeElement);
    });
}
