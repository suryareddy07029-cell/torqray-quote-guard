const form = document.getElementById("auditForm");
const fileInput = document.getElementById("quoteImage");
const dropZone = document.getElementById("dropZone");
const previewWrapper = document.getElementById("previewWrapper");
const emptyUploadState = document.getElementById("emptyUploadState");
const previewImg = document.getElementById("previewImg");
const laserOverlay = document.getElementById("laserOverlay");
const fileMeta = document.getElementById("fileMeta");
const submitBtn = document.getElementById("submitBtn");
const loadingBox = document.getElementById("loadingBox");
const standbyHud = document.getElementById("standbyHud");
const errorBox = document.getElementById("errorBox");
const paywallBox = document.getElementById("paywallBox");
const checkoutLink = document.getElementById("checkoutLink");
const resultsSection = document.getElementById("resultsSection");

const vehicleTypeInput = document.getElementById("vehicleType");
const segButtons = document.querySelectorAll(".seg-btn");
const scanProgressBar = document.getElementById("scanProgressBar");
const scanTimer = document.getElementById("scanTimer");
const stageRows = document.querySelectorAll(".stage-row");

const togglePassBtn = document.getElementById("togglePassBtn");
const passDrawer = document.getElementById("passDrawer");
const passTokenInput = document.getElementById("passTokenInput");
const savePassBtn = document.getElementById("savePassBtn");
const passStatusText = document.getElementById("passStatusText");

const demoAuditBtn = document.getElementById("demoAuditBtn");
const standbyDemoBtn = document.getElementById("standbyDemoBtn");
const engineStatusBadge = document.getElementById("engineStatusBadge");
const paletteButtons = document.querySelectorAll("[data-set-palette]");
const themeColorMeta = document.querySelector('meta[name="theme-color"]');

const PALETTE_META = {
  "electric-blue": { bg: "#040711" },
  "emerald-crimson": { bg: "#040a08" },
  "amber-cyan": { bg: "#060609" }
};

let selectedFile = null;
let currentAudit = null;
let activeFilter = "ALL";
let scanInterval = null;

// Realistic built-in sample audit so visitors can experience the liquid-glass HUD immediately
const SAMPLE_DEMO_AUDIT = {
  vehicle_detected: "2019 BMW 530d M Sport (Sample Audit)",
  currency: "USD",
  needs_clarification: false,
  fairness_score: 58,
  verdict_badge: "OVERPRICED_UPSELLS",
  summary:
    "Core front brake service is priced reasonably for OEM parts, but two preventative chemical flushes, an uncredited diagnostic charge, and a high cabin-filter markup inflate this estimate by roughly $485.",
  totals: {
    quoted_total: 1645,
    fair_market_low: 1020,
    fair_market_high: 1190,
    estimated_savings: 485
  },
  line_items: [
    {
      item_name: "Front Brake Pads, Rotors & Wear Sensor",
      quoted_price: 840,
      fair_price_range: "720 - 880",
      priority: "SAFETY_CRITICAL",
      pricing_flag: "FAIR",
      explanation:
        "In line with independent European specialist rates using OE-grade rotors, pads, and a new sensor (~1.5 hrs labor)."
    },
    {
      item_name: "Brake Fluid Flush (DOT 4 LV)",
      quoted_price: 165,
      fair_price_range: "120 - 160",
      priority: "DO_SOON",
      pricing_flag: "FAIR",
      explanation:
        "Recommended every 2 years on BMW braking systems. Confirm last flush date before approving."
    },
    {
      item_name: "Diesel Intake & Fuel System Chemical Flush",
      quoted_price: 295,
      fair_price_range: "0 (Skip without symptoms)",
      priority: "OPTIONAL_OR_UPSELL",
      pricing_flag: "HIGH_UPSELL",
      explanation:
        "High-margin workshop add-on. Not part of standard manufacturer service unless you have rough idle or verified carbon buildup."
    },
    {
      item_name: "Cabin Microfilter Replacement",
      quoted_price: 185,
      fair_price_range: "55 - 90",
      priority: "OPTIONAL_OR_UPSELL",
      pricing_flag: "HIGH",
      explanation:
        "Activated-carbon aftermarket filter costs ~$35 retail and takes under 15 minutes to swap."
    },
    {
      item_name: "Diagnostic Inspection Fee (Not Credited)",
      quoted_price: 160,
      fair_price_range: "0 (Typically waived on approval)",
      priority: "OPTIONAL_OR_UPSELL",
      pricing_flag: "OVERLAPPING_LABOR",
      explanation:
        "Most reputable independent garages waive or credit inspection fees when you proceed with the primary brake repair."
    }
  ],
  red_flags: [
    "Diagnostic fee ($160) is billed on top of a $1,485 repair instead of being credited toward approved work.",
    "Chemical fuel/intake flush ($295) is a classic profit-padding upsell with no fault code listed on the estimate."
  ],
  questions_to_text_mechanic: [
    "Can you share the exact remaining millimeter thickness on the front brake pads?",
    "If I approve the front brake job and brake fluid flush today, can we waive the $160 diagnostic fee?",
    "Please remove the $295 chemical induction flush and cabin filter for now — I only want to proceed with the safety-critical brake work."
  ],
  safety_disclaimer:
    "TorqRay provides AI cost & estimate guidance only. Always verify safety-critical repairs (brakes, steering, tires, suspension) with a certified technician."
};

