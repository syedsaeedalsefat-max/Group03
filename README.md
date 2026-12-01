# DME49A Group 03 — Pneumatic Simulator & FEA Dashboard

Interactive structural mechanics and marine engine-room consequence simulator for:
**"Finite Element Analysis of an Engine-Room Air Compressor Cooling-Water Pump Mounting Bracket"**

- **Course:** DME49A — Diploma in Marine Engineering
- **Group:** 03
- **Team:**
  - **S1:** Andrian Malsvinson Anak Isa
  - **S2:** Arqum Bin Farid
  - **S3:** Azril Aidan Bin Ahmad Asraf
- **Design Load:** 1,000 N downward (last 50 × 120 mm load patch)
- **Units:** mm / N / MPa

---

## Tech Stack

- **Framework:** Vite + React 18 + TypeScript
- **Styling:** Tailwind CSS (Industrial Pneumatic dark gunmetal theme)
- **3D Rendering:** Three.js via `@react-three/fiber` & `@react-three/drei`
- **Charts:** Recharts
- **Icons:** `lucide-react`
- **Persistence:** Client-side `localStorage` (`dme49a_g03_*` keys, zero backend required)

---

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Run Development Server

```bash
npm run dev
```

Open the local URL printed by Vite (typically `http://localhost:5173`).

### 3. Build for Production Deployment

```bash
npm run build
```

The production-ready static bundle is output to `dist/`. Because `vite.config.ts` sets `base: './'`, the `dist/` folder can be deployed directly to **Vercel**, **Netlify**, **GitHub Pages**, or any static web server / subpath without modification.

### 4. Preview Production Build Locally

```bash
npm run preview
```

---

## Features Overview

1. **Center — 3D Structural Bracket Simulator (`src/components/BracketSimulator3D.tsx`)**
   - Single continuous solid L-bracket body (`200 × 150 × 120 mm`, adjustable thickness `t = 5–20 mm`).
   - Highlighted **Fixed Rear Face** (Red) and **Load Patch** (`50 × 120 mm`, Safety Orange).
   - Air Compressor & Cooling-Water Pump assembly mounted on the horizontal plate.
   - Real-time Euler-Bernoulli cantilever mesh bending, optional triangular gusset stiffener (`-60 mm` effective span), Von Mises stress contour overlay, `OrbitControls`, and camera presets (`Iso`, `Front`, `Side`, `Top`).

2. **Right — Structural Controls & Live Math Engine (`src/components/StructuralControls.tsx`, `src/analytical.ts`)**
   - Interactive controls for Load `P` (`0–3000 N`), Plate Thickness `t` (`5–20 mm`), Material (`Structural Steel`, `Stainless 316`, `Aluminium 5083`), and Gusset Toggle.
   - Live calculations for Root Bending Moment `M`, Second Moment of Area `I`, Bending Stress `σ_bend`, Shear Stress `τ`, Von Mises Stress `σ_vm`, Tip Deflection `δ`, and Factor of Safety `FoS`.

3. **Left — System Telemetry Consequence Engine (`src/components/SystemTelemetry.tsx`)**
   - Starting Air Receiver pressure gauge (`30 bar` nominal, `0 bar` tripped) and Air Compressor status indicator (`RUNNING` / `TRIPPED`).
   - Automatically triggers critical propulsion failure interlock if `δ > 1.0 mm` or `FoS < 2.0`.

4. **Bottom — Ansys Verification Evidence & Reporting (`src/components/AnsysVerification.tsx`)**
   - Mesh Independence Table (Coarse, Medium, Fine) with auto-calculated `%` change and Recharts convergence plot.
   - Vertical Reaction Force check against `1,000 N` nominal load.
   - Baseline vs. Gusset modified design comparison.
   - Team Contribution Record, Individual Reflections (`S1`, `S2`, `S3`), AI Use Log, and one-click **Printable PDF / HTML Report Export**.
