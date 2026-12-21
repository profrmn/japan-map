import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import './style.css';

const BASE = import.meta.env.BASE_URL;
const PHOTO = (id) => `${BASE}photos/${id}.jpg`;
const SHOPS_URL = `${BASE}shops.json`;

const PIN_COLORS = {
  yui: '#dc2626',
  jiro: '#2563eb',
  fiveam: '#0d9488',
  both: '#7c3aed',
  saved_ramen: '#ea580c',
  cafe: '#d97706',
  curry: '#b45309',
  eats: '#059669',
  shopping: '#db2777',
};

const PIN_LABELS = {
  yui: 'Yui',
  jiro: 'Jiro',
  fiveam: '5AM',
  both: 'Multi',
  saved_ramen: 'Saved',
  curry: 'Curry',
  cafe: 'Cafe',
  eats: 'Eats',
  shopping: 'Shop',
};

const RAMEN_STYLES = [
  'Shoyu',
  'Shio',
  'Miso',
  'Tonkotsu',
  'Tsukemen',
  'Iekei',
  'Jiro / Jiro-kei',
  'Niboshi',
  'Tori Paitan',
  'Aburasoba / Mazesoba',
  'Tantanmen / Spice',
  'Stamina / Other',
];

const CATEGORIES = ['All', 'Ramen', 'Curry', 'Cafes', 'Eats & Izakaya', 'Shopping'];

const SOURCES = [
  'All',
  '@yui_ramen_account',
  '@5amramen',
  'Saved & DMs (@prof.rmn)',
  'Multi-source',
];

const REGIONS = [
  { id: 'all', label: 'All Japan' },
  { id: 'kanto', label: 'Tokyo / Kanto' },
  { id: 'kyoto', label: 'Kyoto' },
  { id: 'kyushu', label: 'Kyushu' },
];

const state = {
  shops: [],
  filtered: [],
  view: 'map',
  category: 'All',
  styles: new Set(),
  source: 'All',
  region: 'all',
  pref: 'All',
  query: '',
  selectedId: null,
  map: null,
  markers: new Map(),
  markerLayer: null,
  userMarker: null,
};

const els = {
  categoryTabs: document.getElementById('category-tabs'),
  categoryTabsDesktop: document.getElementById('category-tabs-desktop'),
  search: document.getElementById('search'),
  searchDesktop: document.getElementById('search-desktop'),
  filtersBtn: document.getElementById('filters-btn'),
  filtersBtnDesktop: document.getElementById('filters-btn-desktop'),
  filterDot: document.getElementById('filter-dot'),
  filterDotDesktop: document.getElementById('filter-dot-desktop'),
  filterSheet: document.getElementById('filter-sheet'),
  filterBody: document.getElementById('filter-body'),
  sheetBackdrop: document.getElementById('sheet-backdrop'),
  resetFilters: document.getElementById('reset-filters'),
  mapView: document.getElementById('map-view'),
  listView: document.getElementById('list-view'),
  mapPopup: document.getElementById('map-popup'),
  listMobile: document.getElementById('list-panel-mobile'),
  listDesktop: document.getElementById('list-panel-desktop'),
  detailDesktop: document.getElementById('detail-panel-desktop'),
  countMobile: document.getElementById('result-count-mobile'),
  countDesktop: document.getElementById('result-count-desktop'),
  legend: document.getElementById('legend'),
  locateBtn: document.getElementById('locate-btn'),
  lightbox: document.getElementById('lightbox'),
  lightboxImg: document.getElementById('lightbox-img'),
  lightboxClose: document.getElementById('lightbox-close'),
};

function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function dishNotes(shop) {
  return [shop.dish, shop.dish5, shop.dishSaved].filter(Boolean).join(' · ');
}

function igLinks(shop) {
  const urls = new Set();
  for (const group of [shop.yuiPosts, shop.faPosts, shop.savedPosts]) {
    for (const post of group || []) {
      if (post?.url) urls.add(post.url);
    }
  }
  return [...urls];
}

