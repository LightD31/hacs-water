/**
 * hacs-water.js — fichier généré, ne pas éditer.
 *
 * Regroupe les cartes du dépôt en un seul module, HACS n'en téléchargeant qu'un
 * par dépôt et déclarant automatiquement sa ressource Lovelace.
 * Régénération : node tools/build-hacs-bundle.js
 *
 * Sources : cumulus-solaire-card.js, clim-solaire-card.js
 */

// ===== cumulus-solaire-card.js ===========================================
(() => {
/**
 * Cumulus Solaire Card
 *
 * Custom Lovelace card pour le sensor.cumulus_automation produit par
 * le flow Node-RED du cumulus solaire (planification au surplus).
 *
 * Répond à trois questions, dans l'ordre :
 *   1. Que se passe-t-il ?      état du flow, une phrase d'explication
 *   2. Assez d'eau chaude ?     ballon dessiné (eau chaude en haut, froide en
 *      bas), douches en réserve face à celles attendues
 *   3. Quand chauffe-t-il ?     prochaine plage, frise soleil + chauffes
 * Puis quatre tuiles (énergie du jour, réseau, hygiène, ballon solaire) et
 * trois panneaux : vacances, « Pourquoi ? » (chemin de décision), réglages
 * (verrouillés par défaut).
 *
 * Aucune dépendance hormis ha-icon (fourni par HA).
 */

const VERSION = '2.2.1';

console.info(
  `%c CUMULUS-SOLAIRE-CARD %c v${VERSION} `,
  'color: white; background: #1976d2; font-weight: 700; padding: 2px 6px; border-radius: 3px 0 0 3px;',
  'color: #1976d2; background: white; font-weight: 700; padding: 2px 6px; border: 1px solid #1976d2; border-radius: 0 3px 3px 0;',
);

const MODES = {
  'flow-silent':         { color: '#e53935', icon: 'mdi:lan-disconnect',            title: 'Flow muet',                 active: false },
  'disabled':            { color: '#9e9e9e', icon: 'mdi:robot-off',                 title: 'Automatisation désactivée', active: false },
  'manual-hold':         { color: '#8e24aa', icon: 'mdi:hand-back-right',           title: 'Pause, commande manuelle', active: false },
  'sensor-error':        { color: '#e53935', icon: 'mdi:thermometer-off',           title: 'Sonde HS, état maintenu',  active: false },
  'legionella-blocked':  { color: '#e53935', icon: 'mdi:alert-octagon-outline',     title: 'Anti-légionelle impossible', active: false },
  'legionella-critical': { color: '#e53935', icon: 'mdi:bacteria',                  title: 'Cycle anti-Legionella',     active: true  },
  'legionella-pending':  { color: '#fb8c00', icon: 'mdi:bacteria',                  title: 'Anti-légionelle en attente (HC)', active: false },
  'anti-injection':      { color: '#43a047', icon: 'mdi:transmission-tower-export', title: 'Charge du surplus solaire', active: true  },
  'legionella-due':      { color: '#fb8c00', icon: 'mdi:bacteria-outline',          title: 'Legionella à programmer',   active: false },
  'solcast-stale':       { color: '#757575', icon: 'mdi:cloud-off-outline',         title: 'Solcast périmé',            active: false },
  'forcing':             { color: '#fb8c00', icon: 'mdi:flash',                     title: 'Forçage dans la fenêtre',   active: true  },
  'heating':             { color: '#43a047', icon: 'mdi:water-boiler',              title: 'Chauffe au solaire',        active: true  },
  'floor':               { color: '#fb8c00', icon: 'mdi:shield-alert-outline',      title: 'Minimum garanti',           active: true  },
  'floor-ahead':         { color: '#43a047', icon: 'mdi:weather-sunset-down',       title: 'Anticipation de la nuit',   active: true  },
  'reserve':             { color: '#fb8c00', icon: 'mdi:shower-head',               title: 'Réserve de douches',        active: true  },
  'return':              { color: '#43a047', icon: 'mdi:home-import-outline',       title: 'Préparation du retour',     active: true  },
  'vacation':            { color: '#26a69a', icon: 'mdi:beach',                     title: 'Mode vacances',             active: false },
  'house-empty':         { color: '#757575', icon: 'mdi:home-off-outline',          title: 'Maison vide',               active: false },
  'sensor-grace':        { color: '#fb8c00', icon: 'mdi:thermometer-alert',         title: 'Sonde en attente, état maintenu', active: false },
  'storage':             { color: '#2e7d32', icon: 'mdi:transmission-tower-export', title: 'Stockage gratuit',          active: true  },
  'waiting':             { color: '#1e88e5', icon: 'mdi:weather-sunny-alert',       title: 'Attente du soleil',         active: false },
  'solar-upstream':      { color: '#26a69a', icon: 'mdi:solar-power-variant',       title: 'Eau fournie par le solaire amont', active: false },
  'target-reached':      { color: '#1e88e5', icon: 'mdi:check-circle-outline',      title: 'Cible atteinte',            active: false },
  'idle':                { color: '#1e88e5', icon: 'mdi:water-boiler-auto',         title: 'En attente',                active: false },
};

const DEFAULT_CONTROLS = {
  enabled:         { entity: 'input_boolean.cumulus_automation_enabled', label: 'Automatisation',     type: 'toggle' },
  vacation:        { entity: 'input_boolean.mode_vacances',              label: 'Mode vacances',      type: 'toggle', icon: 'mdi:beach',
                     optional: true },
  vacation_return: { entity: 'input_datetime.retour_vacances',           label: 'Retour de vacances', type: 'datetime', optional: true },
  target:          { entity: 'input_number.cumulus_target_temp',         label: 'Cible',              type: 'slider', icon: 'mdi:thermometer-check',
                     desc: "Atteinte au soleil seulement, sur les meilleurs créneaux d'ici demain soir" },
  min:             { entity: 'input_number.cumulus_min_temp',            label: 'Minimum',            type: 'slider', icon: 'mdi:thermometer-low',
                     desc: "Garanti : anticipé au bon soleil de la veille si la nuit doit y faire descendre, sinon au meilleur créneau avant d'y arriver, sur le réseau s'il le faut" },
  efficiency:      { entity: 'input_number.cumulus_efficiency',          label: 'Rendement',          type: 'slider', icon: 'mdi:percent-circle',
                     subtitleAttr: 'efficiency_learned', subtitleLabel: 'appris', subtitleUnit: '',
                     desc: "Valeur de départ, remplacée par le rendement appris après trois chauffes" },
  tank:            { entity: 'input_number.cumulus_tank_volume',         label: 'Volume ballon',      type: 'slider', icon: 'mdi:water-boiler',
                     optional: true,
                     desc: "Capacité thermique du ballon, base du calcul d'énergie à fournir" },
};

const CONTROL_ORDER = ['enabled', 'vacation', 'vacation_return', 'target', 'min', 'efficiency', 'tank'];

const nbsp = '\u202f';   // espace fine insécable, comme la carte clim
const num = (v, digits = 1) => (v == null || isNaN(v)) ? '—'
  : Number(v).toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const fmtW = (v, signed = false) => {
  if (v == null || isNaN(v)) return '—';
  const n = Math.round(v);
  return `${signed && n >= 0 ? '+' : ''}${n.toLocaleString('fr-FR').replace(/\s/g, nbsp)}${nbsp}W`;
};
const fmtT = (v, digits = 1) => (v == null || isNaN(v)) ? '—' : `${num(v, digits)}${nbsp}°C`;
const pad = (n) => String(n).padStart(2, '0');
const hhmm = (t) => { const d = new Date(t); return `${pad(d.getHours())}h${pad(d.getMinutes())}`; };
// « 17h27 », « demain 10h00 », « mer. 17h27 », « 3 janv. 17h27 »
const when = (t) => {
  const d = new Date(t), n = new Date();
  const days = Math.round((new Date(d.toDateString()) - new Date(n.toDateString())) / 86400000);
  const day = days === 0 ? '' : days === 1 ? 'demain ' : days === -1 ? 'hier '
    : d.toLocaleDateString('fr-FR', Math.abs(days) > 6 ? { day: 'numeric', month: 'short' } : { weekday: 'short' }) + ' ';
  return day + hhmm(t);
};
// Heure locale au format d'un champ datetime-local
const localIso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;

// Couleur de l'eau, du bleu (≤ 20 °C) au rouge (≥ 60 °C) en passant par l'orange.
// Teintes assez sombres pour que le texte blanc reste lisible.
const WATER = [[20, [42, 111, 181]], [38, [94, 98, 160]], [46, [196, 98, 16]], [60, [201, 52, 26]]];
const waterColor = (t) => {
  const i = WATER.findIndex(([x]) => t <= x);
  if (i === 0) return `rgb(${WATER[0][1]})`;
  if (i < 0) return `rgb(${WATER[WATER.length - 1][1]})`;
  const [x0, c0] = WATER[i - 1], [x1, c1] = WATER[i];
  return `rgb(${c0.map((c, k) => Math.round(c + (c1[k] - c) * (t - x0) / (x1 - x0)))})`;
};


class CumulusSolaireCard extends HTMLElement {
  static getStubConfig() {
    return { entity: 'sensor.cumulus_automation' };
  }

  static getConfigElement() {
    return document.createElement('cumulus-solaire-card-editor');
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error("Entité sensor.cumulus_automation requise");
    }
    // Merge controls
    const userControls = config.controls || {};
    const controls = {};
    for (const key of CONTROL_ORDER) {
      const def = DEFAULT_CONTROLS[key];
      const u = userControls[key];
      if (u === false || u === null) continue;
      if (typeof u === 'string') {
        controls[key] = { ...def, entity: u };
      } else if (u && typeof u === 'object') {
        controls[key] = { ...def, ...u };
      } else {
        controls[key] = { ...def };
      }
    }
    this._config = {
      forecast_entity: 'sensor.solcast_pv_forecast_previsions_pour_aujourd_hui',
      show_settings: 'collapsible',  // 'collapsible' | 'expanded' | false
      hero_switch: true,             // interrupteur d'automatisation dans l'en-tête
      lock: true,                    // réglages verrouillés jusqu'à déverrouillage
      lock_timeout: 30,              // s d'inactivité avant reverrouillage
      admin_only: false,             // lecture seule pour les non-administrateurs
      ...config,
      controls,
    };
    this._built = false;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._built) this._build();
    this._render();
    if (!this._tick) {
      this._tick = setInterval(() => this._render(), 30000);
    }
  }

  disconnectedCallback() {
    if (this._tick) {
      clearInterval(this._tick);
      this._tick = null;
    }
    clearTimeout(this._lockTimer);
    this._cancelConfirm();
    this._unlocked = false;
  }

  getCardSize() {
    return this._config.show_settings === 'expanded' ? 12 : 8;
  }

  // ---------- Build ----------

  _build() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>${this._css()}</style>
      <ha-card>
        <div class="header" id="header">
          <div class="state-icon" id="stateIcon"><ha-icon id="stateIconEl" icon="mdi:water-boiler-auto"></ha-icon></div>
          <div class="state-text">
            <div class="state-title" id="stateTitle">—</div>
            <div class="state-why" id="stateWhy"></div>
          </div>
          <label class="switch" id="heroSwitchWrap" title="Automatisation">
            <input type="checkbox" id="heroSwitch" aria-label="Automatisation">
            <span class="switch-track"><span class="switch-thumb"></span></span>
          </label>
        </div>
        <div class="hero-confirm" id="heroConfirm"></div>

        <div class="now" id="now">
          <svg class="tank" id="tank" viewBox="0 0 120 190" role="img">
            <defs>
              <clipPath id="csc-tank-clip"><rect x="12" y="12" width="96" height="160" rx="26"/></clipPath>
              <linearGradient id="csc-mix" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" id="mixTop"/><stop offset="100%" id="mixBottom"/>
              </linearGradient>
            </defs>
            <path class="tank-pipe" d="M38 4 V14 M82 4 V14 M42 172 V184 M78 172 V184"/>
            <g clip-path="url(#csc-tank-clip)">
              <rect id="tankCold" x="12" width="96"/>
              <rect id="tankMix"  x="12" width="96" fill="url(#csc-mix)"/>
              <rect id="tankHot"  x="12" width="96"/>
              <g class="bubbles"><circle cx="42" cy="146" r="3"/><circle cx="60" cy="146" r="2.2"/><circle cx="77" cy="146" r="2.7"/></g>
              <path class="coil" d="M34 160 q4.3 -12 8.6 0 t8.6 0 t8.6 0 t8.6 0 t8.6 0 t8.6 0"/>
            </g>
            <rect class="tank-shell" x="12" y="12" width="96" height="160" rx="26"/>
            <text class="tank-temp" id="tankTemp" x="60" y="62" text-anchor="middle">—</text>
            <text class="tank-sub"  id="tankSub"  x="60" y="80" text-anchor="middle"></text>
            <text class="tank-cold-label" id="tankColdLabel" x="60" text-anchor="middle"></text>
          </svg>
          <div class="supply">
            <div class="supply-label" id="supplyLabel"></div>
            <div class="supply-value"><span id="supplyNumber">—</span> <span class="supply-unit" id="supplyUnit"></span></div>
            <div class="heads" id="heads" aria-hidden="true"></div>
            <div class="verdict" id="verdict"><ha-icon id="verdictIcon"></ha-icon><span id="verdictText"></span></div>
            <div class="supply-foot" id="supplyFoot"></div>
          </div>
        </div>

        <div class="next" id="next">
          <div class="next-head">
            <ha-icon id="nextIcon" icon="mdi:clock-outline"></ha-icon>
            <div><span class="next-title" id="nextTitle"></span> <span class="next-sub" id="nextSub"></span></div>
          </div>
          <div class="timeline" id="timeline" tabindex="0" role="img">
            <svg id="timelineSvg"></svg>
            <div class="tip" id="tip"></div>
          </div>
          <div class="legend">
            <span><i class="key sun"></i>Soleil prévu</span>
            <span><i class="key heat"></i>Chauffe prévue</span>
            <span class="stale" id="stale"></span>
          </div>
        </div>

        <div class="tiles" id="tiles"></div>

        <div class="actions" id="actions">
          <button class="action" id="btnVacation" aria-expanded="false"><ha-icon icon="mdi:beach"></ha-icon><span>Vacances</span></button>
          <button class="action" id="btnWhy" aria-expanded="false"><ha-icon icon="mdi:help-circle-outline"></ha-icon><span>Pourquoi\u00a0?</span></button>
          <button class="action" id="btnSettings" aria-expanded="false"><ha-icon icon="mdi:tune-variant"></ha-icon><span>Réglages</span></button>
        </div>

        <div class="panel" id="panelVacation">
          <p class="panel-text" id="vacText"></p>
          <div class="vac-form">
            <label class="vac-date" id="vacDateWrap">Retour <span class="soft">(facultatif)</span>
              <input type="datetime-local" id="vacDate">
            </label>
            <button class="btn" id="vacSave">Changer la date</button>
            <button class="btn primary" id="vacToggle"></button>
          </div>
          <p class="panel-text warn" id="vacWarn"></p>
        </div>
        <div class="panel" id="panelWhy"></div>
        <div class="panel settings-content" id="settingsContent"></div>
      </ha-card>
    `;

    this._el = {};
    for (const el of this.shadowRoot.querySelectorAll('[id]')) this._el[el.id] = el;
    const e = this._el;

    // Tap sur l'état ou le ballon → pop-up « more-info »
    for (const zone of [e.header, e.now, e.tiles]) {
      zone.addEventListener('click', () => {
        const ev = new Event('hass-more-info', { bubbles: true, composed: true });
        ev.detail = { entityId: this._config.entity };
        this.dispatchEvent(ev);
      });
    }

    // Interrupteur d'automatisation. Hors du verrou des réglages, il est donc
    // gardé par une confirmation, dans les deux sens.
    e.heroSwitchWrap.addEventListener('click', (ev) => ev.stopPropagation());
    e.heroSwitch.addEventListener('change', () => {
      const ctrl = this._config.controls.enabled;
      const so = ctrl && this._hass.states[ctrl.entity];
      const isOn = !!so && so.state === 'on';
      e.heroSwitch.checked = isOn;   // l'interrupteur ne bouge qu'une fois confirmé
      if (!ctrl || !so || this._readOnly()) return;
      this._confirm(e.heroConfirm,
        isOn ? 'Couper l\'automatisation ? Le cumulus ne sera plus piloté.'
             : 'Réactiver l\'automatisation du cumulus ?',
        isOn ? 'Couper' : 'Activer',
        () => this._setToggle(ctrl.entity, !isOn));
    });

    // Panneaux, un seul ouvert à la fois
    this._panels = { vacation: [e.btnVacation, e.panelVacation], why: [e.btnWhy, e.panelWhy], settings: [e.btnSettings, e.settingsContent] };
    this._openPanel = null;
    for (const key of Object.keys(this._panels)) {
      this._panels[key][0].addEventListener('click', () => this._togglePanel(key));
    }
    if (this._config.show_settings === false || this._config.show_settings === 'expanded') {
      delete this._panels.settings;
      e.btnSettings.style.display = 'none';
      e.settingsContent.classList.toggle('open', this._config.show_settings === 'expanded');
    }

    e.vacToggle.addEventListener('click', () => this._vacationToggle());
    e.vacSave.addEventListener('click', () => this._vacationSaveDate());
    this._buildSettings();
    this._bindTimeline();
    this._built = true;
  }

  _togglePanel(key) {
    const open = this._openPanel === key ? null : key;
    this._openPanel = open;
    for (const [k, [btn, panel]] of Object.entries(this._panels)) {
      btn.setAttribute('aria-expanded', String(k === open));
      panel.classList.toggle('open', k === open);
    }
    if (open !== 'settings' && this._unlocked) this._relock();
    if (open === 'vacation') this._fillVacationDate();
  }

  _buildSettings() {
    const container = this._el.settingsContent;
    container.innerHTML = '';
    this._sliders = {};
    this._toggles = {};

    // Bandeau de verrou, contenu mis à jour par _applyLock()
    this._lockRow = document.createElement('div');
    this._lockRow.className = 'lock-row';
    container.appendChild(this._lockRow);
    this._lockRow.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-lock]');
      if (!btn) return;
      if (btn.dataset.lock === 'unlock') this._unlock();
      else this._relock();
    });

    for (const key of CONTROL_ORDER) {
      const ctrl = this._config.controls[key];
      if (!ctrl || key.startsWith('vacation')) continue;   // panneau Vacances

      if (ctrl.type === 'toggle') {
        const row = document.createElement('div');
        row.className = 'setting-row toggle-row';
        row.innerHTML = `
          <div class="setting-label">
            <ha-icon icon="${ctrl.icon || 'mdi:robot'}"></ha-icon>
            <span>${this._escape(ctrl.label)}</span>
          </div>
          <label class="switch">
            <input type="checkbox" data-key="${key}">
            <span class="switch-track"><span class="switch-thumb"></span></span>
          </label>
        `;
        container.appendChild(row);
        const input = row.querySelector('input');
        input.addEventListener('change', () => this._onToggleChange(ctrl, input.checked));
        this._toggles[key] = { input, ctrl };
      } else {
        const row = document.createElement('div');
        row.className = 'setting-row slider-row';
        row.innerHTML = `
          <div class="setting-header">
            <div class="setting-label">
              <ha-icon icon="${ctrl.icon || 'mdi:tune'}"></ha-icon>
              <span>${this._escape(ctrl.label)}</span>
            </div>
            <div class="setting-value">
              <span class="setting-value-main" data-key="${key}-val">—</span>
              <span class="setting-value-sub"  data-key="${key}-sub"></span>
            </div>
          </div>
          ${ctrl.desc ? `<div class="setting-desc">${this._escape(ctrl.desc)}</div>` : ''}
          <input type="range" class="slider" data-key="${key}" min="0" max="100" step="1" value="0">
        `;
        container.appendChild(row);
        const slider = row.querySelector('.slider');
        const valEl  = row.querySelector(`[data-key="${key}-val"]`);
        const subEl  = row.querySelector(`[data-key="${key}-sub"]`);

        // Drag tracking
        slider._dragging = false;
        const stopDrag = () => { slider._dragging = false; };
        slider.addEventListener('pointerdown', () => { slider._dragging = true; });
        slider.addEventListener('pointerup',     stopDrag);
        slider.addEventListener('pointercancel', stopDrag);
        slider.addEventListener('pointerleave',  stopDrag);

        // Glissé : affichage seul. Envoi au relâché uniquement, une valeur
        // intermédiaire (curseur tenu immobile) ne part jamais vers HA.
        slider.addEventListener('input', () => {
          if (this._locked()) return;
          this._armRelock();
          this._updateSliderFill(slider);
          valEl.textContent = this._formatSliderValue(slider, ctrl);
        });
        slider.addEventListener('change', () => {
          slider._dragging = false;
          if (this._locked()) return;
          this._armRelock();
          slider._sent = Number(slider.value);
          slider._sentUntil = Date.now() + 5000;
          this._onSliderChange(ctrl, slider._sent);
        });

        this._sliders[key] = { slider, valEl, subEl, ctrl };
      }
    }
  }

  // ---------- Render ----------

  _render() {
    if (!this._built) return;
    const e = this._el;
    const so = this._hass?.states?.[this._config.entity];
    if (!so) {
      e.stateTitle.textContent = 'Entité introuvable';
      e.stateWhy.textContent = this._config.entity;
      return;
    }
    const a = this._attrs = so.attributes || {};

    // Le flow publie chaque minute. Sensor figé : ce qui suit date de sa
    // dernière publication. 16 au 26 novembre 2026 : après un ré-import,
    // Node-RED publiait dans un doublon (sensor.cumulus_automation_2), la carte
    // est restée dix jours sur « Cible atteinte » pendant des chauffes.
    const silentSince = this._silentSince(a);
    const modeKey = silentSince ? 'flow-silent' : this._mode(a);
    const m = MODES[modeKey];
    this.style.setProperty('--csc-accent', m.color);
    e.header.classList.toggle('alert', m.color === '#e53935');
    for (const el of [e.now, e.next, e.tiles]) el.classList.toggle('frozen', !!silentSince);
    e.stateIcon.classList.toggle('active', m.active);
    e.stateIconEl.setAttribute('icon', m.icon);
    e.stateTitle.textContent = silentSince ? m.title : (so.state || m.title);
    e.stateWhy.textContent = silentSince
      ? `Aucune publication du flow depuis ${when(silentSince)} : flow arrêté, ou sensor publié sous un autre nom (doublon « _2 » après un ré-import). Affichage figé.`
      : this._why(a);

    this._renderHeroSwitch();
    this._renderTank(a);
    this._renderSupply(a);
    this._renderNext(a);
    this._renderTimeline(a);
    this._renderTiles(a);
    this._renderVacation(a);
    this._renderWhy(a);
    this._renderSettings(a);
  }

  // Le « bon soleil » vaut minuit quand la prévision n'en contient aucun
  _sunReturn(a) {
    if (!a.sun_return) return null;
    const d = new Date(a.sun_return);
    return d.getHours() >= 5 && d.getHours() < 21 && d.getTime() > Date.now() ? a.sun_return : null;
  }

  // Une phrase : ce que fait le flow et pour quoi
  _why(a) {
    const lead = (Array.isArray(a.plans) ? a.plans : []).find(p => p.id === a.lead_plan);
    if (a.rule === undefined) return a.reason || '';   // flow antérieur à la planification
    if (a.enabled === false) return 'Le cumulus n\'est plus piloté';
    if (a.manual_hold_active) return 'Interrupteur actionné à la main'
      + (a.manual_hold_until ? `, reprise automatique à ${hhmm(a.manual_hold_until)}` : '');
    if (a.legionella_blocked) return 'Le thermostat du ballon coupe avant 60 °C : le régler plus haut';
    if (a.rule === 'sensor_grace') return 'Sonde momentanément indisponible, état maintenu 5 min';
    if (a.degraded_sonde) return 'Sonde du ballon en panne'
      + (a.sonde_down_hours > 0 ? ` depuis ${a.sonde_down_hours} h` : '') + ' : seul le surplus solaire chauffe l\'eau';
    if (a.legionella_critical) return 'Plus de 10 jours sans 60 °C : cycle d\'hygiène immédiat';
    if (a.solar_covers_target === true && a.desired !== 'on') return `Le ballon solaire fournit déjà l'eau à ${num(a.solar_upstream_temp, 0)} °C`;
    if (a.rule === 'vacation') return a.vacation_return
      ? `Seul le surplus solaire chauffe l'eau, prête pour ${when(a.vacation_return)}`
      : 'Seul le surplus solaire chauffe l\'eau, reprise à la première arrivée';
    if (a.rule === 'house_empty') return 'Personne depuis plus de 24 h : seul le surplus solaire chauffe l\'eau';
    const night = this._sunReturn(a) ? ` avant le soleil (${when(this._sunReturn(a))})` : ' avant le prochain soleil';
    switch (lead && lead.id) {
      case 'storage': return 'Le surplus solaire, qui partirait au réseau, est stocké en eau chaude';
      case 'floor': return `L'eau approche du minimum de ${num(a.min_temp, 0)} °C`;
      case 'floor_ahead': return lead.for_showers
        ? `De quoi couvrir les douches attendues${night}`
        : `Sans appoint, l'eau passerait sous ${num(a.stop_temp, 0)} °C${night}`;
      case 'reserve': return `Le ballon ne couvre pas les douches attendues${night}`;
      case 'return': return `Eau chaude pour votre retour, ${when(a.vacation_return || lead.deadline)}`;
      case 'legionella': return a.sun_up === false && a.desired !== 'on'
        ? 'Cycle d\'hygiène à 60 °C, reprise au lever du soleil'
        : 'Cycle d\'hygiène : l\'eau monte à 60 °C au moins tous les 10 jours';
      case 'comfort': return a.desired === 'on' ? `Le soleil chauffe l'eau vers ${num(a.reach_for, 0)} °C`
        : `Le meilleur soleil est attendu pour chauffer vers ${num(a.reach_for, 0)} °C`;
      case undefined: return 'L\'eau est assez chaude';
      default: return a.reason || '';
    }
  }

  _heating(a) {
    return a.current_switch === 'on' && a.thermostat_tripped !== true;
  }

  // ---------- Ballon ----------

  // L'eau chaude est en haut, l'eau froide entre par le bas. La part chaude
  // vient du bilan du flow (moyenne du ballon) ; sans capteur de douches, elle
  // est inconnue et le ballon est dessiné d'un seul tenant.
  _renderTank(a) {
    const e = this._el;
    const TOP = 12, H = 160;
    const temp = a.water_temp != null && a.temp_sensor_available !== false ? Number(a.water_temp) : null;
    const inlet = Number(a.inlet_temp ?? a.solar_upstream_temp ?? 15);
    let hot = 1;
    if (temp != null && a.shower_aware === true && a.tank_mean_temp != null && temp - inlet > 5) {
      hot = Math.max(0, Math.min(1, (Number(a.tank_mean_temp) - inlet) / (temp - inlet)));
      if (hot > 0.93) hot = 1;   // écart de mesure, pas une vraie couche froide
    }
    const mixH = hot < 1 ? 14 : 0;
    const hotH = Math.max(0, H * hot - mixH / 2);
    const set = (el, y, h) => { el.setAttribute('y', y.toFixed(1)); el.setAttribute('height', Math.max(0, h).toFixed(1)); };
    set(e.tankHot, TOP, hotH);
    set(e.tankMix, TOP + hotH, mixH);
    set(e.tankCold, TOP + hotH, H - hotH);
    const hotColor = temp == null ? '#8a8a8a' : waterColor(temp);
    const coldColor = waterColor(inlet);
    e.tankHot.setAttribute('fill', hotColor);
    e.tankCold.setAttribute('fill', coldColor);
    e.mixTop.setAttribute('stop-color', hotColor);
    e.mixBottom.setAttribute('stop-color', coldColor);
    e.tank.classList.toggle('heating', this._heating(a));
    e.tankTemp.textContent = temp != null ? `${num(temp, 0)}°` : '—';
    e.tankSub.textContent = temp == null ? 'sonde muette' : this._heating(a) ? `vers ${num(a.reach_for ?? a.target_temp, 0)}°` : 'en haut';
    if (hot === 1 && temp != null && !this._heating(a)) e.tankSub.textContent = '';
    // Étiquette de la zone froide, entre la limite et la résistance
    const room = TOP + H - 28 - (TOP + hotH + mixH);
    e.tankColdLabel.textContent = hot < 1 && room > 14 ? `froid ${num(inlet, 0)}°` : '';
    e.tankColdLabel.setAttribute('y', (TOP + hotH + mixH + Math.min(room, 40) / 2 + 5).toFixed(1));
    e.tank.setAttribute('aria-label', temp == null ? 'Sonde du ballon indisponible'
      : `Ballon : eau à ${num(temp, 0)} degrés${hot < 1 ? `, ${Math.round(hot * 100)} % chaude` : ''}`);
  }

  // ---------- Y a-t-il assez d'eau chaude ? ----------

  _renderSupply(a) {
    const e = this._el;
    const temp = a.water_temp != null && a.temp_sensor_available !== false ? Number(a.water_temp) : null;
    const verdict = (icon, tone, text) => {
      e.verdictIcon.setAttribute('icon', icon);
      e.verdict.className = `verdict ${tone}`;
      e.verdictText.textContent = text;
    };
    const foot = [];
    const aware = a.shower_aware === true && a.showers_left != null;
    e.heads.style.display = aware ? '' : 'none';

    if (aware) {
      // Demi-douches partout, pour que nombre, pommeaux et verdict s'accordent
      const half = (v) => Math.round(Number(v) * 2) / 2;
      const left = half(a.showers_left);
      const need = a.showers_expected != null ? half(a.showers_expected) : null;
      e.supplyLabel.textContent = 'Eau chaude pour';
      e.supplyNumber.textContent = left < 0.5 ? '0' : num(left, left % 1 ? 1 : 0);
      e.supplyUnit.textContent = left >= 2 ? 'douches' : 'douche';

      // Pommeaux gris : ce qui manque pour les douches attendues
      const n = Math.min(8, Math.max(1, Math.ceil(left), Math.ceil(need || 0)));
      e.heads.innerHTML = Array.from({ length: n }, (_, i) => {
        const fill = Math.max(0, Math.min(1, left - i));
        return `<span class="head"><ha-icon icon="mdi:shower-head"></ha-icon>`
          + `<span class="head-fill" style="width:${fill * 100}%"><ha-icon icon="mdi:shower-head"></ha-icon></span></span>`;
      }).join('');

      const by = this._sunReturn(a) ? `d'ici ${when(this._sunReturn(a))}` : 'd\'ici le prochain soleil';
      if (a.vacation_active || a.house_empty) verdict('mdi:home-off-outline', 'soft', a.vacation_active ? 'Mode vacances, aucune douche attendue' : 'Maison vide, aucune douche attendue');
      else if (need == null) {
        // Le flow ne compte les douches attendues que de jour, pour préparer la
        // nuit : soleil couché, seul le rythme habituel est connu.
        const day = Number(a.showers_per_person) * Number(a.people_home);
        if (day > 0) verdict(left >= day ? 'mdi:check-circle' : 'mdi:information-outline', left >= day ? 'good' : 'soft',
          `Rythme habituel : ${num(day)} douche${day >= 2 ? 's' : ''} par jour`);
        else verdict('mdi:information-outline', 'soft', 'Besoin de la nuit inconnu');
      }
      else if (need === 0) verdict('mdi:check-circle', 'good', 'Aucune douche attendue ' + by);
      else {
        const s = need >= 2 ? 's' : '';
        const wanted = `${num(need, need % 1 ? 1 : 0)} douche${s} attendue${s} ${by}`;
        if (left > need) verdict('mdi:check-circle', 'good', `Assez : ${wanted}`);
        else if (left === need) verdict('mdi:check-circle', 'good', `Juste assez : ${wanted}`);
        else verdict('mdi:alert', left < 1 ? 'bad' : 'warn', `Pas assez : ${wanted}`);
      }
      if (a.shower_now) foot.push(['mdi:shower', 'douche en cours']);
      else foot.push(['mdi:shower', a.showers_today > 0
        ? `${a.showers_today} aujourd'hui` + (a.last_shower_at ? `, dernière à ${hhmm(a.last_shower_at)}` : '') : 'aucune aujourd\'hui']);
    } else {
      e.supplyLabel.textContent = 'Eau du ballon';
      e.supplyNumber.textContent = temp != null ? num(temp, 1) : '—';
      e.supplyUnit.textContent = '°C';
      if (temp == null) verdict('mdi:thermometer-off', 'bad', 'Sonde du ballon indisponible');
      else if (temp < Number(a.min_temp)) verdict('mdi:alert', 'bad', `Sous le minimum de ${num(a.min_temp, 0)} °C`);
      else if (temp < Number(a.target_temp)) verdict('mdi:check-circle', 'good', `Au-dessus du minimum de ${num(a.min_temp, 0)} °C`);
      else verdict('mdi:check-circle', 'good', `Cible de ${num(a.target_temp, 0)} °C atteinte`);
    }
    if (a.people_home != null) foot.push(['mdi:account', a.people_home > 0
      ? `${a.people_home} à la maison` : 'personne à la maison']);
    e.supplyFoot.innerHTML = foot.map(([icon, t]) => `<span><ha-icon icon="${icon}"></ha-icon>${this._escape(t)}</span>`).join('');
  }

  // ---------- Prochaine chauffe ----------

  // Créneaux de 30 min regroupés en plages continues
  _blocks(a) {
    const SLOT = 30 * 60000;
    if (a.rule === undefined) {   // flow antérieur : fenêtre unique
      return a.window_start && a.window_end
        ? [{ from: new Date(a.window_start).getTime(), to: new Date(a.window_end).getTime() }] : [];
    }
    const out = [];
    const ts = (Array.isArray(a.planned_slots) ? a.planned_slots : [])
      .map(s => new Date(s).getTime()).filter(t => !isNaN(t)).sort((x, y) => x - y);
    for (const t of ts) {
      const last = out[out.length - 1];
      if (last && t <= last.to) last.to = Math.max(last.to, t + SLOT);
      else out.push({ from: t, to: t + SLOT });
    }
    return out.filter(b => b.to > Date.now());
  }

  _renderNext(a) {
    const e = this._el;
    const lead = (Array.isArray(a.plans) ? a.plans : []).find(p => p.id === a.lead_plan);
    const blocks = this._blocks(a);
    const set = (icon, title, sub) => {
      e.nextIcon.setAttribute('icon', icon);
      e.nextTitle.textContent = title;
      e.nextSub.textContent = sub || '';
    };
    const need = Number(a.need_kwh || (lead && lead.need_kwh) || 0);
    const grid = Number((lead && lead.grid_kwh) || 0);
    const energy = need > 0 ? `${num(need)} kWh, ${grid < 0.05 ? 'tout solaire' : grid > need * 0.95 ? 'sur le réseau' : `dont ${num(grid)} du réseau`}` : '';

    if (this._heating(a)) set('mdi:fire', 'Chauffe en cours', energy && `reste ${energy}`);
    else if (a.enabled === false) set('mdi:robot-off', 'Aucune chauffe pilotée', 'automatisation coupée');
    else if (a.manual_hold_active) set('mdi:hand-back-right', 'Pilotage en pause', a.manual_hold_until ? `jusqu'à ${hhmm(a.manual_hold_until)}` : '');
    else if (blocks.length) {
      const b = blocks[0];
      const now = b.from <= Date.now();
      set('mdi:clock-outline', now ? `Chauffe prévue d'ici ${hhmm(b.to)}` : `Prochaine chauffe ${when(b.from)} – ${hhmm(b.to)}`,
        (now && lead && lead.threshold_w > 0 ? 'dès que le soleil suffit' : '') || energy);
    } else if (a.vacation_active && a.vacation_return) set('mdi:beach', `Chauffe avant ${when(a.vacation_return)}`, 'pour le retour');
    else set('mdi:check', 'Aucune chauffe prévue', 'seul un surplus solaire en lancerait une');
  }

  // ---------- Frise soleil + chauffes ----------

  _sunPoints(a) {
    const field = a.forecast_field || 'pv_estimate';
    const pts = new Map();
    for (const id of [this._config.forecast_entity, this._config.forecast_entity_tomorrow]) {
      for (const s of (id && this._hass.states[id]?.attributes?.detailedForecast) || []) {
        const t = new Date(s.period_start).getTime();
        if (!isNaN(t)) pts.set(t, Number(s[field] || 0));
      }
    }
    return [...pts].map(([t, kw]) => ({ t, kw })).sort((x, y) => x.t - y.t);
  }

  _renderTimeline(a) {
    const e = this._el;
    const W = Math.max(240, Math.round(e.timeline.clientWidth || 400));
    const TOP = 20, SUN = 62, LANE = TOP + SUN + 5, LANE_H = 9, H = LANE + LANE_H + 18;
    const now = Date.now();
    const midnight = (n) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + n); return d.getTime(); };
    const all = this._sunPoints(a);
    // Deux jours connus : de maintenant à demain soir. Sinon la journée entière.
    const two = all.some(p => p.t >= midnight(1));
    const t0 = two ? Math.max(midnight(0), now - 2 * 3600000) : midnight(0);
    const t1 = midnight(two ? 2 : 1);
    const x = (t) => (t - t0) / (t1 - t0) * W;
    const pts = all.filter(p => p.t >= t0 - 1800000 && p.t < t1);
    // Échelle d'au moins 1 kW : un jour gris doit avoir l'air gris
    const max = Math.max(1, ...pts.map(p => p.kw));
    const y = (kw) => TOP + SUN - kw / max * SUN;
    const blocks = this._blocks(a);
    this._frise = { t0, t1, W, pts, blocks, TOP, bottom: LANE + LANE_H };

    const out = [];
    const days = two ? [0, 1] : [0];
    for (const d of days) {
      const from = Math.max(t0, midnight(d));
      const kwh = pts.filter(p => p.t >= midnight(d) && p.t < midnight(d + 1) && p.t + 1800000 > (d === 0 ? now : 0))
        .reduce((s, p) => s + p.kw / 2, 0);
      const label = d === 0 ? `Aujourd'hui${two ? '' : ` · reste ${num(kwh)} kWh`}` : `Demain · ${num(kwh)} kWh de soleil`;
      if (d > 0) out.push(`<line class="day" x1="${x(from).toFixed(1)}" x2="${x(from).toFixed(1)}" y1="4" y2="${LANE + LANE_H}"/>`);
      const span = x(midnight(d + 1)) - x(from);
      if (span > label.length * 5.6) out.push(`<text class="day-label" x="${(x(from) + (d ? 6 : 0)).toFixed(1)}" y="12">${label}</text>`);
    }
    if (pts.length > 1) {
      const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t + 900000).toFixed(1)} ${y(p.kw).toFixed(1)}`).join('');
      const base = TOP + SUN;
      out.push(`<path class="sun-area" d="${line}L${x(pts[pts.length - 1].t + 900000).toFixed(1)} ${base}L${x(pts[0].t + 900000).toFixed(1)} ${base}Z"/>`);
      out.push(`<path class="sun-line" d="${line}"/>`);
    } else out.push(`<text class="empty" x="${W / 2}" y="${TOP + SUN / 2}" text-anchor="middle">Prévision solaire indisponible</text>`);
    out.push(`<line class="base" x1="0" x2="${W}" y1="${TOP + SUN + 0.5}" y2="${TOP + SUN + 0.5}"/>`);
    out.push(`<rect class="lane" x="0" y="${LANE}" width="${W}" height="${LANE_H}" rx="4.5"/>`);
    for (const b of blocks) {
      const x0 = Math.max(0, x(b.from)), x1 = Math.min(W, x(b.to));
      if (x1 > x0) out.push(`<rect class="heat" x="${x0.toFixed(1)}" y="${LANE}" width="${Math.max(5, x1 - x0).toFixed(1)}" height="${LANE_H}" rx="4"/>`);
    }
    for (let t = t0 - (t0 - midnight(0)) % 3600000; t < t1; t += 3600000) {
      const h = new Date(t).getHours();
      if (h % 6 || x(t) < 10 || x(t) > W - 12) continue;
      out.push(`<text class="hour" x="${x(t).toFixed(1)}" y="${H - 5}" text-anchor="middle">${h} h</text>`);
    }
    out.push(`<line class="nowline" x1="${x(now).toFixed(1)}" x2="${x(now).toFixed(1)}" y1="${TOP - 2}" y2="${LANE + LANE_H}"/>`);
    out.push('<line class="cross" id="cross" y1="0" y2="0" style="display:none"/>');

    e.timelineSvg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    e.timelineSvg.style.height = `${H}px`;
    e.timelineSvg.innerHTML = out.join('');
    e.timeline.setAttribute('aria-label', `Soleil prévu et chauffes. ${e.nextTitle.textContent}`);
    e.stale.textContent = a.solcast_stale === true ? `Prévision vieille de ${a.solcast_age_hours ?? '?'} h` : '';
    if (this._tipT != null) this._showTip(this._tipT);
  }

  _bindTimeline() {
    const el = this._el.timeline;
    const at = (ev) => {
      const r = el.getBoundingClientRect();
      const f = this._frise;
      if (f && r.width) this._showTip(f.t0 + (ev.clientX - r.left) / r.width * (f.t1 - f.t0));
    };
    const hide = () => this._showTip(null);
    el.addEventListener('pointermove', at);
    el.addEventListener('pointerdown', at);
    el.addEventListener('pointerleave', hide);
    el.addEventListener('blur', hide);
    el.addEventListener('keydown', (ev) => {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
      if (!step) return;
      ev.preventDefault();
      this._showTip((this._tipT ?? Date.now()) + step * 1800000);
    });
    if (typeof ResizeObserver !== 'undefined') {
      if (this._resize) this._resize.disconnect();
      this._resize = new ResizeObserver(() => {
        const w = Math.round(el.clientWidth);
        if (w && this._frise && w !== this._frise.W && this._attrs) this._renderTimeline(this._attrs);
      });
      this._resize.observe(el);
    }
  }

  _showTip(t) {
    const f = this._frise, tip = this._el.tip, cross = this.shadowRoot.getElementById('cross');
    if (t == null || !f || !f.pts.length) {
      this._tipT = null;
      tip.style.display = 'none';
      if (cross) cross.style.display = 'none';
      return;
    }
    const first = f.pts[0].t, last = f.pts[f.pts.length - 1].t;
    const slot = Math.max(first, Math.min(last, Math.floor(t / 1800000) * 1800000));
    const p = f.pts.find(q => q.t === slot);
    this._tipT = slot;
    const cx = (slot + 900000 - f.t0) / (f.t1 - f.t0) * f.W;
    cross.setAttribute('x1', cx); cross.setAttribute('x2', cx);
    cross.setAttribute('y1', f.TOP); cross.setAttribute('y2', f.bottom);
    cross.style.display = '';
    const heat = f.blocks.some(b => slot < b.to && slot + 1800000 > b.from);
    tip.textContent = `${when(slot)} · ${p ? this._fmtKw(p.kw) : '—'}${heat ? ' · chauffe prévue' : ''}`;
    tip.style.display = 'block';
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(0, Math.min(f.W - w, cx - w / 2))}px`;
  }

  // ---------- Tuiles ----------

  _renderTiles(a) {
    const tiles = [];
    const watts = (v) => fmtW(Math.abs(Number(v) || 0));

    if (a.heat_kwh_today != null) {
      const kwh = Number(a.heat_kwh_today), share = a.solar_share_today;
      tiles.push({ icon: 'mdi:water-boiler', label: 'Chauffe du jour', value: `${num(kwh)} kWh`,
        bar: kwh > 0 && share != null ? share : null,
        sub: kwh > 0 && share != null ? `${share} % solaire` : 'rien consommé' });
    }
    if (a.potential_surplus != null || a.grid_power != null) {
      // grid_power > 0 : soutirage
      const grid = a.grid_power != null ? Number(a.grid_power) : -Number(a.potential_surplus);
      tiles.push({ icon: grid > 20 ? 'mdi:transmission-tower-import' : 'mdi:transmission-tower-export',
        label: grid > 20 ? 'Pris au réseau' : 'Surplus solaire', value: watts(grid),
        sub: `soleil ${watts(a.solar_power)}` + (a.house_consumption != null ? ` · maison ${watts(a.house_consumption)}` : '') });
    }
    if (a.days_since_high_temp != null) {
      const d = Math.floor(Number(a.days_since_high_temp));
      const ago = d <= 0 ? 'aujourd\'hui' : d === 1 ? 'hier' : `il y a ${d} j`;
      const late = a.legionella_critical || a.legionella_blocked;
      tiles.push({ icon: late || a.legionella_due ? 'mdi:bacteria' : 'mdi:shield-check', tone: late ? 'bad' : a.legionella_due ? 'warn' : 'good',
        label: 'Anti-légionelle', value: a.legionella_blocked ? 'Bloqué' : late ? 'En retard' : a.legionella_due ? 'À faire' : 'À jour',
        sub: a.legionella_due && a.legionella_deadline ? `avant ${when(a.legionella_deadline)}` : `60 °C atteint ${ago}` });
    }
    if (a.solar_upstream_temp != null) {
      tiles.push({ icon: 'mdi:solar-power-variant', label: 'Ballon solaire', value: `${num(a.solar_upstream_temp, 0)} °C`,
        sub: a.solar_covers_target ? 'fournit l\'eau chaude' : 'alimente ce ballon' });
    }
    this._el.tiles.innerHTML = tiles.map(t => `
      <div class="tile ${t.tone || ''}">
        <div class="tile-label"><ha-icon icon="${t.icon}"></ha-icon>${this._escape(t.label)}</div>
        <div class="tile-value">${this._escape(t.value)}</div>
        ${t.bar != null ? `<div class="meter"><span style="width:${Math.max(0, Math.min(100, t.bar))}%"></span></div>` : ''}
        <div class="tile-sub">${this._escape(t.sub)}</div>
      </div>`).join('');
  }

  // ---------- Vacances ----------

  _vacationStates() {
    const c = this._config.controls;
    return { sw: c.vacation && this._hass.states[c.vacation.entity],
      ret: c.vacation_return && this._hass.states[c.vacation_return.entity] };
  }

  _renderVacation(a) {
    const e = this._el;
    const { sw, ret } = this._vacationStates();
    e.btnVacation.style.display = sw ? '' : 'none';
    if (!sw) { e.panelVacation.classList.remove('open'); return; }
    const on = sw.state === 'on', ro = this._readOnly();
    e.btnVacation.classList.toggle('on', on);
    e.vacDateWrap.style.display = ret ? '' : 'none';
    e.vacSave.style.display = on && ret ? '' : 'none';
    e.vacToggle.textContent = on ? 'Je suis rentré' : 'Je pars';
    for (const el of [e.vacDate, e.vacSave, e.vacToggle]) el.disabled = ro;
    e.vacText.textContent = !on
      ? 'À activer en partant, pas la veille : l\'eau n\'est plus tenue au chaud. Avec une date de retour, elle est prête à l\'heure dite ; sans date, elle chauffe à la première arrivée.'
      : a.vacation_active === true
        ? (a.vacation_return ? `En vacances. Eau chaude prête pour ${when(a.vacation_return)}.`
          : 'En vacances, sans date de retour. L\'eau chauffera à la première arrivée : compter quelques heures.')
        : a.vacation_on === true ? 'Retour détecté, la chauffe a repris. Le mode peut être éteint.'
          : 'Activé, pris en compte dans la minute.';
    // Carte et flow se mettent à jour séparément
    e.vacWarn.textContent = ro ? 'Réservé aux administrateurs.'
      : a.vacation_on === undefined ? 'Sans effet pour l\'instant : le flow Node-RED installé ne connaît pas encore ce mode.' : '';
  }

  // Date de l'helper proposée seulement si elle est à venir
  _fillVacationDate() {
    const { ret } = this._vacationStates();
    const v = ret && /^\d{4}-\d\d-\d\d[ T]\d\d:\d\d/.test(ret.state) ? ret.state.slice(0, 16).replace(' ', 'T') : '';
    this._el.vacDate.value = v > localIso(new Date()) ? v : '';
  }

  _sendReturn(value) {
    return this._hass.callService('input_datetime', 'set_datetime', {
      entity_id: this._config.controls.vacation_return.entity,
      datetime: `${value.replace('T', ' ')}:00`,
    });
  }

  async _vacationSaveDate() {
    if (this._readOnly()) return;
    const v = this._el.vacDate.value;
    if (!v || v <= localIso(new Date())) {
      this._el.vacWarn.textContent = 'Choisir une date à venir.';
      return;
    }
    await this._sendReturn(v);
  }

  async _vacationToggle() {
    const { sw, ret } = this._vacationStates();
    if (!sw || this._readOnly()) return;
    const on = sw.state === 'on';
    if (!on && ret) {
      const v = this._el.vacDate.value, now = localIso(new Date());
      if (v && v <= now) { this._el.vacWarn.textContent = 'La date de retour est déjà passée.'; return; }
      // Date d'abord, interrupteur ensuite : le flow les lit ensemble. Sans date,
      // une date future oubliée dans l'helper est neutralisée (passée = ignorée).
      if (v) await this._sendReturn(v);
      else if (ret.state.slice(0, 16).replace(' ', 'T') > now) await this._sendReturn(now);
    }
    this._setToggle(this._config.controls.vacation.entity, !on);
  }

  // ---------- Pourquoi ? ----------

  _renderWhy(a) {
    const rows = [];
    for (const p of (Array.isArray(a.plans) ? a.plans : [])) {
      if (p.id === 'storage') continue;
      rows.push([p.label, `${num(p.need_kwh || 0)} kWh`
        + (p.threshold_w > 0 ? ` dès ${fmtW(p.threshold_w)} de surplus` : p.daylight_only ? ' de jour' : ' immédiat')
        + (p.deadline ? `, avant ${when(p.deadline)}` : '')]);
    }
    if (a.shower_aware && a.shower_kwh != null) rows.push(['Une douche', `${num(a.shower_kwh)} kWh`
      + (a.shower_litres != null ? `, ${num(a.shower_litres, 0)} L à 40 °C` : '')]);
    if (a.shower_aware && a.showers_per_person != null) rows.push(['Rythme', `${num(a.showers_per_person)} douche/j par personne`]);
    if (a.shower_aware && a.tank_mean_temp != null) rows.push(['Moyenne du ballon', fmtT(a.tank_mean_temp, 0)]);
    if (a.efficiency != null) rows.push(['Rendement', `${Math.round(a.efficiency * 100)} % (${a.efficiency_source || '?'})`]);
    if (a.decay_c_per_h != null) rows.push(['Refroidissement', `${num(a.decay_c_per_h, 2)} °C/h`]);
    if (a.base_load_w != null) rows.push(['Consommation de fond', fmtW(a.base_load_w)]);
    if (a.solcast_bias_today != null) rows.push(['Correction Solcast', `×${num(a.solcast_bias_today, 2)} aujourd'hui, ×${num(a.solcast_bias_long, 2)} demain`]);
    if (a.day_after_forecast_kwh != null) rows.push(['Soleil après-demain', `${num(a.day_after_forecast_kwh)} kWh`]);
    const icons = { fired: 'mdi:arrow-right-bold-circle', pass: 'mdi:check', skip: 'mdi:minus' };
    this._el.panelWhy.innerHTML = `
      ${a.reason ? `<p class="panel-text">${this._escape(a.reason)}</p>` : ''}
      <div class="panel-title">Chemin de décision</div>
      ${this._decisionLadder(a).map(s => `
        <div class="ladder-row st-${s.status}${s.warn ? ' warn' : ''}">
          <ha-icon icon="${icons[s.status]}"></ha-icon>
          <span>${this._escape(s.label)}</span><span class="ladder-note">${this._escape(s.note || '')}</span>
        </div>`).join('')}
      <div class="panel-title">Plans et valeurs apprises</div>
      ${rows.map(([k, v]) => `<div class="detail-row"><span>${this._escape(k)}</span><span>${this._escape(v)}</span></div>`).join('')}`;
  }

  /**
   * Reconstruit le chemin de décision du flow (priorités descendantes).
   * La première règle qui "tire" est l'état terminal — les suivantes sont
   * court-circuitées. Tout est dérivé des attributs du sensor.
   */
  _decisionLadder(a) {
    if (Array.isArray(a.decision_path) && a.decision_path.length) {
      return a.decision_path.map(s => ({
        label: s.label,
        note: s.detail || '',
        warn: s.id === 'sensor' && s.status === 'hit',
        status: s.status === 'hit' ? 'fired' : s.status === 'pass' ? 'pass' : 'skip',
      }));
    }
    const tempOk = a.temp_sensor_available !== false;
    const antiInj = (a.anti_injection_useful !== undefined)
      ? a.anti_injection_useful : a.anti_injection_active;
    const reach = a.reach_for ?? a.target_temp;
    const targetReached = tempOk && a.water_temp != null && reach != null
      && a.water_temp >= reach;

    const steps = [
      { label: 'Pause manuelle',
        cond: a.manual_hold_active === true,
        note: a.manual_hold_active ? 'interrupteur actionné à la main' : 'non' },
      { label: 'Automatisation',
        cond: a.enabled === false,
        note: a.enabled ? 'active' : 'désactivée' },
      { label: 'Sonde température',
        // Ancien flow : sonde HS = état figé (terminal). Flow v3+ : simple drapeau.
        cond: !tempOk && a.degraded_sonde === undefined,
        note: tempOk ? 'OK' : 'HS, mode dégradé',
        warn: !tempOk },
      { label: 'Anti-injection',
        cond: antiInj === true,
        note: `${fmtW(a.potential_surplus)} / seuil ${fmtW(a.surplus_trigger)}` },
      { label: 'Légionelle critique',
        cond: a.legionella_critical === true,
        note: a.days_since_high_temp != null ? `${a.days_since_high_temp} j sans 60°C` : '' },
      { label: 'Cible atteinte',
        cond: targetReached,
        note: (tempOk && a.water_temp != null && reach != null)
          ? `${Number(a.water_temp).toFixed(1)}° / ${Number(reach).toFixed(0)}°` : '—' },
      // Présent seulement avec le flow "solaire amont" (rétro-compat).
      ...(a.solar_upstream_available !== undefined ? [{
        label: 'Cumulus solaire',
        cond: a.solar_covers_target === true,
        note: (a.solar_upstream_temp != null && a.solar_sufficient_threshold != null)
          ? `${Number(a.solar_upstream_temp).toFixed(1)}° / ${Number(a.solar_sufficient_threshold).toFixed(0)}°`
          : (a.solar_upstream_available === false ? 'sonde amont indispo' : '—') }] : []),
      { label: 'Forçage fenêtre',
        cond: a.is_forcing === true,
        note: a.is_forcing ? 'dans la fenêtre optimale'
            : (a.window_skipped_reason || (a.in_window ? 'fenêtre en cours' : 'hors fenêtre')) },
      { label: 'Solaire (hystérésis 5 min)',
        cond: true,
        note: `${fmtW(a.solar_power)} / seuil ${fmtW(a.effective_trigger)}` },
    ];

    let firedIdx = steps.findIndex(s => s.cond);
    if (firedIdx === -1) firedIdx = steps.length - 1;
    return steps.map((s, i) => ({
      label: s.label,
      note: s.note,
      warn: s.warn === true,
      status: i === firedIdx ? 'fired' : (i < firedIdx ? 'pass' : 'skip'),
    }));
  }

  // Horodatage de la dernière publication si elle date de plus de 10 min
  // (le flow publie chaque minute), sinon null. Ancien flow sans last_update : null.
  _silentSince(a) {
    const t = a.last_update ? new Date(a.last_update).getTime() : NaN;
    if (isNaN(t)) return null;
    return Date.now() - t > 10 * 60 * 1000 ? t : null;
  }

  _mode(a) {
    if (a.enabled === false) return 'disabled';
    if (a.manual_hold_active === true) return 'manual-hold';
    // Flow v4 (planification) : la règle décisive est publiée telle quelle.
    if (a.rule !== undefined) {
      if (a.legionella_blocked === true) return 'legionella-blocked';
      switch (a.rule) {
        case 'switch': return 'sensor-error';
        case 'legionella_overdue': return 'legionella-critical';
        case 'plan_legionella': return 'legionella-critical';
        case 'plan_floor': return 'floor';
        case 'plan_floor_ahead': return 'floor-ahead';
        case 'plan_reserve': return 'reserve';
        case 'plan_return': return 'return';
        case 'vacation': return 'vacation';
        case 'house_empty': return 'house-empty';
        case 'plan_comfort': return 'heating';
        case 'plan_storage': return 'storage';
        case 'sensor': return a.desired === 'on' ? 'storage' : 'sensor-error';
        case 'sensor_grace': return 'sensor-grace';
        case 'idle': return a.solar_covers_target === true ? 'solar-upstream' : 'target-reached';
        case 'wait':
          if (a.solcast_stale === true) return 'solcast-stale';
          if (a.legionella_due === true) return 'legionella-due';
          return 'waiting';
      }
    }
    // Flow v3+ : sonde HS = mode dégradé, le flow continue (solaire/anti-injection),
    // le hero suit donc l'état réel. Ancien flow (pas de degraded_sonde) : état figé.
    if (a.temp_sensor_available === false && a.degraded_sonde === undefined) return 'sensor-error';
    if (a.legionella_blocked === true) return 'legionella-blocked';
    if (a.legionella_critical === true) return 'legionella-critical';
    if (a.legionella_critical_pending === true) return 'legionella-pending';
    // v3 : anti_injection_useful = la latch SERT vraiment (cuve pas pleine,
    // thermostat pas coupé). Fallback sur la latch brute pour l'ancien flow.
    const antiInj = (a.anti_injection_useful !== undefined)
      ? a.anti_injection_useful : a.anti_injection_active;
    if (antiInj === true) return 'anti-injection';
    if (a.solcast_stale === true && !a.is_forcing) return 'solcast-stale';
    if (a.legionella_due === true && (a.water_temp ?? 0) < (a.reach_for ?? 60)) return 'legionella-due';
    // Le cumulus solaire amont couvre déjà la cible → l'électrique est coupé
    // (desired off), même si une fenêtre de forçage est encore latchée sur la
    // cuve élec. (le solaire amont ne refroidit pas cette cuve).
    if (a.solar_covers_target === true && a.desired !== 'on') return 'solar-upstream';
    if (a.is_forcing === true) return 'forcing';
    if (a.desired === 'on') return 'heating';
    const reach = a.reach_for ?? a.target_temp ?? 55;
    if (a.water_temp != null && a.water_temp >= reach) return 'target-reached';
    return 'idle';
  }

  _renderSettings(autoAttrs) {
    if (this._config.show_settings === false) return;
    this._applyLock();

    // Sliders
    for (const [key, info] of Object.entries(this._sliders || {})) {
      const so = this._hass.states[info.ctrl.entity];
      const row = info.slider.closest('.setting-row');
      if (!so) {
        row.classList.add('missing');
        // Helpers optionnels (ex: volume ballon) : masqués s'ils n'existent pas
        if (info.ctrl.optional) row.style.display = 'none';
        info.valEl.textContent = '—';
        continue;
      }
      row.classList.remove('missing');
      row.style.display = '';

      const minA  = parseFloat(so.attributes.min);
      const maxA  = parseFloat(so.attributes.max);
      const stepA = parseFloat(so.attributes.step);
      const val   = parseFloat(so.state);

      if (!isNaN(minA))  info.slider.min  = minA;
      if (!isNaN(maxA))  info.slider.max  = maxA;
      if (!isNaN(stepA)) info.slider.step = stepA;

      // Valeur envoyée en attente de retour de HA : gardée affichée plutôt que
      // de revenir un instant sur l'ancienne.
      const sl = info.slider;
      const held = sl._sent != null && Date.now() < sl._sentUntil && sl._sent !== val;
      if (!held) sl._sent = null;
      if (!sl._dragging && !held && !isNaN(val)) {
        info.slider.value = val;
        this._updateSliderFill(info.slider);
        info.valEl.textContent = this._formatSliderValue(info.slider, info.ctrl, val, so);
      }

      // Subtitle (e.g., effective_trigger from cumulus_automation)
      if (info.ctrl.subtitleAttr) {
        const subVal = autoAttrs[info.ctrl.subtitleAttr];
        if (subVal != null && Number(subVal) !== val) {
          const unit = info.ctrl.subtitleUnit || '';
          const shown = Math.abs(subVal) < 10 && !Number.isInteger(Number(subVal))
            ? Number(subVal).toFixed(2) : Math.round(subVal);
          info.subEl.textContent = `${info.ctrl.subtitleLabel || ''} ${shown}${unit ? ' ' + unit : ''}`;
          info.subEl.style.display = '';
        } else {
          info.subEl.style.display = 'none';
        }
      }
    }

    // Toggles
    for (const [key, info] of Object.entries(this._toggles || {})) {
      const so = this._hass.states[info.ctrl.entity];
      const row = info.input.closest('.setting-row');
      if (!so) {
        row.classList.add('missing');
        if (info.ctrl.optional) row.style.display = 'none';
        continue;
      }
      row.classList.remove('missing');
      row.style.display = '';
      info.input.checked = (so.state === 'on');
    }
  }

  _updateSliderFill(slider) {
    const min = Number(slider.min) || 0;
    const max = Number(slider.max) || 100;
    const val = Number(slider.value) || 0;
    const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
    slider.style.setProperty('--fill-pct', `${pct}%`);
  }

  _formatSliderValue(slider, ctrl, value, stateObj) {
    const v = (value != null) ? value : Number(slider.value);
    const so = stateObj || this._hass.states[ctrl.entity];
    const unit = so?.attributes?.unit_of_measurement || '';
    const step = parseFloat(slider.step) || 1;
    const digits = step >= 1 ? 0 : (step >= 0.1 ? 1 : 2);
    return `${num(v, digits)}${unit ? nbsp + unit : ''}`;
  }

  // Lecture seule imposée : option admin_only et utilisateur non administrateur.
  // Garde-fou d'interface uniquement, les droits réels restent ceux de HA.
  _readOnly() {
    const u = this._hass && this._hass.user;
    return !!(this._config.admin_only && u && !u.is_admin);
  }

  _locked() {
    if (this._readOnly()) return true;
    return this._config.lock !== false && !this._unlocked;
  }

  _lockTimeoutMs() {
    const s = Number(this._config.lock_timeout);
    return (isFinite(s) && s > 0 ? s : 30) * 1000;
  }

  _unlock() {
    if (this._readOnly()) return;
    this._unlocked = true;
    this._armRelock();
    this._applyLock();
  }

  _relock() {
    clearTimeout(this._lockTimer);
    // La confirmation des réglages tombe avec le verrou, pas celle de l'en-tête
    if (this._confirmBar && this._confirmBar.closest('.settings-content')) this._cancelConfirm();
    this._unlocked = false;
    this._applyLock();
  }

  // Chaque interaction repousse le reverrouillage : il ne survient qu'après
  // une vraie période d'inactivité, jamais au milieu d'un réglage.
  _armRelock() {
    if (this._config.lock === false) return;
    clearTimeout(this._lockTimer);
    this._lockTimer = setTimeout(() => this._relock(), this._lockTimeoutMs());
  }

  _applyLock() {
    if (!this._lockRow) return;
    const locked = this._locked();
    const readOnly = this._readOnly();
    for (const info of Object.values(this._sliders || {})) {
      info.slider.disabled = locked;
      if (locked) info.slider._dragging = false;
    }
    for (const info of Object.values(this._toggles || {})) info.input.disabled = locked;
    this._el.settingsContent.classList.toggle('locked', locked);

    const state = readOnly ? 'ro' : this._config.lock === false ? 'off' : locked ? 'locked' : 'open';
    if (state === this._lockState) return;
    this._lockState = state;
    this._lockRow.style.display = state === 'off' ? 'none' : '';
    this._lockRow.classList.toggle('open', state === 'open');
    if (state === 'ro') {
      this._lockRow.innerHTML = `<ha-icon icon="mdi:lock-outline"></ha-icon>
        <span class="lock-l">Lecture seule, réglages réservés aux administrateurs</span>`;
    } else if (state === 'locked') {
      this._lockRow.innerHTML = `<ha-icon icon="mdi:lock-outline"></ha-icon>
        <span class="lock-l">Réglages verrouillés</span>
        <button class="lock-btn" data-lock="unlock">Déverrouiller</button>`;
    } else if (state === 'open') {
      this._lockRow.innerHTML = `<ha-icon icon="mdi:lock-open-variant-outline"></ha-icon>
        <span class="lock-l">Déverrouillé, reverrouillage après
          ${Math.round(this._lockTimeoutMs() / 1000)} s d'inactivité</span>
        <button class="lock-btn" data-lock="lock">Verrouiller</button>`;
    }
  }

  _onSliderChange(ctrl, value) {
    if (!this._hass || this._locked()) return;
    const domain = ctrl.entity.split('.')[0];
    if (domain !== 'input_number' && domain !== 'number') return;
    this._hass.callService(domain, 'set_value', {
      entity_id: ctrl.entity,
      value,
    });
  }

  _onToggleChange(ctrl, checked) {
    if (!this._hass) return;
    if (this._locked()) {
      // Bascule refusée : l'interrupteur revient sur l'état réel
      const so = this._hass.states[ctrl.entity];
      for (const info of Object.values(this._toggles || {})) {
        if (info.ctrl === ctrl) info.input.checked = so ? so.state === 'on' : !checked;
      }
      return;
    }
    this._armRelock();
    if (checked || ctrl !== this._config.controls.enabled) { this._setToggle(ctrl.entity, checked); return; }
    // Couper l'automatisation : confirmation, l'interrupteur reste allumé d'ici là
    const info = Object.values(this._toggles || {}).find((t) => t.ctrl === ctrl);
    if (info) info.input.checked = true;
    this._confirm(info && info.input.closest('.setting-row'),
      'Couper l\'automatisation ? Le cumulus ne sera plus piloté.', 'Couper',
      () => this._setToggle(ctrl.entity, false));
  }

  _setToggle(entityId, on) {
    const domain = entityId.split('.')[0];
    const svc = domain === 'input_boolean' || domain === 'switch' ? domain : 'homeassistant';
    this._hass.callService(svc, on ? 'turn_on' : 'turn_off', { entity_id: entityId });
  }

  _renderHeroSwitch() {
    const ctrl = this._config.controls.enabled;
    const so = ctrl && this._hass.states[ctrl.entity];
    const show = this._config.hero_switch !== false && !!so;
    this._el.heroSwitchWrap.style.display = show ? '' : 'none';
    if (!show) return;
    this._el.heroSwitch.checked = so.state === 'on';
    this._el.heroSwitch.disabled = this._readOnly();
  }

  // Barre de confirmation dans l'élément donné, annulée d'elle-même après 8 s
  _confirm(anchor, text, okLabel, onOk) {
    this._cancelConfirm();
    if (!anchor) return;
    const bar = document.createElement('div');
    bar.className = 'confirm';
    bar.innerHTML = `<span class="confirm-l">${this._escape(text)}</span>
      <button class="confirm-btn" data-c="no">Annuler</button>
      <button class="confirm-btn ok" data-c="yes">${this._escape(okLabel)}</button>`;
    bar.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-c]');
      if (!b) return;
      this._cancelConfirm();
      if (b.dataset.c === 'yes' && !this._readOnly()) onOk();
    });
    anchor.appendChild(bar);
    this._confirmBar = bar;
    this._confirmTimer = setTimeout(() => this._cancelConfirm(), 8000);
  }

  _cancelConfirm() {
    clearTimeout(this._confirmTimer);
    if (this._confirmBar) this._confirmBar.remove();
    this._confirmBar = null;
  }

  _escape(s) {
    if (s == null) return '';
    return String(s).replace(/[&<>"']/g, ch => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[ch]));
  }

  _fmtKw(kw) {
    return kw >= 1 ? `${num(kw)} kW` : `${Math.round(kw * 1000)} W`;
  }

  // ---------- CSS ----------

  // Largeur : requêtes de conteneur, la carte occupant souvent une colonne.
  _css() {
    return `
      :host {
        --csc-accent: var(--primary-color);
        --csc-text: var(--primary-text-color);
        --csc-text-2: var(--secondary-text-color);
        --csc-divider: var(--divider-color, rgba(127,127,127,0.18));
        --csc-soft: color-mix(in srgb, var(--csc-text) 6%, transparent);
        --csc-sun: #c98500;
        --csc-heat: #199e70;
        --csc-good: #2e9e4f;
        --csc-warn: #e07b00;
        --csc-bad: #e53935;
      }
      ha-card { container-type: inline-size; overflow: hidden; padding: 16px; display: flex; flex-direction: column; gap: 14px; }
      ha-icon { display: inline-flex; }
      button { font: inherit; color: inherit; cursor: pointer; }
      button:focus-visible, .timeline:focus-visible, input:focus-visible { outline: 2px solid var(--csc-accent); outline-offset: 2px; }

      /* État */
      .header { display: flex; align-items: center; gap: 12px; cursor: pointer; }
      .header.alert { margin: -6px; padding: 6px; border-radius: 12px; background: color-mix(in srgb, var(--csc-bad) 12%, transparent); }
      .state-icon { flex: none; width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center;
        color: var(--csc-accent); background: color-mix(in srgb, var(--csc-accent) 16%, transparent); }
      .state-icon ha-icon { --mdc-icon-size: 24px; }
      .state-icon.active { animation: csc-pulse 2.2s ease-in-out infinite; }
      @keyframes csc-pulse { 50% { transform: scale(1.07); } }
      .state-text { flex: 1; min-width: 0; }
      .state-title { font-size: 1.08rem; font-weight: 600; line-height: 1.25; }
      .state-why { font-size: 0.84rem; color: var(--csc-text-2); line-height: 1.35; margin-top: 2px; }
      .hero-confirm:empty { display: none; }

      /* Ballon + réserve */
      .now { display: grid; grid-template-columns: 118px 1fr; gap: 18px; align-items: center; cursor: pointer; }
      .tank { width: 100%; display: block; }
      .tank-shell { fill: none; stroke: color-mix(in srgb, var(--csc-text) 35%, transparent); stroke-width: 3; }
      .tank-pipe { fill: none; stroke: color-mix(in srgb, var(--csc-text) 35%, transparent); stroke-width: 6; stroke-linecap: round; }
      .tank rect { transition: y 0.6s ease, height 0.6s ease, fill 0.6s ease; }
      .tank-temp { font-size: 34px; font-weight: 700; fill: #fff; }
      .tank-sub, .tank-cold-label { font-size: 12.5px; font-weight: 500; fill: #fff; }
      .coil { fill: none; stroke: rgba(255,255,255,0.45); stroke-width: 3.5; stroke-linecap: round; }
      .bubbles { fill: rgba(255,255,255,0.75); display: none; }
      .tank.heating .coil { stroke: #ffd54f; animation: csc-glow 1.6s ease-in-out infinite; }
      .tank.heating .bubbles { display: inline; }
      .tank.heating .bubbles circle { animation: csc-rise 2.4s linear infinite; }
      .tank.heating .bubbles circle:nth-child(2) { animation-delay: 0.9s; }
      .tank.heating .bubbles circle:nth-child(3) { animation-delay: 1.6s; }
      @keyframes csc-glow { 50% { stroke: #ff8f00; } }
      @keyframes csc-rise { 0% { transform: translateY(0); opacity: 0; } 20% { opacity: 1; } 100% { transform: translateY(-48px); opacity: 0; } }

      .supply { min-width: 0; display: flex; flex-direction: column; gap: 6px; }
      .supply-label { font-size: 0.84rem; color: var(--csc-text-2); }
      .supply-value { font-size: 2.7rem; font-weight: 700; line-height: 1; margin-top: -2px; }
      .supply-unit { font-size: 1.15rem; font-weight: 600; }
      .heads { display: flex; flex-wrap: wrap; gap: 4px; }
      .head { position: relative; width: 26px; height: 26px; color: color-mix(in srgb, var(--csc-text) 22%, transparent); }
      .head ha-icon { --mdc-icon-size: 26px; width: 26px; height: 26px; }
      .head-fill { position: absolute; left: 0; top: 0; overflow: hidden; color: #d9480f; white-space: nowrap; }
      .verdict { display: flex; gap: 6px; align-items: flex-start; font-size: 0.88rem; font-weight: 500; line-height: 1.35; }
      .verdict ha-icon { --mdc-icon-size: 18px; flex: none; color: var(--csc-text-2); }
      .verdict.good ha-icon { color: var(--csc-good); }
      .verdict.warn ha-icon { color: var(--csc-warn); }
      .verdict.bad  ha-icon { color: var(--csc-bad); }
      .supply-foot { display: flex; flex-wrap: wrap; gap: 2px 12px; font-size: 0.78rem; color: var(--csc-text-2); }
      .supply-foot span { display: inline-flex; align-items: center; gap: 4px; }
      .supply-foot ha-icon { --mdc-icon-size: 15px; }

      .frozen { opacity: 0.4; filter: grayscale(1); }

      /* Prochaine chauffe */
      .next { display: flex; flex-direction: column; gap: 8px; padding-top: 14px; border-top: 1px solid var(--csc-divider); }
      .next-head { display: flex; gap: 8px; align-items: flex-start; line-height: 1.35; }
      .next-head ha-icon { --mdc-icon-size: 20px; flex: none; color: var(--csc-text-2); }
      .next-title { font-weight: 600; font-size: 0.95rem; }
      .next-sub { display: block; font-size: 0.84rem; color: var(--csc-text-2); }
      .timeline { position: relative; touch-action: pan-y; border-radius: 6px; }
      .timeline svg { display: block; width: 100%; }
      .sun-area { fill: var(--csc-sun); opacity: 0.2; }
      .sun-line { fill: none; stroke: var(--csc-sun); stroke-width: 2; stroke-linejoin: round; }
      .base, .day { stroke: var(--csc-divider); stroke-width: 1; }
      .lane { fill: var(--csc-soft); }
      .heat { fill: var(--csc-heat); }
      .nowline { stroke: var(--csc-text); stroke-width: 2; }
      .cross { stroke: var(--csc-text-2); stroke-width: 1; }
      .day-label, .hour, .empty { font-size: 11px; fill: var(--csc-text-2); }
      .tip { display: none; position: absolute; top: -8px; padding: 3px 8px; border-radius: 6px; font-size: 0.76rem; white-space: nowrap;
        pointer-events: none; color: var(--card-background-color, #fff); background: var(--csc-text); }
      .legend { display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: 0.74rem; color: var(--csc-text-2); }
      .legend span { display: inline-flex; align-items: center; gap: 5px; }
      .key { width: 12px; height: 8px; border-radius: 3px; }
      .key.sun { background: color-mix(in srgb, var(--csc-sun) 25%, transparent); border-top: 2px solid var(--csc-sun); border-radius: 0; }
      .key.heat { background: var(--csc-heat); }
      .stale { color: var(--csc-bad); margin-left: auto; }

      /* Tuiles */
      .tiles { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; cursor: pointer; }
      @container (min-width: 620px) { .tiles { grid-template-columns: repeat(4, 1fr); } .now { grid-template-columns: 150px 1fr; gap: 28px; } }
      .tile { background: var(--csc-soft); border-radius: 12px; padding: 10px 12px; min-width: 0; }
      .tile-label { display: flex; align-items: center; gap: 5px; font-size: 0.76rem; color: var(--csc-text-2); }
      .tile-label ha-icon { --mdc-icon-size: 16px; }
      .tile.good ha-icon { color: var(--csc-good); }
      .tile.warn ha-icon { color: var(--csc-warn); }
      .tile.bad  ha-icon { color: var(--csc-bad); }
      .tile-value { font-size: 1.15rem; font-weight: 700; margin-top: 2px; }
      .tile-sub { font-size: 0.76rem; color: var(--csc-text-2); line-height: 1.3; }
      .meter { height: 6px; border-radius: 3px; overflow: hidden; margin: 5px 0 4px; background: color-mix(in srgb, var(--csc-text) 18%, transparent); }
      .meter span { display: block; height: 100%; border-radius: 3px; background: var(--csc-sun); }

      /* Actions et panneaux */
      @container (max-width: 330px) { .action ha-icon { display: none; } }
      .actions { display: flex; gap: 8px; }
      .action { flex: 1; min-width: 0; min-height: 40px; display: flex; align-items: center; justify-content: center; gap: 6px; padding: 8px 6px;
        font-size: 0.82rem; font-weight: 500; border: 1px solid var(--csc-divider); border-radius: 12px; background: transparent; }
      .action ha-icon { --mdc-icon-size: 18px; }
      .action[aria-expanded="true"] { background: var(--csc-soft); border-color: var(--csc-text-2); }
      .action.on { color: #fff; background: #00796b; border-color: #00796b; }
      .panel { display: none; }
      .panel.open { display: block; }
      .panel-text { margin: 0 0 10px; font-size: 0.84rem; line-height: 1.45; color: var(--csc-text-2); }
      .panel-text.warn { color: var(--csc-bad); margin: 10px 0 0; }
      .panel-text:empty { display: none; }
      .panel-title { font-size: 0.8rem; font-weight: 600; margin: 10px 0 4px; }
      .vac-form { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 8px; }
      .vac-date { flex: 1 1 190px; font-size: 0.82rem; }
      .soft { color: var(--csc-text-2); }
      .vac-date input { display: block; box-sizing: border-box; width: 100%; min-height: 40px; margin-top: 4px; padding: 6px 10px; font: inherit;
        color: var(--csc-text); background: var(--csc-soft); border: 1px solid var(--csc-divider); border-radius: 10px; color-scheme: light dark; }
      .btn { min-height: 40px; padding: 6px 14px; font-size: 0.84rem; font-weight: 500; border: 1px solid var(--csc-divider); border-radius: 10px; background: transparent; }
      .btn.primary { color: #fff; background: #00796b; border-color: #00796b; }
      .btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .ladder-row { display: grid; grid-template-columns: 18px auto 1fr; gap: 8px; align-items: center; padding: 2px 0; font-size: 0.78rem; color: var(--csc-text-2); }
      .ladder-row ha-icon { --mdc-icon-size: 14px; }
      .ladder-row.st-pass ha-icon { color: var(--csc-good); }
      .ladder-row.st-fired { color: var(--csc-text); font-weight: 600; }
      .ladder-row.st-fired ha-icon { color: var(--csc-accent); }
      .ladder-row.st-skip { opacity: 0.5; }
      .ladder-row.warn .ladder-note { color: var(--csc-bad); }
      .ladder-note { text-align: right; min-width: 0; overflow-wrap: anywhere; }
      .detail-row { display: flex; justify-content: space-between; gap: 12px; padding: 2px 0; font-size: 0.78rem; color: var(--csc-text-2); }
      .detail-row span:last-child { color: var(--csc-text); text-align: right; }

      /* Réglages */
      .setting-row { display: flex; flex-direction: column; gap: 6px; padding: 10px 0; }
      .setting-row + .setting-row { border-top: 1px solid var(--csc-divider); }
      .setting-row.missing { opacity: 0.4; pointer-events: none; }
      .toggle-row { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; }
      .setting-header { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
      .setting-label { display: flex; align-items: center; gap: 8px; font-size: 0.9rem; font-weight: 500; }
      .setting-label ha-icon { --mdc-icon-size: 18px; color: var(--csc-text-2); }
      .setting-value { display: flex; align-items: baseline; gap: 8px; white-space: nowrap; }
      .setting-value-main { font-size: 0.95rem; font-weight: 700; }
      .setting-value-sub { font-size: 0.75rem; color: var(--csc-text-2); }
      .setting-desc { font-size: 0.76rem; color: var(--csc-text-2); line-height: 1.35; margin-top: -2px; }
      .slider { -webkit-appearance: none; appearance: none; width: 100%; height: 6px; margin: 6px 0; border-radius: 3px; outline-offset: 6px; cursor: pointer;
        background: linear-gradient(var(--csc-accent), var(--csc-accent)) no-repeat 0 / var(--fill-pct, 0%) 100%, var(--csc-divider); }
      .slider::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 20px; height: 20px; border-radius: 50%; background: var(--csc-accent); box-shadow: 0 1px 4px rgba(0,0,0,0.3); }
      .slider::-moz-range-thumb { width: 20px; height: 20px; border: none; border-radius: 50%; background: var(--csc-accent); box-shadow: 0 1px 4px rgba(0,0,0,0.3); }
      .switch { position: relative; width: 44px; height: 24px; flex: none; }
      .switch input { position: absolute; opacity: 0; width: 100%; height: 100%; margin: 0; }
      .switch-track { position: absolute; inset: 0; border-radius: 12px; cursor: pointer; background: color-mix(in srgb, var(--csc-text) 25%, transparent); transition: background 0.25s ease; }
      .switch-thumb { position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,0.35); transition: transform 0.25s ease; }
      .switch input:checked ~ .switch-track { background: var(--csc-good); }
      .switch input:checked ~ .switch-track .switch-thumb { transform: translateX(20px); }
      .switch input:focus-visible ~ .switch-track { outline: 2px solid var(--csc-accent); outline-offset: 2px; }
      .switch input:disabled ~ .switch-track { opacity: 0.5; cursor: not-allowed; }
      .confirm { flex-basis: 100%; display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; padding: 8px 10px; border-radius: 10px; font-size: 0.82rem;
        background: color-mix(in srgb, var(--csc-bad) 12%, transparent); }
      .confirm-l { flex: 1 1 160px; line-height: 1.3; }
      .confirm-btn, .lock-btn { font-size: 0.8rem; padding: 6px 12px; border-radius: 10px; border: 1px solid var(--csc-divider); background: transparent; }
      .confirm-btn.ok { background: var(--csc-bad); border-color: var(--csc-bad); color: #fff; }
      .lock-row { display: flex; align-items: center; gap: 8px; padding-bottom: 4px; font-size: 0.8rem; color: var(--csc-text-2); }
      .lock-row ha-icon { --mdc-icon-size: 17px; flex: none; }
      .lock-l { flex: 1; min-width: 0; line-height: 1.3; }
      .lock-btn { flex: none; color: var(--csc-text); }
      .settings-content.locked .setting-row:not(.missing) { opacity: 0.55; }
      .settings-content.locked .slider, .settings-content.locked .switch-track { cursor: not-allowed; }

      @media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
    `;
  }
}

const CONTROL_LABELS = {
  enabled:         'Automatisation (interrupteur)',
  vacation:        'Mode vacances (interrupteur)',
  vacation_return: 'Retour de vacances (date et heure)',
  target:          'Température cible',
  min:             'Température minimum',
  efficiency:      'Rendement',
  tank:            'Volume du ballon (L)',
};

class CumulusSolaireCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = JSON.parse(JSON.stringify(config || {}));
    this._ensureBuilt();
    this._syncForm();
  }

  set hass(hass) {
    this._hass = hass;
    this._ensureBuilt();
    if (this._form) {
      this._form.hass = hass;
      this._syncForm();
    }
  }

  _ensureBuilt() {
    if (this._form) return;
    // Wait for BOTH hass and config so ha-form can resolve entity selectors;
    // building too early causes ha-form to fire spurious value-changed with
    // empty entity fields once hass arrives, which wipes the user's controls.
    if (!this._hass || !this._config) return;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-form { display: block; }
        .hint {
          margin: 0 0 10px 0;
          font-size: 0.78rem;
          color: var(--secondary-text-color);
          line-height: 1.4;
        }
        .hint code {
          background: var(--divider-color, rgba(127,127,127,0.18));
          padding: 1px 4px;
          border-radius: 3px;
          font-size: 0.9em;
        }
      </style>
      <p class="hint">
        Le min/max/pas des sliders sont lus automatiquement depuis chaque
        <code>input_number</code>. Laissez un champ contrôle vide pour masquer ce réglage.
      </p>
    `;
    this._form = document.createElement('ha-form');
    this._form.addEventListener('value-changed', (e) => this._onFormChanged(e));
    this._form.computeLabel = (s) => this._label(s);
    this._form.computeHelper = (s) => this._helper(s);
    this.shadowRoot.appendChild(this._form);
    if (this._hass) this._form.hass = this._hass;
    this._form.schema = this._schema();
  }

  _schema() {
    const sensor = { entity: { filter: { domain: 'sensor' } } };
    const controlField = (key) => {
      const def = DEFAULT_CONTROLS[key];
      const domain = def.type === 'toggle'
        ? ['input_boolean', 'switch']
        : def.type === 'datetime' ? ['input_datetime']
        : ['input_number', 'number'];
      return {
        name: `ctrl_${key}`,
        selector: { entity: { filter: { domain } } },
      };
    };
    return [
      { name: 'entity', required: true, selector: sensor },
      { name: 'forecast_entity', selector: sensor },
      { name: 'forecast_entity_tomorrow', selector: sensor },
      {
        name: 'show_settings',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'collapsible', label: 'Repliable (défaut)' },
              { value: 'expanded',    label: 'Toujours déplié' },
              { value: 'hidden',      label: 'Masqué' },
            ],
          },
        },
      },
      { name: 'hero_switch', selector: { boolean: {} } },
      { name: 'lock', selector: { boolean: {} } },
      {
        name: 'lock_timeout',
        selector: { number: { min: 5, max: 600, step: 5, mode: 'box', unit_of_measurement: 's' } },
      },
      { name: 'admin_only', selector: { boolean: {} } },
      {
        name: 'controls_section',
        type: 'expandable',
        flatten: true,   // champs à la racine de data, sinon imbriqués sous controls_section
        title: 'Contrôles',
        expanded: true,
        schema: CONTROL_ORDER.map(controlField),
      },
    ];
  }

  _label(schema) {
    const labels = {
      entity:                   'Entité cumulus',
      forecast_entity:          'Entité prévisions Solcast du jour',
      forecast_entity_tomorrow: 'Entité prévisions Solcast de demain',
      show_settings:            'Panneau de réglages',
      hero_switch:              'Interrupteur d\'automatisation dans l\'en-tête',
      lock:                     'Verrou des réglages',
      lock_timeout:             'Reverrouillage après inactivité',
      admin_only:               'Lecture seule pour les non-administrateurs',
      controls_section:         'Contrôles',
    };
    if (labels[schema.name]) return labels[schema.name];
    if (schema.name && schema.name.startsWith('ctrl_')) {
      return CONTROL_LABELS[schema.name.slice(5)] || schema.name;
    }
    return undefined;
  }

  _helper(schema) {
    if (schema.name === 'entity') return 'sensor.cumulus_automation ou équivalent';
    if (schema.name === 'forecast_entity') return 'Prévisions Solcast pour aujourd\'hui';
    if (schema.name === 'forecast_entity_tomorrow') return 'Optionnel, pour la courbe de demain';
    if (schema.name === 'hero_switch') return 'Confirmation demandée à chaque bascule';
    if (schema.name === 'lock') return 'Bouton « Déverrouiller » requis avant tout réglage';
    if (schema.name === 'admin_only') return 'Garde-fou d\'interface, les droits réels restent ceux de Home Assistant';
    if (schema.name && schema.name.startsWith('ctrl_')) {
      const def = DEFAULT_CONTROLS[schema.name.slice(5)];
      return def ? `Défaut : ${def.entity}, vide pour masquer` : undefined;
    }
    return undefined;
  }

  _configToData(cfg) {
    const data = {
      entity: cfg.entity || '',
      forecast_entity: cfg.forecast_entity || '',
      forecast_entity_tomorrow: cfg.forecast_entity_tomorrow || '',
      show_settings: cfg.show_settings === false
        ? 'hidden'
        : (cfg.show_settings || 'collapsible'),
      hero_switch: cfg.hero_switch !== false,
      lock: cfg.lock !== false,
      lock_timeout: cfg.lock_timeout != null ? Number(cfg.lock_timeout) : 30,
      admin_only: cfg.admin_only === true,
    };
    const userControls = cfg.controls || {};
    for (const key of CONTROL_ORDER) {
      const u = userControls[key];
      let entityId;
      if (u === false || u === null) entityId = '';
      else if (typeof u === 'string') entityId = u;
      else if (u && typeof u === 'object' && u.entity) entityId = u.entity;
      else entityId = DEFAULT_CONTROLS[key].entity;
      data[`ctrl_${key}`] = entityId;
    }
    return data;
  }

  _dataToConfig(data) {
    const cfg = { ...this._config };
    cfg.entity = data.entity || '';
    if (data.forecast_entity) cfg.forecast_entity = data.forecast_entity;
    else delete cfg.forecast_entity;
    if (data.forecast_entity_tomorrow) cfg.forecast_entity_tomorrow = data.forecast_entity_tomorrow;
    else delete cfg.forecast_entity_tomorrow;

    if (data.show_settings === 'hidden') {
      cfg.show_settings = false;
    } else if (!data.show_settings || data.show_settings === 'collapsible') {
      delete cfg.show_settings;
    } else {
      cfg.show_settings = data.show_settings;
    }

    // Valeurs par défaut retirées de la config plutôt qu'écrites en clair
    if (data.hero_switch === false) cfg.hero_switch = false;
    else delete cfg.hero_switch;
    if (data.lock === false) cfg.lock = false;
    else delete cfg.lock;
    const timeout = Number(data.lock_timeout);
    if (timeout > 0 && timeout !== 30) cfg.lock_timeout = timeout;
    else delete cfg.lock_timeout;
    if (data.admin_only === true) cfg.admin_only = true;
    else delete cfg.admin_only;

    // Save controls verbatim. Don't silently drop entries that match the
    // current defaults — if defaults change in a future version, a user who
    // had explicitly selected the old default would lose their choice.
    const controls = {};
    let hasOverride = false;
    for (const key of CONTROL_ORDER) {
      const entityId = data[`ctrl_${key}`] || '';
      const existing = this._config.controls?.[key];
      if (!entityId) {
        controls[key] = false;
        hasOverride = true;
      } else if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
        controls[key] = { ...existing, entity: entityId };
        hasOverride = true;
      } else {
        controls[key] = entityId;
        hasOverride = true;
      }
    }
    if (hasOverride) cfg.controls = controls;
    else delete cfg.controls;

    return cfg;
  }

  _syncForm() {
    if (!this._form || !this._config) return;
    const data = this._configToData(this._config);
    const json = JSON.stringify(data);
    if (json === this._lastDataJson) return;
    this._lastDataJson = json;
    this._form.data = data;
    // Mark initialized only once we've actually pushed user data into ha-form.
    // Any value-changed event fired BEFORE this point is a framework artefact
    // (e.g. selectors populating when hass arrives) and must not overwrite
    // the user's saved config.
    this._syncedOnce = true;
  }

  _onFormChanged(e) {
    if (!this._syncedOnce) return;
    const data = e.detail.value;
    this._lastDataJson = JSON.stringify(data);
    const newConfig = this._dataToConfig(data);
    this._config = newConfig;
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: newConfig },
      bubbles: true,
      composed: true,
    }));
  }
}

if (!customElements.get('cumulus-solaire-card-editor')) {
  customElements.define('cumulus-solaire-card-editor', CumulusSolaireCardEditor);
}

if (!customElements.get('cumulus-solaire-card')) {
  customElements.define('cumulus-solaire-card', CumulusSolaireCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'cumulus-solaire-card',
  name: 'Cumulus Solaire',
  description: "Carte tableau de bord pour l'automatisation cumulus solaire (Node-RED)",
  preview: false,
  documentationURL: 'https://github.com/LightD31/hacs-water',
});
})();

// ===== clim-solaire-card.js ==============================================
(() => {
/**
 * Clim Solaire Card
 *
 * Custom Lovelace card pour le sensor.clim_automation produit par le flow
 * Node-RED « Climatisation Solaire » (flows-clim.json).
 *
 * Sections (mêmes composants que la carte cumulus) :
 *   1. Hero (état + raison, interrupteur d'automatisation avec confirmation)
 *   2. Budget de surplus : barre empilée eau chaude / clim / export, écart que
 *      le routeur corrige et action en cours (flow v2) ; paliers d'unités avec
 *      l'ancien flow
 *   3. Pièces, par ordre de priorité, avec consigne modulée et puissance
 *   4. Pastilles : solaire, mesure disjoncteurs, kWh du jour, prévision
 *   5. Chemin de décision (publié par le flow)
 *   6. Réglages (toggle + sélecteur + sliders, repliable)
 *
 * Les commandes (réglages, réordonnancement) sont verrouillées par défaut :
 * déverrouillage explicite, puis reverrouillage après une période d'inactivité.
 *
 * Aucune dépendance hormis ha-icon (fourni par HA).
 */

const VERSION = '2.2.1';

console.info(
  `%c CLIM-SOLAIRE-CARD %c v${VERSION} `,
  'color: white; background: #00897b; font-weight: 700; padding: 2px 6px; border-radius: 3px 0 0 3px;',
  'color: #00897b; background: white; font-weight: 700; padding: 2px 6px; border: 1px solid #00897b; border-radius: 0 3px 3px 0;',
);

// Ordre = priorité d'affichage du hero, la première règle vraie gagne.
const MODES = {
  'disabled':      { color: '#9e9e9e', icon: 'mdi:robot-off',                   title: 'Automatisation désactivée', active: false },
  'grid-import':   { color: '#e53935', icon: 'mdi:transmission-tower-import',   title: 'Import réseau, délestage',  active: false },
  'breaker-off':   { color: '#e53935', icon: 'mdi:electric-switch',             title: 'Disjoncteur coupé',         active: false },
  'hot-water':     { color: '#26a69a', icon: 'mdi:water-boiler',                title: 'Surplus réservé à l\'eau chaude', active: false },
  'throttled':     { color: '#fb8c00', icon: 'mdi:speedometer-slow',            title: 'Ralenti, surplus en baisse', active: true },
  'manual':        { color: '#8e24aa', icon: 'mdi:hand-back-right',             title: 'Pilotage manuel',           active: false },
  'cooling':       { color: '#1e88e5', icon: 'mdi:snowflake',                   title: 'Rafraîchissement gratuit',  active: true  },
  'heating':       { color: '#fb8c00', icon: 'mdi:fire',                        title: 'Chauffage gratuit',         active: true  },
  'mixed':         { color: '#43a047', icon: 'mdi:sun-snowflake-variant',       title: 'Confort gratuit',           active: true  },
  'deferred':      { color: '#fb8c00', icon: 'mdi:timer-sand',                  title: 'Temporisation compresseur', active: false },
  'sensor-error':  { color: '#e53935', icon: 'mdi:thermometer-off',             title: 'Températures illisibles',   active: false },
  'season-off':    { color: '#757575', icon: 'mdi:calendar-remove',             title: 'Hors saison',               active: false },
  'comfort-ok':    { color: '#1e88e5', icon: 'mdi:check-circle-outline',        title: 'Confort assuré',            active: false },
  'idle':          { color: '#1e88e5', icon: 'mdi:sleep',                       title: 'Veille',                    active: false },
};

const NEED = {
  cool: { icon: 'mdi:snowflake', color: '#1e88e5', label: 'froid' },
  heat: { icon: 'mdi:fire',      color: '#fb8c00', label: 'chaud' },
  none: { icon: 'mdi:minus',     color: 'var(--clc-text-2)', label: '—' },
};

const DEFAULT_CONTROLS = {
  enabled: {
    entity: 'input_boolean.clim_automation_enabled', label: 'Automatisation', type: 'toggle',
    icon: 'mdi:robot',
  },
  season: {
    entity: 'input_select.clim_season_mode', label: 'Mode saison', type: 'select',
    icon: 'mdi:sun-snowflake-variant', optional: true,
    desc: "Sens autorisé : auto suit la prévision du jour, arrêt suspend tout",
  },
  target_cool: {
    entity: 'input_number.clim_target_cool', label: 'Cible rafraîchissement', type: 'slider',
    icon: 'mdi:snowflake', subtitleAttr: 'cool_store_target', subtitleLabel: 'stockage', subtitleUnit: '°C',
    desc: "Au-dessus, la pièce demande du froid. La consigne descend ensuite jusqu'au stockage tant qu'il y a du surplus",
  },
  target_heat: {
    entity: 'input_number.clim_target_heat', label: 'Cible chauffage', type: 'slider',
    icon: 'mdi:fire', subtitleAttr: 'heat_store_target', subtitleLabel: 'stockage', subtitleUnit: '°C',
    desc: "En dessous, la pièce demande du chaud. La consigne monte ensuite jusqu'au stockage tant qu'il y a du surplus",
  },
  import_allowance: {
    entity: 'input_number.clim_import_allowance', label: 'Tolérance d\'import', type: 'slider',
    icon: 'mdi:transmission-tower-import', optional: true,
    desc: "Import réseau accepté pour une pièce hors de sa cible. Le stockage reste au seul surplus",
  },
};

const CONTROL_ORDER = ['enabled', 'season', 'target_cool', 'target_heat', 'import_allowance'];

const nbsp = ' ';
const fmtW = (v) => (v == null || isNaN(v))
  ? '—'
  : `${Math.round(v).toLocaleString('fr-FR').replace(/\s/g, nbsp)}${nbsp}W`;
const fmtT = (v, digits = 1) => (v == null || isNaN(v)) ? '—' : `${Number(v).toFixed(digits)}${nbsp}°C`;
const esc = (s) => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

class ClimSolaireCard extends HTMLElement {
  static getStubConfig() {
    return { entity: 'sensor.clim_automation' };
  }

  static getConfigElement() {
    return document.createElement('clim-solaire-card-editor');
  }

  setConfig(config) {
    if (!config || !config.entity) {
      throw new Error('Entité sensor.clim_automation requise');
    }
    const userControls = config.controls || {};
    const controls = {};
    for (const key of CONTROL_ORDER) {
      const def = DEFAULT_CONTROLS[key];
      const u = userControls[key];
      if (u === false || u === null) continue;
      if (typeof u === 'string') controls[key] = { ...def, entity: u };
      else if (u && typeof u === 'object') controls[key] = { ...def, ...u };
      else controls[key] = { ...def };
    }
    this._config = {
      show_settings: 'collapsible',   // 'collapsible' | 'expanded' | false
      show_units: true,
      hero_switch: true,              // interrupteur d'automatisation dans l'en-tête
      lock: true,                     // commandes verrouillées jusqu'à déverrouillage
      lock_timeout: 30,               // s d'inactivité avant reverrouillage
      admin_only: false,              // lecture seule pour les non-administrateurs
      ...config,
      controls,
    };
    this._built = false;
  }

  disconnectedCallback() {
    clearTimeout(this._lockTimer);
    this._cancelConfirm();
    this._unlocked = false;
    this._reorder = false;
  }

  // HA pousse un nouvel objet hass à chaque changement d'état de N'IMPORTE
  // quelle entité : la carte ne se redessine que si l'une des siennes a bougé.
  set hass(hass) {
    const prev = this._hass;
    this._hass = hass;
    const fresh = !this._built;
    if (fresh) this._build();
    if (fresh || !prev || this._watchedChanged(prev, hass)) this._render();
  }

  _watchedChanged(prev, hass) {
    const admin = (h) => !!(h.user && h.user.is_admin);
    if (admin(prev) !== admin(hass)) return true;
    const ids = [this._config.entity];
    for (const c of Object.values(this._config.controls)) ids.push(c.entity);
    if (this._attrs && this._attrs.priority_helper) ids.push(this._attrs.priority_helper);
    return ids.some((id) => prev.states[id] !== hass.states[id]);
  }

  getCardSize() {
    let size = 5;
    if (this._config && this._config.show_units) size += 3;
    if (this._config && this._config.show_settings === 'expanded') size += 3;
    return size;
  }

  // ---------- Build ----------

  _build() {
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>${this._css()}</style>
      <ha-card>
        <div class="accent" id="accent"></div>

        <div class="hero" id="hero">
          <div class="hero-icon" id="heroIcon">
            <ha-icon id="heroIconEl" icon="mdi:air-conditioner"></ha-icon>
          </div>
          <div class="hero-text">
            <div class="hero-title" id="heroTitle">—</div>
            <div class="hero-reason" id="heroReason">—</div>
          </div>
          <label class="switch hero-switch" id="heroSwitchWrap" title="Automatisation">
            <input type="checkbox" id="heroSwitch" aria-label="Automatisation">
            <span class="switch-track"><span class="switch-thumb"></span></span>
          </label>
        </div>
        <div class="hero-confirm" id="heroConfirm"></div>

        <div class="budget">
          <div class="budget-head section-title">
            <span>Budget de surplus</span>
            <button class="info-btn" id="pathBtn" title="Chemin de décision" aria-label="Chemin de décision">
              <ha-icon icon="mdi:information-outline"></ha-icon>
            </button>
          </div>
          <div class="bar" id="bar">
            <div class="seg seg-hw"   id="segHw"></div>
            <div class="seg seg-clim" id="segClim"></div>
            <div class="seg seg-free" id="segFree"></div>
            <div class="ticks" id="ticks"></div>
          </div>
          <div class="legend" id="legend"></div>
          <div class="path" id="path"></div>
        </div>

        <div class="units" id="units"></div>

        <div class="chips" id="pills"></div>

        <div class="settings" id="settings">
          <button class="settings-toggle" id="settingsToggle">
            <span class="settings-toggle-label">
              <ha-icon icon="mdi:tune-variant"></ha-icon>
              <span>Réglages</span>
            </span>
            <ha-icon class="chevron" id="settingsChev" icon="mdi:chevron-down"></ha-icon>
          </button>
          <div class="settings-body" id="settingsBody"></div>
        </div>
      </ha-card>
    `;

    const $ = (id) => this.shadowRoot.getElementById(id);
    this._el = {
      accent: $('accent'), hero: $('hero'), heroIcon: $('heroIcon'), heroIconEl: $('heroIconEl'),
      heroTitle: $('heroTitle'), heroReason: $('heroReason'),
      heroSwitch: $('heroSwitch'), heroSwitchWrap: $('heroSwitchWrap'), heroConfirm: $('heroConfirm'),
      bar: $('bar'), segHw: $('segHw'), segClim: $('segClim'), segFree: $('segFree'),
      ticks: $('ticks'), legend: $('legend'), path: $('path'), pathBtn: $('pathBtn'),
      units: $('units'), pills: $('pills'),
      settings: $('settings'), settingsToggle: $('settingsToggle'),
      settingsChev: $('settingsChev'), settingsBody: $('settingsBody'),
    };

    this._el.hero.addEventListener('click', () => this._moreInfo(this._config.entity));

    // Interrupteur d'automatisation de l'en-tête. Hors du verrou des réglages,
    // il est donc gardé par une confirmation, dans les deux sens.
    this._el.heroSwitchWrap.addEventListener('click', (e) => e.stopPropagation());
    this._el.heroConfirm.addEventListener('click', (e) => e.stopPropagation());
    this._el.heroSwitch.addEventListener('change', () => {
      const sw = this._el.heroSwitch;
      const c = this._config.controls.enabled;
      const st = c && this._hass.states[c.entity];
      const isOn = !!st && st.state === 'on';
      sw.checked = isOn;   // l'interrupteur ne bouge qu'une fois confirmé
      if (!c || !st || this._readOnly()) return;
      this._confirm(this._el.heroConfirm,
        isOn ? 'Couper l\'automatisation ? Les unités ne seront plus pilotées.'
             : 'Réactiver l\'automatisation de la clim ?',
        isOn ? 'Couper' : 'Activer',
        () => this._setToggle(c.entity, !isOn));
    });

    this._el.pathBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this._pathOpen = !this._pathOpen;
      this._el.path.classList.toggle('open', this._pathOpen);
      this._el.pathBtn.classList.toggle('on', this._pathOpen);
    });
    this._el.settingsToggle.addEventListener('click', () => {
      this._settingsOpen = !this._settingsOpen;
      this._applySettingsOpen();
      if (!this._settingsOpen && this._unlocked) this._relock();
    });

    this._settingsOpen = this._config.show_settings === 'expanded';
    this._pathOpen = false;
    this._settingsSig = null;
    this._built = true;
  }

  _applySettingsOpen() {
    const open = this._settingsOpen || this._config.show_settings === 'expanded';
    this._el.settingsBody.classList.toggle('open', open);
    this._el.settingsToggle.classList.toggle('expanded', open);
    this._el.settingsToggle.style.display =
      this._config.show_settings === 'expanded' ? 'none' : '';
  }

  // ---------- Render ----------

  _render() {
    const st = this._hass && this._hass.states[this._config.entity];
    if (!st) {
      this._el.heroTitle.textContent = 'Entité introuvable';
      this._el.heroReason.textContent = this._config.entity;
      return;
    }
    const a = st.attributes || {};
    this._attrs = a;
    const mode = MODES[this._mode(st, a)] || MODES.idle;

    this.style.setProperty('--clc-accent', mode.color);
    this._el.accent.classList.toggle('active', mode.active);
    this._el.heroIcon.classList.toggle('active', mode.active);
    this._el.heroIconEl.setAttribute('icon', mode.icon);
    this._el.heroTitle.textContent = st.state && st.state !== 'unknown' ? st.state : mode.title;
    this._el.heroReason.textContent = a.reason || '—';

    this._renderHeroSwitch();
    this._renderBudget(a);
    this._renderPath(a);
    this._renderUnits(a);
    this._renderPills(a);
    this._renderSettings(a);
  }

  _renderHeroSwitch() {
    const c = this._config.controls.enabled;
    const st = c && this._hass.states[c.entity];
    const show = this._config.hero_switch !== false && !!st;
    this._el.heroSwitchWrap.style.display = show ? '' : 'none';
    this._el.hero.classList.toggle('with-switch', show);
    if (!show) return;
    this._el.heroSwitch.checked = st.state === 'on';
    this._el.heroSwitch.disabled = this._readOnly();
  }

  _cutGroups(a) {
    return (Array.isArray(a.groups) ? a.groups : []).filter((g) => g && g.breaker_on === false);
  }

  _mode(st, a) {
    if (a.enabled === false) return 'disabled';
    // Flow v2 (routeur) : consignes modulées, plus de paliers ni de réservation.
    if (a.router_action !== undefined) {
      if ((a.active_count || 0) > 0) {
        if (String(st.state || '').indexOf('Ralenti') === 0) return a.cumulus_heating ? 'hot-water' : 'throttled';
        const modes = (a.units || []).filter((u) => u.desired === 'on' && u.owned).map((u) => u.need_mode);
        const cool = modes.indexOf('cool') !== -1, heat = modes.indexOf('heat') !== -1;
        return cool && heat ? 'mixed' : heat ? 'heating' : 'cooling';
      }
      if (this._cutGroups(a).length > 0) return 'breaker-off';
      if ((a.manual_count || 0) > 0 && (a.need_count || 0) === 0) return 'manual';
      if (a.any_temp_available === false) return 'sensor-error';
      if (a.router_action === 'start_pending') return 'deferred';
      if (a.cumulus_heating && (a.need_count || 0) > 0) return 'hot-water';
      if (a.can_cool === false && a.can_heat === false) return 'season-off';
      if ((a.need_count || 0) === 0) return 'comfort-ok';
      return 'idle';
    }
    if (a.grid_importing && a.hard_stop) return 'grid-import';
    // Le confort en cours prime sur l'avertissement disjoncteur : un groupe
    // hors tension pendant que l'autre rafraîchit ne justifie pas un hero
    // rouge. L'information reste portée par la légende et la liste des pièces.
    if (a.preempted_by_hot_water && (a.active_count || 0) === 0) return 'hot-water';
    if ((a.active_count || 0) > 0) {
      if (a.shed_deferred) return 'deferred';
      const modes = (a.units || []).filter((u) => u.desired === 'on' && u.owned).map((u) => u.need_mode);
      const cool = modes.indexOf('cool') !== -1;
      const heat = modes.indexOf('heat') !== -1;
      if (cool && heat) return 'mixed';
      return heat ? 'heating' : 'cooling';
    }
    if (this._cutGroups(a).length > 0) return 'breaker-off';
    if ((a.manual_count || 0) > 0 && (a.need_count || 0) === 0) return 'manual';
    if (a.any_temp_available === false) return 'sensor-error';
    if ((a.tier_pending_min || 0) > 0) return 'deferred';
    if (a.can_cool === false && a.can_heat === false) return 'season-off';
    if ((a.need_count || 0) === 0) return 'comfort-ok';
    return 'idle';
  }

  // --- Barre de budget, flow v2 : eau chaude / clim / export ---
  // Le routeur vise un export proche de la marge : la barre montre où part le
  // surplus, et l'écart que la boucle est en train de corriger.
  _renderRouterBudget(a) {
    const hw = a.cumulus_heating ? Math.max(0, Number(a.cumulus_draw_w) || 0) : 0;
    const clim = Math.max(0, Number(a.recoverable_w) || 0);
    const exp = Number(a.export_avg_w) || 0;
    const free = Math.max(0, exp - (Number(a.cumulus_yield_w) || 0));
    const importing = exp < -50;
    const scale = Math.max(1, hw + clim + free);
    const pct = (v) => `${Math.max(0, Math.min(100, (v / scale) * 100))}%`;
    this._el.segHw.style.width = pct(hw);
    this._el.segClim.style.width = pct(clim);
    this._el.segFree.style.width = pct(free);
    this._el.bar.classList.toggle('importing', importing);
    this._el.ticks.innerHTML = '';

    const item = (cls, label, value) =>
      `<div class="leg"><i class="${cls}"></i><span class="leg-l">${esc(label)}</span>`
      + `<span class="leg-v">${esc(value)}</span></div>`;
    let legend = '';
    if (hw > 0) legend += item('seg-hw', 'Eau chaude, prioritaire', fmtW(hw));
    if (clim > 0) legend += item('seg-clim', `Clim, ${a.active_count || 0} unité(s)`, fmtW(clim));
    legend += item('seg-free', importing ? 'Import' : 'Export', fmtW(Math.abs(exp)));
    const act = {
      deepen: 'consigne approfondie', relax: 'consigne relâchée', start: 'démarrage',
      start_pending: 'démarrage en confirmation', stop: 'arrêt', stop_pending: 'arrêt en attente',
    }[a.router_action];
    legend += `<div class="leg"><ha-icon icon="mdi:sine-wave"></ha-icon>`
      + `<span class="leg-l">Écart ${a.error_w > 0 ? '+' : ''}${fmtW(a.error_w)}`
      + `${act ? ' · ' + esc(act) : ''}</span></div>`;
    if (a.allowance_active && (a.import_allowance_w || 0) > 0) {
      legend += `<div class="leg"><ha-icon icon="mdi:transmission-tower-import"></ha-icon>`
        + `<span class="leg-l">Tolérance d'import ${fmtW(a.import_allowance_w)} (pièce hors cible)</span></div>`;
    }
    const cut = this._cutGroups(a);
    if (cut.length > 0) {
      legend += `<div class="leg warn"><ha-icon icon="mdi:electric-switch"></ha-icon>`
        + `<span class="leg-l">Disjoncteur ${esc(cut.map((g) => g.name).join(', '))} hors tension</span></div>`;
    }
    this._el.legend.innerHTML = legend;
  }

  // --- Barre de budget : eau chaude / clim / libre, paliers marqués ---
  _renderBudget(a) {
    if (a.router_action !== undefined) { this._renderRouterBudget(a); return; }
    const reserve = Math.max(0, Number(a.cumulus_reserve_w) || 0);
    const draw = Math.max(0, Number(a.clim_draw_recoverable) || 0);
    const avail = Number(a.available_w) || 0;
    const trig = Math.max(1, Number(a.surplus_trigger_per_unit) || 800);
    const free = Math.max(0, avail - draw);
    const importing = a.grid_importing === true;

    // Échelle : au moins un palier de plus que ce qui est occupé, pour que la
    // prochaine marche reste visible.
    const used = reserve + draw + free;
    const scale = Math.max(used, reserve + trig * ((a.active_count || 0) + 1), trig);

    const pct = (v) => `${Math.max(0, Math.min(100, (v / scale) * 100))}%`;
    this._el.segHw.style.width = pct(reserve);
    this._el.segClim.style.width = pct(draw);
    this._el.segFree.style.width = pct(free);
    this._el.bar.classList.toggle('importing', importing);

    // Paliers, comptés à partir de la fin de la réservation eau chaude
    const maxTicks = Math.min(Number(a.max_units) || 5, 6);
    let ticks = '';
    for (let k = 1; k <= maxTicks; k++) {
      const at = reserve + trig * k;
      if (at > scale) break;
      const reached = avail >= trig * k;
      ticks += `<div class="tick${reached ? ' reached' : ''}" style="left:${(at / scale) * 100}%">`
        + `<span>${k}</span></div>`;
    }
    this._el.ticks.innerHTML = ticks;

    const item = (cls, label, value) =>
      `<div class="leg"><i class="${cls}"></i><span class="leg-l">${esc(label)}</span>`
      + `<span class="leg-v">${esc(value)}</span></div>`;

    let legend = '';
    if (reserve > 0) legend += item('seg-hw', `Eau chaude (jusqu'à ${fmtT(a.hot_water_priority_temp, 0)})`, fmtW(reserve));
    if (draw > 0) legend += item('seg-clim', `Clim, ${a.active_count || 0} unité(s)`, fmtW(draw));
    legend += item('seg-free', 'Libre', fmtW(free));
    if (importing) {
      legend += `<div class="leg warn"><ha-icon icon="mdi:transmission-tower-import"></ha-icon>`
        + `<span class="leg-l">Import réseau en cours</span></div>`;
    }
    const cut = this._cutGroups(a);
    if (cut.length > 0) {
      legend += `<div class="leg warn"><ha-icon icon="mdi:electric-switch"></ha-icon>`
        + `<span class="leg-l">Disjoncteur ${esc(cut.map((g) => g.name).join(', '))}`
        + ` hors tension</span></div>`;
    }
    this._el.legend.innerHTML = legend;
  }

  // --- Chemin de décision : 6 priorités du flow ---
  // Même échelle que la carte cumulus : règle décisive en gras, valeurs à droite
  _ladderHtml(steps) {
    return `
      <div class="ladder">
        <div class="ladder-title">Chemin de décision</div>
        ${steps.map((s) => `
          <div class="ladder-row st-${s.status}">
            <ha-icon icon="${s.status === 'fired' ? 'mdi:arrow-right-bold-circle'
                          : s.status === 'pass' ? 'mdi:check' : 'mdi:minus'}"></ha-icon>
            <span class="ladder-label">${esc(s.label)}</span>
            <span class="ladder-note">${esc(s.detail || '')}</span>
          </div>`).join('')}
      </div>`;
  }

  _renderPath(a) {
    if (Array.isArray(a.decision_path) && a.decision_path.length) {
      this._el.path.innerHTML = this._ladderHtml(a.decision_path.map((s) => ({
        label: s.label, detail: s.detail,
        status: s.status === 'hit' ? 'fired' : s.status === 'pass' ? 'pass' : 'skip',
      })));
      return;
    }
    const steps = [];
    const push = (label, state, detail) => steps.push({ label, state, detail });
    let decided = false;
    const mark = (ok, label, detail) => {
      if (decided) { push(label, 'skip', detail); return; }
      if (!ok) { decided = true; push(label, 'stop', detail); return; }
      push(label, 'pass', detail);
    };

    mark(a.enabled !== false, '1. Automatisation active',
      a.enabled === false ? 'désactivée, aucune commande' : 'activée');

    const outOfScope = (a.manual_count || 0) + (a.hold_count || 0);
    mark(true, '2. Pièces dans le périmètre',
      outOfScope > 0 ? `${outOfScope} hors périmètre (manuel ou pause)` : 'toutes disponibles');

    mark((a.need_count || 0) > 0, '3. Besoin de confort',
      `${a.need_count || 0} pièce(s) en demande sur ${a.unit_count || 0}`);

    mark(!a.preempted_by_hot_water, '4. Eau chaude servie',
      a.cumulus_reserve_reason || '—');

    mark((a.fundable_units || 0) > 0, '5. Palier de surplus',
      `${fmtW(a.available_w)} libre → ${a.fundable_units || 0} unité(s) finançable(s)`
      + ((a.tier_pending_min || 0) > 0 ? `, confirmation ${a.tier_pending_min} min` : ''));

    mark(!a.shed_deferred, '6. Anti court-cycle',
      a.shed_deferred
        ? `arrêt de ${a.shed_blocked_by || '?'} en attente du min-run`
        : `${a.active_count || 0} unité(s) en marche`);

    this._el.path.innerHTML = this._ladderHtml(steps.map((s) => ({
      label: s.label, detail: s.detail, status: s.state === 'stop' ? 'fired' : s.state,
    })));
  }

  // --- Pièces, par ordre de priorité ---
  _renderUnits(a) {
    if (!this._config.show_units || !Array.isArray(a.units) || a.units.length === 0) {
      this._el.units.innerHTML = '';
      this._el.units.style.display = 'none';
      return;
    }
    this._el.units.style.display = '';

    // Le réordonnancement n'est proposé que si le helper existe réellement :
    // sans lui, l'ordre vient de CLIM_UNITS et n'est pas modifiable d'ici.
    const helper = a.priority_helper;
    const canReorder = !!(helper && this._hass.states[helper]) && !this._readOnly();
    if (!canReorder || this._locked()) this._reorder = false;

    // Affichage optimiste : le flow met quelques secondes à republier son
    // sensor, l'ordre demandé est donc appliqué localement en attendant.
    const units = a.units.slice();
    if (this._pendingOrder) {
      const live = units.map((u) => u.entity_id).join(',');
      if (live === this._pendingOrder.join(',') || Date.now() - this._pendingAt > 30000) {
        this._pendingOrder = null;
      } else {
        const rank = (u) => {
          const k = this._pendingOrder.indexOf(u.entity_id);
          return k < 0 ? 999 : k;
        };
        units.sort((x, y) => rank(x) - rank(y));
      }
    }

    const rows = units.map((u, i) => {
      const need = NEED[u.need_mode] || NEED.none;
      let badge = 'veille';
      let cls = 'idle';
      if (u.breaker_on === false) { badge = 'disjoncteur'; cls = 'err'; }
      else if (u.available === false) { badge = 'injoignable'; cls = 'err'; }
      else if (u.manual_control) { badge = 'manuel'; cls = 'manual'; }
      else if (u.hold_active) { badge = 'pause'; cls = 'manual'; }
      else if (u.desired === 'on' && u.owned) { badge = 'en marche'; cls = 'run'; }
      else if ((u.min_off_left_min || 0) > 0) { badge = `${u.min_off_left_min} min`; cls = 'wait'; }
      else if (u.mode_supported === false) { badge = 'mode absent'; cls = 'err'; }

      const sp = u.target_setpoint != null ? u.target_setpoint : u.store_target;
      const target = (sp != null && (u.desired === 'on' || u.store_target != null)) ? ` → ${fmtT(sp)}` : '';
      const power = (u.power_w || 0) > 0 ? ` · ${fmtW(u.power_w)}` : '';
      const arrows = this._reorder ? `
          <span class="u-move">
            <button class="mv" data-mv="up" data-i="${i}" ${i === 0 ? 'disabled' : ''}
                    title="Monter" aria-label="Monter">
              <ha-icon icon="mdi:chevron-up"></ha-icon>
            </button>
            <button class="mv" data-mv="down" data-i="${i}"
                    ${i === units.length - 1 ? 'disabled' : ''}
                    title="Descendre" aria-label="Descendre">
              <ha-icon icon="mdi:chevron-down"></ha-icon>
            </button>
          </span>` : '';
      return `
        <div class="unit ${cls}${this._reorder ? ' reordering' : ''}" data-entity="${esc(u.entity_id)}">
          <span class="u-pri">${i + 1}</span>
          <span class="u-name">
            ${esc(u.label)}
            ${u.group ? `<span class="u-group">${esc(u.group)}</span>` : ''}
          </span>
          <span class="u-temp">${u.current_temp != null ? fmtT(u.current_temp) : '—'}${target}${power}</span>
          <span class="u-need" style="color:${need.color}">
            <ha-icon icon="${need.icon}"></ha-icon>
          </span>
          <span class="u-badge">${esc(badge)}</span>
          ${arrows}
        </div>`;
    }).join('');

    const head = `
      <div class="units-head">
        <span>Pièces, par priorité</span>
        ${canReorder && this._locked() ? `
          <button class="info-btn" data-lock="unlock"
                  title="Déverrouiller pour réordonner" aria-label="Déverrouiller pour réordonner">
            <ha-icon icon="mdi:lock-outline"></ha-icon>
          </button>` : ''}
        ${canReorder && !this._locked() ? `
          <button class="info-btn${this._reorder ? ' on' : ''}" id="reorderBtn"
                  title="Réordonner les priorités" aria-label="Réordonner les priorités">
            <ha-icon icon="${this._reorder ? 'mdi:check' : 'mdi:swap-vertical'}"></ha-icon>
          </button>` : ''}
      </div>`;
    const hint = this._reorder
      ? `<div class="reorder-hint">Ordre de service du surplus : le premier servi est
         le dernier délesté. Enregistré dans <code>${esc(helper)}</code>.</div>`
      : '';
    this._el.units.innerHTML = head + hint + rows;

    this._el.units.querySelectorAll('.unit').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.u-move')) return;   // une flèche n'est pas un tap de ligne
        this._moreInfo(el.dataset.entity);
      });
    });
    const btn = this.shadowRoot.getElementById('reorderBtn');
    if (btn) {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this._locked()) return;
        this._reorder = !this._reorder;
        this._armRelock();
        this._render();
      });
    }
    this._wireLock(this._el.units);
    this._el.units.querySelectorAll('.mv').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        this._movePriority(units, Number(el.dataset.i), el.dataset.mv === 'up' ? -1 : 1);
      });
    });
  }

  // Écrit le nouvel ordre dans le helper. Le flow y est abonné par un trigger,
  // la prise en compte est donc immédiate ; l'affichage est optimiste en
  // attendant que le sensor soit republié.
  _movePriority(units, index, delta) {
    if (this._locked()) return;
    this._armRelock();
    const j = index + delta;
    if (j < 0 || j >= units.length) return;
    const order = units.map((u) => u.entity_id);
    [order[index], order[j]] = [order[j], order[index]];

    // Préfixe `climate.` retiré : un input_text plafonne à 255 caractères, et le
    // flow accepte aussi bien l'entity_id complet que sa partie utile.
    const value = order.map((id) => id.replace(/^climate\./, '')).join(',');
    if (value.length > 255) {
      console.error('CLIM-SOLAIRE-CARD : ordre trop long pour un input_text ('
        + value.length + ' > 255 caractères), écriture abandonnée.');
      return;
    }

    this._pendingOrder = order;
    this._pendingAt = Date.now();
    this._hass.callService('input_text', 'set_value',
      { entity_id: this._attrs.priority_helper, value });
    this._render();
  }

  _renderPills(a) {
    const pills = [];
    const pill = (icon, label, value, color) => pills.push(
      `<div class="chip" style="--chip-color:${color || 'var(--clc-text-2)'}">
        <ha-icon icon="${icon}"></ha-icon>
        <div class="chip-text"><div class="v">${esc(value)}</div><div class="l">${esc(label)}</div></div>
      </div>`);

    pill('mdi:solar-power-variant', 'Production', fmtW(a.solar_power), '#ffb300');
    if (a.router_action !== undefined) {
      pill('mdi:flash', a.clim_power_total_w > (a.recoverable_w || 0) + 50
        ? `Clim, dont ${fmtW(a.clim_power_total_w - (a.recoverable_w || 0))} à la main` : 'Clim',
        fmtW(a.clim_power_total_w), '#1e88e5');
      if (a.clim_kwh_today != null) {
        pill('mdi:counter', a.clim_solar_share_today != null
          ? `Aujourd'hui · ${a.clim_solar_share_today} % solaire` : 'Aujourd\'hui',
          `${a.clim_kwh_today}${nbsp}kWh`, '#757575');
      }
      if (a.outdoor_temp != null) pill('mdi:thermometer', `Extérieur (${a.outdoor_source || '?'})`, fmtT(a.outdoor_temp), '#757575');
      if (a.forecast_today_max != null) {
        pill('mdi:weather-partly-cloudy', 'Prévision du jour',
          `${Math.round(a.forecast_today_min)}–${Math.round(a.forecast_today_max)}${nbsp}°C`, '#757575');
      }
      this._el.pills.innerHTML = pills.join('');
      return;
    }
    pill('mdi:transmission-tower', 'Surplus potentiel', fmtW(a.potential_surplus), '#43a047');
    if ((a.cumulus_reserve_w || 0) > 0) {
      pill('mdi:water-boiler', 'Réservé eau chaude', fmtW(a.cumulus_reserve_w), '#26a69a');
    }
    if (a.clim_power_total_measured != null) {
      // Total mesuré aux disjoncteurs : il inclut les unités lancées à la main,
      // contrairement au récupérable affiché dans la barre.
      const extra = Math.round(a.clim_power_total_measured - (a.clim_draw_recoverable || 0));
      const label = extra > 50 ? `Mesuré, dont ${fmtW(extra)} hors flow` : 'Conso mesurée';
      pill('mdi:flash', label, fmtW(a.clim_power_total_measured), '#1e88e5');
    }
    if (a.observed_draw_per_unit_w != null) {
      const off = a.clim_load_w && Math.abs(a.observed_draw_per_unit_w - a.clim_load_w) > a.clim_load_w * 0.25;
      pill('mdi:tune-variant', off ? `À calibrer (réglé ${fmtW(a.clim_load_w)})` : 'Par unité',
        fmtW(a.observed_draw_per_unit_w), off ? '#fb8c00' : '#757575');
    }
    if (a.clim_kwh_today != null) {
      pill('mdi:counter', 'Aujourd\'hui', `${a.clim_kwh_today}${nbsp}kWh`, '#757575');
    }
    if (a.outdoor_temp != null) {
      pill('mdi:thermometer', 'Extérieur', fmtT(a.outdoor_temp), '#757575');
    }
    this._el.pills.innerHTML = pills.join('');
  }

  // ---------- Réglages ----------

  // Le panneau n'est reconstruit que si sa structure change (helper apparu ou
  // disparu, options d'un sélecteur, verrou). Sinon les valeurs sont mises à
  // jour en place : un curseur tenu ne saute plus à chaque republication.
  _renderSettings(autoAttrs) {
    if (this._config.show_settings === false) {
      this._el.settings.style.display = 'none';
      return;
    }
    this._el.settings.style.display = '';
    this._applySettingsOpen();

    const hass = this._hass;
    const sig = [this._locked(), this._readOnly(), this._config.lock !== false];
    for (const key of CONTROL_ORDER) {
      const c = this._config.controls[key];
      const st = c && hass.states[c.entity];
      sig.push(key, !c ? 'x' : !st ? 'missing'
        : c.type === 'select' ? (st.attributes.options || []).join('|') : 'ok');
    }
    const signature = JSON.stringify(sig);
    if (signature !== this._settingsSig) {
      this._settingsSig = signature;
      this._buildSettings();
    }
    this._updateSettings(autoAttrs);
  }

  _buildSettings() {
    const hass = this._hass;
    const dis = this._locked() ? ' disabled' : '';
    let html = this._lockRowHtml();
    for (const key of CONTROL_ORDER) {
      const c = this._config.controls[key];
      if (!c) continue;
      const st = hass.states[c.entity];
      if (!st) {
        if (c.optional) continue;
        html += `<div class="setting-row missing">${esc(c.label)} : <code>${esc(c.entity)}</code> introuvable</div>`;
        continue;
      }
      const label = `<div class="setting-label">${c.icon ? `<ha-icon icon="${c.icon}"></ha-icon>` : ''}<span>${esc(c.label)}</span></div>`;
      const desc = c.desc ? `<div class="setting-desc">${esc(c.desc)}</div>` : '';

      if (c.type === 'toggle') {
        html += `
          <div class="setting-row toggle-row" data-row="${key}">
            ${label}
            <label class="switch">
              <input type="checkbox" data-ctl="${key}"${dis}>
              <span class="switch-track"><span class="switch-thumb"></span></span>
            </label>
          </div>`;
      } else if (c.type === 'select') {
        const opts = (st.attributes.options || [])
          .map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join('');
        html += `
          <div class="setting-row" data-row="${key}">
            <div class="setting-header">
              ${label}
              <select class="sel" data-ctl="${key}"${dis}>${opts}</select>
            </div>
            ${desc}
          </div>`;
      } else {
        html += `
          <div class="setting-row" data-row="${key}">
            <div class="setting-header">
              ${label}
              <div class="setting-value">
                <span class="setting-value-main" data-rv="${key}">—</span>
                <span class="setting-value-sub" data-sub="${key}"></span>
              </div>
            </div>
            ${desc}
            <input type="range" class="slider" data-ctl="${key}"${dis}>
          </div>`;
      }
    }
    this._el.settingsBody.classList.toggle('locked', !!dis);
    this._el.settingsBody.innerHTML = html;
    this._wireControls();
    this._wireLock(this._el.settingsBody);
  }

  _updateSettings(autoAttrs) {
    const body = this._el.settingsBody;
    body.querySelectorAll('[data-ctl]').forEach((el) => {
      const c = this._config.controls[el.dataset.ctl];
      const st = c && this._hass.states[c.entity];
      if (!st) return;
      if (el.type === 'checkbox') {
        // Coupure en attente de confirmation : l'interrupteur reste sur l'état réel
        el.checked = st.state === 'on';
      } else if (el.tagName === 'SELECT') {
        if (this.shadowRoot.activeElement !== el) el.value = st.state;
      } else {
        const a = st.attributes;
        el.min = a.min != null ? a.min : 0;
        el.max = a.max != null ? a.max : 100;
        el.step = a.step != null ? a.step : 1;
        const val = Number(st.state);
        // Valeur envoyée en attente de retour de HA : on la garde affichée
        // plutôt que de revenir un instant sur l'ancienne.
        const held = el._sent != null && Date.now() < el._sentUntil && Number(el._sent) !== val;
        if (!held) el._sent = null;
        if (!el._dragging && !held && !isNaN(val)) {
          el.value = val;
          this._updateSliderFill(el);
          this._showSliderValue(el, c, st);
        }
        const sub = body.querySelector(`[data-sub="${el.dataset.ctl}"]`);
        if (sub) {
          const v = c.subtitleAttr ? autoAttrs[c.subtitleAttr] : null;
          sub.textContent = v != null
            ? `${c.subtitleLabel} ${v}${c.subtitleUnit ? nbsp + c.subtitleUnit : ''}` : '';
        }
      }
    });
  }

  _showSliderValue(el, c, st) {
    const rv = this._el.settingsBody.querySelector(`[data-rv="${el.dataset.ctl}"]`);
    if (!rv) return;
    const step = Number(el.step) || 1;
    const digits = step >= 1 ? 0 : step >= 0.1 ? 1 : 2;
    const unit = (st && st.attributes.unit_of_measurement) || '';
    rv.textContent = `${Number(el.value).toFixed(digits)}${unit ? nbsp + unit : ''}`;
  }

  _updateSliderFill(el) {
    const min = Number(el.min) || 0;
    const max = Number(el.max) || 100;
    const pct = max > min ? ((Number(el.value) - min) / (max - min)) * 100 : 0;
    el.style.setProperty('--fill-pct', `${pct}%`);
  }

  // ---------- Verrou ----------

  // Lecture seule imposée : option admin_only et utilisateur non administrateur.
  // Garde-fou d'interface uniquement, les droits réels restent ceux de HA.
  _readOnly() {
    const u = this._hass && this._hass.user;
    return !!(this._config.admin_only && u && !u.is_admin);
  }

  _locked() {
    if (this._readOnly()) return true;
    return this._config.lock !== false && !this._unlocked;
  }

  _lockTimeoutMs() {
    const s = Number(this._config.lock_timeout);
    return (isFinite(s) && s > 0 ? s : 30) * 1000;
  }

  _unlock() {
    if (this._readOnly()) return;
    this._unlocked = true;
    this._armRelock();
    this._render();
  }

  _relock() {
    clearTimeout(this._lockTimer);
    this._cancelConfirm();
    this._unlocked = false;
    this._reorder = false;
    if (this._hass) this._render();
  }

  // Chaque interaction repousse le reverrouillage : il ne survient qu'après
  // une vraie période d'inactivité, jamais au milieu d'un réglage.
  _armRelock() {
    if (this._config.lock === false) return;
    clearTimeout(this._lockTimer);
    this._lockTimer = setTimeout(() => this._relock(), this._lockTimeoutMs());
  }

  _lockRowHtml() {
    if (this._readOnly()) {
      return `<div class="lock-row"><ha-icon icon="mdi:lock-outline"></ha-icon>
        <span class="lock-l">Lecture seule, réglages réservés aux administrateurs</span></div>`;
    }
    if (this._config.lock === false) return '';
    if (this._locked()) {
      return `<div class="lock-row"><ha-icon icon="mdi:lock-outline"></ha-icon>
        <span class="lock-l">Réglages verrouillés</span>
        <button class="lock-btn" data-lock="unlock">Déverrouiller</button></div>`;
    }
    return `<div class="lock-row open"><ha-icon icon="mdi:lock-open-variant-outline"></ha-icon>
      <span class="lock-l">Déverrouillé, reverrouillage après
        ${Math.round(this._lockTimeoutMs() / 1000)}${nbsp}s d'inactivité</span>
      <button class="lock-btn" data-lock="lock">Verrouiller</button></div>`;
  }

  _wireLock(root) {
    root.querySelectorAll('[data-lock]').forEach((el) => {
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        if (el.dataset.lock === 'unlock') this._unlock();
        else this._relock();
      });
    });
  }

  _wireControls() {
    this._el.settingsBody.querySelectorAll('[data-ctl]').forEach((el) => {
      const key = el.dataset.ctl;
      const c = this._config.controls[key];
      if (!c) return;
      const domain = c.entity.split('.')[0];
      if (el.type === 'checkbox') {
        el.addEventListener('change', () => {
          if (this._locked()) { el.checked = !el.checked; return; }
          this._armRelock();
          const on = el.checked;
          if (on || key !== 'enabled') { this._setToggle(c.entity, on); return; }
          // Couper l'automatisation laisse les unités sans pilote : confirmation
          el.checked = true;
          this._confirm(el.closest('.setting-row'),
            'Couper l\'automatisation ? Les unités ne seront plus pilotées.', 'Couper',
            () => this._setToggle(c.entity, false));
        });
      } else if (el.tagName === 'SELECT') {
        el.addEventListener('change', () => {
          if (this._locked()) return;
          this._armRelock();
          const svc = domain === 'select' ? 'select' : 'input_select';
          this._hass.callService(svc, 'select_option', { entity_id: c.entity, option: el.value });
        });
      } else {
        // Glissé : affichage seul. Envoi au relâché uniquement, une valeur
        // intermédiaire ne part jamais vers HA.
        const stopDrag = () => { el._dragging = false; };
        el.addEventListener('pointerdown', () => { el._dragging = true; });
        el.addEventListener('pointerup', stopDrag);
        el.addEventListener('pointercancel', stopDrag);
        el.addEventListener('input', () => {
          this._armRelock();
          this._updateSliderFill(el);
          this._showSliderValue(el, c, this._hass.states[c.entity]);
        });
        el.addEventListener('change', () => {
          el._dragging = false;
          if (this._locked()) return;
          this._armRelock();
          const v = Number(el.value);
          el._sent = v;
          el._sentUntil = Date.now() + 5000;
          const svc = domain === 'number' ? 'number' : 'input_number';
          this._hass.callService(svc, 'set_value', { entity_id: c.entity, value: v });
        });
      }
    });
  }

  // Service explicite on/off plutôt que toggle : si l'état a changé entre-temps
  // (autre écran, automatisation), un toggle ferait l'inverse de ce qui est vu.
  _setToggle(entityId, on) {
    const domain = entityId.split('.')[0];
    const svc = domain === 'input_boolean' || domain === 'switch' ? domain : 'homeassistant';
    this._hass.callService(svc, on ? 'turn_on' : 'turn_off', { entity_id: entityId });
  }

  // Barre de confirmation sous la ligne concernée, annulée d'elle-même après 8 s
  _confirm(anchor, text, okLabel, onOk) {
    this._cancelConfirm();
    if (!anchor) return;
    const bar = document.createElement('div');
    bar.className = 'confirm';
    bar.innerHTML = `<span class="confirm-l">${esc(text)}</span>
      <button class="confirm-btn" data-c="no">Annuler</button>
      <button class="confirm-btn ok" data-c="yes">${esc(okLabel)}</button>`;
    bar.addEventListener('click', (e) => {
      e.stopPropagation();
      const b = e.target.closest('[data-c]');
      if (!b) return;
      this._cancelConfirm();
      if (b.dataset.c === 'yes' && !this._readOnly()) onOk();
    });
    anchor.appendChild(bar);
    this._confirmBar = bar;
    this._confirmTimer = setTimeout(() => this._cancelConfirm(), 8000);
  }

  _cancelConfirm() {
    clearTimeout(this._confirmTimer);
    if (this._confirmBar) this._confirmBar.remove();
    this._confirmBar = null;
  }

  _moreInfo(entityId) {
    if (!entityId) return;
    const ev = new Event('hass-more-info', { bubbles: true, composed: true });
    ev.detail = { entityId };
    this.dispatchEvent(ev);
  }

  // ---------- Styles ----------

  _css() {
    return `
      :host {
        --clc-accent: var(--primary-color);
        --clc-text: var(--primary-text-color);
        --clc-text-2: var(--secondary-text-color);
        --clc-divider: var(--divider-color, rgba(127,127,127,0.18));
      }
      ha-card { padding: 0; overflow: hidden; }

      .accent {
        position: relative; height: 4px; overflow: hidden;
        background: var(--clc-accent); transition: background 0.4s ease;
      }
      .accent.active::after {
        content: ''; position: absolute; top: 0; left: -40%; width: 40%; height: 100%;
        background: linear-gradient(90deg, rgba(255,255,255,0) 0%,
          rgba(255,255,255,0.5) 50%, rgba(255,255,255,0) 100%);
        animation: clc-shimmer 2.4s linear infinite;
      }
      @keyframes clc-shimmer { 0% { left: -40%; } 100% { left: 100%; } }

      /* Composants partagés avec la carte cumulus (mêmes valeurs) :
         en-tête, titres de section, bouton info, chemin de décision,
         tuiles, réglages, curseur, interrupteur, verrou, confirmation. */
      .hero {
        display: grid; grid-template-columns: 56px 1fr; gap: 14px; align-items: center;
        padding: 14px 18px 8px 18px; cursor: pointer;
      }
      .hero.with-switch { grid-template-columns: 56px 1fr auto; }
      .hero-switch input:disabled ~ .switch-track { opacity: 0.5; cursor: not-allowed; }
      .hero-confirm { padding: 0 18px; }
      .hero-confirm .confirm { margin: 4px 0 6px 0; }
      .hero-icon {
        width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center;
        background: color-mix(in srgb, var(--clc-accent) 16%, transparent);
        color: var(--clc-accent);
        transition: background 0.4s ease, color 0.4s ease, box-shadow 0.4s ease;
      }
      .hero-icon ha-icon { --mdc-icon-size: 28px; }
      .hero-icon.active {
        animation: clc-pulse 2.2s ease-in-out infinite;
        box-shadow: 0 0 18px -4px var(--clc-accent);
      }
      @keyframes clc-pulse { 0%,100% { transform: scale(1); } 50% { transform: scale(1.06); } }
      .hero-text { min-width: 0; }
      .hero-title { font-size: 1.05rem; font-weight: 600; color: var(--clc-text); line-height: 1.25; }
      .hero-reason {
        font-size: 0.82rem; color: var(--clc-text-2); line-height: 1.35; margin-top: 2px;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
      }

      /* Budget */
      .budget { padding: 6px 18px 10px 18px; }
      .budget-head, .units-head {
        display: flex; align-items: center; justify-content: space-between;
        font-size: 0.72rem; color: var(--clc-text-2); margin-bottom: 6px;
        text-transform: uppercase; letter-spacing: 0.06em;
      }
      .info-btn {
        all: unset; width: 24px; height: 24px; display: grid; place-items: center;
        border-radius: 50%; cursor: pointer; color: var(--clc-text-2); flex-shrink: 0;
        transition: background 0.2s ease, color 0.2s ease;
      }
      .info-btn ha-icon { --mdc-icon-size: 16px; }
      .info-btn:hover {
        background: color-mix(in srgb, var(--clc-text-2) 14%, transparent); color: var(--clc-text);
      }
      .info-btn.on { color: var(--clc-accent); }

      .bar {
        position: relative; display: flex; height: 22px; border-radius: 11px;
        overflow: hidden; background: var(--clc-divider);
      }
      .bar.importing { box-shadow: inset 0 0 0 2px #e53935; }
      .seg { transition: width 0.5s ease; }
      .seg-hw   { background: #26a69a; }
      .seg-clim { background: var(--clc-accent); }
      .seg-free { background: color-mix(in srgb, #43a047 45%, transparent); }
      i.seg-hw, i.seg-clim, i.seg-free {
        display: inline-block; width: 10px; height: 10px; border-radius: 3px; flex: none;
      }
      .ticks { position: absolute; inset: 0; pointer-events: none; }
      .tick {
        position: absolute; top: 0; bottom: 0; width: 0;
        border-left: 2px dashed rgba(255,255,255,0.55);
      }
      .tick span {
        position: absolute; top: 50%; left: 3px; transform: translateY(-50%);
        font-size: 0.6rem; font-weight: 700; color: rgba(255,255,255,0.75);
      }
      .tick.reached { border-left-color: rgba(255,255,255,0.95); }
      .tick.reached span { color: #fff; }

      .legend {
        display: flex; flex-wrap: wrap; gap: 4px 14px; margin-top: 8px;
        font-size: 0.78rem; color: var(--clc-text-2);
      }
      .leg { display: flex; align-items: center; gap: 6px; }
      .leg-v { font-weight: 600; color: var(--clc-text); }
      .leg.warn { color: #e53935; }
      .leg.warn ha-icon { --mdc-icon-size: 16px; }

      /* Chemin de décision */
      .path {
        display: none; margin-top: 10px; padding: 8px 10px; border-radius: 10px;
        background: color-mix(in srgb, var(--clc-text-2) 6%, transparent);
      }
      .path.open { display: block; }
      .ladder { display: flex; flex-direction: column; gap: 2px; }
      .ladder-title {
        font-size: 0.62rem; color: var(--clc-text-2); text-transform: uppercase;
        letter-spacing: 0.05em; margin-bottom: 4px;
      }
      .ladder-row {
        display: grid; grid-template-columns: 18px auto 1fr; gap: 8px; align-items: center;
        font-size: 0.74rem; color: var(--clc-text-2); padding: 2px 0;
      }
      .ladder-row ha-icon { --mdc-icon-size: 14px; }
      .ladder-row.st-pass ha-icon { color: #43a047; }
      .ladder-row.st-fired { color: var(--clc-text); font-weight: 600; }
      .ladder-row.st-fired ha-icon { color: var(--clc-accent); }
      .ladder-row.st-skip { opacity: 0.45; }
      .ladder-row.warn .ladder-note { color: #e53935; }
      .ladder-note {
        text-align: right; font-variant-numeric: tabular-nums; min-width: 0; overflow-wrap: anywhere;
      }

      /* Pièces */
      .units { padding: 4px 18px 8px 18px; }
      .reorder-hint {
        font-size: 0.72rem; color: var(--clc-text-2); line-height: 1.35;
        padding: 2px 0 6px 0;
      }
      .reorder-hint code { font-size: 0.68rem; }
      .unit.reordering { cursor: default; }
      .u-move { display: flex; gap: 2px; }
      .u-move .mv {
        background: none; border: 1px solid var(--clc-divider); border-radius: 6px;
        padding: 0; width: 26px; height: 24px; cursor: pointer;
        color: var(--clc-text); display: grid; place-items: center;
      }
      .u-move .mv[disabled] { opacity: 0.3; cursor: default; }
      .u-move .mv ha-icon { --mdc-icon-size: 16px; }
      .unit {
        display: grid; grid-template-columns: 18px 1fr auto 22px auto;
        gap: 8px; align-items: center; padding: 6px 0;
        border-top: 1px solid var(--clc-divider); font-size: 0.84rem; cursor: pointer;
      }
      .unit:first-of-type { border-top: none; }
      .u-pri {
        font-size: 0.7rem; font-weight: 700; color: var(--clc-text-2);
        text-align: center;
      }
      .u-name { color: var(--clc-text); min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .u-group {
        font-size: 0.66rem; color: var(--clc-text-2); border: 1px solid var(--clc-divider);
        border-radius: 6px; padding: 0 4px; margin-left: 6px; white-space: nowrap;
      }
      .u-temp { color: var(--clc-text-2); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .u-need ha-icon { --mdc-icon-size: 17px; }
      .u-badge {
        font-size: 0.68rem; padding: 2px 7px; border-radius: 9px; white-space: nowrap;
        background: var(--clc-divider); color: var(--clc-text-2);
      }
      .unit.run .u-badge { background: color-mix(in srgb, #43a047 22%, transparent); color: #2e7d32; }
      .unit.wait .u-badge { background: color-mix(in srgb, #fb8c00 22%, transparent); color: #ef6c00; }
      .unit.manual .u-badge { background: color-mix(in srgb, #8e24aa 20%, transparent); color: #6a1b9a; }
      .unit.err .u-badge { background: color-mix(in srgb, #e53935 20%, transparent); color: #c62828; }

      /* Tuiles */
      .chips {
        display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
        gap: 8px; padding: 6px 18px 12px 18px;
      }
      .chip {
        display: grid; grid-template-columns: auto 1fr; gap: 10px; align-items: center;
        padding: 8px 12px; border-radius: 12px;
        background: linear-gradient(135deg,
          color-mix(in srgb, var(--chip-color) 18%, transparent),
          color-mix(in srgb, var(--chip-color) 6%, transparent));
      }
      @supports not (background: color-mix(in srgb, red, blue)) {
        .chip { background: var(--clc-divider); }
      }
      .chip ha-icon { --mdc-icon-size: 20px; color: var(--chip-color); }
      .chip-text { min-width: 0; }
      .chip .v {
        font-size: 0.95rem; font-weight: 700; color: var(--clc-text);
        font-variant-numeric: tabular-nums; line-height: 1.1; white-space: nowrap;
      }
      .chip .l {
        font-size: 0.68rem; color: var(--clc-text-2); text-transform: uppercase;
        letter-spacing: 0.05em; margin-top: 1px;
      }

      /* Réglages */
      .settings { border-top: 1px solid var(--clc-divider); }
      .settings-toggle {
        all: unset; box-sizing: border-box; width: 100%;
        display: flex; justify-content: space-between; align-items: center;
        padding: 10px 18px; cursor: pointer; user-select: none; transition: background 0.2s;
      }
      .settings-toggle:hover { background: color-mix(in srgb, var(--clc-text-2) 6%, transparent); }
      .settings-toggle-label {
        display: flex; align-items: center; gap: 8px; font-size: 0.85rem; font-weight: 500;
        color: var(--clc-text-2); text-transform: uppercase; letter-spacing: 0.05em;
      }
      .settings-toggle-label ha-icon { --mdc-icon-size: 18px; }
      .chevron { --mdc-icon-size: 22px; color: var(--clc-text-2); transition: transform 0.3s ease; }
      .settings-toggle.expanded .chevron { transform: rotate(180deg); }
      .settings-body { display: none; padding: 4px 18px 16px 18px; }
      .settings-body.open { display: block; }
      .setting-row { display: flex; flex-direction: column; gap: 6px; padding: 10px 0; }
      .setting-row + .setting-row { border-top: 1px solid var(--clc-divider); }
      .setting-row.missing { display: block; color: #e53935; font-size: 0.78rem; }
      .toggle-row { flex-direction: row; align-items: center; justify-content: space-between; flex-wrap: wrap; }
      .setting-header { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
      .setting-label {
        display: flex; align-items: center; gap: 8px;
        font-size: 0.9rem; color: var(--clc-text); font-weight: 500;
      }
      .setting-label ha-icon { --mdc-icon-size: 18px; color: var(--clc-text-2); }
      .setting-value { display: flex; align-items: baseline; gap: 8px; font-variant-numeric: tabular-nums; }
      .setting-value-main { font-size: 0.95rem; font-weight: 700; color: var(--clc-accent); white-space: nowrap; }
      .setting-value-sub { font-size: 0.75rem; color: var(--clc-text-2); white-space: nowrap; }
      .setting-value-sub:empty { display: none; }
      .setting-desc { font-size: 0.72rem; color: var(--clc-text-2); line-height: 1.3; margin-top: -2px; }
      .slider {
        -webkit-appearance: none; appearance: none; width: 100%; height: 6px; margin: 4px 0;
        border-radius: 3px; background: var(--clc-divider);
        background-image: linear-gradient(var(--clc-accent), var(--clc-accent));
        background-size: var(--fill-pct, 0%) 100%; background-repeat: no-repeat;
        outline: none; cursor: pointer;
      }
      .slider::-webkit-slider-thumb {
        -webkit-appearance: none; appearance: none; width: 18px; height: 18px; border-radius: 50%;
        background: var(--clc-accent); cursor: pointer; box-shadow: 0 2px 6px rgba(0,0,0,0.25);
        transition: transform 0.15s ease, box-shadow 0.15s ease;
      }
      .slider::-webkit-slider-thumb:hover { transform: scale(1.15); box-shadow: 0 3px 10px rgba(0,0,0,0.35); }
      .slider::-webkit-slider-thumb:active { transform: scale(1.25); }
      .slider::-moz-range-thumb {
        width: 18px; height: 18px; border-radius: 50%; background: var(--clc-accent);
        cursor: pointer; border: none; box-shadow: 0 2px 6px rgba(0,0,0,0.25);
      }
      .sel {
        font-family: inherit; font-size: 0.82rem; padding: 3px 6px; border-radius: 6px;
        border: 1px solid var(--clc-divider); background: transparent; color: var(--clc-text);
      }
      .switch { position: relative; width: 44px; height: 24px; flex-shrink: 0; }
      .switch input { opacity: 0; width: 0; height: 0; }
      .switch-track {
        position: absolute; inset: 0; background: var(--clc-divider); border-radius: 12px;
        cursor: pointer; transition: background 0.25s ease;
      }
      .switch-thumb {
        position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; background: white;
        border-radius: 50%; box-shadow: 0 1px 3px rgba(0,0,0,0.35); transition: transform 0.25s ease;
      }
      .switch input:checked ~ .switch-track { background: var(--clc-accent); }
      .switch input:checked ~ .switch-track .switch-thumb { transform: translateX(20px); }

      /* Verrou */
      .lock-row {
        display: flex; align-items: center; gap: 8px; padding: 6px 0 8px 0;
        font-size: 0.78rem; color: var(--clc-text-2);
      }
      .lock-row ha-icon { --mdc-icon-size: 17px; flex: none; }
      .lock-row.open ha-icon { color: var(--clc-accent); }
      .lock-l { flex: 1; min-width: 0; line-height: 1.3; }
      .lock-btn {
        flex: none; font-family: inherit; font-size: 0.76rem; cursor: pointer;
        padding: 4px 10px; border-radius: 12px; color: var(--clc-text);
        border: 1px solid var(--clc-divider); background: transparent;
      }
      .lock-row:not(.open) .lock-btn { border-color: var(--clc-accent); color: var(--clc-accent); }
      .settings-body.locked .setting-row:not(.missing) { opacity: 0.55; }

      /* Confirmation */
      .confirm {
        flex-basis: 100%; display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px;
        padding: 8px 10px; border-radius: 10px;
        background: color-mix(in srgb, #e53935 12%, transparent);
        font-size: 0.78rem; color: var(--clc-text);
      }
      .confirm-l { flex: 1 1 160px; line-height: 1.3; }
      .confirm-btn {
        font-family: inherit; font-size: 0.76rem; cursor: pointer; padding: 4px 10px;
        border-radius: 12px; border: 1px solid var(--clc-divider);
        background: transparent; color: var(--clc-text);
      }
      .confirm-btn.ok { background: #e53935; border-color: #e53935; color: #fff; }
      .settings-body.locked input, .settings-body.locked select,
      .settings-body.locked .switch-track { cursor: not-allowed; }

      @media (max-width: 460px) {
        .unit { grid-template-columns: 16px 1fr auto 20px; }
        .u-move { grid-column: -2 / -1; }
        .u-badge { grid-column: 2 / -1; justify-self: start; }
      }
    `;
  }
}

