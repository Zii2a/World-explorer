
const API_URL = "https://countries.dev/countries?full=true";

const state = {
  countries: [],
  favorites: JSON.parse(localStorage.getItem("worldFavorites") || "[]"),
  chart: null
};

let worldMap = null;
let worldGeoLayer = null;
let worldMapLoading = false;
let worldMapLoaded = false;


const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => document.querySelectorAll(selector);

const formatNumber = (number) =>
  new Intl.NumberFormat("en-US").format(number || 0);

const formatCompact = (number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  }).format(number || 0);

const getCapital = (country) =>
  country.capital?.[0] || "No capital listed";

const getContinents = () =>
  [...new Set(state.countries.flatMap(c => c.continents || []))].sort();

const getCountry = (code) =>
  state.countries.find(c => c.cca3 === code);

function normalizeCountry(country) {
  const countryName =
    typeof country.name === "string"
      ? country.name
      : country.name?.common || "Unknown";

  const officialName =
    typeof country.name === "object"
      ? country.name?.official || country.name?.common
      : countryName;

  const currencies = Array.isArray(country.currencies)
    ? Object.fromEntries(
        country.currencies.map(currency => [
          currency.code,
          currency
        ])
      )
    : country.currencies || {};

  const languages = Array.isArray(country.languages)
    ? Object.fromEntries(
        country.languages.map((language, index) => [
          language.iso639_1 || `language-${index}`,
          language.name || language
        ])
      )
    : country.languages || {};

  return {
    ...country,
    name: {
      common: countryName,
      official: officialName
    },
    cca3: country.alpha3Code || country.cca3,
    capital: Array.isArray(country.capital)
      ? country.capital
      : country.capital
        ? [country.capital]
        : [],
    continents: country.continents || (
      country.region ? [country.region] : []
    ),
    flags: {
      ...country.flags,
      emoji: country.flag || country.flags?.emoji || "🌍"
    },
    currencies,
    languages
  };
}


function showLoading(show) {
  $("#loading").classList.toggle("hidden", !show);

  if (show) {
    $$(".view").forEach(view => view.classList.add("hidden"));
  } else {
    const activeView =
      $(".nav-link.active")?.dataset.view || "overview";

    $$(".view").forEach(view => {
      view.classList.toggle("hidden", view.id !== `${activeView}-view`);
    });
  }
}

function updateFavoriteCount() {
  $("#total-favorites").textContent = state.favorites.length;
}

function saveFavorites() {
  localStorage.setItem("worldFavorites", JSON.stringify(state.favorites));
  updateFavoriteCount();
}

function isFavorite(code) {
  return state.favorites.includes(code);
}

function toggleFavorite(code) {
  if (isFavorite(code)) {
    state.favorites = state.favorites.filter(item => item !== code);
  } else {
    state.favorites.push(code);
  }

  saveFavorites();
  renderCurrentView();
}


async function loadCountries() {
  showLoading(true);
  $("#error-message").classList.add("hidden");

  try {
    const response = await fetch(API_URL);

    if (!response.ok) {
      throw new Error(`Country data request failed: ${response.status}`);
    }

    const data = await response.json();

    if (!Array.isArray(data)) {
      throw new Error("Invalid country data format");
    }

    state.countries = data
      .map(normalizeCountry)
      .filter(country => country.name?.common && country.cca3)
      .sort((a, b) =>
        a.name.common.localeCompare(b.name.common)
      );

    if (!state.countries.length) {
      throw new Error("No countries were returned");
    }

    populateFilters();
    renderOverview();
    updateFavoriteCount();
    showLoading(false);

  } catch (error) {
    console.error("WORLD EXPLORER error:", error);
    showLoading(false);
    $("#error-message").classList.remove("hidden");
    $$(".view").forEach(view => view.classList.add("hidden"));
  }
}


// NAVIGATION

function navigate(viewName) {
  $$(".view").forEach(view => view.classList.add("hidden"));
  $(`#${viewName}-view`).classList.remove("hidden");

  $$(".nav-link").forEach(button => {
    button.classList.toggle(
      "active",
      button.dataset.view === viewName
    );
  });

  const titles = {
    overview: "Overview",
    explore: "Explore countries",
    compare: "Compare",
    favorites: "Favorites"
  };

  $("#page-title").textContent = titles[viewName] || "Overview";

  if (viewName === "explore") renderExplore();
  if (viewName === "favorites") renderFavorites();
  if (viewName === "compare") populateCompareSelects();
  if (viewName === "overview" && worldMap) {
  setTimeout(() => worldMap.invalidateSize(), 150);
}
}

