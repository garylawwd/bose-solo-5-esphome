# Bose Solo 5 Internal ESPHome Smart Mod (ESP32-C3 + Home Assistant)

Turn a **Bose Solo 5** soundbar into a **100% invisible, zero-external-cable smart speaker** using a tiny **ESP32-C3 Super Mini** and a salvaged **3mm IR LED** powered directly off the soundbar's internal always-on `5.16V` standby rail.

Includes full **Home Assistant** integration:
* **Wireless OTA ESPHome firmware** with all verified Bose Solo 5 `NECext` IR codes
* **Tracked `0–100%` volume** (100 discrete steps at `108ms` native NEC repeat timing)
* **PC ↔ PS5 Auto-Volume Controller** (resets volume to `0` when both turn off so switching from loud PC music to PS5 never blasts your ears)
* **1-Click 5-Level Bass Control (`1–5`)** macro that locks & exits Bass mode cleanly without disturbing tracked volume
* **Liquid Glass Custom Lovelace Card (`lawwd-soundbar-card`)** with true physical-remote continuous press-and-hold `Vol −` / `Vol +`, hidden calibration drawer, and zero-modification **NeonPlan 3D** popup override
* **Universal `media_player.bose_solo_5`** for **Google Home, Alexa, Assist**, and **NeonPlan 3D**

<p align="center">
  <img src="docs/images/ha-card-preview.png" alt="Lawwd Soundbar Card Preview" width="460" />
</p>

---

## Parts List (BOM)

| Component | Qty | Notes |
| :--- | :---: | :--- |
| **ESP32-C3 Super Mini** | 1 | Native USB-Serial/JTAG, 4MB flash, tiny footprint |
| **3mm 940nm IR LED** | 1 | Salvaged from an old RGB LED strip remote (or any 940nm IR LED) |
| **`220Ω` Resistors (1/4W)** | 2 | Wired **in parallel (`110Ω`)** — ~18mA peak on `GPIO4`, plenty bright inside the case |
| **Thin hookup wire + heat-shrink** | — | Plus hot glue / foam double-sided tape for rattle-free mounting & strain relief |

> **No transistor required!** Because the IR LED sits directly inside the soundbar right beside the Bose's internal IR receiver, driving it from `GPIO4` through **2× `220Ω` resistors in parallel (`110Ω`)** delivers ~18mA peak (well within the ESP32-C3's safe GPIO rating, and ~3–4mA average during 38 kHz pulses) with rock-solid reliability.

---

## Wiring Diagram

<p align="center">
  <img src="docs/wiring-diagram.svg" alt="Bose Solo 5 ESP32-C3 Wiring Diagram" width="800" />
</p>

### Connection Summary

| From | Component / Path | To |
| :--- | :--- | :--- |
| **Bose PCB `TP635`** (`+5.16V` always-on) | Direct wire (red) | **ESP32-C3 `5V`** |
| **Bose PCB `J301` outer GND pin** | Direct wire (green/black) | **ESP32-C3 `G` (GND)** |
| **3mm IR LED `−` (Cathode)** | Shared common ground | **ESP32-C3 `G` (GND)** |
| **ESP32-C3 `GPIO4` (pin `4`)** | **2× `220Ω` in parallel (`110Ω`)** | **3mm IR LED `+` (Anode)** |

### Quick Zero-Risk IR LED Polarity Test (Before Soldering)
If you salvaged your 3mm IR LED from an old remote and aren't sure which leg is `+`:
1. Temporarily connect one leg to `3V3` through a `220Ω` resistor and the other leg to `GND`.
2. Point your phone's **front/selfie camera** at the bulb tip (front cameras rarely have strong IR filters).
3. If it glows faint purple/white on screen, the leg on the `3V3` side is **`+` (Anode)**; if not, flip it around and test again (3.3V reverse bias through 220Ω will not damage the LED).

---

## Hardware Build: Tapping Always-On Power Inside the Bose Solo 5

> [!CAUTION]
> Always verify voltages with your multimeter set to **DC Volts (`V⎓`)** — **not** AC Volts (`V~`), which can display ~2× the actual DC voltage! Always **unplug the 20V power brick** before soldering or testing continuity.

<p align="center">
  <img src="docs/images/bose-pcb-power-section.jpg" alt="Bose Solo 5 PCB Power Section" width="680" />
</p>

### Why You Can't Just Use the Rear USB-A Port (`J301`) VBUS
The Bose Solo 5's rear Service USB-A socket (**`J301`**) sits behind a small USB power-switch IC (**`U603`**) that **cuts VBUS to `0V` when the soundbar enters standby**. If you power the ESP32 from the switched USB VBUS pin, it will shut off when the Bose sleeps and won't be able to wake it back up.