function mapsUrl(shop) {
  return `https://www.google.com/maps/dir/?api=1&destination=${shop.lat},${shop.lng}`;
}

function hasActiveFilters() {
  return (
    state.styles.size > 0 ||
    state.source !== 'All' ||
    state.region !== 'all' ||
    state.pref !== 'All' ||
    state.query.trim() !== ''
  );
}

function matchesFilters(shop) {
  if (state.category !== 'All' && shop.category !== state.category) return false;

  if (state.styles.size > 0) {
    if (!shop.styles?.some((s) => state.styles.has(s))) return false;
  }

  if (state.source === 'Multi-source') {
    if ((shop.sources?.length || 0) < 2) return false;
  } else if (state.source !== 'All') {
    if (!shop.sources?.includes(state.source)) return false;
  }

  if (state.region === 'kanto' && !shop.kanto) return false;
  if (state.region === 'kyoto' && !shop.kyoto) return false;
  if (state.region === 'kyushu' && !shop.kyushu) return false;

  if (state.pref !== 'All' && shop.pref !== state.pref) return false;

  const q = state.query.trim().toLowerCase();
  if (q) {
    const hay = [
      shop.ja,
      shop.en,
      shop.area,
      shop.station,
      shop.address,
      shop.note,
      dishNotes(shop),
      shop.category,
      ...(shop.styles || []),
      ...(shop.sources || []),
      shop.pref,
    ]
      .join(' ')
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }

  return true;
}

function applyFilters({ fit = false, keepSelection = true } = {}) {
  state.filtered = state.shops.filter(matchesFilters);

  if (!keepSelection || !state.filtered.some((s) => s.id === state.selectedId)) {
    state.selectedId = null;
    closeMapPopup();
    hideDesktopDetail();
  }

  renderCategories();
  renderList();
  updateMarkers(fit);
  updateFilterDots();
  updateCounts();
}

function updateCounts() {
  const text = `${state.filtered.length} place${state.filtered.length === 1 ? '' : 's'}`;
  els.countMobile.textContent = text;
  els.countDesktop.textContent = text;
}

function updateFilterDots() {
  const on = hasActiveFilters();
  els.filterDot.hidden = !on;
  els.filterDotDesktop.hidden = !on;
}

function categoryCounts() {
  const withFiltersExceptCategory = (shop) => {
    const cat = state.category;
    state.category = 'All';
    const ok = matchesFilters(shop);
    state.category = cat;
    return ok;
  };

  const pool = state.shops.filter(withFiltersExceptCategory);
  return {
    All: pool.length,
    ...Object.fromEntries(
      CATEGORIES.filter((c) => c !== 'All').map((c) => [c, pool.filter((s) => s.category === c).length])
    ),
  };
}

function renderCategories() {
  const counts = categoryCounts();
  const html = CATEGORIES.map(
    (cat) => `
    <button type="button" class="pill ${state.category === cat ? 'is-active' : ''}" data-category="${escapeHtml(cat)}">
      ${escapeHtml(cat)}<span class="count">${counts[cat]}</span>
    </button>`
  ).join('');
  els.categoryTabs.innerHTML = html;
  els.categoryTabsDesktop.innerHTML = html;
}

function renderLegend() {
  els.legend.innerHTML = Object.entries(PIN_LABELS)
    .map(
      ([key, label]) => `
      <span class="legend-item">
        <span class="legend-dot" style="background:${PIN_COLORS[key]}"></span>${label}
      </span>`
    )
    .join('');
}