$$(".nav-link").forEach(button => {
  button.addEventListener("click", () => navigate(button.dataset.view));
});

$$("[data-go]").forEach(button => {
  button.addEventListener("click", () => navigate(button.dataset.go));
});

// COUNTRY CARD

function createCountryCard(country) {
  const card = document.createElement("article");
  card.className = "country-card";

  const saved = isFavorite(country.cca3);

  card.innerHTML = `
    <div class="country-card-top">
      <span class="country-flag">${country.flags?.emoji || "🌍"}</span>
      <button class="favorite-button ${saved ? "saved" : ""}"
        aria-label="${saved ? "Remove from" : "Add to"} favorites">
        ${saved ? "♥" : "♡"}
      </button>
    </div>
    <h4>${escapeHTML(country.name.common)}</h4>
    <p class="country-region">${escapeHTML((country.continents || []).join(", ") || "Unknown region")}</p>
    <div class="country-meta">
      <span>Population</span>
      <span>${formatCompact(country.population)}</span>
    </div>
  `;

  card.addEventListener("click", () => openCountry(country.cca3));

  card.querySelector(".favorite-button").addEventListener("click", event => {
    event.stopPropagation();
    toggleFavorite(country.cca3);
  });

  return card;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[character]);
}

// OVERVIEW

function renderOverview() {
  const countries = state.countries;

  const continents = getContinents();
  const population = countries.reduce(
    (sum, country) => sum + (country.population || 0), 0
  );

  $("#total-countries").textContent = countries.length;
  $("#total-continents").textContent = continents.length;
  $("#total-population").textContent = formatCompact(population);

  updateFavoriteCount();
  renderChart();
initWorldMap();

  const featured = [...countries]
    .filter(country => country.flags?.emoji)
    .sort((a, b) => (b.population || 0) - (a.population || 0))
    .slice(0, 6);

  $("#featured-countries").replaceChildren(
    ...featured.map(createCountryCard)
  );

  showSpotlight();
}