// Apply saved Accent Palette (default: electric-blue)
function applyPalette(paletteName) {
  const valid = PALETTE_META[paletteName] ? paletteName : "electric-blue";
  document.documentElement.setAttribute("data-palette", valid);
  localStorage.setItem("torqray_palette", valid);
  if (themeColorMeta) themeColorMeta.setAttribute("content", PALETTE_META[valid].bg);

  paletteButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.setPalette === valid);
  });
}

applyPalette(localStorage.getItem("torqray_palette") || "electric-blue");

paletteButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    applyPalette(btn.dataset.setPalette);
    triggerHaptic(10);
  });
});

// Lightweight health check on load
fetch("/api/health")
  .then((r) => (r.ok ? r.json() : null))
  .then((info) => {
    if (info?.ok && engineStatusBadge) {
      engineStatusBadge.textContent = `ONLINE // ${String(info.model || "VISION").toUpperCase()}`;
    }
  })
  .catch(() => {});

// Restore saved pass token
const savedToken = localStorage.getItem("torqray_pass_token") || "";
if (savedToken) {
  passTokenInput.value = savedToken;
  setPassActiveUi(true, "Saved on device");
}

// Vehicle Class Segmented Switch
segButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    segButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    vehicleTypeInput.value = btn.dataset.vtype || "Car";
    triggerHaptic(10);
  });
});

// Pro Pass Drawer
togglePassBtn.addEventListener("click", () => {
  passDrawer.classList.toggle("hidden");
  triggerHaptic(8);
});

savePassBtn.addEventListener("click", async () => {
  const token = passTokenInput.value.trim().toUpperCase();
  if (!token) {
    localStorage.removeItem("torqray_pass_token");
    setPassActiveUi(false, "Cleared");
    return;
  }

  passStatusText.textContent = "Verifying...";
  try {
    const res = await fetch("/api/verify-pass", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token })
    });
    const data = await res.json();
    if (res.ok && data.valid) {
      localStorage.setItem("torqray_pass_token", token);
      setPassActiveUi(true, "Active");
      paywallBox.classList.add("hidden");
      triggerHaptic(20);
    } else {
      passStatusText.textContent = data.error || "Invalid code";
    }
  } catch {
    passStatusText.textContent = "Verification error";
  }
});

// Live Demo Triggers
[demoAuditBtn, standbyDemoBtn].forEach((btn) => {
  if (!btn) return;
  btn.addEventListener("click", () => {
    hideError();
    paywallBox.classList.add("hidden");
    standbyHud.classList.add("hidden");
    activeFilter = "ALL";
    currentAudit = SAMPLE_DEMO_AUDIT;
    renderAudit(SAMPLE_DEMO_AUDIT, true);
    triggerHaptic(15);
  });
});