function renderFilterBody() {
  const prefs = ['All', ...[...new Set(state.shops.map((s) => s.pref))].sort()];
  const showStyles = state.category === 'All' || state.category === 'Ramen';

  els.filterBody.innerHTML = `
    <section class="filter-section">
      <h3>Region</h3>
      <div class="chip-row" id="region-chips">
        ${REGIONS.map(
          (r) => `
          <button type="button" class="chip ${state.region === r.id ? 'is-active' : ''}" data-region="${r.id}">
            ${escapeHtml(r.label)}
          </button>`
        ).join('')}
      </div>
    </section>

    <section class="filter-section">
      <h3>Source</h3>
      <div class="chip-row" id="source-chips">
        ${SOURCES.map(
          (s) => `
          <button type="button" class="chip ${state.source === s ? 'is-active' : ''}" data-source="${escapeHtml(s)}">
            ${escapeHtml(s)}
          </button>`
        ).join('')}
      </div>
    </section>

    <section class="filter-section" id="style-section" ${showStyles ? '' : 'hidden'}>
      <h3>Ramen styles</h3>
      <div class="chip-row" id="style-chips">
        ${RAMEN_STYLES.map(
          (s) => `
          <button type="button" class="chip ${state.styles.has(s) ? 'is-active' : ''}" data-style="${escapeHtml(s)}">
            ${escapeHtml(s)}
          </button>`
        ).join('')}
      </div>
    </section>

    <section class="filter-section">
      <h3>Prefecture</h3>
      <select class="pref-select" id="pref-select">
        ${prefs
          .map(
            (p) =>
              `<option value="${escapeHtml(p)}" ${state.pref === p ? 'selected' : ''}>${escapeHtml(p)}</option>`
          )
          .join('')}
      </select>
    </section>
  `;
}

function openFilters() {
  renderFilterBody();
  els.filterSheet.hidden = false;
  els.filterSheet.setAttribute('aria-hidden', 'false');
  els.sheetBackdrop.hidden = false;
  els.filtersBtn.setAttribute('aria-expanded', 'true');
  els.filtersBtnDesktop.setAttribute('aria-expanded', 'true');
}

function closeFilters() {
  els.filterSheet.hidden = true;
  els.filterSheet.setAttribute('aria-hidden', 'true');
  els.sheetBackdrop.hidden = true;
  els.filtersBtn.setAttribute('aria-expanded', 'false');
  els.filtersBtnDesktop.setAttribute('aria-expanded', 'false');
}

function resetFilters() {
  state.styles.clear();
  state.source = 'All';
  state.region = 'all';
  state.pref = 'All';
  state.query = '';
  els.search.value = '';
  els.searchDesktop.value = '';
  renderFilterBody();
  applyFilters({ fit: true });
}

function setView(view) {
  state.view = view;
  document.querySelectorAll('.view-btn').forEach((btn) => {
    const on = btn.dataset.view === view;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });

  if (view === 'map') {
    els.mapView.classList.add('is-active');
    els.listView.hidden = true;
    requestAnimationFrame(() => {
      state.map?.invalidateSize();
    });
  } else {
    els.mapView.classList.remove('is-active');
    els.listView.hidden = false;
    closeMapPopup();
  }
}

function spotCardHtml(shop, selected) {
  const caveat = shop.caveat
    ? `<span class="tag caveat">Check before visiting</span>`
    : '';
  return `
    <button type="button" class="spot-card ${selected ? 'is-selected' : ''}" data-id="${escapeHtml(shop.id)}">
      <div class="spot-card-photo">
        <img src="${PHOTO(shop.id)}" alt="${escapeHtml(shop.photo?.alt || shop.en)}" loading="lazy" decoding="async" />
      </div>
      <div class="spot-card-body">
        <h3>${escapeHtml(shop.ja)}</h3>
        <div class="en">${escapeHtml(shop.en)}</div>
        <div class="tag-row">
          <span class="tag">${escapeHtml(shop.category)}</span>
          ${(shop.styles || []).slice(0, 2).map((s) => `<span class="tag">${escapeHtml(s)}</span>`).join('')}
          ${caveat}
        </div>
        <div class="loc">${escapeHtml(shop.area)} · ${escapeHtml(shop.pref)}</div>
      </div>
    </button>
  `;
}