function renderChart() {
  const counts = {};

  state.countries.forEach(country => {
    const continent = country.continents?.[0] || "Other";
    counts[continent] = (counts[continent] || 0) + 1;
  });

  const labels = Object.keys(counts).sort();
  const values = labels.map(label => counts[label]);

  const chartColors = [
    "#B9A9DF",
    "#A8C9B1",
    "#E5B9BA",
    "#A9C9E2",
    "#E5D19E",
    "#C9C4BC"
  ];

  if (state.chart) state.chart.destroy();

  state.chart = new Chart($("#continent-chart"), {
    type: "doughnut",
    data: {
      labels,
      datasets: [{
        data: values,
        backgroundColor: chartColors,
        borderWidth: 3,
        borderColor: "#FFFFFF",
        hoverOffset: 5
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "68%",
      plugins: {
        legend: { display: false }
      }
    }
  });

  $("#continent-legend").replaceChildren(
    ...labels.map((label, index) => {
      const item = document.createElement("span");
      item.className = "legend-item";
      item.innerHTML = `
        <i class="legend-dot" style="background:${chartColors[index % chartColors.length]}"></i>
        ${escapeHTML(label)} (${counts[label]})
      `;
      return item;
    })
  );
}

// INTERACTIVE WORLD MAP

const GEOJSON_URL =
  "https://raw.githubusercontent.com/datasets/geo-countries/main/data/countries.geojson";

const continentColors = {
  Africa: "#D5E8DC",
  Asia: "#DCD6F7",
  Europe: "#F3D8D8",
  "North America": "#CFE1F2",
  "South America": "#E8DDBF",
  Oceania: "#E9D7C8",
  Antarctica: "#D9E3E8"
};

function getMapCountry(feature) {
  const code =
    feature.properties?.["ISO3166-1-Alpha-3"];

  return state.countries.find(country => country.cca3 === code);
}

function getMapStyle(feature) {
  const country = getMapCountry(feature);

  const continent =
    country?.continents?.[0] || "Other";

  return {
    color: "#FFFFFF",
    weight: 1,
    opacity: 1,
    fillColor: continentColors[continent] || "#D9D5CE",
    fillOpacity: 0.88,
    className: "country-shape"
  };
}

function initWorldMap() {
  if (worldMapLoaded || worldMapLoading) {
    if (worldMap) {
      setTimeout(() => worldMap.invalidateSize(), 100);
    }
    return;
  }

  if (!window.L) {
    $("#map-status").textContent =
      "Map library could not be loaded.";
    return;
  }

  worldMapLoading = true;

  worldMap = L.map("world-map", {
    center: [20, 0],
    zoom: 2,
    minZoom: 2,
    maxZoom: 7,
    worldCopyJump: true,
    scrollWheelZoom: false
  });

  L.tileLayer(
    "https://{s}.basemaps.cartocdn.com/light_nolabels/{z}/{x}/{y}{r}.png",
    {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 19
    }
  ).addTo(worldMap);

  fetch(GEOJSON_URL)
    .then(response => {
      if (!response.ok) {
        throw new Error("Could not load country boundaries");
      }
      return response.json();
    })
    .then(geoData => {
      worldGeoLayer = L.geoJSON(geoData, {
        style: getMapStyle,

        onEachFeature: (feature, layer) => {
          const country = getMapCountry(feature);

          if (!country) return;

          layer.bindTooltip(
            `${country.flags?.emoji || ""} ${country.name.common}`,
            {
              sticky: true,
              className: "country-tooltip"
            }
          );

          layer.on({
            mouseover: event => {
              event.target.setStyle({
                weight: 2,
                color: "#8171B5",
                fillOpacity: 1
              });

              event.target.bringToFront();
            },

            mouseout: event => {
              worldGeoLayer.resetStyle(event.target);
            },

            click: () => {
              openCountry(country.cca3);
            }
          });
        }
      }).addTo(worldMap);

      worldMapLoaded = true;
      worldMapLoading = false;

      $("#map-status").textContent =
        `${worldGeoLayer.getLayers().length} geographic areas mapped`;

      setTimeout(() => worldMap.invalidateSize(), 150);
    })
    .catch(error => {
      console.error("World map error:", error);

      worldMapLoading = false;

      $("#map-status").textContent =
        "Unable to load the map. Please refresh and try again.";
    });
}

$("#world-map-reset").addEventListener("click", () => {
  if (!worldMap) return;

  worldMap.setView([20, 0], 2);
});


function showSpotlight() {
  if (!state.countries.length) return;

  const country =
    state.countries[Math.floor(Math.random() * state.countries.length)];

  $("#spotlight-content").innerHTML = `
    <div class="spotlight-flag">${country.flags?.emoji || "🌍"}</div>
    <h4>${escapeHTML(country.name.common)}</h4>
    <p>${escapeHTML(getCapital(country))} · ${escapeHTML(country.region || "Unknown region")}</p>
    <p>Population: ${formatNumber(country.population)}</p>
  `;

  $("#spotlight-content").onclick = () => openCountry(country.cca3);
  $("#spotlight-content").style.cursor = "pointer";
}

$("#random-country").addEventListener("click", showSpotlight);

// EXPLORE

function populateFilters() {
  const regionSelect = $("#region-filter");
  const continents = getContinents();

  regionSelect.innerHTML = `
    <option value="all">All continents</option>
    ${continents.map(continent =>
      `<option value="${escapeHTML(continent)}">${escapeHTML(continent)}</option>`
    ).join("")}
  `;
}

function renderExplore() {
  const query = $("#search-input").value.trim().toLowerCase();
  const region = $("#region-filter").value;
  const sort = $("#sort-filter").value;

  let filtered = state.countries.filter(country => {
    const searchable = [
      country.name.common,
      country.name.official,
      ...(country.capital || []),
      country.cca3
    ].join(" ").toLowerCase();

    const matchesSearch = searchable.includes(query);
    const matchesRegion =
      region === "all" || country.continents?.includes(region);

    return matchesSearch && matchesRegion;
  });

  if (sort === "name") {
    filtered.sort((a, b) =>
      a.name.common.localeCompare(b.name.common)
    );
  } else if (sort === "population") {
    filtered.sort((a, b) =>
      (b.population || 0) - (a.population || 0)
    );
  } else if (sort === "area") {
    filtered.sort((a, b) => (b.area || 0) - (a.area || 0));
  }

  $("#results-count").textContent =
    `${filtered.length} countries found`;

  $("#countries-grid").replaceChildren(
    ...filtered.map(createCountryCard)
  );
}

$("#search-input").addEventListener("input", renderExplore);
$("#region-filter").addEventListener("change", renderExplore);
$("#sort-filter").addEventListener("change", renderExplore);

// COUNTRY DETAILS

function openCountry(code) {
  const country = getCountry(code);
  if (!country) return;

  const languages = Object.values(country.languages || {}).join(", ") || "Not listed";
  const currencies = Object.values(country.currencies || {})
    .map(currency => `${currency.name} (${currency.symbol || ""})`)
    .join(", ") || "Not listed";

  const details = [
    ["CAPITAL", getCapital(country)],
    ["CONTINENT", (country.continents || []).join(", ") || "Not listed"],
    ["SUBREGION", country.subregion || "Not listed"],
    ["POPULATION", formatNumber(country.population)],
    ["AREA", country.area ? `${formatNumber(country.area)} km²` : "Not listed"],
    ["LANGUAGES", languages],
    ["CURRENCIES", currencies],
    ["TIME ZONES", (country.timezones || []).join(", ") || "Not listed"]
  ];

  $("#modal-content").innerHTML = `
    <div class="modal-flag">${country.flags?.emoji || "🌍"}</div>
    <p class="eyebrow">${escapeHTML(country.cca3)} · COUNTRY PROFILE</p>
    <h2 id="modal-name">${escapeHTML(country.name.common)}</h2>
    <p class="modal-subtitle">${escapeHTML(country.name.official || "")}</p>

    <div class="detail-grid">
      ${details.map(([label, value]) => `
        <div class="detail-item">
          <span>${escapeHTML(label)}</span>
          <strong>${escapeHTML(value)}</strong>
        </div>
      `).join("")}
    </div>

    <a class="modal-map" href="${country.maps?.googleMaps || "#"}"
       target="_blank" rel="noopener noreferrer">
       Explore on Google Maps ↗
    </a>
  `;

  $("#country-modal").classList.remove("hidden");
}

function closeModal() {
  $("#country-modal").classList.add("hidden");
}

$("#modal-close").addEventListener("click", closeModal);
$("#modal-backdrop").addEventListener("click", closeModal);

document.addEventListener("keydown", event => {
  if (event.key === "Escape") closeModal();

  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
    event.preventDefault();
    navigate("explore");
    $("#search-input").focus();
  }
});

// FAVORITES

function renderFavorites() {
  const favorites = state.favorites
    .map(getCountry)
    .filter(Boolean);

  if (!favorites.length) {
    $("#favorites-grid").innerHTML = `
      <p class="empty-state">
        No saved countries yet. Explore the atlas and save your discoveries.
      </p>
    `;
    return;
  }

  $("#favorites-grid").replaceChildren(
    ...favorites.map(createCountryCard)
  );
}

// COMPARISON

function populateCompareSelects() {
  const options = state.countries.map(country =>
    `<option value="${country.cca3}">${escapeHTML(country.name.common)}</option>`
  ).join("");

  ["#compare-one", "#compare-two"].forEach(selector => {
    const select = $(selector);
    const currentValue = select.value;
    select.innerHTML = `<option value="">Choose a country</option>${options}`;
    select.value = currentValue;
  });
}

function renderComparison() {
  const first = getCountry($("#compare-one").value);
  const second = getCountry($("#compare-two").value);
  const results = $("#compare-results");

  if (!first || !second) {
    results.innerHTML = `
      <p class="empty-state">Select two countries to start comparing.</p>
    `;
    return;
  }

  if (first.cca3 === second.cca3) {
    results.innerHTML = `
      <p class="empty-state">Choose two different countries to compare.</p>
    `;
    return;
  }

  const rows = [
    ["COUNTRY", first.name.common, second.name.common],
    ["CAPITAL", getCapital(first), getCapital(second)],
    ["CONTINENT", first.continents?.join(", ") || "—", second.continents?.join(", ") || "—"],
    ["POPULATION", formatNumber(first.population), formatNumber(second.population)],
    ["AREA (KM²)", formatNumber(first.area), formatNumber(second.area)],
    ["SUBREGION", first.subregion || "—", second.subregion || "—"],
    ["LANGUAGES", Object.values(first.languages || {}).join(", ") || "—", Object.values(second.languages || {}).join(", ") || "—"],
    ["CURRENCIES", Object.values(first.currencies || {}).map(c => c.name).join(", ") || "—", Object.values(second.currencies || {}).map(c => c.name).join(", ") || "—"]
  ];

  results.innerHTML = rows.map(([label, a, b]) => `
    <div class="compare-row">
      <span>${escapeHTML(a)}</span>
      <span>${escapeHTML(label)}</span>
      <span>${escapeHTML(b)}</span>
    </div>
  `).join("");
}

$("#compare-one").addEventListener("change", renderComparison);
$("#compare-two").addEventListener("change", renderComparison);

// CURRENT VIEW REFRESH

function renderCurrentView() {
  const active = $(".nav-link.active")?.dataset.view || "overview";

  if (active === "overview") renderOverview();
  if (active === "explore") renderExplore();
  if (active === "favorites") renderFavorites();
  if (active === "compare") renderComparison();
}

// DATE AND INITIALIZATION

$("#today-date").textContent = new Intl.DateTimeFormat("en", {
  day: "2-digit",
  month: "short",
  year: "numeric"
}).format(new Date());

$("#retry-button").addEventListener("click", loadCountries);

loadCountries();
