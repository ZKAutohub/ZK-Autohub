# ZK AUTOHUB — Premium Automotive Engineering & Care Atelier

> **YOUR CAR. ONE COMPLETE DESTINATION.**  
> Multi-brand automotive service and care workshop • Chhatrapati Sambhajinagar, Maharashtra, India.  
> **Status:** Opening Soon.

---

## 1. Project Overview

**ZK AUTOHUB** is a complete, premium, futuristic automotive website frontend built with semantic HTML5, modern CSS, vanilla JavaScript, and Three.js WebGL.

The design faithfully implements the brand hierarchy, automotive aesthetics, and responsive layout without relying on single-page-application frameworks or slicing static design screenshots.

### Key Divisions
1. **Service & Repair** — Scheduled maintenance, fluid flushes, mechanical overhauls.
2. **Detailing Studio** — 9H ceramic coating, multi-stage rotary paint correction.
3. **Tyres & Wheels** — Sub-millimeter 3D laser alignment, dynamic road force balancing.
4. **Diagnostics** — CAN-bus optical interrogation, ECU telemetry, root-cause analysis.
5. **Spares & Accessories** — Factory-verified OEM replacement inventory.
6. **Denting & Painting** — Pressurized dust-free heated paint booth, spectrophotometer matching.

---

## 2. Project Structure

```
zk-autohub/
│
├── index.html                   # Primary landing page (All 15 atelier sections + focused auth modal)
├── signup.html                  # Standalone client registration & 6-digit OTP verification demo
├── login.html                   # Standalone client cockpit authentication & security recovery modal
│
├── css/
│   └── style.css                # Global Dark Mode (Default) & Light Mode Design System
│
├── js/
│   ├── main.js                  # Sticky nav, mobile drawer, hotspots, comparison slider, booking form
│   ├── animations.js            # Floating red orbs canvas, scroll reveals, oscilloscope HUD, theme switcher
│   ├── car3d.js                 # Three.js 3D Mercedes-Benz SUV atelier, dual GLB model loader & cache
│   ├── auth.js                  # Focused modal with landing page blur, password toggle, 6-digit OTP demo
│   └── libs/                    # Local Three.js r128 bundle (three.min.js, OrbitControls.js, GLTFLoader.js)
│
├── assets/
│   ├── images/
│   │   ├── logo-dark.svg        # White & red vector brand logo for Dark Mode
│   │   ├── logo-light.svg       # Dark charcoal & red vector brand logo for Light Mode
│   │   ├── blueprint_suv.svg    # High-detail X-ray chassis blueprint schematic
│   │   ├── detailing_before.svg # Oxidized clearcoat with micro-swirl abrasions
│   │   ├── detailing_after.svg  # 9H ceramic mirror glass gloss finish
│   │   └── tyre_alignment.svg   # 3D laser geometry & camber/toe diagram
│   │
│   ├── models/
│   │   ├── Mercedes_Benz_Black.glb  # Genuine 3D Mercedes-Benz SUV model for Dark Mode
│   │   └── Mercedes_Benz_White.glb  # Genuine 3D Mercedes-Benz SUV model for Light Mode
│   │
│   └── textures/
│       ├── shadow.png           # Soft ambient studio floor shadow with red ambient rim
│       └── studio_grid.png      # High-tech engineering floor grid deck
│
└── README.md                    # Project documentation
```

---

## 3. Global Design System & Dual Theme Architecture

ZK AUTOHUB features a seamless dual-theme architecture with **Light Mode (White & Red) as the default** for first-time visitors, and high-contrast **Dark Mode** toggle support.

| Component | Light Mode (Default) | Dark Mode |
| :--- | :--- | :--- |
| **Main Background** | `#FFFFFF` (Crisp Pure White) | `#08090B` (Deep Black) |
| **Secondary Background** | `#F5F5F5` (Soft Platinum) | `#111215` (Charcoal) |
| **Card / Surface** | `#FFFFFF` | `#17191D` |
| **Primary Accent** | `#E53935` (ZK Red) | `#E53935` (ZK Red) |
| **Primary Text** | `#151515` | `#F5F5F5` |
| **Secondary Text** | `#666666` | `#A1A1AA` |
| **3D Vehicle Model** | `Mercedes_Benz_White.glb` | `Mercedes_Benz_Black.glb` |
| **Brand Logo** | `logo-light.svg` (Charcoal ZK) | `logo-dark.svg` (White ZK) |
| **Theme Toggle Icon** | Moon Icon (switches to Dark) | Sun Icon (switches to Light) |