function renderList() {
  const selected = state.selectedId;
  if (!state.filtered.length) {
    const empty = `<div class="empty-state">No places match these filters.</div>`;
    els.listMobile.innerHTML = empty;
    els.listDesktop.innerHTML = empty;
    return;
  }

  const html = `<div class="spot-list">${state.filtered
    .map((s) => spotCardHtml(s, s.id === selected))
    .join('')}</div>`;
  els.listMobile.innerHTML = html;
  els.listDesktop.innerHTML = html;
}

function detailHtml(shop) {
  const notes = dishNotes(shop);
  const igs = igLinks(shop);
  const caveat = shop.caveat
    ? `<span class="tag caveat">Check before visiting</span>`
    : '';

  return `
    <div class="detail-inner">
      <button type="button" class="detail-hero" data-lightbox="${PHOTO(shop.id)}" data-alt="${escapeHtml(shop.photo?.alt || shop.en)}">
        <img src="${PHOTO(shop.id)}" alt="${escapeHtml(shop.photo?.alt || shop.en)}" />
      </button>
      <div class="detail-content">
        <h2>${escapeHtml(shop.ja)}</h2>
        <p class="en">${escapeHtml(shop.en)}</p>
        <div class="tag-row">
          <span class="tag">${escapeHtml(shop.category)}</span>
          ${(shop.styles || []).map((s) => `<span class="tag">${escapeHtml(s)}</span>`).join('')}
          ${(shop.sources || []).map((s) => `<span class="tag source">${escapeHtml(s)}</span>`).join('')}
          ${caveat}
        </div>
        ${
          shop.caveat
            ? `<div class="detail-block"><h4>Status</h4><p>${escapeHtml(shop.caveat)}</p></div>`
            : ''
        }
        <div class="detail-block"><h4>Station</h4><p>${escapeHtml(shop.station)}</p></div>
        <div class="detail-block"><h4>Area</h4><p>${escapeHtml(shop.area)} · ${escapeHtml(shop.pref)}</p></div>
        <div class="detail-block"><h4>Address</h4><p>${escapeHtml(shop.address)}</p></div>
        ${notes ? `<div class="detail-block"><h4>Dish notes</h4><p>${escapeHtml(notes)}</p></div>` : ''}
        ${shop.note ? `<div class="detail-block"><h4>Notes</h4><p>${escapeHtml(shop.note)}</p></div>` : ''}
        ${
          shop.photo?.credit
            ? `<div class="detail-block"><h4>Photo</h4><p>${escapeHtml(shop.photo.credit)}</p></div>`
            : ''
        }
      </div>
      <div class="detail-actions">
        <a class="primary-btn" href="${mapsUrl(shop)}" target="_blank" rel="noopener noreferrer">Google Maps</a>
        ${
          shop.tabelog
            ? `<a class="ghost-btn" href="${escapeHtml(shop.tabelog)}" target="_blank" rel="noopener noreferrer">Tabelog</a>`
            : ''
        }
        ${igs
          .slice(0, 2)
          .map(
            (url, i) =>
              `<a class="ghost-btn" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Instagram${igs.length > 1 ? ` ${i + 1}` : ''}</a>`
          )
          .join('')}
        ${
          shop.website
            ? `<a class="ghost-btn" href="${escapeHtml(shop.website)}" target="_blank" rel="noopener noreferrer">Website</a>`
            : ''
        }
        <button type="button" class="ghost-btn" id="detail-close">Close</button>
      </div>
    </div>
  `;
}