// ---------- Éditeur visuel ----------

const EDITOR_LABELS = {
  enabled: 'Automatisation (interrupteur)', season: 'Mode saison', target_cool: 'Cible froid',
  target_heat: 'Cible chaud', import_allowance: 'Tolérance d\'import',
};

const CONTROL_DOMAINS = {
  toggle: ['input_boolean', 'switch'],
  select: ['input_select', 'select'],
  slider: ['input_number', 'number'],
};

// Même mécanique que l'éditeur de la carte cumulus : ha-form natif, sélecteurs
// d'entités filtrés par domaine, valeurs par défaut absentes du YAML.
class ClimSolaireCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = JSON.parse(JSON.stringify(config || {}));
    this._ensureBuilt();
    this._syncForm();
  }

  set hass(hass) {
    this._hass = hass;
    this._ensureBuilt();
    if (this._form) {
      this._form.hass = hass;
      this._syncForm();
    }
  }

  _ensureBuilt() {
    if (this._form) return;
    // hass ET config requis : construit trop tôt, ha-form émet des
    // value-changed parasites à champs vides qui effaceraient les contrôles.
    if (!this._hass || !this._config) return;
    if (!this.shadowRoot) this.attachShadow({ mode: 'open' });
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; }
        ha-form { display: block; }
        .hint { margin: 0 0 10px 0; font-size: 0.78rem; color: var(--secondary-text-color); line-height: 1.4; }
      </style>
      <p class="hint">
        Min, max et pas des sliders lus depuis chaque helper. Champ de contrôle
        vidé : ligne masquée.
      </p>`;
    this._form = document.createElement('ha-form');
    this._form.addEventListener('value-changed', (e) => this._onFormChanged(e));
    this._form.computeLabel = (sc) => this._label(sc);
    this._form.computeHelper = (sc) => this._helper(sc);
    this.shadowRoot.appendChild(this._form);
    this._form.hass = this._hass;
    this._form.schema = this._schema();
  }

  _schema() {
    return [
      { name: 'entity', required: true, selector: { entity: { filter: { domain: 'sensor' } } } },
      {
        name: 'show_settings',
        selector: {
          select: {
            mode: 'dropdown',
            options: [
              { value: 'collapsible', label: 'Repliable (défaut)' },
              { value: 'expanded', label: 'Toujours ouvert' },
              { value: 'hidden', label: 'Masqué' },
            ],
          },
        },
      },
      { name: 'show_units', selector: { boolean: {} } },
      { name: 'hero_switch', selector: { boolean: {} } },
      { name: 'lock', selector: { boolean: {} } },
      {
        name: 'lock_timeout',
        selector: { number: { min: 5, max: 600, step: 5, mode: 'box', unit_of_measurement: 's' } },
      },
      { name: 'admin_only', selector: { boolean: {} } },
      {
        name: 'controls_section',
        type: 'expandable',
        flatten: true,   // champs à la racine de data, sinon imbriqués sous controls_section
        title: 'Contrôles',
        expanded: true,
        schema: CONTROL_ORDER.map((key) => ({
          name: `ctrl_${key}`,
          selector: { entity: { filter: { domain: CONTROL_DOMAINS[DEFAULT_CONTROLS[key].type] } } },
        })),
      },
    ];
  }

  _label(sc) {
    const labels = {
      entity: 'Entité (sensor du flow)',
      show_settings: 'Panneau réglages',
      show_units: 'Liste des pièces',
      hero_switch: 'Interrupteur d\'automatisation dans l\'en-tête',
      lock: 'Verrou des commandes',
      lock_timeout: 'Reverrouillage après inactivité',
      admin_only: 'Lecture seule pour les non-administrateurs',
      controls_section: 'Contrôles',
    };
    if (labels[sc.name]) return labels[sc.name];
    if (sc.name && sc.name.startsWith('ctrl_')) return EDITOR_LABELS[sc.name.slice(5)] || sc.name;
    return undefined;
  }

  _helper(sc) {
    if (sc.name === 'entity') return 'sensor.clim_automation ou équivalent';
    if (sc.name === 'hero_switch') return 'Confirmation demandée à chaque bascule';
    if (sc.name === 'lock') return 'Bouton « Déverrouiller » requis avant réglage ou réordonnancement';
    if (sc.name === 'admin_only') return 'Garde-fou d\'interface, les droits réels restent ceux de Home Assistant';
    if (sc.name && sc.name.startsWith('ctrl_')) {
      const def = DEFAULT_CONTROLS[sc.name.slice(5)];
      return def ? `Défaut : ${def.entity}${def.optional ? ' (optionnel)' : ''}, vide pour masquer` : undefined;
    }
    return undefined;
  }

  _configToData(cfg) {
    const data = {
      entity: cfg.entity || '',
      show_settings: cfg.show_settings === false ? 'hidden' : (cfg.show_settings || 'collapsible'),
      show_units: cfg.show_units !== false,
      hero_switch: cfg.hero_switch !== false,
      lock: cfg.lock !== false,
      lock_timeout: cfg.lock_timeout != null ? Number(cfg.lock_timeout) : 30,
      admin_only: cfg.admin_only === true,
    };
    const ctl = cfg.controls || {};
    for (const key of CONTROL_ORDER) {
      const u = ctl[key];
      let id;
      if (u === false || u === null) id = '';
      else if (typeof u === 'string') id = u;
      else if (u && typeof u === 'object' && u.entity) id = u.entity;
      else id = DEFAULT_CONTROLS[key].entity;
      data[`ctrl_${key}`] = id;
    }
    return data;
  }

  _dataToConfig(data) {
    const cfg = { ...this._config };
    cfg.entity = data.entity || '';
    if (data.show_settings === 'hidden') cfg.show_settings = false;
    else if (!data.show_settings || data.show_settings === 'collapsible') delete cfg.show_settings;
    else cfg.show_settings = data.show_settings;
    if (data.show_units === false) cfg.show_units = false;
    else delete cfg.show_units;
    if (data.hero_switch === false) cfg.hero_switch = false;
    else delete cfg.hero_switch;
    if (data.lock === false) cfg.lock = false;
    else delete cfg.lock;
    const timeout = Number(data.lock_timeout);
    if (timeout > 0 && timeout !== 30) cfg.lock_timeout = timeout;
    else delete cfg.lock_timeout;
    if (data.admin_only === true) cfg.admin_only = true;
    else delete cfg.admin_only;

    // Contrôles enregistrés tels quels, défaut compris : si un défaut change
    // dans une version future, un choix explicite n'est pas perdu.
    const controls = {};
    for (const key of CONTROL_ORDER) {
      const id = data[`ctrl_${key}`] || '';
      const existing = this._config.controls && this._config.controls[key];
      if (!id) controls[key] = false;
      else if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
        controls[key] = { ...existing, entity: id };
      } else controls[key] = id;
    }
    cfg.controls = controls;
    return cfg;
  }

  _syncForm() {
    if (!this._form || !this._config) return;
    const data = this._configToData(this._config);
    const json = JSON.stringify(data);
    if (json === this._lastDataJson) return;
    this._lastDataJson = json;
    this._form.data = data;
    this._syncedOnce = true;
  }

  _onFormChanged(e) {
    if (!this._syncedOnce) return;
    const data = e.detail.value;
    this._lastDataJson = JSON.stringify(data);
    this._config = this._dataToConfig(data);
    this.dispatchEvent(new CustomEvent('config-changed', {
      detail: { config: this._config }, bubbles: true, composed: true,
    }));
  }
}

if (!customElements.get('clim-solaire-card-editor')) {
  customElements.define('clim-solaire-card-editor', ClimSolaireCardEditor);
}

if (!customElements.get('clim-solaire-card')) {
  customElements.define('clim-solaire-card', ClimSolaireCard);
}

window.customCards = window.customCards || [];
window.customCards.push({
  type: 'clim-solaire-card',
  name: 'Clim Solaire',
  description: "Carte tableau de bord pour la climatisation gratuite sur surplus solaire, eau chaude prioritaire",
  preview: false,
  documentationURL: 'https://github.com/LightD31/hacs-water',
});
})();