### Verified Always-On `5.16V` Tap & Ground Points
The Bose Solo 5 uses an external `20V DC` brick (so there is **no mains AC inside the enclosure**) and maintains an internal always-on `5V` rail in standby for its own IR receiver and microcontroller:

| PCB Designator | Location | Measured Voltage (DC) | Use |
| :--- | :--- | :--- | :--- |
| **`H8 220 16H`** | Large silver `220µF 16V` electrolytic cap directly above **`J301`** (USB-A socket) | **`+5.16V`** (both ON & Standby) | Upstream always-on 5V rail (tiny tucked-under SMD pad — use `TP635` instead!) |
| **`TP635`** | Flat gold test pad on the **underside** of the PCB (`0.0Ω` continuity to `H8 220 16H +`) | **`+5.16V`** (both ON & Standby) | **Recommended `+5V` solder point** → ESP32 **`5V`** |
| **`J301` outer GND pin** | One of the two outer tall vertical pins on the rear of the USB-A socket (`0.0Ω` to USB metal shell) | **`0.00V` (GND)** | **Recommended `GND` solder point** → ESP32 **`G`** (much easier than soldering to the thick nickel-plated USB housing) |
| **Cap beside `L602` (`220`)** | Smaller silver electrolytic cap next to the square `220` inductor (**`L602`**) / **`U602`** | **`+20.0V`** ⚠️ | **DO NOT TAP!** Will immediately destroy the ESP32-C3 |

### Soldering & Mounting Tips
1. **Verify `TP635` first:** Unplug power, confirm `~0.0Ω` continuity from **`H8 220 16H (+)`** to **`TP635`**, then plug power in and confirm **`+5.16V DC`** in both ON and Standby.
2. **Prepping `TP635`:** Bose test pads often have a thin factory protective lacquer/oxide layer. Lightly scrape the gold surface of **`TP635`** with a sharp blade/screwdriver until shiny bright copper shows, pre-tin both pad and wire, and join with a quick touch so you don't overheat or lift the pad.
3. **Strain relief:** Add a small dab of hot glue or neutral-cure RTV over the wire next to **`TP635`** so bass vibration can never fatigue or peel the pad.
4. **Low-profile ESP32 harness:** Hot-glue the two parallel `220Ω` resistors flat onto the clean back side of the ESP32-C3 Super Mini, insulate the resistor legs and full board with heat-shrink tubing, and mount the board against the interior plastic wall away from the speaker magnets and metal grille (for strong Wi-Fi).
5. **IR LED placement:** Route the LED leads up to the front center grille right beside the Bose's internal IR receiver and tack it in place with a small dab of hot glue.
6. **Never dual-power:** Once **`TP635` (`+5.16V`)** is soldered to the ESP32 `5V` pin, **do not plug a USB-C cable into the ESP32 while the Bose is plugged in**. All future firmware updates happen wirelessly via **ESPHome OTA**!

<p align="center">
  <img src="docs/images/esp32-harness.jpg" alt="Low-profile heat-shrunk ESP32-C3 harness" width="600" />
</p>

---

## Verified Bose Solo 5 IR Protocol & Codes

The Bose Solo 5 uses standard **`NECext`** at **38 kHz** with 16-bit address **`0xA0BA`** (LSB-first in ESPHome, matching Flipper Zero `NECext` `BA A0 00 00`).

* **Volume range:** Confirmed **0 to 100** (100 discrete steps; front white LED double-blinks at `0` and `100`). Native NEC hold-repeat rate is **`108ms`** (~10 seconds full 0→100 sweep).
* **Bass range:** **5 levels (`1–5`, default `3`)**. Pressing `Bass` enters Bass mode for ~5s where `Vol +`/`Vol −` adjust bass; pressing `Bass` again saves & exits immediately.
* **Auto-standby / Auto-wake:** Sleeps after **60 minutes** of silence and auto-wakes on AUX signal detection.

| Function | ESPHome `address` | ESPHome `command` | Flipper `NECext` (`command`) |
| :--- | :---: | :---: | :---: |
| **Power** | `0xA0BA` | `0xB34C` | `4C B3 00 00` |
| **Volume Up** | `0xA0BA` | `0xFC03` | `03 FC 00 00` |
| **Volume Down** | `0xA0BA` | `0xFD02` | `02 FD 00 00` |
| **Mute** | `0xA0BA` | `0xFE01` | `01 FE 00 00` |
| **Bluetooth** | `0xA0BA` | `0x7E81` | `81 7E 00 00` |
| **Bass** | `0xA0BA` | `0x7D82` | `82 7D 00 00` |
| **AUX** | `0xA0BA` | `0xF20D` | `0D F2 00 00` |
| **Play / Pause** | `0xA0BA` | `0xAA55` | `55 AA 00 00` |
| **Pause** | `0xA0BA` | `0xA956` | `56 A9 00 00` |
| **Stop** | `0xA0BA` | `0xE51A` | `1A E5 00 00` |
| **Next Track** | `0xA0BA` | `0xA55A` | `5A A5 00 00` |
| **Previous Track** | `0xA0BA` | `0xA659` | `59 A6 00 00` |

