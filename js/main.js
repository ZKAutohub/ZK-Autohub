/**
 * ZK AUTOHUB — MAIN APPLICATION SCRIPTS
 * Sticky Navbar • Mobile Drawer • Vehicle Health Hotspots • Before/After Slider • Booking Form
 */

(function () {
  'use strict';

  /* ==========================================================================
     1. STICKY NAVBAR & ACTIVE SCROLL SPY
     ========================================================================== */
  const header = document.querySelector('.site-header');
  const sections = document.querySelectorAll('section[id]');
  const navLinks = document.querySelectorAll('.nav-item a, .mobile-nav-links a');

  function handleScroll() {
    if (header) {
      if (window.scrollY > 40) {
        header.classList.add('scrolled');
      } else {
        header.classList.remove('scrolled');
      }
    }

    // Scroll spy for active link
    const scrollPosition = window.scrollY + 200;
    sections.forEach(section => {
      const top = section.offsetTop;
      const height = section.offsetHeight;
      const id = section.getAttribute('id');

      if (scrollPosition >= top && scrollPosition < top + height) {
        navLinks.forEach(link => {
          link.classList.remove('active');
          if (link.getAttribute('href') === `#${id}`) {
            link.classList.add('active');
          }
        });
      }
    });
  }

  window.addEventListener('scroll', handleScroll, { passive: true });
  handleScroll();

  /* ==========================================================================
     2. MOBILE MENU DRAWER TOGGLE & ACCESSIBILITY CONTROLLER
     Fully scrollable mobile drawer with backdrop overlay, scroll lock & keyboard escape
     ========================================================================== */
  const mobileMenuBtn = document.getElementById('mobile-menu-toggle');
  const mobileDrawer = document.getElementById('mobile-drawer');
  const mobileBackdrop = document.getElementById('mobile-drawer-backdrop');
  const mobileCloseBtn = document.getElementById('mobile-drawer-close');

  function openMobileDrawer() {
    if (!mobileDrawer) return;
    mobileDrawer.classList.add('open');
    if (mobileBackdrop) mobileBackdrop.classList.add('active');
    document.body.classList.add('drawer-open');

    if (mobileMenuBtn) {
      mobileMenuBtn.setAttribute('aria-expanded', 'true');
      const lines = mobileMenuBtn.querySelectorAll('span');
      if (lines.length >= 3) {
        lines[0].style.transform = 'translateY(8px) rotate(45deg)';
        lines[1].style.opacity = '0';
        lines[2].style.transform = 'translateY(-8px) rotate(-45deg)';
      }
    }
  }

  function closeMobileDrawer() {
    if (!mobileDrawer) return;
    mobileDrawer.classList.remove('open');
    if (mobileBackdrop) mobileBackdrop.classList.remove('active');
    document.body.classList.remove('drawer-open');

    if (mobileMenuBtn) {
      mobileMenuBtn.setAttribute('aria-expanded', 'false');
      const lines = mobileMenuBtn.querySelectorAll('span');
      if (lines.length >= 3) {
        lines[0].style.transform = 'none';
        lines[1].style.opacity = '1';
        lines[2].style.transform = 'none';
      }
    }
  }

  if (mobileMenuBtn && mobileDrawer) {
    mobileMenuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = mobileDrawer.classList.contains('open');
      if (isOpen) {
        closeMobileDrawer();
      } else {
        openMobileDrawer();
      }
    });

    if (mobileCloseBtn) {
      mobileCloseBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMobileDrawer();
      });
    }

    if (mobileBackdrop) {
      mobileBackdrop.addEventListener('click', closeMobileDrawer);
    }

    // Close drawer when any navigation or auth trigger link inside is clicked
    mobileDrawer.querySelectorAll('a').forEach(link => {
      link.addEventListener('click', () => {
        closeMobileDrawer();
      });
    });

    // Close on Escape key press
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mobileDrawer.classList.contains('open')) {
        closeMobileDrawer();
      }
    });
  }

  /* ==========================================================================
     3. MECHANICAL / VEHICLE HEALTH INTERACTIVE HOTSPOTS
     ========================================================================== */
  const hotspotData = {
    engine: {
      name: 'Powertrain & Engine Systems',
      status: 'CALIBRATED & HEALTHY',
      statusClass: 'status-healthy',
      description: 'Oil, filters, belts, and cooling — checked against your car\'s actual condition. Compression tolerances and variable valve timings analyzed via optical sensor arrays.',
      specs: [
        { label: 'Viscosity Grade', value: '0W-40 Synthetic' },
        { label: 'Coolant Boil Point', value: '132°C (Optimal)' },
        { label: 'Belt Deflection', value: '1.8 mm (OEM Standard)' },
        { label: 'Oil Pressure @ Idle', value: '1.95 Bar' }
      ]
    },
    brakes: {
      name: 'Braking & Hydraulic Dynamics',
      status: '85% PAD LIFE REMAINING',
      statusClass: 'status-healthy',
      description: 'Pad life, disc surface, and brake fluid, explained in plain language. Measured with digital micrometer calipers to detect micro-warping and boiling degradation.',
      specs: [
        { label: 'Front Pad Depth', value: '9.4 mm (85%)' },
        { label: 'Disc Lateral Runout', value: '0.012 mm' },
        { label: 'Fluid Boiling Temp', value: '268°C DOT 5.1' },
        { label: 'ABS Line Pressure', value: '142 Bar Tested' }
      ]
    },
    battery: {
      name: '12V AGM Battery & Electrical Bus',
      status: '96% STATE OF HEALTH',
      statusClass: 'status-healthy',
      description: 'Voltage, starting health, and replacement confidence before you get stranded. Cold cranking amp discharge tested under 200A pulsed starter load.',
      specs: [
        { label: 'Resting Voltage', value: '12.78 V' },
        { label: 'Cold Cranking Amps', value: '840 CCA' },
        { label: 'Internal Resistance', value: '3.12 mΩ' },
        { label: 'Alternator Ripple', value: '< 15 mV' }
      ]
    },
    ac: {
      name: 'Climate Comfort & Refrigeration',
      status: 'HIGH EFFICIENCY',
      statusClass: 'status-healthy',
      description: 'Cooling output and cabin comfort, measured rather than guessed. Dual-zone evaporator temperature drop and high/low side compressor pressure mapped.',
      specs: [
        { label: 'Vent Discharge Temp', value: '5.2°C' },
        { label: 'High-Side Head Pressure', value: '14.8 Bar' },
        { label: 'Refrigerant Charge', value: '680g R134a' },
        { label: 'Cabin Filter Micro-PPM', value: '0.04 mg/m³' }
      ]
    }
  };

  const hotspotPins = document.querySelectorAll('.hotspot-pin');
  const healthTabBtns = document.querySelectorAll('.health-tab-btn');
  const systemTitle = document.getElementById('health-system-title');
  const systemStatus = document.getElementById('health-system-status');
  const systemDesc = document.getElementById('health-system-desc');
  const specsContainer = document.getElementById('health-specs-grid');

  function updateHealthDisplay(key) {
    const data = hotspotData[key];
    if (!data) return;

    // Update pins & buttons active state
    hotspotPins.forEach(pin => {
      pin.classList.toggle('active', pin.getAttribute('data-system') === key);
    });

    healthTabBtns.forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-system') === key);
    });

    // Animate content transition
    if (systemTitle) systemTitle.textContent = data.name;
    if (systemStatus) systemStatus.textContent = data.status;
    if (systemDesc) systemDesc.textContent = data.description;

    if (specsContainer) {
      specsContainer.innerHTML = '';
      data.specs.forEach(spec => {
        const item = document.createElement('div');
        item.className = 'telemetry-spec-item';
        item.innerHTML = `
          <div class="telemetry-spec-label">${spec.label}</div>
          <div class="telemetry-spec-value">${spec.value}</div>
        `;
        specsContainer.appendChild(item);
      });
    }
  }

  hotspotPins.forEach(pin => {
    pin.addEventListener('click', () => {
      const system = pin.getAttribute('data-system');
      updateHealthDisplay(system);
    });
  });

  healthTabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const system = btn.getAttribute('data-system');
      updateHealthDisplay(system);
    });
  });

  /* ==========================================================================
     4. DETAILING BEFORE & AFTER INTERACTIVE COMPARISON SLIDER
     ========================================================================== */
  const sliderWrapper = document.getElementById('detailing-slider-wrapper');
  const sliderHandle = document.getElementById('detailing-slider-handle');
  const afterImageContainer = document.getElementById('detailing-after-container');

  if (sliderWrapper && sliderHandle && afterImageContainer) {
    let isDragging = false;

    function setSliderPosition(clientX) {
      const rect = sliderWrapper.getBoundingClientRect();
      const x = Math.max(0, Math.min(clientX - rect.left, rect.width));
      const percentage = (x / rect.width) * 100;

      sliderHandle.style.left = `${percentage}%`;
      afterImageContainer.style.clipPath = `polygon(0 0, ${percentage}% 0, ${percentage}% 100%, 0 100%)`;
      afterImageContainer.style.webkitClipPath = `polygon(0 0, ${percentage}% 0, ${percentage}% 100%, 0 100%)`;
    }

    sliderWrapper.addEventListener('mousedown', (e) => {
      isDragging = true;
      setSliderPosition(e.clientX);
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      setSliderPosition(e.clientX);
    });

    window.addEventListener('mouseup', () => {
      isDragging = false;
    });

    // Touch support for mobile & tablets
    sliderWrapper.addEventListener('touchstart', (e) => {
      isDragging = true;
      if (e.touches[0]) setSliderPosition(e.touches[0].clientX);
    }, { passive: true });

    window.addEventListener('touchmove', (e) => {
      if (!isDragging) return;
      if (e.touches[0]) setSliderPosition(e.touches[0].clientX);
    }, { passive: true });

    window.addEventListener('touchend', () => {
      isDragging = false;
    });
  }

  /* ==========================================================================
     5. TYRES & WHEELS AXLE GEOMETRY TOGGLE & CTA
     ========================================================================== */
  const axleToggleBtns = document.querySelectorAll('.axle-toggle-btn');
  const camberVal = document.getElementById('val-camber');
  const toeVal = document.getElementById('val-toe');
  const runoutVal = document.getElementById('val-runout');

  const axleData = {
    front: { camber: '-1.2°', toe: '+0.08°', runout: '0.02 mm' },
    rear: { camber: '-1.5°', toe: '+0.12°', runout: '0.018 mm' }
  };

  axleToggleBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const axle = btn.getAttribute('data-axle');
      axleToggleBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      if (axleData[axle]) {
        if (camberVal) camberVal.textContent = axleData[axle].camber;
        if (toeVal) toeVal.textContent = axleData[axle].toe;
        if (runoutVal) runoutVal.textContent = axleData[axle].runout;
      }
    });
  });

  const checkSetupBtn = document.getElementById('btn-check-setup');
  if (checkSetupBtn) {
    checkSetupBtn.addEventListener('click', (e) => {
      e.preventDefault();
      const bookingSection = document.getElementById('booking');
      const serviceSelect = document.getElementById('booking-service');
      if (bookingSection) {
        bookingSection.scrollIntoView({ behavior: 'smooth' });
        if (serviceSelect) {
          serviceSelect.value = 'Tyres & Wheels';
        }
      }
    });
  }

  /* ==========================================================================
     6. BOOK YOUR VISIT FORM VALIDATION & DEMO SUBMISSION
     ========================================================================== */
  const bookingForm = document.getElementById('booking-form');
  const bookingSuccessBanner = document.getElementById('booking-success-banner');
  const resetBookingBtn = document.getElementById('btn-reset-booking');

  if (bookingForm) {
    bookingForm.addEventListener('submit', (e) => {
      e.preventDefault();

      let isValid = true;
      const nameInput = document.getElementById('booking-name');
      const phoneInput = document.getElementById('booking-phone');
      const brandInput = document.getElementById('booking-brand');
      const modelInput = document.getElementById('booking-model');
      const serviceInput = document.getElementById('booking-service');

      // Clear errors
      document.querySelectorAll('#booking-form .form-group').forEach(fg => fg.classList.remove('has-error'));

      // Validate Name
      if (!nameInput.value.trim()) {
        showBookingError(nameInput, 'Full name is required');
        isValid = false;
      }

      // Validate Phone (at least 10 digits)
      const phoneDigits = phoneInput.value.replace(/[^0-9]/g, '');
      if (phoneDigits.length < 10) {
        showBookingError(phoneInput, 'Enter a valid 10-digit phone number');
        isValid = false;
      }

      // Validate Required Service
      if (!serviceInput.value) {
        showBookingError(serviceInput, 'Please select a required service');
        isValid = false;
      }

      if (!isValid) return;

      const submitBtn = bookingForm.querySelector('button[type="submit"]');
      const origText = submitBtn.innerHTML;
      submitBtn.innerHTML = `
        <span class="loader-spinner" style="width:18px;height:18px;border-width:2px;display:inline-block;margin-right:8px;"></span>
        PROCESSING ENQUIRY...
      `;
      submitBtn.disabled = true;

      setTimeout(() => {
        bookingForm.style.display = 'none';
        if (bookingSuccessBanner) {
          const detailSpan = document.getElementById('booking-summary-detail');
          if (detailSpan) {
            const carText = brandInput.value.trim() ? `${brandInput.value.trim()} ${modelInput.value.trim()}` : 'Your vehicle';
            detailSpan.textContent = `Client: ${nameInput.value.trim()} | Vehicle: ${carText} | Service: ${serviceInput.value}`;
          }
          bookingSuccessBanner.classList.add('visible');
          bookingSuccessBanner.scrollIntoView({ behavior: 'smooth' });
        }
      }, 950);
    });

    if (resetBookingBtn) {
      resetBookingBtn.addEventListener('click', () => {
        bookingForm.reset();
        bookingForm.style.display = 'flex';
        if (bookingSuccessBanner) bookingSuccessBanner.classList.remove('visible');
        const submitBtn = bookingForm.querySelector('button[type="submit"]');
        submitBtn.innerHTML = `REQUEST WORKSHOP SLOT →`;
        submitBtn.disabled = false;
      });
    }
  }

  function showBookingError(inputEl, msg) {
    const group = inputEl.closest('.form-group');
    if (group) {
      group.classList.add('has-error');
      const errorMsg = group.querySelector('.form-error');
      if (errorMsg) errorMsg.textContent = msg;
    }
  }
})();
