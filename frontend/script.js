const API_BASE_URL = "http://localhost:5000/api/medicines";

const medicineInput = document.getElementById("medicineInput");
const searchButton = document.getElementById("searchButton");
const resultsBody = document.getElementById("resultsBody");
const statusText = document.getElementById("status");
const spinnerOverlay = document.getElementById("spinnerOverlay");
const toastWrap = document.getElementById("toastWrap");
const suggestionsDropdown = document.getElementById("suggestionsDropdown");
const trendingList = document.getElementById("trendingList");

let map;
const markers = [];
let activeInfoWindow = null;
let activeSuggestionIndex = -1;
let currentSuggestions = [];
let debounceTimer = null;

const escapeHtml = (value) => {
  const div = document.createElement("div");
  div.textContent = value == null ? "" : String(value);
  return div.innerHTML;
};

const setLoading = (isLoading) => {
  if (!spinnerOverlay) return;
  spinnerOverlay.style.display = isLoading ? "flex" : "none";
};

const showToast = (message, type = "success") => {
  if (!toastWrap) return;
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  toastWrap.appendChild(toast);
  setTimeout(() => toast.remove(), 2600);
};

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const updateComboboxState = (isOpen) => {
  medicineInput.setAttribute("aria-expanded", isOpen ? "true" : "false");
};

const closeSuggestions = () => {
  suggestionsDropdown.style.display = "none";
  suggestionsDropdown.innerHTML = "";
  activeSuggestionIndex = -1;
  currentSuggestions = [];
  updateComboboxState(false);
};

const highlightMatch = (name, query) => {
  if (!query) return escapeHtml(name);
  const pattern = new RegExp(`(${escapeRegex(query)})`, "ig");
  return escapeHtml(name).replace(pattern, '<span class="match-highlight">$1</span>');
};

const openSuggestions = () => {
  suggestionsDropdown.style.display = "block";
  updateComboboxState(true);
};

const renderSuggestionItems = (suggestions, query) => {
  if (!suggestions.length) {
    suggestionsDropdown.innerHTML = '<div class="autocomplete-empty">No medicines found</div>';
    openSuggestions();
    return;
  }

  suggestionsDropdown.innerHTML = suggestions
    .map(
      (item, index) => `
        <button type="button" class="autocomplete-item ${index === activeSuggestionIndex ? "active" : ""}"
          role="option"
          aria-selected="${index === activeSuggestionIndex ? "true" : "false"}"
          data-index="${index}"
          data-name="${escapeHtml(item.name)}">
          <span>${highlightMatch(item.name, query)}</span>
          <span class="pill-score">${item.popularityScore}</span>
        </button>
      `
    )
    .join("");
  openSuggestions();
};

const fetchSuggestions = async (query) => {
  if (query.length < 2) {
    closeSuggestions();
    return;
  }

  suggestionsDropdown.innerHTML = '<div class="autocomplete-loading">Loading suggestions...</div>';
  openSuggestions();

  try {
    const response = await fetch(
      `${API_BASE_URL}/suggestions?q=${encodeURIComponent(query)}`
    );
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || "Failed to load suggestions.");
    }
    currentSuggestions = Array.isArray(result.suggestions) ? result.suggestions : [];
    activeSuggestionIndex = currentSuggestions.length ? 0 : -1;
    renderSuggestionItems(currentSuggestions, query);
  } catch (error) {
    suggestionsDropdown.innerHTML = `<div class="autocomplete-empty">${escapeHtml(
      error.message
    )}</div>`;
    openSuggestions();
  }
};

const scheduleSuggestionFetch = () => {
  const query = medicineInput.value.trim();
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    fetchSuggestions(query);
  }, 300);
};

const loadTrendingMedicines = async () => {
  try {
    const response = await fetch(`${API_BASE_URL}/trending`);
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || "Unable to load trending medicines.");
    }

    const items = Array.isArray(result.data) ? result.data : [];
    if (!items.length) {
      trendingList.innerHTML = '<span class="empty">No trending medicines available.</span>';
      return;
    }

    trendingList.innerHTML = items
      .map(
        (item) =>
          `<button type="button" class="trending-pill" data-name="${escapeHtml(item.name)}">${escapeHtml(
            item.name
          )}</button>`
      )
      .join("");
  } catch (error) {
    trendingList.innerHTML = '<span class="empty">Unable to load trending medicines.</span>';
  }
};

function clearMarkers() {
  markers.forEach((m) => m.setMap(null));
  markers.length = 0;
  if (activeInfoWindow) {
    activeInfoWindow.close();
    activeInfoWindow = null;
  }
}

function initMap(lat, lng) {
  if (typeof google === "undefined" || !google.maps) {
    return;
  }
  const el = document.getElementById("map");
  if (!el) return;
  map = new google.maps.Map(el, {
    center: { lat, lng },
    zoom: 14,
  });
}

function addMarker(result) {
  const store = result.store;
  if (
    !map ||
    !store ||
    !Number.isFinite(store.latitude) ||
    !Number.isFinite(store.longitude)
  ) {
    return;
  }
  const marker = new google.maps.Marker({
    position: { lat: store.latitude, lng: store.longitude },
    map,
    title: store.name || "Store",
  });
  const infoWindow = new google.maps.InfoWindow({
    content: `<div style="padding:4px 2px;line-height:1.4;"><strong>${escapeHtml(
      store.name || "Store"
    )}</strong><br/>Price: ${escapeHtml(String(result.price ?? "-"))}</div>`,
  });
  marker.addListener("click", () => {
    if (activeInfoWindow) {
      activeInfoWindow.close();
    }
    infoWindow.open(map, marker);
    activeInfoWindow = infoWindow;
  });
  markers.push(marker);
}