function popupHtml(shop) {
  const notes = dishNotes(shop);
  const igs = igLinks(shop);
  const caveat = shop.caveat
    ? `<span class="tag caveat">Check before visiting</span>`
    : '';

  return `
    <article class="popup-card">
      <button type="button" class="popup-photo" data-lightbox="${PHOTO(shop.id)}" data-alt="${escapeHtml(shop.photo?.alt || shop.en)}">
        <img src="${PHOTO(shop.id)}" alt="${escapeHtml(shop.photo?.alt || shop.en)}" />
      </button>
      <div class="popup-body">
        <h3 class="popup-title-ja">${escapeHtml(shop.ja)}</h3>
        <p class="popup-title-en">${escapeHtml(shop.en)}</p>
        <div class="tag-row">
          <span class="tag">${escapeHtml(shop.category)}</span>
          ${(shop.styles || []).slice(0, 2).map((s) => `<span class="tag">${escapeHtml(s)}</span>`).join('')}
          ${(shop.sources || []).slice(0, 1).map((s) => `<span class="tag source">${escapeHtml(s)}</span>`).join('')}
          ${caveat}
        </div>
        <p class="popup-meta"><strong>Station</strong> ${escapeHtml(shop.station)}</p>
        <p class="popup-meta"><strong>Area</strong> ${escapeHtml(shop.area)}</p>
        <p class="popup-meta"><strong>Address</strong> ${escapeHtml(shop.address)}</p>
        ${notes ? `<p class="popup-meta"><strong>Dish</strong> ${escapeHtml(notes)}</p>` : ''}
      </div>
      <div class="popup-actions">
        <a class="primary-btn" href="${mapsUrl(shop)}" target="_blank" rel="noopener noreferrer">Google Maps</a>
        ${
          shop.tabelog
            ? `<a class="ghost-btn" href="${escapeHtml(shop.tabelog)}" target="_blank" rel="noopener noreferrer">Tabelog</a>`
            : ''
        }
        ${
          igs[0]
            ? `<a class="ghost-btn" href="${escapeHtml(igs[0])}" target="_blank" rel="noopener noreferrer">Instagram</a>`
            : ''
        }
        ${
          shop.website
            ? `<a class="ghost-btn" href="${escapeHtml(shop.website)}" target="_blank" rel="noopener noreferrer">Web</a>`
            : ''
        }
        <button type="button" class="ghost-btn" data-close-popup>Close</button>
      </div>
    </article>
  `;
}

function showDesktopDetail(shop) {
  els.detailDesktop.hidden = false;
  els.detailDesktop.innerHTML = detailHtml(shop);
}

function hideDesktopDetail() {
  els.detailDesktop.hidden = true;
  els.detailDesktop.innerHTML = '';
}

function openMapPopup(shop) {
  els.mapPopup.hidden = false;
  els.mapPopup.innerHTML = popupHtml(shop);
  els.mapView.classList.add('has-popup');
}

function closeMapPopup() {
  els.mapPopup.hidden = true;
  els.mapPopup.innerHTML = '';
  els.mapView.classList.remove('has-popup');
  highlightMarker(null);
}

function selectShop(id, { fromMap = false, pan = true } = {}) {
  const shop = state.shops.find((s) => s.id === id);
  if (!shop) return;

  state.selectedId = id;
  renderList();
  highlightMarker(id);

  if (window.matchMedia('(min-width: 768px)').matches) {
    showDesktopDetail(shop);
    if (pan && state.map) {
      state.map.panTo([shop.lat, shop.lng], { animate: true });
    }
  } else {
    openMapPopup(shop);
    if (!fromMap && state.view !== 'map') setView('map');
    if (pan && state.map) {
      state.map.panTo([shop.lat, shop.lng], { animate: true });
    }
  }
}

