/* ==========================================================================
   PWA Helper compartido (GitHub Pages + Vite + local sin errores)
   - Registra ./sw.js únicamente en HTTPS o localhost
   - Gestiona prompt de instalación (beforeinstallprompt) y guía iOS Safari
   - Muestra indicador sutil cuando no hay conexión a internet
   ========================================================================== */
(function () {
  "use strict";

  const isSecureContextForSW =
    "serviceWorker" in navigator &&
    (location.protocol === "https:" ||
      location.hostname === "localhost" ||
      location.hostname === "127.0.0.1");

  if (isSecureContextForSW) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js", { scope: "./" }).catch(() => {
        // Silencioso para no interrumpir la experiencia si el entorno bloquea SW
      });
    });
  }

  let deferredPrompt = null;
  const ua = (navigator.userAgent || "").toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) && !window.MSStream;

  function isStandaloneMode() {
    return (
      window.matchMedia("(display-mode: standalone)").matches ||
      navigator.standalone === true
    );
  }

  function injectStyles() {
    if (document.getElementById("pwa-helper-styles")) return;
    const style = document.createElement("style");
    style.id = "pwa-helper-styles";
    style.textContent = `
      [data-pwa-install][hidden] { display: none !important; }
      .pwa-offline-pill {
        position: fixed;
        left: 16px;
        bottom: 16px;
        z-index: 90;
        display: inline-flex;
        align-items: center;
        gap: 8px;
        padding: 9px 14px;
        border-radius: 999px;
        background-color: #92400E;
        color: #FFFFFF;
        font-family: inherit;
        font-size: 0.8125rem;
        font-weight: 600;
        line-height: 1.25;
        max-width: calc(100vw - 32px);
        box-shadow: 0 8px 24px rgba(11, 42, 111, 0.22);
      }
      .pwa-offline-pill[hidden] { display: none !important; }
      .pwa-offline-dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background-color: #FFDD00;
        flex-shrink: 0;
      }
      .pwa-ios-backdrop {
        position: fixed;
        inset: 0;
        z-index: 100;
        background-color: rgba(11, 24, 52, 0.56);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 20px;
      }
      .pwa-ios-backdrop[hidden] { display: none !important; }
      .pwa-ios-dialog {
        width: 100%;
        max-width: 390px;
        background-color: #FFFFFF;
        color: #0B2A6F;
        border-radius: 20px;
        padding: 24px;
        box-shadow: 0 20px 50px rgba(11, 24, 52, 0.28);
        font-family: inherit;
      }
      .pwa-ios-title {
        margin: 0 0 8px;
        font-size: 1.125rem;
        font-weight: 700;
        color: #0B2A6F;
      }
      .pwa-ios-desc {
        margin: 0 0 16px;
        font-size: 0.9rem;
        line-height: 1.5;
        color: #566280;
      }
      .pwa-ios-steps {
        margin: 0 0 20px;
        padding: 0;
        list-style: none;
        display: flex;
        flex-direction: column;
        gap: 10px;
      }
      .pwa-ios-steps li {
        display: flex;
        align-items: flex-start;
        gap: 10px;
        font-size: 0.9rem;
        line-height: 1.4;
        color: #0B2A6F;
      }
      .pwa-ios-step-num {
        width: 24px;
        height: 24px;
        border-radius: 999px;
        background-color: #FFDD00;
        color: #0B2A6F;
        font-size: 0.8rem;
        font-weight: 800;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;
      }
      .pwa-ios-close {
        width: 100%;
        min-height: 44px;
        border: none;
        border-radius: 10px;
        background-color: #0B2A6F;
        color: #FFFFFF;
        font-family: inherit;
        font-size: 0.9rem;
        font-weight: 700;
        cursor: pointer;
      }
      .pwa-ios-close:hover {
        background-color: #082055;
      }
      @media (max-width: 720px) {
        .pwa-offline-pill {
          bottom: 78px;
          left: 14px;
          right: 14px;
          max-width: none;
          justify-content: center;
        }
      }
    `;
    document.head.appendChild(style);
  }

  function ensureOfflinePill() {
    let pill = document.getElementById("pwaOfflinePill");
    if (pill) return pill;
    pill = document.createElement("div");
    pill.id = "pwaOfflinePill";
    pill.className = "pwa-offline-pill";
    pill.setAttribute("role", "status");
    pill.setAttribute("aria-live", "polite");
    pill.hidden = navigator.onLine !== false;
    pill.innerHTML =
      '<span class="pwa-offline-dot" aria-hidden="true"></span>' +
      "<span>Sin conexión — usando datos guardados en este dispositivo</span>";
    document.body.appendChild(pill);
    return pill;
  }

  function ensureIOSModal() {
    let backdrop = document.getElementById("pwaIosBackdrop");
    if (backdrop) return backdrop;
    backdrop = document.createElement("div");
    backdrop.id = "pwaIosBackdrop";
    backdrop.className = "pwa-ios-backdrop";
    backdrop.setAttribute("role", "dialog");
    backdrop.setAttribute("aria-modal", "true");
    backdrop.setAttribute("aria-labelledby", "pwaIosTitle");
    backdrop.hidden = true;
    backdrop.innerHTML =
      '<div class="pwa-ios-dialog">' +
      '  <h2 class="pwa-ios-title" id="pwaIosTitle">Instalar en iPhone o iPad</h2>' +
      '  <p class="pwa-ios-desc">Agrega <strong>Mis Gastos</strong> a tu pantalla de inicio para abrirla como app y usarla sin conexión.</p>' +
      '  <ol class="pwa-ios-steps">' +
      '    <li><span class="pwa-ios-step-num">1</span><span>Toca el botón <strong>Compartir</strong> en la barra de Safari.</span></li>' +
      '    <li><span class="pwa-ios-step-num">2</span><span>Desliza hacia abajo y elige <strong>Agregar a pantalla de inicio</strong>.</span></li>' +
      '    <li><span class="pwa-ios-step-num">3</span><span>Pulsa <strong>Agregar</strong> en la esquina superior derecha.</span></li>' +
      "  </ol>" +
      '  <button type="button" class="pwa-ios-close" id="pwaIosCloseBtn">Entendido</button>' +
      "</div>";
    document.body.appendChild(backdrop);

    const closeBtn = backdrop.querySelector("#pwaIosCloseBtn");
    const close = () => {
      backdrop.hidden = true;
    };
    if (closeBtn) closeBtn.addEventListener("click", close);
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !backdrop.hidden) close();
    });
    return backdrop;
  }

  function updateInstallButtons() {
    const buttons = document.querySelectorAll("[data-pwa-install]");
    const installed = isStandaloneMode();
    const shouldShow = !installed && (Boolean(deferredPrompt) || isIOS);
    buttons.forEach((btn) => {
      btn.hidden = !shouldShow;
    });
  }

  async function handleInstallClick() {
    if (isStandaloneMode()) {
      updateInstallButtons();
      return;
    }

    if (deferredPrompt) {
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === "accepted") {
          deferredPrompt = null;
        }
      } catch {
        // Ignorar si el usuario cancela o el navegador rechaza
      }
      updateInstallButtons();
      return;
    }

    if (isIOS) {
      const modal = ensureIOSModal();
      modal.hidden = false;
    }
  }

  function initPWA() {
    injectStyles();
    const pill = ensureOfflinePill();

    const syncOnlineStatus = () => {
      pill.hidden = navigator.onLine !== false;
    };
    window.addEventListener("online", syncOnlineStatus);
    window.addEventListener("offline", syncOnlineStatus);
    syncOnlineStatus();

    document.querySelectorAll("[data-pwa-install]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const backupModal = document.getElementById("backupModalBackdrop");
        if (backupModal) backupModal.classList.remove("is-open");
        handleInstallClick();
      });
    });

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredPrompt = event;
      updateInstallButtons();
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      updateInstallButtons();
    });

    updateInstallButtons();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPWA);
  } else {
    initPWA();
  }
})();