function updateMapAfterSearch(userLat, userLng, results) {
  if (typeof google === "undefined" || !google.maps) {
    return;
  }
  clearMarkers();
  initMap(userLat, userLng);

  const withCoords = results.filter(
    (r) =>
      r.store &&
      Number.isFinite(r.store.latitude) &&
      Number.isFinite(r.store.longitude)
  );
  withCoords.forEach((r) => addMarker(r));

  if (withCoords.length > 0 && map) {
    const bounds = new google.maps.LatLngBounds();
    bounds.extend({ lat: userLat, lng: userLng });
    withCoords.forEach((r) =>
      bounds.extend({ lat: r.store.latitude, lng: r.store.longitude })
    );
    map.fitBounds(bounds, 48);
    google.maps.event.addListenerOnce(map, "idle", () => {
      const z = map.getZoom();
      if (z > 16) {
        map.setZoom(16);
      }
    });
  }
}

const formatDistance = (distance) => {
  if (distance === null || distance === undefined || Number.isNaN(distance)) {
    return "N/A";
  }
  return `${distance.toFixed(2)} km`;
};

const getCurrentLocation = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error("Geolocation is not supported by this browser."));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
      },
      () => {
        reject(new Error("Unable to access your location."));
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });

const renderResults = (results) => {
  if (!results.length) {
    resultsBody.innerHTML = `
      <tr>
        <td colspan="5">
          <div class="empty-state">
            <strong>No results found.</strong><br />
            Try a different medicine name.
          </div>
        </td>
      </tr>
    `;
    return;
  }

  const rowsHtml = results
    .map(
      (item) => `
        <tr class="${item.bestOption ? "best-row" : ""}">
          <td>${item.name ?? "-"}</td>
          <td>${item.price ?? "-"}</td>
          <td>${formatDistance(item.distance)}</td>
          <td>${item.store?.name ?? "-"}</td>
          <td>${item.bestOption ? '<span class="best-pill">Best</span>' : "-"}</td>
        </tr>
      `
    )
    .join("");

  resultsBody.innerHTML = rowsHtml;
};

const searchMedicines = async () => {
  const name = medicineInput.value.trim();
  if (!name) {
    statusText.textContent = "Please enter a medicine name.";
    return;
  }

  closeSuggestions();
  searchButton.disabled = true;
  setLoading(true);
  statusText.textContent = "Getting your location...";

  try {
    const { lat, lng } = await getCurrentLocation();
    statusText.textContent = "Searching medicines...";

    const url = `${API_BASE_URL}/search?name=${encodeURIComponent(name)}&lat=${lat}&lng=${lng}`;
    const response = await fetch(url);
    if (!response.ok) {
      const errorResult = await response.json();
      throw new Error(errorResult.message || "Failed to fetch search results.");
    }

    const result = await response.json();
    const rows = Array.isArray(result.data) ? result.data : [];
    renderResults(rows);
    updateMapAfterSearch(lat, lng, rows);
    statusText.textContent = `Found ${rows.length} result(s).`;
    showToast(result.message || "Search completed.", "success");
  } catch (error) {
    statusText.textContent = error.message || "Something went wrong while searching.";
    showToast(statusText.textContent, "error");
    resultsBody.innerHTML = `
      <tr>
        <td colspan="5">
          <div class="empty-state">
            <strong>Unable to load results.</strong><br />
            Please check location permission and try again.
          </div>
        </td>
      </tr>
    `;
  } finally {
    searchButton.disabled = false;
    setLoading(false);
  }
};

searchButton.addEventListener("click", searchMedicines);
medicineInput.addEventListener("input", scheduleSuggestionFetch);
medicineInput.addEventListener("keydown", (event) => {
  if (
    suggestionsDropdown.style.display === "block" &&
    (event.key === "ArrowDown" || event.key === "ArrowUp")
  ) {
    event.preventDefault();
    if (!currentSuggestions.length) return;
    const direction = event.key === "ArrowDown" ? 1 : -1;
    activeSuggestionIndex =
      (activeSuggestionIndex + direction + currentSuggestions.length) %
      currentSuggestions.length;
    renderSuggestionItems(currentSuggestions, medicineInput.value.trim());
    return;
  }

  if (event.key === "Enter") {
    if (
      suggestionsDropdown.style.display === "block" &&
      activeSuggestionIndex >= 0 &&
      currentSuggestions[activeSuggestionIndex]
    ) {
      medicineInput.value = currentSuggestions[activeSuggestionIndex].name;
      closeSuggestions();
    }
    searchMedicines();
    return;
  }

  if (event.key === "Escape") {
    closeSuggestions();
  }
});

suggestionsDropdown.addEventListener("click", (event) => {
  const target = event.target.closest(".autocomplete-item");
  if (!target) return;
  const index = Number(target.getAttribute("data-index"));
  if (!Number.isFinite(index) || !currentSuggestions[index]) return;
  medicineInput.value = currentSuggestions[index].name;
  closeSuggestions();
  searchMedicines();
});

document.addEventListener("click", (event) => {
  if (
    !suggestionsDropdown.contains(event.target) &&
    event.target !== medicineInput
  ) {
    closeSuggestions();
  }
});

trendingList.addEventListener("click", (event) => {
  const pill = event.target.closest(".trending-pill");
  if (!pill) return;
  const name = pill.getAttribute("data-name");
  if (!name) return;
  medicineInput.value = name;
  searchMedicines();
});

loadTrendingMedicines();