// Drag-and-Drop + File Selection
["dragenter", "dragover"].forEach((evt) => {
  dropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropZone.classList.add("drag-active");
  });
});

["dragleave", "drop"].forEach((evt) => {
  dropZone.addEventListener(evt, (e) => {
    e.preventDefault();
    dropZone.classList.remove("drag-active");
  });
});

dropZone.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file && file.type.startsWith("image/")) {
    handleSelectedFile(file);
  }
});

fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) handleSelectedFile(file);
});

function handleSelectedFile(file) {
  selectedFile = file;
  previewImg.src = URL.createObjectURL(file);
  emptyUploadState.classList.add("hidden");
  previewWrapper.classList.remove("hidden");
  const sizeKb = Math.max(1, Math.round(file.size / 1024));
  fileMeta.textContent = `LOCKED // ${file.name.slice(0, 26)} (${sizeKb} KB) — Tap to replace`;
  hideError();
  triggerHaptic(12);
}

// Form Submit -> Run Audit
form.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!selectedFile) {
    showError("Capture or upload a repair estimate photo first — or click LIVE DEMO above.");
    return;
  }

  hideError();
  paywallBox.classList.add("hidden");
  standbyHud.classList.add("hidden");
  resultsSection.classList.add("hidden");
  startScanAnimation();
  submitBtn.disabled = true;
  triggerHaptic(15);

  try {
    const { base64, mimeType } = await compressImage(selectedFile, 1280, 0.82);
    const passToken = localStorage.getItem("torqray_pass_token") || "";

    const res = await fetch("/api/audit", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(passToken ? { "X-Pass-Token": passToken } : {})
      },
      body: JSON.stringify({
        imageBase64: base64,
        mimeType,
        vehicleType: vehicleTypeInput.value,
        currency: document.getElementById("currency").value,
        vehicle: document.getElementById("vehicle").value.trim(),
        location: document.getElementById("location").value.trim()
      })
    });

    const data = await res.json();

    if (res.status === 402 && data.code === "PAYWALL_REQUIRED") {
      if (data.checkout_url) checkoutLink.href = data.checkout_url;
      paywallBox.classList.remove("hidden");
      return;
    }

    if (!res.ok || !data.audit) {
      throw new Error(data.error || "Audit failed. Please try a sharper photo.");
    }

    activeFilter = "ALL";
    currentAudit = data.audit;
    renderAudit(data.audit, false);
    triggerHaptic([15, 40, 20]);
  } catch (err) {
    standbyHud.classList.remove("hidden");
    showError(err.message || "Something went wrong. Please retry.");
  } finally {
    stopScanAnimation();
    submitBtn.disabled = false;
  }
});

function startScanAnimation() {
  loadingBox.classList.remove("hidden");
  laserOverlay.classList.remove("hidden");
  const startMs = Date.now();
  scanProgressBar.style.width = "16%";
  updateStageHighlight(0);

  scanInterval = setInterval(() => {
    const elapsed = (Date.now() - startMs) / 1000;
    scanTimer.textContent = `${elapsed.toFixed(1)}s`;

    const stageIdx = Math.min(3, Math.floor(elapsed / 2.2));
    updateStageHighlight(stageIdx);
    const pct = Math.min(92, 16 + elapsed * 8.5);
    scanProgressBar.style.width = `${pct}%`;
  }, 120);
}

function stopScanAnimation() {
  if (scanInterval) {
    clearInterval(scanInterval);
    scanInterval = null;
  }
  loadingBox.classList.add("hidden");
  laserOverlay.classList.add("hidden");
}

function updateStageHighlight(activeIdx) {
  stageRows.forEach((row) => {
    const idx = Number(row.dataset.stage);
    const icon = row.querySelector("span");
    row.classList.remove("text-emerald-400", "accent-text", "text-zinc-500");
    if (idx < activeIdx) {
      row.classList.add("text-emerald-400");
      if (icon) icon.textContent = "✓";
    } else if (idx === activeIdx) {
      row.classList.add("accent-text");
      if (icon) icon.textContent = "▸";
    } else {
      row.classList.add("text-zinc-500");
      if (icon) icon.textContent = "○";
    }
  });
}

