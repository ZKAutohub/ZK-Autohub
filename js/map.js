/**
 * ZK AUTOHUB — Interactive Leaflet.js Location Map
 * 
 * Location:
 *   Latitude: 19.8408365
 *   Longitude: 75.2560371
 *   Address: Gut No. 177, Pune Road, opposite Bhuvan Hyundai Nagar, Waluj, 
 *            Pandharpur, Tisgaon, Chhatrapati Sambhajinagar, Maharashtra 431136.
 * 
 * Features:
 *   - Real Leaflet.js engine with 100% Free OpenStreetMap tiles
 *   - Zero API keys, zero tokens, zero watermarks
 *   - Automatic Light & Dark Mode styling synced with website theme
 *   - Custom red automotive landmark pin with white location symbol and subtle shadow
 *   - Minimal popup displaying "ZK AUTOHUB"
 *   - Responsive, touch-interactive map filling container
 */

(function () {
  'use strict';

  // Exact ZK AUTOHUB Geographic Coordinates
  const ZK_COORDS = [19.8408365, 75.2560371]; // [lat, lng] for Leaflet
  const INITIAL_ZOOM = 18;

  // OpenStreetMap Tile Provider (100% Free, Open Source, Never requires an API key)
  const OSM_TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
  const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';

  let map = null;
  let tileLayer = null;
  let marker = null;

  /**
   * Determine current active website theme ('light' or 'dark')
   */
  function getActiveTheme() {
    const docTheme = document.documentElement.getAttribute('data-theme');
    if (docTheme === 'dark') return 'dark';
    if (docTheme === 'light') return 'light';
    try {
      const saved = localStorage.getItem('zk_autohub_theme');
      if (saved === 'dark') return 'dark';
    } catch (e) { }
    return 'light'; // Default: Light Mode
  }

  /**
   * Custom Red Landmark Icon (Leaflet L.divIcon)
   * Distinctive red map pin with white location symbol and subtle drop shadow
   */
  function createRedLandmarkIcon() {
    return L.divIcon({
      className: 'zk-leaflet-red-marker',
      html: `
        <div class="zk-landmark-pin">
          <svg class="zk-landmark-svg" viewBox="0 0 32 42" width="32" height="42" fill="none" xmlns="http://www.w3.org/2000/svg">
            <defs>
              <filter id="zkMarkerShadow" x="-25%" y="-10%" width="150%" height="135%" filterUnits="userSpaceOnUse">
                <feDropShadow dx="0" dy="3" stdDeviation="2.5" flood-color="#000000" flood-opacity="0.4"/>
              </filter>
            </defs>
            <!-- Red Pin Body -->
            <path d="M16 0C7.16 0 0 7.16 0 16c0 11.5 14.2 24.8 14.8 25.35a1.8 1.8 0 002.4 0C17.8 40.8 32 27.5 32 16c0-8.84-7.16-16-16-16z" fill="#E53935" filter="url(#zkMarkerShadow)"/>
            <!-- White Inner Location Symbol Circle -->
            <circle cx="16" cy="15" r="7.5" fill="#FFFFFF"/>
            <!-- Red Focal Center Dot -->
            <circle cx="16" cy="15" r="3.2" fill="#E53935"/>
          </svg>
        </div>
      `,
      iconSize: [32, 42],
      iconAnchor: [16, 42],
      popupAnchor: [0, -42]
    });
  }

  /**
   * Sync map styling and size on theme change
   */
  function handleThemeChange() {
    if (map) {
      map.invalidateSize();
    }
  }

  /**
   * Initialize Leaflet Map
   */
  function initLeafletMap() {
    const container = document.getElementById('zk-leaflet-map');
    if (!container) return;

    // Verify Leaflet availability
    if (typeof L === 'undefined') {
      console.error('[ZK Map] Leaflet.js library not loaded.');
      return;
    }

    // Prevent duplicate initialization
    if (map) {
      map.invalidateSize();
      return;
    }

    try {
      // Initialize map instance centered on exact shop coordinates
      map = L.map('zk-leaflet-map', {
        center: ZK_COORDS,
        zoom: INITIAL_ZOOM,
        zoomControl: true,
        scrollWheelZoom: true,
        attributionControl: true
      });

      // Add 100% Free OpenStreetMap tile layer (No API key needed)
      tileLayer = L.tileLayer(OSM_TILE_URL, {
        maxZoom: 19,
        attribution: OSM_ATTRIBUTION
      }).addTo(map);

      // Create Custom Red Landmark Marker
      const icon = createRedLandmarkIcon();
      marker = L.marker(ZK_COORDS, {
        icon: icon,
        title: 'ZK AUTOHUB'
      }).addTo(map);

      // Create Minimal Popup displaying ONLY "ZK AUTOHUB"
      const popup = L.popup({
        className: 'zk-leaflet-clean-popup',
        closeButton: false,
        offset: [0, -36]
      }).setContent('<span class="zk-popup-brand-text">ZK AUTOHUB</span>');

      marker.bindPopup(popup);

      // Open popup initially
      marker.openPopup();

      // Ensure proper rendering once container layout stabilizes
      setTimeout(() => {
        if (map) map.invalidateSize();
      }, 250);

    } catch (err) {
      console.error('[ZK Map Initialization Error]', err);
    }
  }

  /**
   * Event Listeners for Theme Switching
   */
  window.addEventListener('themeChanged', () => {
    handleThemeChange();
  });

  window.addEventListener('storage', (e) => {
    if (e.key === 'zk_autohub_theme') {
      handleThemeChange();
    }
  });

  // Observe <html> data-theme attribute
  const themeObserver = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.attributeName === 'data-theme') {
        handleThemeChange();
      }
    });
  });

  if (document.documentElement) {
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  // Cleanup helper if component unmounts
  window.zkCleanUpMap = function () {
    if (themeObserver) themeObserver.disconnect();
    if (map) {
      map.remove();
      map = null;
      tileLayer = null;
      marker = null;
    }
  };

  // Window resize handler for Leaflet
  window.addEventListener('resize', () => {
    if (map) {
      map.invalidateSize();
    }
  });

  // Run on DOM Ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLeafletMap);
  } else {
    initLeafletMap();
  }

})();