function pinIcon(pin, active = false) {
  const color = PIN_COLORS[pin] || '#444';
  return L.divIcon({
    className: '',
    html: `<div class="pin-marker ${active ? 'is-active' : ''}" style="background:${color}"></div>`,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

function highlightMarker(id) {
  for (const [mid, marker] of state.markers) {
    const shop = state.shops.find((s) => s.id === mid);
    if (!shop) continue;
    marker.setIcon(pinIcon(shop.pin, mid === id));
    if (mid === id) marker.setZIndexOffset(1000);
    else marker.setZIndexOffset(0);
  }
}

function updateMarkers(fit = false) {
  if (!state.markerLayer) return;
  state.markerLayer.clearLayers();
  state.markers.clear();

  const bounds = [];
  for (const shop of state.filtered) {
    const marker = L.marker([shop.lat, shop.lng], {
      icon: pinIcon(shop.pin, shop.id === state.selectedId),
      title: shop.en,
      keyboard: true,
    });
    marker.on('click', () => selectShop(shop.id, { fromMap: true, pan: false }));
    marker.addTo(state.markerLayer);
    state.markers.set(shop.id, marker);
    bounds.push([shop.lat, shop.lng]);
  }

  if (fit && bounds.length && state.map) {
    state.map.fitBounds(bounds, { padding: [40, 40], maxZoom: 13 });
  }
}

function initMap() {
  const map = L.map('map', {
    zoomControl: false,
    attributionControl: true,
  }).setView([35.68, 139.76], 11);

  L.control.zoom({ position: 'bottomright' }).addTo(map);

  // `{s}` is replaced by each subdomain entry, so hosts become mt0.google.com … mt3.google.com
  const google = L.tileLayer('https://{s}.google.com/vt/lyrs=m&hl=en&x={x}&y={y}&z={z}', {
    subdomains: ['mt0', 'mt1', 'mt2', 'mt3'],
    maxZoom: 20,
    attribution: '&copy; Google',
  });

  const esri = L.tileLayer(
    'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    {
      maxZoom: 19,
      attribution: 'Tiles &copy; Esri',
    }
  );

  const osm = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '&copy; OpenStreetMap',
  });

  google.addTo(map);

  L.control
    .layers(
      {
        'Google Street': google,
        'Esri Street': esri,
        OpenStreetMap: osm,
      },
      null,
      { position: 'topright', collapsed: true }
    )
    .addTo(map);

  state.markerLayer = L.layerGroup().addTo(map);
  state.map = map;

  map.on('click', () => {
    if (!window.matchMedia('(min-width: 768px)').matches) {
      closeMapPopup();
      state.selectedId = null;
      renderList();
    }
  });
}

function openLightbox(src, alt) {
  els.lightboxImg.src = src;
  els.lightboxImg.alt = alt || '';
  els.lightbox.hidden = false;
}

function closeLightbox() {
  els.lightbox.hidden = true;
  els.lightboxImg.removeAttribute('src');
}