function compressImage(file, maxDim, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file."));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const scale = maxDim / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve({ base64: dataUrl.split(",")[1], mimeType: "image/jpeg" });
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function renderAudit(audit, isDemo = false) {
  const score = Math.max(0, Math.min(100, Number(audit.fairness_score) || 0));
  const tier =
    score >= 80
      ? { stroke: "#10b981", text: "text-emerald-300", badge: "bg-emerald-500/15 text-emerald-200 border-emerald-400/40" }
      : score >= 55
      ? { stroke: "#f59e0b", text: "text-amber-300", badge: "bg-amber-500/15 text-amber-200 border-amber-400/40" }
      : { stroke: "#f43f5e", text: "text-rose-300", badge: "bg-rose-500/15 text-rose-200 border-rose-400/40" };

  const cur = escapeHtml(audit.currency || "");
  const totals = audit.totals || {};
  const quotedTotal = Number(totals.quoted_total) || 0;
  const fairHigh = Number(totals.fair_market_high) || 0;
  const fairPct = quotedTotal > 0 ? Math.max(18, Math.min(100, Math.round((fairHigh / quotedTotal) * 100))) : 75;

  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const arcLen = circumference * (240 / 360);
  const targetOffset = arcLen - (arcLen * score) / 100;

  const allItems = audit.line_items || [];
  const counts = {
    ALL: allItems.length,
    SAFETY_CRITICAL: allItems.filter((i) => i.priority === "SAFETY_CRITICAL").length,
    DO_SOON: allItems.filter((i) => i.priority === "DO_SOON").length,
    OPTIONAL_OR_UPSELL: allItems.filter((i) => i.priority === "OPTIONAL_OR_UPSELL").length
  };

  const redFlagsHtml = (audit.red_flags || []).length
    ? `<div class="glass-panel rounded-3xl p-5 border-rose-400/35 bg-rose-950/25 space-y-2.5">
         <div class="flex items-center gap-2">
           <span class="w-2 h-2 rounded-full bg-rose-400"></span>
           <h3 class="font-mono-hud text-xs font-bold uppercase tracking-widest text-rose-300">Detected Red Flags</h3>
         </div>
         <ul class="space-y-2 text-xs sm:text-sm text-rose-100/90">
           ${audit.red_flags
             .map(
               (f) =>
                 `<li class="flex items-start gap-2"><span class="text-rose-400 font-mono-hud mt-0.5">!</span><span>${escapeHtml(
                   f
                 )}</span></li>`
             )
             .join("")}
         </ul>
       </div>`
    : "";

  const questions = audit.questions_to_text_mechanic || [];
  const questionsHtml = questions.length
    ? `<div class="glass-panel rounded-3xl p-5 space-y-3.5">
         <div class="flex items-center justify-between gap-2">
           <div>
             <span class="font-mono-hud text-[10px] uppercase tracking-widest accent-text-2">NEGOTIATION SCRIPT</span>
             <h3 class="font-display text-base font-bold text-white">Questions to Text Mechanic</h3>
           </div>
           <button id="copyQuestionsBtn" type="button"
             class="no-print min-h-[38px] px-3.5 py-1.5 rounded-xl accent-btn-outline font-mono-hud text-xs font-semibold">
             COPY SCRIPT
           </button>
         </div>
         <ul class="space-y-2 text-xs sm:text-sm text-zinc-100">
           ${questions
             .map(
               (q, idx) =>
                 `<li class="glass-subcard rounded-xl p-3 flex items-start gap-2.5">
                    <span class="font-mono-hud text-[11px] accent-text font-bold mt-0.5">0${idx + 1}</span>
                    <span>${escapeHtml(q)}</span>
                  </li>`
             )
             .join("")}
         </ul>
       </div>`
    : "";

  const demoBanner = isDemo
    ? `<div class="flex items-center justify-between gap-2 px-4 py-2.5 rounded-2xl accent-chip font-mono-hud text-[11px]">
         <span>PREVIEW MODE // SAMPLE WORKSHOP ESTIMATE</span>
         <span>UPLOAD YOURS ON LEFT</span>
       </div>`
    : "";

  resultsSection.innerHTML = `
    ${demoBanner}

    <!-- Primary Frosted Telemetry Summary Card -->
    <div class="glass-panel rounded-3xl p-5 sm:p-6 space-y-5">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div class="space-y-2 flex-1">
          <p class="font-mono-hud text-[11px] uppercase tracking-wider text-zinc-300/80">
            ${escapeHtml(audit.vehicle_detected || "Detected Vehicle")}
          </p>
          <span class="inline-flex items-center gap-1.5 font-mono-hud text-xs font-bold uppercase tracking-wider px-3 py-1 rounded-lg border backdrop-blur-md ${tier.badge}">
            ${escapeHtml((audit.verdict_badge || "").replaceAll("_", " "))}
          </span>
          <p class="text-sm text-zinc-100/90 leading-relaxed pt-1">${escapeHtml(audit.summary)}</p>
        </div>

        <!-- SVG Automotive Tachometer Gauge -->
        <div class="relative w-32 h-32 mx-auto sm:mx-0 shrink-0 flex items-center justify-center rounded-full bg-white/[0.03] border border-white/10 shadow-inner">
          <svg class="w-32 h-32 -rotate-[210deg]" viewBox="0 0 128 128">
            <circle cx="64" cy="64" r="${radius}" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="10"
              stroke-dasharray="${arcLen} ${circumference}" stroke-linecap="round" />
            <circle id="gaugeArc" class="gauge-progress" cx="64" cy="64" r="${radius}" fill="none"
              stroke="${tier.stroke}" stroke-width="10"
              stroke-dasharray="${arcLen} ${circumference}"
              stroke-dashoffset="${arcLen}" stroke-linecap="round"
              style="filter: drop-shadow(0 0 12px ${tier.stroke}99);" />
          </svg>
          <div class="absolute inset-0 flex flex-col items-center justify-center pt-1">
            <span id="gaugeNumber" class="font-mono-hud text-3xl font-bold leading-none ${tier.text}">0</span>
            <span class="font-mono-hud text-[9px] uppercase tracking-[0.2em] text-zinc-300 mt-1">FAIRNESS</span>
          </div>
        </div>
      </div>

      <!-- Financial Telemetry Bar -->
      <div class="grid grid-cols-3 gap-2.5">
        <div class="glass-subcard rounded-2xl p-3 text-center">
          <div class="font-mono-hud text-[10px] uppercase tracking-wider text-zinc-400">Quoted</div>
          <div class="font-mono-hud text-sm sm:text-base font-bold text-white mt-1">${cur} ${fmtNum(totals.quoted_total)}</div>
        </div>
        <div class="glass-subcard rounded-2xl p-3 text-center">
          <div class="font-mono-hud text-[10px] uppercase tracking-wider text-zinc-400">Fair Market</div>
          <div class="font-mono-hud text-sm sm:text-base font-bold text-zinc-100 mt-1">${fmtNum(totals.fair_market_low)}&ndash;${fmtNum(totals.fair_market_high)}</div>
        </div>
        <div class="rounded-2xl p-3 text-center bg-emerald-500/15 border border-emerald-400/35 backdrop-blur-md shadow-inner">
          <div class="font-mono-hud text-[10px] uppercase tracking-wider text-emerald-300">Est. Savings</div>
          <div class="font-mono-hud text-sm sm:text-base font-bold text-emerald-200 mt-1">${cur} ${fmtNum(totals.estimated_savings)}</div>
        </div>
      </div>

      <!-- Visual Ratio Meter -->
      <div class="space-y-1.5">
        <div class="flex justify-between font-mono-hud text-[10px] text-zinc-300/80 uppercase tracking-wider">
          <span>Fair Value Baseline</span>
          <span>Quoted Ceiling</span>
        </div>
        <div class="w-full h-2.5 rounded-full bg-rose-500/20 overflow-hidden border border-white/15 backdrop-blur-md">
          <div class="h-full progress-fill rounded-full transition-all duration-700" style="width: ${fairPct}%"></div>
        </div>
      </div>

      <!-- Quick Action Deck -->
      <div class="no-print flex flex-wrap gap-2 pt-1">
        <button id="copySummaryBtn" type="button"
          class="flex-1 min-h-[42px] px-3.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/15 font-mono-hud text-xs font-semibold text-white backdrop-blur-md transition">
          COPY SUMMARY
        </button>
        <button id="printReportBtn" type="button"
          class="min-h-[42px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/15 font-mono-hud text-xs font-semibold text-zinc-200 backdrop-blur-md transition">
          SAVE PDF
        </button>
      </div>
    </div>

    ${redFlagsHtml}

    <!-- Filterable Line-Item Telemetry -->
    <div class="glass-panel rounded-3xl p-5 space-y-4">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span class="font-mono-hud text-[10px] uppercase tracking-widest accent-text">FORENSIC BREAKDOWN</span>
          <h3 class="font-display text-base font-bold text-white">Line Items (${allItems.length})</h3>
        </div>
        <div id="filterBar" class="no-print flex flex-wrap gap-1.5">
          ${renderFilterPill("ALL", `All (${counts.ALL})`)}
          ${renderFilterPill("SAFETY_CRITICAL", `Safety (${counts.SAFETY_CRITICAL})`)}
          ${renderFilterPill("DO_SOON", `Soon (${counts.DO_SOON})`)}
          ${renderFilterPill("OPTIONAL_OR_UPSELL", `Upsells (${counts.OPTIONAL_OR_UPSELL})`)}
        </div>
      </div>
      <div id="lineItemsContainer" class="space-y-3"></div>
    </div>

    ${questionsHtml}

    <p class="font-mono-hud text-[11px] text-zinc-400 text-center px-2 leading-relaxed">
      ${escapeHtml(audit.safety_disclaimer)}
    </p>
  `;

  resultsSection.classList.remove("hidden");
  renderFilteredLineItems();

  requestAnimationFrame(() => {
    const arc = document.getElementById("gaugeArc");
    if (arc) arc.style.strokeDashoffset = String(targetOffset);
    animateCounter(document.getElementById("gaugeNumber"), score, 750);
  });

  document.querySelectorAll(".filter-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      activeFilter = pill.dataset.filter || "ALL";
      document.querySelectorAll(".filter-pill").forEach((p) => p.classList.remove("active"));
      pill.classList.add("active");
      renderFilteredLineItems();
      triggerHaptic(8);
    });
  });

  const copyBtn = document.getElementById("copyQuestionsBtn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const text =
        "Hi, quick questions on the repair estimate:\n" +
        questions.map((q, i) => `${i + 1}. ${q}`).join("\n");
      await navigator.clipboard.writeText(text);
      copyBtn.textContent = "COPIED ✓";
      triggerHaptic(15);
      setTimeout(() => (copyBtn.textContent = "COPY SCRIPT"), 2000);
    });
  }

  const copySummaryBtn = document.getElementById("copySummaryBtn");
  if (copySummaryBtn) {
    copySummaryBtn.addEventListener("click", async () => {
      const summaryText = [
        `TorqRay Quote Audit — ${audit.vehicle_detected || "Vehicle"}`,
        `Fairness Score: ${score}/100 (${(audit.verdict_badge || "").replaceAll("_", " ")})`,
        `Quoted: ${audit.currency || ""} ${fmtNum(totals.quoted_total)} | Fair Range: ${fmtNum(
          totals.fair_market_low
        )}–${fmtNum(totals.fair_market_high)} | Est. Savings: ${audit.currency || ""} ${fmtNum(
          totals.estimated_savings
        )}`,
        `Summary: ${audit.summary}`
      ].join("\n");
      await navigator.clipboard.writeText(summaryText);
      copySummaryBtn.textContent = "SUMMARY COPIED ✓";
      triggerHaptic(15);
      setTimeout(() => (copySummaryBtn.textContent = "COPY SUMMARY"), 2000);
    });
  }

  const printBtn = document.getElementById("printReportBtn");
  if (printBtn) {
    printBtn.addEventListener("click", () => window.print());
  }

  if (window.innerWidth < 1024) {
    resultsSection.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}