---

## Flashing ESPHome

1. Copy [`secrets.yaml.example`](secrets.yaml.example) to `secrets.yaml` and fill in your Wi-Fi credentials, generated 32-byte base64 API key, and OTA password.
2. Adjust the `manual_ip:` block in [`bose-solo-5.yaml`](bose-solo-5.yaml) to an unused static IP on your LAN.
   * *Starlink router tip:* Stock Starlink routers don't support DHCP reservations and assign dynamic IPs roughly in `.20–.254`, so picking a static IP in **`192.168.1.2 – 192.168.1.19`** (e.g. `192.168.1.15`) avoids IP collisions across router reboots.
3. Install ESPHome and flash over USB (first time only):
   ```powershell
   pip install esphome
   # On Windows without LongPathsEnabled, use a short ESP-IDF cache path:
   $env:ESPHOME_ESP_IDF_PREFIX = "C:\ESPHome\idf"
   python -m esphome run bose-solo-5.yaml --device COM5
   ```
4. Future updates flash wirelessly over Wi-Fi:
   ```powershell
   python -m esphome run bose-solo-5.yaml --device 192.168.1.15
   ```
5. In Home Assistant, go to **Settings → Devices & Services**, configure the auto-discovered **Bose Solo 5** ESPHome device, and paste your `api_encryption_key`.

---

## Home Assistant Integration

All ready-to-use snippets live under [`home-assistant/`](home-assistant/):

| File | Purpose |
| :--- | :--- |
| [`home-assistant/configuration.yaml`](home-assistant/configuration.yaml) | Persistent volume/profile helpers (`bose_estimated_volume`, `bose_ps5_volume_steps`, `bose_pc_volume_steps`, `bose_zero_reset_steps`, `bose_active_profile`, `bose_auto_volume`) + Universal **`media_player.bose_solo_5`** |
| [`home-assistant/templates.yaml`](home-assistant/templates.yaml) | `sensor.bose_solo_5_media_state` powering the universal media player (`on`/`standby`, float `volume_level`, `source`, `source_list`) |
| [`home-assistant/scripts.yaml`](home-assistant/scripts.yaml) | Queued `108ms` volume stepper, smart zero-reset, delta-based profile switcher, `0–1` volume setter, and 1-click 5-level Bass macro (`bose_set_bass_level`) |
| [`home-assistant/automations.yaml`](home-assistant/automations.yaml) | 3-state (`Zero` / `PS5` / `PC`) auto-volume controller with 60s all-off grace timer & race-condition protection |
| [`home-assistant/lovelace/lawwd-soundbar-card.js`](home-assistant/lovelace/lawwd-soundbar-card.js) | Standalone Liquid Glass Lovelace card (`custom:lawwd-soundbar-card`) |
| [`home-assistant/lovelace/card-example.yaml`](home-assistant/lovelace/card-example.yaml) | Minimal 3-line dashboard card config |

### Installing the Custom Card (`lawwd-soundbar-card`)
1. Copy [`lawwd-soundbar-card.js`](home-assistant/lovelace/lawwd-soundbar-card.js) into `/config/www/lawwd-soundbar-card.js`.
2. In Home Assistant → **Settings → Dashboards → Resources**, add `/local/lawwd-soundbar-card.js?v=1` as a **JavaScript Module**.
3. Add a manual card to your dashboard:
   ```yaml
   type: custom:lawwd-soundbar-card
   name: Soundbar
   repeat_ms: 108
   ```
4. **Calibrate once (30 seconds):** Tap the **⚙️** icon in the card header → set **Max / Zero** to `100` → tap **Zero** → hold **Vol +** to your comfortable PS5 volume and hit **Save PS5** → continue to your comfortable PC volume and hit **Save PC** → close **⚙️** and enable **Auto**.

### Voice Assistants & NeonPlan 3D
* **Google Home / Alexa / Assist:** Expose **`media_player.bose_solo_5`** under *Settings → Voice Assistants → Expose* and add **`Soundbar`** as an alias so you can say *"Turn the soundbar off"* or *"Set the soundbar to 25%"*.
* **NeonPlan 3D:** Link your 3D soundbar furniture item's **Device** property to **`media_player.bose_solo_5`**. `lawwd-soundbar-card.js` automatically intercepts `hass-more-info` for `media_player.bose_solo_5` (outside `/config`) — without modifying any NeonPlan 3D files — so clicking the 3D soundbar pops open your Liquid Glass `lawwd-soundbar-card` directly over the 3D floorplan!

---

## License

[MIT](LICENSE)