function locateMe() {
  if (!navigator.geolocation) {
    alert('Geolocation is not available on this device.');
    return;
  }
  els.locateBtn.disabled = true;
  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude } = pos.coords;
      state.map.setView([latitude, longitude], 14, { animate: true });
      if (state.userMarker) state.map.removeLayer(state.userMarker);
      state.userMarker = L.circleMarker([latitude, longitude], {
        radius: 8,
        color: '#fff',
        weight: 2,
        fillColor: '#2563eb',
        fillOpacity: 1,
      }).addTo(state.map);
      els.locateBtn.disabled = false;
    },
    () => {
      alert('Could not get your location. Check permissions and try again.');
      els.locateBtn.disabled = false;
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

function wireEvents() {
  document.querySelectorAll('.view-btn').forEach((btn) => {
    btn.addEventListener('click', () => setView(btn.dataset.view));
  });

  const onSearch = (value) => {
    state.query = value;
    els.search.value = value;
    els.searchDesktop.value = value;
    applyFilters();
  };

  els.search.addEventListener('input', (e) => onSearch(e.target.value));
  els.searchDesktop.addEventListener('input', (e) => onSearch(e.target.value));

  els.filtersBtn.addEventListener('click', openFilters);
  els.filtersBtnDesktop.addEventListener('click', openFilters);
  els.sheetBackdrop.addEventListener('click', closeFilters);
  els.resetFilters.addEventListener('click', resetFilters);

  const onCategoryClick = (e) => {
    const btn = e.target.closest('[data-category]');
    if (!btn) return;
    state.category = btn.dataset.category;
    if (state.category !== 'All' && state.category !== 'Ramen') {
      state.styles.clear();
    }
    applyFilters();
    if (!els.filterSheet.hidden) renderFilterBody();
  };
  els.categoryTabs.addEventListener('click', onCategoryClick);
  els.categoryTabsDesktop.addEventListener('click', onCategoryClick);

  els.filterBody.addEventListener('click', (e) => {
    const region = e.target.closest('[data-region]');
    if (region) {
      state.region = region.dataset.region;
      renderFilterBody();
      applyFilters({ fit: true });
      return;
    }
    const source = e.target.closest('[data-source]');
    if (source) {
      state.source = source.dataset.source;
      renderFilterBody();
      applyFilters();
      return;
    }
    const style = e.target.closest('[data-style]');
    if (style) {
      const val = style.dataset.style;
      if (state.styles.has(val)) state.styles.delete(val);
      else state.styles.add(val);
      renderFilterBody();
      applyFilters();
    }
  });

  els.filterBody.addEventListener('change', (e) => {
    if (e.target.id === 'pref-select') {
      state.pref = e.target.value;
      applyFilters({ fit: true });
    }
  });

  const onListClick = (e) => {
    const card = e.target.closest('[data-id]');
    if (!card) return;
    selectShop(card.dataset.id);
  };
  els.listMobile.addEventListener('click', onListClick);
  els.listDesktop.addEventListener('click', onListClick);

  els.mapPopup.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-popup]')) {
      closeMapPopup();
      state.selectedId = null;
      renderList();
      return;
    }
    const lb = e.target.closest('[data-lightbox]');
    if (lb) openLightbox(lb.dataset.lightbox, lb.dataset.alt);
  });

  els.detailDesktop.addEventListener('click', (e) => {
    if (e.target.closest('#detail-close')) {
      hideDesktopDetail();
      state.selectedId = null;
      highlightMarker(null);
      renderList();
      return;
    }
    const lb = e.target.closest('[data-lightbox]');
    if (lb) openLightbox(lb.dataset.lightbox, lb.dataset.alt);
  });

  els.locateBtn.addEventListener('click', locateMe);
  els.lightboxClose.addEventListener('click', closeLightbox);
  els.lightbox.addEventListener('click', (e) => {
    if (e.target === els.lightbox) closeLightbox();
  });

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeLightbox();
      closeFilters();
      closeMapPopup();
    }
  });

  window.addEventListener('resize', () => {
    state.map?.invalidateSize();
    if (window.matchMedia('(min-width: 768px)').matches) {
      els.listView.hidden = true;
      els.mapView.classList.add('is-active');
      if (state.selectedId) {
        const shop = state.shops.find((s) => s.id === state.selectedId);
        if (shop) {
          closeMapPopup();
          showDesktopDetail(shop);
        }
      }
    } else if (state.view === 'list') {
      setView('list');
      hideDesktopDetail();
    } else if (state.selectedId) {
      const shop = state.shops.find((s) => s.id === state.selectedId);
      if (shop) {
        hideDesktopDetail();
        openMapPopup(shop);
      }
    }
  });
}

async function boot() {
  renderLegend();
  initMap();
  wireEvents();

  const res = await fetch(SHOPS_URL);
  if (!res.ok) throw new Error(`Failed to load shops.json (${res.status})`);
  state.shops = await res.json();

  applyFilters({ fit: true });
  setView('map');
}

boot().catch((err) => {
  console.error(err);
  document.body.innerHTML = `<p style="padding:24px;font-family:sans-serif;color:#fff">Failed to load Japan Map: ${escapeHtml(err.message)}</p>`;
});
