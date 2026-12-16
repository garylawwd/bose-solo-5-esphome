// LawwdSoundbarCard — Standalone Liquid Glass Lovelace Card for Bose Solo 5 (ESPHome)
// Features:
//   - True physical-remote continuous press-and-hold Vol - / Vol + (108ms NEC rate)
//   - Live 0-100% volume bar with PS5/PC target tick markers
//   - 1-click 5-level Bass picker (1-5) without messing up tracked volume
//   - Hidden calibration drawer with live step counter + Save PS5 / Save PC / Save Max
//   - Automatic hass-more-info popup override for media_player.bose_solo_5 (NeonPlan 3D friendly)

class LawwdSoundbarCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._hass = null;
    this._config = {};
    this._rendered = false;
    this._showSettings = false;
    this._showBtMedia = false;
    this._showBass = false;
    this._bassLevel = 3;
    this._stepCount = 0;
    this._isHolding = false;
    this._optimisticUntil = 0;
    this._commitTimer = null;
    this._holdTimeout = null;
    this._holdInterval = null;
    this._activeHoldBtn = null;
    this._boundStopHold = () => this._stopHold();
  }

  static getStubConfig() {
    return {
      type: 'custom:lawwd-soundbar-card',
      name: 'Soundbar',
      repeat_ms: 108
    };
  }

  setConfig(config) {
    this._config = Object.assign({
      name: 'Soundbar',
      repeat_ms: 108,
      hold_delay_ms: 280,
      power_entity: 'button.sitting_room_bose_solo_5_power',
      mute_entity: 'button.sitting_room_bose_solo_5_mute',
      aux_entity: 'button.sitting_room_bose_solo_5_aux',
      bt_entity: 'button.sitting_room_bose_solo_5_bluetooth',
      bass_entity: 'button.sitting_room_bose_solo_5_bass',
      vol_up_entity: 'button.sitting_room_bose_solo_5_volume_up',
      vol_down_entity: 'button.sitting_room_bose_solo_5_volume_down',
      prev_entity: 'button.sitting_room_bose_solo_5_previous_track',
      play_entity: 'button.sitting_room_bose_solo_5_play_pause',
      stop_entity: 'button.sitting_room_bose_solo_5_stop',
      next_entity: 'button.sitting_room_bose_solo_5_next_track',
      profile_entity: 'input_select.bose_active_profile',
      auto_entity: 'input_boolean.bose_auto_volume',
      est_vol_entity: 'input_number.bose_estimated_volume',
      ps5_steps_entity: 'input_number.bose_ps5_volume_steps',
      pc_steps_entity: 'input_number.bose_pc_volume_steps',
      zero_steps_entity: 'input_number.bose_zero_reset_steps'
    }, config || {});
    if (this._rendered) this._updateState();
  }

  connectedCallback() {
    window.addEventListener('blur', this._boundStopHold);
    window.addEventListener('pointerup', this._boundStopHold);
    window.addEventListener('pointercancel', this._boundStopHold);
  }

  disconnectedCallback() {
    this._stopHold();
    if (this._commitTimer) {
      clearTimeout(this._commitTimer);
      this._commitTimer = null;
    }
    window.removeEventListener('blur', this._boundStopHold);
    window.removeEventListener('pointerup', this._boundStopHold);
    window.removeEventListener('pointercancel', this._boundStopHold);
  }

  getCardSize() { return 4; }

  getGridOptions() {
    return {
      columns: 12,
      min_columns: 6,
      rows: 'auto'
    };
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._rendered) {
      this._render();
      this._rendered = true;
    }
    this._updateState();
  }

  _getNum(entityId, fallback) {
    if (!this._hass || !entityId) return fallback;
    const obj = this._hass.states[entityId];
    const n = obj ? Number(obj.state) : NaN;
    return isNaN(n) ? fallback : Math.round(n);
  }

  _pressButton(entityId) {
    if (!this._hass || !entityId) return;
    this._hass.callService('button', 'press', { entity_id: entityId });
  }

  _deriveProfile(step) {
    if (step <= 0) return 'Zero';
    const ps5 = this._getNum(this._config.ps5_steps_entity, 10);
    const pc = this._getNum(this._config.pc_steps_entity, 22);
    if (step === ps5) return 'PS5';
    if (step === pc) return 'PC';
    return 'Custom';
  }

  _commitEstimatedVolume() {
    if (!this._hass) return;
    const step = Math.max(0, Math.min(100, Math.round(this._stepCount)));
    const profile = this._deriveProfile(step);
    this._optimisticUntil = Date.now() + 900;
    if (this._hass.states[this._config.est_vol_entity]) {
      this._hass.callService('input_number', 'set_value', {
        entity_id: this._config.est_vol_entity,
        value: step
      });
    }
    if (this._hass.states[this._config.profile_entity]) {
      this._hass.callService('input_select', 'select_option', {
        entity_id: this._config.profile_entity,
        option: profile
      });
    }
  }

  _scheduleCommit() {
    if (this._commitTimer) clearTimeout(this._commitTimer);
    this._commitTimer = setTimeout(() => {
      this._commitTimer = null;
      this._commitEstimatedVolume();
    }, 220);
  }

  _startHold(btnEl, direction) {
    this._stopHold();
    this._isHolding = true;
    this._activeHoldBtn = btnEl;
    btnEl.classList.add('pressing');

    const entityId = direction === 'up' ? this._config.vol_up_entity : this._config.vol_down_entity;
    const step = () => {
      this._pressButton(entityId);
      const maxCap = this._showSettings ? 100 : this._getNum(this._config.zero_steps_entity, 100);
      if (direction === 'up') {
        this._stepCount = Math.min(maxCap, this._stepCount + 1);
      } else {
        this._stepCount = Math.max(0, this._stepCount - 1);
      }
      this._optimisticUntil = Date.now() + 1200;
      this._updateVolumeUI(this._stepCount, this._deriveProfile(this._stepCount));
    };

    step();
    const holdDelay = Number(this._config.hold_delay_ms) || 280;
    const repeatMs = Math.max(90, Number(this._config.repeat_ms) || 108);

    this._holdTimeout = setTimeout(() => {
      this._holdInterval = setInterval(step, repeatMs);
    }, holdDelay);
  }

  _stopHold() {
    const wasHolding = this._isHolding;
    this._isHolding = false;
    if (this._holdTimeout) {
      clearTimeout(this._holdTimeout);
      this._holdTimeout = null;
    }
    if (this._holdInterval) {
      clearInterval(this._holdInterval);
      this._holdInterval = null;
    }
    if (this._activeHoldBtn) {
      this._activeHoldBtn.classList.remove('pressing');
      this._activeHoldBtn = null;
    }
    if (wasHolding) {
      this._scheduleCommit();
    }
  }

  _flashSaved(btnEl, defaultLabel) {
    btnEl.textContent = 'Saved!';
    btnEl.classList.add('saved');
    setTimeout(() => {
      btnEl.textContent = defaultLabel;
      btnEl.classList.remove('saved');
    }, 1200);
  }

  _updateVolumeUI(step, profile) {
    const $ = (id) => this.shadowRoot.getElementById(id);
    const maxSteps = Math.max(1, this._getNum(this._config.zero_steps_entity, 100));
    const ps5Steps = this._getNum(this._config.ps5_steps_entity, 10);
    const pcSteps = this._getNum(this._config.pc_steps_entity, 22);
    const pct = Math.max(0, Math.min(100, Math.round((step / maxSteps) * 100)));

    const countEl = $('cal-count');
    if (countEl) countEl.textContent = String(step);

    const fillEl = $('vol-fill');
    if (fillEl) fillEl.style.width = `${pct}%`;

    const metaEl = $('vol-meta');
    if (metaEl) metaEl.textContent = maxSteps === 100 ? `${pct}%` : `${pct}% \u00B7 ${step}/${maxSteps}`;

    const ps5Tick = $('tick-ps5');
    if (ps5Tick) ps5Tick.style.left = `${Math.min(100, (ps5Steps / maxSteps) * 100)}%`;

    const pcTick = $('tick-pc');
    if (pcTick) pcTick.style.left = `${Math.min(100, (pcSteps / maxSteps) * 100)}%`;

    const subEl = $('card-sub');
    if (subEl) {
      subEl.textContent = profile === 'Custom'
        ? `Bose Solo 5 \u2022 Custom (${pct}%)`
        : `Bose Solo 5 \u2022 ${profile} (${pct}%)`;
    }

    $('preset-zero').classList.toggle('active', profile === 'Zero');
    $('preset-ps5').classList.toggle('active', profile === 'PS5');
    $('preset-pc').classList.toggle('active', profile === 'PC');
  }

  _render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host {
          display: block;
          width: 100%;
          -webkit-tap-highlight-color: transparent;
          user-select: none;
          -webkit-user-select: none;
        }
        .card {
          position: relative;
          border-radius: 24px;
          background: var(--chip-bg-on, rgba(0, 0, 0, 0.32));
          backdrop-filter: blur(14px);
          -webkit-backdrop-filter: blur(14px);
          border: 1px solid rgba(255, 255, 255, 0.08);
          padding: 14px;
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          gap: 10px;
          color: rgba(255, 255, 255, 0.9);
          font-family: inherit;
        }
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          padding: 0 2px;
        }
        .title-wrap {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .title-icon {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: rgba(255, 255, 255, 0.08);
          display: flex;
          align-items: center;
          justify-content: center;
          color: rgba(255, 255, 255, 0.88);
          flex-shrink: 0;
        }
        .title-icon ha-icon { --mdc-icon-size: 19px; display: flex; }
        .title-text {
          display: flex;
          flex-direction: column;
          min-width: 0;
        }
        .title {
          font-size: 14px;
          font-weight: 600;
          letter-spacing: 0.1px;
          line-height: 1.2;
          color: rgba(255, 255, 255, 0.95);
        }
        .subtitle {
          font-size: 11px;
          color: rgba(255, 255, 255, 0.58);
          line-height: 1.2;
          margin-top: 2px;
        }
        .header-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        }
        .auto-pill {
          height: 30px;
          padding: 0 11px;
          border-radius: 15px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(0, 0, 0, 0.25);
          color: rgba(255, 255, 255, 0.55);
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 0.2px;
          display: flex;
          align-items: center;
          gap: 5px;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .auto-pill ha-icon { --mdc-icon-size: 14px; display: flex; }
        .auto-pill.on {
          background: rgba(56, 189, 248, 0.2);
          border-color: rgba(56, 189, 248, 0.45);
          color: #7dd3fc;
        }
        .gear-btn {
          width: 30px;
          height: 30px;
          border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(0, 0, 0, 0.25);
          color: rgba(255, 255, 255, 0.65);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .gear-btn ha-icon { --mdc-icon-size: 16px; display: flex; }
        .gear-btn.active {
          background: rgba(255, 255, 255, 0.16);
          color: #ffffff;
          border-color: rgba(255, 255, 255, 0.28);
        }

        .vol-meter {
          display: flex;
          flex-direction: column;
          gap: 5px;
          padding: 2px 2px 0;
        }
        .vol-meter-top {
          display: flex;
          justify-content: space-between;
          align-items: center;
          font-size: 11px;
          color: rgba(255, 255, 255, 0.55);
        }
        .vol-meta {
          font-weight: 600;
          color: rgba(255, 255, 255, 0.85);
          font-variant-numeric: tabular-nums;
        }
        .vol-track {
          position: relative;
          height: 8px;
          border-radius: 999px;
          background: rgba(0, 0, 0, 0.34);
          border: 1px solid rgba(255, 255, 255, 0.06);
          overflow: hidden;
        }
        .vol-fill {
          position: absolute;
          left: 0;
          top: 0;
          bottom: 0;
          width: 0%;
          border-radius: 999px;
          background: linear-gradient(90deg, rgba(56, 189, 248, 0.5) 0%, rgba(125, 211, 252, 0.95) 100%);
          box-shadow: 0 0 10px rgba(56, 189, 248, 0.45);
          transition: width 0.14s ease-out;
        }
        .vol-tick {
          position: absolute;
          top: 0;
          bottom: 0;
          width: 2px;
          background: rgba(255, 255, 255, 0.38);
          pointer-events: none;
          transform: translateX(-1px);
        }

        .row-4 {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
        }
        .row-vol {
          display: grid;
          grid-template-columns: 1.35fr 0.85fr 1.35fr;
          gap: 8px;
        }
        .btn {
          position: relative;
          border: 1px solid rgba(255, 255, 255, 0.08);
          background: rgba(255, 255, 255, 0.06);
          color: rgba(255, 255, 255, 0.88);
          border-radius: 16px;
          padding: 10px 6px;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 4px;
          cursor: pointer;
          touch-action: manipulation;
          transition: transform 0.1s ease, background 0.15s ease, border-color 0.15s ease;
        }
        .btn ha-icon { --mdc-icon-size: 21px; display: flex; pointer-events: none; }
        .btn span { font-size: 11px; font-weight: 500; opacity: 0.82; pointer-events: none; }
        .btn:hover { background: rgba(255, 255, 255, 0.11); }
        .btn:active, .btn.pressing {
          transform: scale(0.95);
          background: rgba(255, 255, 255, 0.18);
          border-color: rgba(255, 255, 255, 0.25);
        }

        .btn.power ha-icon { color: #f87171; filter: drop-shadow(0 0 6px rgba(248, 113, 113, 0.45)); }
        .btn.mute ha-icon { color: #fbbf24; }
        .btn.aux ha-icon { color: #38bdf8; }
        .btn.bt ha-icon { color: #818cf8; }
        .btn.bt.open {
          background: rgba(129, 140, 248, 0.18);
          border-color: rgba(129, 140, 248, 0.45);
        }

        .btn.vol {
          flex-direction: row;
          gap: 7px;
          padding: 14px 10px;
          border-radius: 18px;
          background: rgba(255, 255, 255, 0.08);
          touch-action: none;
        }
        .btn.vol ha-icon { --mdc-icon-size: 23px; }
        .btn.vol span { font-size: 13px; font-weight: 600; opacity: 0.95; }
        .btn.vol.pressing {
          background: rgba(56, 189, 248, 0.24);
          border-color: rgba(56, 189, 248, 0.55);
          color: #ffffff;
        }

        .bt-drawer {
          display: none;
          grid-template-columns: repeat(4, 1fr);
          gap: 8px;
          padding: 8px;
          border-radius: 16px;
          background: rgba(0, 0, 0, 0.24);
          border: 1px solid rgba(129, 140, 248, 0.22);
        }
        .bt-drawer.open { display: grid; }
        .bt-drawer .btn { padding: 8px 4px; border-radius: 12px; }
        .bt-drawer .btn ha-icon { --mdc-icon-size: 19px; }

        .btn.bass.open {
          background: rgba(168, 85, 247, 0.2);
          border-color: rgba(168, 85, 247, 0.48);
          color: #e9d5ff;
        }
        .bass-drawer {
          display: none;
          flex-direction: column;
          gap: 6px;
          padding: 8px 10px;
          border-radius: 16px;
          background: rgba(0, 0, 0, 0.26);
          border: 1px solid rgba(168, 85, 247, 0.26);
        }
        .bass-drawer.open { display: flex; }
        .bass-head {
          display: flex;
          justify-content: space-between;
          font-size: 11px;
          color: rgba(255, 255, 255, 0.6);
        }
        .bass-row {
          display: grid;
          grid-template-columns: repeat(5, 1fr);
          gap: 6px;
        }
        .bass-lvl {
          border: 1px solid rgba(255, 255, 255, 0.08);
          background: rgba(255, 255, 255, 0.06);
          color: rgba(255, 255, 255, 0.8);
          border-radius: 11px;
          padding: 7px 0;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .bass-lvl:hover { background: rgba(255, 255, 255, 0.12); }
        .bass-lvl:active { transform: scale(0.94); }
        .bass-lvl.active {
          background: rgba(168, 85, 247, 0.28);
          border-color: rgba(192, 132, 252, 0.6);
          color: #f3e8ff;
        }

        .preset-bar {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 6px;
          padding: 4px;
          border-radius: 16px;
          background: rgba(0, 0, 0, 0.26);
          border: 1px solid rgba(255, 255, 255, 0.06);
        }
        .preset-btn {
          border: 1px solid transparent;
          background: transparent;
          color: rgba(255, 255, 255, 0.65);
          border-radius: 12px;
          padding: 8px 6px;
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.18s ease;
        }
        .preset-btn ha-icon { --mdc-icon-size: 16px; display: flex; pointer-events: none; }
        .preset-btn:hover { color: rgba(255, 255, 255, 0.9); background: rgba(255, 255, 255, 0.06); }
        .preset-btn:active { transform: scale(0.96); }
        .preset-btn.active {
          background: rgba(56, 189, 248, 0.22);
          border-color: rgba(56, 189, 248, 0.48);
          color: #e0f2fe;
          box-shadow: 0 0 12px rgba(56, 189, 248, 0.18);
        }
        .preset-btn.zero.active {
          background: rgba(255, 255, 255, 0.14);
          border-color: rgba(255, 255, 255, 0.28);
          color: #ffffff;
          box-shadow: none;
        }

        .cal-drawer {
          display: none;
          flex-direction: column;
          gap: 10px;
          padding: 12px;
          border-radius: 16px;
          background: rgba(0, 0, 0, 0.32);
          border: 1px solid rgba(255, 255, 255, 0.1);
        }
        .cal-drawer.open { display: flex; }
        .cal-hint {
          font-size: 11px;
          color: rgba(255, 255, 255, 0.58);
          line-height: 1.35;
        }
        .cal-top {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          flex-wrap: wrap;
        }
        .cal-counter {
          font-size: 12px;
          font-weight: 600;
          color: rgba(255, 255, 255, 0.85);
          background: rgba(255, 255, 255, 0.08);
          padding: 5px 10px;
          border-radius: 10px;
        }
        .cal-counter strong { color: #7dd3fc; font-variant-numeric: tabular-nums; }
        .cal-saves {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
        }
        .save-btn {
          border: 1px solid rgba(56, 189, 248, 0.4);
          background: rgba(56, 189, 248, 0.16);
          color: #bae6fd;
          border-radius: 10px;
          padding: 5px 9px;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.15s ease;
        }
        .save-btn.max {
          border-color: rgba(251, 191, 36, 0.45);
          background: rgba(251, 191, 36, 0.14);
          color: #fde68a;
        }
        .save-btn:active { transform: scale(0.95); }
        .save-btn.saved {
          background: rgba(34, 197, 94, 0.25);
          border-color: rgba(34, 197, 94, 0.55);
          color: #bbf7d0;
        }
        .slider-row {
          display: grid;
          grid-template-columns: 78px 1fr 28px;
          align-items: center;
          gap: 8px;
          font-size: 12px;
          color: rgba(255, 255, 255, 0.78);
        }
        .slider-row input[type="range"] {
          width: 100%;
          accent-color: #38bdf8;
          cursor: pointer;
          margin: 0;
        }
        .slider-val {
          text-align: right;
          font-weight: 600;
          font-variant-numeric: tabular-nums;
          color: rgba(255, 255, 255, 0.92);
        }
      </style>

      <div class="card">
        <div class="header">
          <div class="title-wrap">
            <div class="title-icon"><ha-icon icon="mdi:soundbar"></ha-icon></div>
            <div class="title-text">
              <div class="title" id="card-title">Soundbar</div>
              <div class="subtitle" id="card-sub">Bose Solo 5</div>
            </div>
          </div>
          <div class="header-actions">
            <button class="auto-pill" id="auto-btn" type="button" title="Toggle Auto Volume">
              <ha-icon icon="mdi:auto-fix"></ha-icon>
              <span id="auto-lbl">Auto</span>
            </button>
            <button class="gear-btn" id="gear-btn" type="button" title="Calibrate Volume Levels">
              <ha-icon icon="mdi:tune-variant"></ha-icon>
            </button>
          </div>
        </div>

        <div class="row-4">
          <button class="btn power" id="btn-power" type="button"><ha-icon icon="mdi:power"></ha-icon><span>Power</span></button>
          <button class="btn mute" id="btn-mute" type="button"><ha-icon icon="mdi:volume-off"></ha-icon><span>Mute</span></button>
          <button class="btn aux" id="btn-aux" type="button"><ha-icon icon="mdi:audio-input-stereo-minijack"></ha-icon><span>AUX</span></button>
          <button class="btn bt" id="btn-bt" type="button"><ha-icon icon="mdi:bluetooth"></ha-icon><span>BT</span></button>
        </div>

        <div class="bt-drawer" id="bt-drawer">
          <button class="btn" id="btn-prev" type="button"><ha-icon icon="mdi:skip-previous"></ha-icon><span>Prev</span></button>
          <button class="btn" id="btn-play" type="button"><ha-icon icon="mdi:play-pause"></ha-icon><span>Play</span></button>
          <button class="btn" id="btn-stop" type="button"><ha-icon icon="mdi:stop"></ha-icon><span>Stop</span></button>
          <button class="btn" id="btn-next" type="button"><ha-icon icon="mdi:skip-next"></ha-icon><span>Next</span></button>
        </div>

        <div class="vol-meter">
          <div class="vol-meter-top">
            <span>Est. Volume</span>
            <span class="vol-meta" id="vol-meta">0%</span>
          </div>
          <div class="vol-track">
            <div class="vol-fill" id="vol-fill"></div>
            <div class="vol-tick" id="tick-ps5" title="PS5 target"></div>
            <div class="vol-tick" id="tick-pc" title="PC target"></div>
          </div>
        </div>

        <div class="row-vol">
          <button class="btn vol" id="btn-vdown" type="button"><ha-icon icon="mdi:volume-minus"></ha-icon><span>Vol −</span></button>
          <button class="btn bass" id="btn-bass" type="button"><ha-icon icon="mdi:speaker"></ha-icon><span>Bass</span></button>
          <button class="btn vol" id="btn-vup" type="button"><ha-icon icon="mdi:volume-plus"></ha-icon><span>Vol +</span></button>
        </div>

        <div class="bass-drawer" id="bass-drawer">
          <div class="bass-head"><span>Bass Level</span><span>1 Min &middot; 3 Mid &middot; 5 Max</span></div>
          <div class="bass-row">
            <button class="bass-lvl" data-bass="1" type="button">1</button>
            <button class="bass-lvl" data-bass="2" type="button">2</button>
            <button class="bass-lvl active" data-bass="3" type="button">3</button>
            <button class="bass-lvl" data-bass="4" type="button">4</button>
            <button class="bass-lvl" data-bass="5" type="button">5</button>
          </div>
        </div>

        <div class="preset-bar">
          <button class="preset-btn zero" id="preset-zero" type="button"><ha-icon icon="mdi:volume-off"></ha-icon><span>Zero</span></button>
          <button class="preset-btn" id="preset-ps5" type="button"><ha-icon icon="mdi:sony-playstation"></ha-icon><span>PS5</span></button>
          <button class="preset-btn" id="preset-pc" type="button"><ha-icon icon="mdi:desktop-tower"></ha-icon><span>PC</span></button>
        </div>

        <div class="cal-drawer" id="cal-drawer">
          <div class="cal-hint">Tap <b>Zero</b>, hold <b>Vol +</b> to Bose LED double-blink &rarr; <b>Save Max</b>. Then set <b>PS5</b> &amp; <b>PC</b> levels.</div>
          <div class="cal-top">
            <div class="cal-counter">Step: <strong id="cal-count">0</strong></div>
            <div class="cal-saves">
              <button class="save-btn" id="save-ps5" type="button">Save PS5</button>
              <button class="save-btn" id="save-pc" type="button">Save PC</button>
              <button class="save-btn max" id="save-max" type="button">Save Max</button>
            </div>
          </div>
          <div class="slider-row">
            <span>PS5 Steps</span>
            <input type="range" id="sl-ps5" min="1" max="100" step="1" />
            <span class="slider-val" id="val-ps5">10</span>
          </div>
          <div class="slider-row">
            <span>PC Steps</span>
            <input type="range" id="sl-pc" min="1" max="100" step="1" />
            <span class="slider-val" id="val-pc">22</span>
          </div>
          <div class="slider-row">
            <span>Max / Zero</span>
            <input type="range" id="sl-zero" min="15" max="100" step="1" />
            <span class="slider-val" id="val-zero">100</span>
          </div>
        </div>
      </div>
    `;

    const $ = (id) => this.shadowRoot.getElementById(id);

    this.shadowRoot.addEventListener('contextmenu', (e) => e.preventDefault());

    $('btn-power').addEventListener('click', () => this._pressButton(this._config.power_entity));
    $('btn-mute').addEventListener('click', () => this._pressButton(this._config.mute_entity));
    $('btn-aux').addEventListener('click', () => {
      this._pressButton(this._config.aux_entity);
      this._showBtMedia = false;
      $('bt-drawer').classList.remove('open');
      $('btn-bt').classList.remove('open');
    });
    $('btn-bt').addEventListener('click', () => {
      this._pressButton(this._config.bt_entity);
      this._showBtMedia = !this._showBtMedia;
      $('bt-drawer').classList.toggle('open', this._showBtMedia);
      $('btn-bt').classList.toggle('open', this._showBtMedia);
    });
    $('btn-bass').addEventListener('click', () => {
      this._showBass = !this._showBass;
      $('bass-drawer').classList.toggle('open', this._showBass);
      $('btn-bass').classList.toggle('open', this._showBass);
    });
    this.shadowRoot.querySelectorAll('.bass-lvl').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this._hass) return;
        const lvl = Number(btn.dataset.bass);
        this._bassLevel = lvl;
        this.shadowRoot.querySelectorAll('.bass-lvl').forEach((b) => {
          b.classList.toggle('active', Number(b.dataset.bass) === lvl);
        });
        this._hass.callService('script', 'bose_set_bass_level', { level: lvl });
      });
    });
    $('btn-prev').addEventListener('click', () => this._pressButton(this._config.prev_entity));
    $('btn-play').addEventListener('click', () => this._pressButton(this._config.play_entity));
    $('btn-stop').addEventListener('click', () => this._pressButton(this._config.stop_entity));
    $('btn-next').addEventListener('click', () => this._pressButton(this._config.next_entity));

    const bindHold = (el, dir) => {
      el.addEventListener('pointerdown', (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        if (el.setPointerCapture) {
          try { el.setPointerCapture(e.pointerId); } catch (_) {}
        }
        this._startHold(el, dir);
      });
      el.addEventListener('pointerup', () => this._stopHold());
      el.addEventListener('pointerleave', () => this._stopHold());
      el.addEventListener('pointercancel', () => this._stopHold());
    };
    bindHold($('btn-vdown'), 'down');
    bindHold($('btn-vup'), 'up');

    $('auto-btn').addEventListener('click', () => {
      if (!this._hass) return;
      this._hass.callService('input_boolean', 'toggle', { entity_id: this._config.auto_entity });
    });
    $('gear-btn').addEventListener('click', () => {
      this._showSettings = !this._showSettings;
      $('cal-drawer').classList.toggle('open', this._showSettings);
      $('gear-btn').classList.toggle('active', this._showSettings);
    });

    $('preset-zero').addEventListener('click', () => {
      if (!this._hass) return;
      this._stepCount = 0;
      this._optimisticUntil = Date.now() + 1500;
      this._updateVolumeUI(0, 'Zero');
      this._hass.callService('script', 'bose_reset_to_zero', { full_reset: true });
    });
    $('preset-ps5').addEventListener('click', () => {
      if (!this._hass) return;
      const target = this._getNum(this._config.ps5_steps_entity, 10);
      this._stepCount = target;
      this._optimisticUntil = Date.now() + 1500;
      this._updateVolumeUI(target, 'PS5');
      this._hass.callService('script', 'bose_set_profile', { target_profile: 'PS5' });
    });
    $('preset-pc').addEventListener('click', () => {
      if (!this._hass) return;
      const target = this._getNum(this._config.pc_steps_entity, 22);
      this._stepCount = target;
      this._optimisticUntil = Date.now() + 1500;
      this._updateVolumeUI(target, 'PC');
      this._hass.callService('script', 'bose_set_profile', { target_profile: 'PC' });
    });

    $('save-ps5').addEventListener('click', () => {
      if (!this._hass) return;
      const val = Math.max(1, Math.min(100, this._stepCount || 1));
      this._hass.callService('input_number', 'set_value', { entity_id: this._config.ps5_steps_entity, value: val });
      this._hass.callService('input_number', 'set_value', { entity_id: this._config.est_vol_entity, value: val });
      this._hass.callService('input_select', 'select_option', { entity_id: this._config.profile_entity, option: 'PS5' });
      this._flashSaved($('save-ps5'), 'Save PS5');
    });
    $('save-pc').addEventListener('click', () => {
      if (!this._hass) return;
      const val = Math.max(1, Math.min(100, this._stepCount || 1));
      this._hass.callService('input_number', 'set_value', { entity_id: this._config.pc_steps_entity, value: val });
      this._hass.callService('input_number', 'set_value', { entity_id: this._config.est_vol_entity, value: val });
      this._hass.callService('input_select', 'select_option', { entity_id: this._config.profile_entity, option: 'PC' });
      this._flashSaved($('save-pc'), 'Save PC');
    });
    $('save-max').addEventListener('click', () => {
      if (!this._hass) return;
      const val = Math.max(15, Math.min(100, this._stepCount || 100));
      this._hass.callService('input_number', 'set_value', { entity_id: this._config.zero_steps_entity, value: val });
      this._hass.callService('input_number', 'set_value', { entity_id: this._config.est_vol_entity, value: val });
      this._flashSaved($('save-max'), 'Save Max');
    });

    const bindSlider = (sliderId, valId, entityKey) => {
      const sl = $(sliderId);
      const vl = $(valId);
      sl.addEventListener('input', () => { vl.textContent = sl.value; });
      sl.addEventListener('change', () => {
        if (!this._hass) return;
        this._hass.callService('input_number', 'set_value', {
          entity_id: this._config[entityKey],
          value: Number(sl.value)
        });
      });
    };
    bindSlider('sl-ps5', 'val-ps5', 'ps5_steps_entity');
    bindSlider('sl-pc', 'val-pc', 'pc_steps_entity');
    bindSlider('sl-zero', 'val-zero', 'zero_steps_entity');
  }

  _updateState() {
    if (!this._hass || !this._rendered) return;
    const $ = (id) => this.shadowRoot.getElementById(id);

    $('card-title').textContent = this._config.name || 'Soundbar';

    const autoObj = this._hass.states[this._config.auto_entity];
    const autoOn = autoObj && autoObj.state === 'on';
    $('auto-btn').classList.toggle('on', Boolean(autoOn));
    $('auto-lbl').textContent = autoOn ? 'Auto On' : 'Auto Off';

    const syncSlider = (sliderId, valId, entityId, fallback) => {
      const v = this._getNum(entityId, fallback);
      const sl = $(sliderId);
      if (this.shadowRoot.activeElement !== sl) {
        sl.value = String(v);
        $(valId).textContent = String(v);
      }
    };
    syncSlider('sl-ps5', 'val-ps5', this._config.ps5_steps_entity, 10);
    syncSlider('sl-pc', 'val-pc', this._config.pc_steps_entity, 22);
    syncSlider('sl-zero', 'val-zero', this._config.zero_steps_entity, 100);

    if (!this._isHolding && Date.now() > this._optimisticUntil) {
      const hasEst = Boolean(this._hass.states[this._config.est_vol_entity]);
      const step = hasEst ? this._getNum(this._config.est_vol_entity, 0) : this._stepCount;
      this._stepCount = step;
      const profileObj = this._hass.states[this._config.profile_entity];
      const profile = profileObj ? profileObj.state : this._deriveProfile(step);
      this._updateVolumeUI(step, profile);
    }
  }
}

if (!customElements.get("lawwd-soundbar-card")) {
  customElements.define("lawwd-soundbar-card", LawwdSoundbarCard);
}

window.customCards = window.customCards || [];
if (!window.customCards.find(c => c.type === 'lawwd-soundbar-card')) {
  window.customCards.push({
    type: "lawwd-soundbar-card",
    name: "Lawwd Soundbar",
    description: "Liquid Glass Bose Solo 5 Remote with Hold-to-Repeat Volume & Presets",
    preview: true
  });
}

// Intercept hass-more-info for media_player.bose_solo_5 (outside Settings /config)
// so clicking the 3D soundbar in NeonPlan 3D opens LawwdSoundbarCard directly!
if (!window.__lawwdBoseModalInstalled) {
  window.__lawwdBoseModalInstalled = true;
  let activeOverlay = null;
  let hassSyncTimer = null;

  const closeBoseModal = () => {
    if (hassSyncTimer) {
      clearInterval(hassSyncTimer);
      hassSyncTimer = null;
    }
    if (activeOverlay) {
      activeOverlay.remove();
      activeOverlay = null;
    }
  };

  const openBoseModal = () => {
    closeBoseModal();
    const ha = document.querySelector('home-assistant');
    const overlay = document.createElement('div');
    overlay.id = 'lawwd-bose-modal';
    overlay.style.cssText = [
      'position:fixed', 'inset:0', 'z-index:9999',
      'display:flex', 'align-items:center', 'justify-content:center',
      'background:rgba(0,0,0,0.58)',
      'backdrop-filter:blur(8px)', '-webkit-backdrop-filter:blur(8px)',
      'padding:16px', 'box-sizing:border-box',
      'animation:lawwdFadeIn 0.16s ease-out'
    ].join(';');

    const styleTag = document.createElement('style');
    styleTag.textContent = '@keyframes lawwdFadeIn{from{opacity:0;transform:scale(0.96)}to{opacity:1;transform:scale(1)}}';
    overlay.appendChild(styleTag);

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;width:min(390px,100%);max-height:92vh;overflow-y:auto;';

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '\u00D7';
    closeBtn.style.cssText = [
      'align-self:flex-end',
      'width:32px', 'height:32px', 'border-radius:50%',
      'border:1px solid rgba(255,255,255,0.2)',
      'background:rgba(0,0,0,0.45)', 'color:#fff',
      'font-size:20px', 'line-height:1', 'cursor:pointer',
      'display:flex', 'align-items:center', 'justify-content:center',
      'flex-shrink:0'
    ].join(';');
    closeBtn.addEventListener('click', closeBoseModal);

    const card = document.createElement('lawwd-soundbar-card');
    card.setConfig({ type: 'custom:lawwd-soundbar-card', name: 'Soundbar', repeat_ms: 108 });
    if (ha && ha.hass) card.hass = ha.hass;

    wrap.appendChild(closeBtn);
    wrap.appendChild(card);
    overlay.appendChild(wrap);
    overlay.addEventListener('click', (ev) => {
      if (ev.target === overlay) closeBoseModal();
    });

    document.body.appendChild(overlay);
    activeOverlay = overlay;

    hassSyncTimer = setInterval(() => {
      const haEl = document.querySelector('home-assistant');
      if (haEl && haEl.hass) card.hass = haEl.hass;
    }, 500);
  };

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeOverlay) closeBoseModal();
  });

  window.addEventListener('hass-more-info', (e) => {
    const eid = e && e.detail && e.detail.entityId;
    if (eid !== 'media_player.bose_solo_5') return;
    if (window.location.pathname.startsWith('/config')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    openBoseModal();
  }, true);
}