- **Early Anti-Flicker Script:** An inline script in `<head>` queries `localStorage.getItem('zk_autohub_theme')` and sets `data-theme` on `<html>` before initial render, preventing layout flashes.
- **Cross-Page Consistency:** The selected theme preference is automatically remembered and shared across `index.html`, `signup.html`, and `login.html`.

---

## 4. 3D Vehicle Atelier & Dynamic Model Selection

The hero section features a real, bulky 3D Mercedes-Benz luxury SUV:
- **WebGL Rendering Engine:** Built with Three.js (r128), ACESFilmic tone mapping, and PCF soft shadow maps.
- **Theme-Based Vehicle Selection:**
  - **Dark Mode:** Loads `assets/models/Mercedes_Benz_Black.glb`.
  - **Light Mode:** Loads `assets/models/Mercedes_Benz_White.glb`.
- **Preservation of Original Models:** All original geometry, body proportions, wheels, tyres, windows, lights, PBR materials, textures, and hierarchy are strictly preserved without artificial recoloring.
- **In-Memory Caching:** Both models are cached upon first retrieval, enabling instant theme toggling with zero network delay and zero duplicate mesh accumulation.
- **Dynamic Studio Lighting:**
  - *Dark Mode Studio:* Crisp cool-white overhead key light, front highlight for the Mercedes star and grille, signature red rim lighting from the rear-left, side fill light, and red under-chassis point light.
  - *Light Mode Studio:* Balanced ambient illumination, soft natural contact shadow, and subtle red accent glow.
- **Turntable Controls & Responsive Dock:**
  - Automatic continuous 360-degree rotation (temporarily pauses on user mouse/touch interaction and smoothly resumes after 3.5s of inactivity).
  - OrbitControls for horizontal orbit, vertical elevation (constrained to prevent disorienting top-down roof angles), and smooth zoom.
  - Interactive presets: `Front 3/4`, `Side`, `Reset`, and `Zoom In/Out`.
  - Dynamic azimuth angle readout (`Angle: XX°`).
  - Integrated into the stage footer dock with zero overflow or clipping across all viewports.

---

## 5. Hero Section & Responsive Grid Architecture

The landing page hero section features a balanced two-column engineering layout:
- **Desktop (1920px, 1440px, 1366px, 1280px):**
  - Left content (~48% width) with clamped display typography (`clamp(2.1rem, 3.4vw, 3.35rem)`), brand badge, description, and primary CTAs.
  - Right 3D atelier showcase (~52% width) with `min-width: 0`, calibrated 32° FOV camera at an authoritative 3/4 eye-level perspective, and enclosed control dock.
  - Complete elimination of horizontal scrollbars and container clipping.
- **Tablet (1024px, 768px):**
  - Desktop nav links collapse into an off-canvas mobile drawer at `<= 1024px`.
  - Hero switches cleanly to a single-column stacked layout with centered typography and an adaptive 340px 3D stage.
- **Mobile (430px, 390px, 375px, 360px):**
  - Full-width stacked layout, optimized touch buttons, vertical control dock, and a compact 290px/250px WebGL turntable.

---

## 6. Interactive Features & Authentication Modal

1. **Focused Authentication Modal ("Show Only Form" with Background Blur):** Clicking *Login* or *Get Started* on the landing page blurs the background content (`page-wrapper.is-blurred`) and presents an isolated, focused authentication card with instant tab switching, password visibility toggle, and 6-digit OTP verification demo.
2. **Standalone Auth Pages:** Dedicated `/login.html` and `/signup.html` pages with full telemetry showcase, validation, and theme toggle buttons.
3. **Floating Red Orbs Canvas:** Lightweight HTML5 particle system rendering smooth drifting particles with glowing radial blurs.
4. **Vehicle Health Hotspots:** Interactive chassis blueprint with 4 pulsating hotspots (`ENGINE`, `BRAKES`, `BATTERY`, `AC SYSTEM`) displaying live technical specs.
5. **Diagnostics Oscilloscope:** Canvas simulation of CAN-bus telemetry pulse waveforms with real-time bus load and frame error indicators.
6. **Detailing Before & After Slider:** Interactive touch- and mouse-draggable comparison slider comparing swirled clearcoat with 9H ceramic mirror glass gloss.
7. **Workshop Booking Dispatch:** Full booking enquiry form with validation, vehicle details, date selection, and simulated submission dispatch.

---

## 7. How to Run Locally

You can open the website directly or serve it via any static HTTP server:

```powershell
# Using Python 3 built-in HTTP server:
python -m http.server 8080

# Then open in your browser:
http://localhost:8080/index.html
```