function renderFilterPill(value, label) {
  const isActive = activeFilter === value ? "active" : "";
  return `<button type="button" data-filter="${value}"
    class="filter-pill ${isActive} px-2.5 py-1 rounded-lg font-mono-hud text-[11px] text-zinc-300 hover:text-white transition">
    ${label}
  </button>`;
}

function renderFilteredLineItems() {
  const container = document.getElementById("lineItemsContainer");
  if (!container || !currentAudit) return;

  const cur = escapeHtml(currentAudit.currency || "");
  const allItems = currentAudit.line_items || [];
  const visible =
    activeFilter === "ALL" ? allItems : allItems.filter((item) => item.priority === activeFilter);

  if (!visible.length) {
    container.innerHTML = `<p class="font-mono-hud text-xs text-zinc-400 py-4 text-center">No items in this category.</p>`;
    return;
  }

  const priorityStyles = {
    SAFETY_CRITICAL: "bg-rose-500/15 text-rose-200 border-rose-400/35",
    DO_SOON: "bg-amber-500/15 text-amber-200 border-amber-400/35",
    OPTIONAL_OR_UPSELL: "bg-sky-500/15 text-sky-200 border-sky-400/35"
  };

  container.innerHTML = visible
    .map((item) => {
      const pStyle = priorityStyles[item.priority] || "bg-white/10 text-zinc-200 border-white/20";
      return `
        <div class="glass-subcard rounded-2xl p-4 space-y-2.5">
          <div class="flex items-start justify-between gap-3">
            <h4 class="font-semibold text-sm text-white leading-snug">${escapeHtml(item.item_name)}</h4>
            <span class="font-mono-hud font-bold text-sm text-white whitespace-nowrap">${cur} ${fmtNum(
        item.quoted_price
      )}</span>
          </div>
          <div class="flex flex-wrap items-center gap-1.5 font-mono-hud text-[10px]">
            <span class="px-2 py-0.5 rounded-md border font-semibold ${pStyle}">${escapeHtml(
        (item.priority || "").replaceAll("_", " ")
      )}</span>
            <span class="px-2 py-0.5 rounded-md bg-white/[0.06] border border-white/15 text-zinc-200">FAIR: ${cur} ${escapeHtml(
        item.fair_price_range
      )}</span>
            <span class="px-2 py-0.5 rounded-md bg-white/[0.05] border border-white/12 text-zinc-300">${escapeHtml(
        (item.pricing_flag || "").replaceAll("_", " ")
      )}</span>
          </div>
          <p class="text-xs text-zinc-300/85 leading-relaxed">${escapeHtml(item.explanation)}</p>
        </div>
      `;
    })
    .join("");
}

function animateCounter(el, target, durationMs) {
  if (!el) return;
  const start = performance.now();
  function frame(now) {
    const progress = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - progress, 3);
    el.textContent = String(Math.round(eased * target));
    if (progress < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function setPassActiveUi(active, statusLabel) {
  passStatusText.textContent = statusLabel;
  if (active) {
    togglePassBtn.textContent = "PRO ACTIVE";
    togglePassBtn.classList.add("border-emerald-400/50", "text-emerald-200", "bg-emerald-500/15");
  } else {
    togglePassBtn.textContent = "PRO PASS";
    togglePassBtn.classList.remove("border-emerald-400/50", "text-emerald-200", "bg-emerald-500/15");
  }
}

function triggerHaptic(pattern) {
  if (navigator.vibrate) {
    try {
      navigator.vibrate(pattern);
    } catch {}
  }
}

function fmtNum(n) {
  const num = Number(n);
  return Number.isFinite(num) ? num.toLocaleString() : "—";
}

function escapeHtml(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.classList.remove("hidden");
}

function hideError() {
  errorBox.classList.add("hidden");
}
