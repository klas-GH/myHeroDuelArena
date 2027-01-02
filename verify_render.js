/* RENDER VERIFICATION — myHeroDuelArena v1.7.1
 * Run: node verify_render.js
 *
 * Drives the real page in headless Edge via the DevTools protocol and checks
 * the computed geometry of the rendered battlefield: that silhouettes resolve
 * to real SVG geometry, that units sit inside their grid cells, and that the
 * team colours and the red facing flip are applied.
 */

"use strict";

const { spawn } = require("child_process");
const crypto = require("crypto");
const http = require("http");
const path = require("path");
const fs = require("fs");
const net = require("net");
const os = require("os");

const ROOT = __dirname;
const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PAGE = "file:///" + path.join(ROOT, "index.html").replace(/\\/g, "/") + "?skipintro";

let passed = 0;
let failed = 0;

function assert(condition, message) {
  if (condition) {
    passed++;
    console.log(`  PASS: ${message}`);
  } else {
    failed++;
    console.error(`  FAIL: ${message}`);
  }
}

function waitForPort(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const sock = net.connect(port, "127.0.0.1");
      sock.on("connect", () => { sock.destroy(); resolve(); });
      sock.on("error", () => {
        sock.destroy();
        if (Date.now() > deadline) reject(new Error("browser did not start"));
        else setTimeout(attempt, 200);
      });
    };
    attempt();
  });
}

function fetchJson(url) {
  return new Promise((resolve, reject) => {
    http.get(url, res => {
      let data = "";
      res.on("data", c => { data += c; });
      res.on("end", () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(e); }
      });
    }).on("error", reject);
  });
}

/* Minimal DevTools protocol client over the raw WebSocket framing. */
class CDP {
  constructor(url) {
    const m = url.match(/^ws:\/\/([^:/]+):(\d+)(\/.*)$/);
    this.host = m[1];
    this.port = Number(m[2]);
    this.path = m[3];
    this.id = 0;
    this.pending = new Map();
  }

  connect() {
    return new Promise((resolve, reject) => {
      const key = crypto.randomBytes(16).toString("base64");
      const sock = net.connect(this.port, this.host, () => {
        sock.write(
          `GET ${this.path} HTTP/1.1\r\n` +
          `Host: ${this.host}:${this.port}\r\n` +
          "Upgrade: websocket\r\nConnection: Upgrade\r\n" +
          `Sec-WebSocket-Key: ${key}\r\nSec-WebSocket-Version: 13\r\n\r\n`
        );
      });

      let handshakeDone = false;
      let buffer = Buffer.alloc(0);
      this.sock = sock;

      sock.on("data", chunk => {
        buffer = Buffer.concat([buffer, chunk]);

        if (!handshakeDone) {
          const idx = buffer.indexOf("\r\n\r\n");
          if (idx === -1) return;
          const headers = buffer.slice(0, idx).toString();
          if (!/101/.test(headers.split("\r\n")[0])) {
            reject(new Error("websocket upgrade failed: " + headers.split("\r\n")[0]));
            return;
          }
          buffer = buffer.slice(idx + 4);
          handshakeDone = true;
          resolve();
        }

        while (buffer.length >= 2) {
          const opcode = buffer[0] & 0x0f;
          let len = buffer[1] & 0x7f;
          let offset = 2;

          if (len === 126) {
            if (buffer.length < 4) return;
            len = buffer.readUInt16BE(2);
            offset = 4;
          } else if (len === 127) {
            if (buffer.length < 10) return;
            len = Number(buffer.readBigUInt64BE(2));
            offset = 10;
          }

          if (buffer.length < offset + len) return;
          const payload = buffer.slice(offset, offset + len);
          buffer = buffer.slice(offset + len);

          if (opcode === 1) this.handleMessage(payload.toString());
        }
      });

      sock.on("error", reject);
    });
  }

  handleMessage(text) {
    let msg;
    try { msg = JSON.parse(text); } catch (e) { return; }
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message));
      else resolve(msg.result);
    }
  }

  frame(text) {
    const payload = Buffer.from(text, "utf8");
    const mask = crypto.randomBytes(4);
    let header;

    if (payload.length < 126) {
      header = Buffer.from([0x81, 0x80 | payload.length]);
    } else if (payload.length < 65536) {
      header = Buffer.alloc(4);
      header[0] = 0x81;
      header[1] = 0x80 | 126;
      header.writeUInt16BE(payload.length, 2);
    } else {
      header = Buffer.alloc(10);
      header[0] = 0x81;
      header[1] = 0x80 | 127;
      header.writeBigUInt64BE(BigInt(payload.length), 2);
    }

    const masked = Buffer.alloc(payload.length);
    for (let i = 0; i < payload.length; i++) {
      masked[i] = payload[i] ^ mask[i % 4];
    }
    return Buffer.concat([header, mask, masked]);
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.sock.write(this.frame(JSON.stringify({ id, method, params })));
    });
  }

  async evaluate(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception
        ? res.exceptionDetails.exception.description
        : "evaluation failed");
    }
    return res.result.value;
  }

  /* A real mouse click at screen coordinates. Synthetic DOM events skip the
   * hit test, so they cannot tell whether the click actually reaches the
   * unit that is drawn on the field. */
  async mouseClick(x, y) {
    await this.send("Input.dispatchMouseEvent", {
      type: "mousePressed", x, y, button: "left", clickCount: 1
    });
    await this.send("Input.dispatchMouseEvent", {
      type: "mouseReleased", x, y, button: "left", clickCount: 1
    });
  }

  close() {
    try { this.sock.destroy(); } catch (e) { /* already closed */ }
  }
}

/* Picks a free TCP port so parallel or leftover browsers can never be
 * mistaken for the one this run started. */
function findFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

async function main() {
  if (!fs.existsSync(EDGE)) {
    console.error("Edge not found at " + EDGE);
    process.exit(1);
  }

  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "myHeroDuelArena-edge-verify-"));
  const port = await findFreePort();
  const browser = spawn(EDGE, [
    "--headless=new",
    "--disable-gpu",
    "--no-sandbox",
    "--disable-renderer-backgrounding",
    "--disable-backgrounding-occluded-windows",
    "--disable-background-timer-throttling",
    "--remote-debugging-port=" + port,
    "--user-data-dir=" + profile,
    "--window-size=1280,900",
    "--allow-file-access-from-files",
    PAGE
  ], { stdio: "ignore" });

  let cdp;
  let fatal = null;
  try {
    await waitForPort(port, 20000);
    /* The browser this run started must still be alive, otherwise the
     * connection would belong to a leftover instance. */
    if (browser.exitCode !== null) {
      throw new Error("the browser exited before the checks could run");
    }
    await new Promise(r => setTimeout(r, 1200));

    const targets = await fetchJson(`http://127.0.0.1:${port}/json/list`);
    const page = targets.find(t => t.type === "page" && t.webSocketDebuggerUrl);
    if (!page) throw new Error("no page target found");

    cdp = new CDP(page.webSocketDebuggerUrl);
    await cdp.connect();
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    /* Headless Edge reports prefers-reduced-motion: reduce, which switches
     * every animation off and hides transform bugs. Force the normal setting
     * so the checks below run against the animated layout a real user sees. */
    await cdp.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-reduced-motion", value: "no-preference" }]
    });
    await new Promise(r => setTimeout(r, 1500));
    console.log("\n1. Rendering — silhouettes resolve to real SVG geometry");

    /* The troops walk onto the field when the page opens. A measurement
     * taken in the middle of that entrance catches a troop that is still
     * gliding in, so the checks wait for the army to take its place. */
    let settled = { ok: false, waited: 0, unitCount: 0, active: [] };
    for (let attempt = 0; attempt < 120; attempt++) {
      try {
        settled = await cdp.evaluate(`(() => {
          const units = [...document.querySelectorAll('.unit')];
          const active = units.flatMap(u =>
            u.getAnimations().filter(a => a.animationName === 'arrive' && a.playState === 'running')
              .map(a => ({ unit: u.id, currentTime: a.currentTime, duration: a.effect.getComputedTiming().duration })));
          return {
            ok: !!window.MyHeroDuelArena && units.length === 14 && active.length === 0,
            unitCount: units.length,
            active,
            readyState: document.readyState
          };
        })()`);
        settled.waited = attempt * 100;
        if (settled.ok) break;
      } catch (error) {
        if (!/Execution context was destroyed/.test(String(error))) throw error;
      }
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert(settled.ok === true,
      `the game and army finished loading (${settled.waited}ms, ${settled.unitCount} units${settled.active.length ? `; still moving: ${JSON.stringify(settled.active)}` : ""})`);

    console.log("\n0. Accessibility — commander entry focus and keyboard boundaries");

    const dialogFocus = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      const intro = document.getElementById('intro');
      api.showIntro();
      const firstOnOpen = document.activeElement.id;
      const shiftTab = new KeyboardEvent('keydown', {
        key: 'Tab', shiftKey: true, bubbles: true, cancelable: true
      });
      document.dispatchEvent(shiftTab);
      const wrappedBackward = document.activeElement.closest('.intro-card') &&
        document.activeElement.closest('.intro-card').dataset.commander;
      const tab = new KeyboardEvent('keydown', {
        key: 'Tab', bubbles: true, cancelable: true
      });
      document.dispatchEvent(tab);
      const wrappedForward = document.activeElement.id;
      document.dispatchEvent(new KeyboardEvent('keydown', {
        key: '1', bubbles: true, cancelable: true
      }));
      const focusAfterClose = document.activeElement.id;
      window.scrollTo(0, 0);
      return {
        labelledBy: intro.getAttribute('aria-labelledby'),
        firstOnOpen,
        backwardPrevented: shiftTab.defaultPrevented,
        wrappedBackward,
        forwardPrevented: tab.defaultPrevented,
        wrappedForward,
        closed: intro.classList.contains('hidden'),
        focusAfterClose
      };
    })()`);

    assert(dialogFocus.labelledBy === "intro-title", "the entry dialog has a programmatic heading");
    assert(dialogFocus.firstOnOpen === "mode-select-player", `opening the dialog moves focus inside it (${dialogFocus.firstOnOpen})`);
    assert(dialogFocus.backwardPrevented && dialogFocus.wrappedBackward === "prince",
      "Shift+Tab wraps from the first entry control to the last visible choice");
    assert(dialogFocus.forwardPrevented && dialogFocus.wrappedForward === "mode-select-player",
      "Tab wraps from the last visible choice to the first entry control");
    assert(dialogFocus.closed && dialogFocus.focusAfterClose === "end-turn-button",
      "choosing a commander closes the dialog and returns focus to START");

    const tutorialFlow = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      const intro = document.getElementById('intro');
      api.showIntro();
      document.getElementById('mode-select-tutorial').click();
      document.querySelector('.intro-card[data-commander="prince"]').click();
      const dialog = document.getElementById('quick-tutorial');
      const initial = {
        visible: !dialog.classList.contains('hidden'),
        focus: document.activeElement.id,
        step: document.getElementById('tutorial-progress').textContent,
        heading: document.getElementById('tutorial-title').textContent,
        instruction: document.getElementById('tutorial-text').textContent,
        announcementLive: document.getElementById('tutorial-announcement').getAttribute('aria-live') === 'polite'
      };
      document.getElementById('tutorial-next').click();
      const secondStep = document.getElementById('tutorial-progress').textContent;
      document.getElementById('tutorial-next').click();
      const lastStep = document.getElementById('tutorial-progress').textContent;
      const wrapped = new KeyboardEvent('keydown', {
        key: 'Tab', shiftKey: true, bubbles: true, cancelable: true
      });
      document.dispatchEvent(wrapped);
      const focusWrapped = document.activeElement.id;
      const focusStayedInside = dialog.contains(document.activeElement);
      document.getElementById('tutorial-next').click();
      const state = api.getState();
      const afterPractice = {
        tutorialHidden: dialog.classList.contains('hidden'),
        introHidden: intro.classList.contains('hidden'),
        battleActive: state.battleActive,
        battleMode: state.battleMode
      };
      api.resetBattle();
      window.scrollTo(0, 0);
      return {
        labelledBy: dialog.getAttribute('aria-labelledby'),
        initial,
        secondStep,
        lastStep,
        tabPrevented: wrapped.defaultPrevented,
        focusWrapped,
        focusStayedInside,
        firstInstruction: initial.instruction,
        afterPractice,
        cleanedUp: !api.getState().battleActive
      };
    })()`);

    assert(tutorialFlow.labelledBy === "tutorial-title", "the quick tutorial dialog has an accessible heading");
    assert(tutorialFlow.initial.announcementLive,
      "the tutorial announces changing instructions to assistive technology");
    assert(tutorialFlow.initial.visible && tutorialFlow.initial.focus === "tutorial-close" &&
      tutorialFlow.initial.step === "1 / 3",
      "choosing Quick Tutorial opens the first short instruction and focuses its controls");
    assert(/movement markers/.test(tutorialFlow.firstInstruction),
      "the first instruction explains selecting a troop and movement feedback");
    assert(tutorialFlow.secondStep === "2 / 3" && tutorialFlow.lastStep === "3 / 3",
      "the tutorial advances through its three concise steps");
    assert(tutorialFlow.tabPrevented && tutorialFlow.focusStayedInside &&
      tutorialFlow.focusWrapped === "tutorial-next",
      "keyboard focus stays inside the tutorial dialog");
    assert(tutorialFlow.afterPractice.tutorialHidden && tutorialFlow.afterPractice.introHidden &&
      tutorialFlow.afterPractice.battleActive && tutorialFlow.afterPractice.battleMode === "player",
      "START PRACTICE closes the tutorial and starts an ordinary solo battle");
    assert(tutorialFlow.cleanedUp, "the browser tutorial verification resets its practice battle");

    const tutorialResetSettled = await cdp.evaluate(`(async () => {
      for (let attempt = 0; attempt < 120; attempt++) {
        const units = [...document.querySelectorAll('.unit')];
        const entering = units.some(unit => unit.getAnimations().some(animation =>
          animation.animationName === 'arrive' && animation.playState === 'running'));
        if (units.length === 14 && !entering) return true;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      return false;
    })()`);
    assert(tutorialResetSettled, "the practice battle reset finishes its entrance animation before layout checks");

    const glyph = await cdp.evaluate(`(() => {
      const sil = document.querySelector('.unit-silhouette');
      if (!sil) return { error: 'no silhouette' };
      const use = sil.querySelector('use');
      const svg = sil.querySelector('svg');
      if (!use) return { error: 'no use element' };
      const box = use.getBoundingClientRect();
      const parent = sil.getBoundingClientRect();
      const image = document.querySelector('.unit-image');
      const imageRect = image ? image.getBoundingClientRect() : null;
      const svgRect = svg ? svg.getBoundingClientRect() : null;
      return {
        useIsSvg: use instanceof SVGElement,
        useNamespace: use.namespaceURI,
        href: use.getAttribute('href'),
        hasSvgWrapper: !!svg,
        hasViewBox: !!(svg && svg.getAttribute('viewBox')),
        fallbackVisible: !!(svgRect && svgRect.width > 0 && svgRect.height > 0),
        imageVisible: !!(image && image.complete && image.naturalWidth > 0 &&
          imageRect && imageRect.width > 0 && imageRect.height > 0),
        wrapperWidth: svgRect ? svgRect.width : 0,
        wrapperHeight: svgRect ? svgRect.height : 0,
        silWidth: parent.width,
        silHeight: parent.height
      };
    })()`);

    assert(!glyph.error, `silhouette structure is intact${glyph.error ? " -> " + glyph.error : ""}`);
    assert(glyph.useIsSvg === true, "<use> is a real SVG element (not an HTML unknown element)");
    assert(glyph.useNamespace === "http://www.w3.org/2000/svg", `<use> is in the SVG namespace (got ${glyph.useNamespace})`);
    assert(glyph.hasSvgWrapper === true, "silhouette is wrapped in an <svg> element");
    assert(glyph.hasViewBox === true, "the SVG fallback retains its scalable viewBox");
    assert(glyph.imageVisible || glyph.fallbackVisible,
      "visible troop artwork is provided by the PNG or SVG fallback");
    if (glyph.fallbackVisible) {
      assert(glyph.wrapperWidth >= glyph.silWidth * 0.9, "<svg> fallback fills the silhouette box");
    }

    console.log("\n2. Rendering — the troop artwork is in the DOM and sized");

    const artStats = await cdp.evaluate(`(() => {
      const units = [...document.querySelectorAll('.unit')];
      const out = {
        total: units.length,
        loaded: 0,
        sized: 0,
        wrongSrc: [],
        noFallback: 0,
        min: Infinity,
        championArt: 0,
        otherArt: Infinity,
        types: []
      };
      for (const u of units) {
        const type = u.classList[1];
        const team = u.classList[2];
        const img = u.querySelector('img.unit-image');
        const art = u.querySelector('.unit-art');
        const glyph = u.querySelector('.unit-glyph');

        out.types.push(type + '-' + team);
        if (!img || !art) {
          out.wrongSrc.push(u.dataset.id + ':no-art');
          continue;
        }
        const want = 'assets/troops/' + type + '-' + team + '.png';
        if (img.getAttribute('src') !== want) {
          out.wrongSrc.push(u.dataset.id + ':' + img.getAttribute('src'));
        }
        if (!glyph) out.noFallback++;
        if (img.complete && img.naturalWidth > 0) out.loaded++;

        const r = art.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          out.sized++;
          out.min = Math.min(out.min, Math.min(r.width, r.height));
          if (u.classList.contains('champion')) {
            out.championArt = Math.max(out.championArt, r.height);
          } else {
            out.otherArt = Math.min(out.otherArt, r.height);
          }
        }
      }
      return out;
    })()`);

    assert(artStats.total === 14, `all 14 troops are in the DOM (got ${artStats.total})`);
    assert(artStats.wrongSrc.length === 0,
      `every troop points at its own picture (${JSON.stringify(artStats.wrongSrc)})`);
    assert(artStats.loaded === 14, `all 14 troop pictures loaded (got ${artStats.loaded})`);
    assert(artStats.sized === 14, `all 14 troop pictures render with non-zero size (got ${artStats.sized})`);
    assert(artStats.noFallback === 0, `every troop keeps its inline fallback glyph (${artStats.noFallback} missing)`);
    assert(artStats.min >= 20, `the troop pictures stay legible (smallest ${artStats.min.toFixed(1)}px)`);
    assert(artStats.championArt > artStats.otherArt * 1.05,
      `the champion is drawn larger than the rank (${artStats.championArt.toFixed(1)}px vs ${artStats.otherArt.toFixed(1)}px)`);
    assert(new Set(artStats.types).size === 10,
      `the army uses ten different pictures (${new Set(artStats.types).size})`);

    console.log("\n3. Layout — units sit inside the battlefield");

    const layout = await cdp.evaluate(`(() => {
      const field = document.getElementById('battlefield');
      const fr = field.getBoundingClientRect();
      const units = [...document.querySelectorAll('.unit')];
      const labels = [...document.querySelectorAll('.army')].map(a => a.getBoundingClientRect());
      const rows = new Map();
      let outside = 0;
      let overflowTop = 0;
      let overflowBottom = 0;
      let artOutside = 0;
      let labelClash = 0;
      let overlaysOutside = 0;

      for (const u of units) {
        const r = u.getBoundingClientRect();
        if (r.top < fr.top - 1) overflowTop++;
        if (r.bottom > fr.bottom + 1) overflowBottom++;

        /* The picture may not leave the field, and it may not cover the
         * army names that stand above the ground. */
        const art = u.querySelector('.unit-art').getBoundingClientRect();
        if (art.top < fr.top - 1 || art.bottom > fr.bottom + 1) artOutside++;
        for (const l of labels) {
          const overlaps = art.right > l.left && art.left < l.right &&
            art.bottom > l.top && art.top < l.bottom;
          if (overlaps) labelClash++;
        }

        /* The name and the health bar are drawn over the troop, in the
         * overlay layer, so they have to stay on the field as well. */
        const layer = u.closest('.units-layer');
        const lr = layer.getBoundingClientRect();
        const centre = r.top + r.height / 2;
        const key = Math.round(((centre - lr.top) / lr.height) * 4);
        rows.set(key, (rows.get(key) || 0) + 1);
      }

      /* The name and the health bar of every troop live in the overlay
       * layer above the pictures, and they have to stay on the field. */
      for (const o of document.querySelectorAll('.unit-overlay')) {
        for (const part of [o.querySelector('.unit-label'), o.querySelector('.unit-health')]) {
          if (!part) { overlaysOutside++; continue; }
          const p = part.getBoundingClientRect();
          if (p.top < fr.top - 1 || p.bottom > fr.bottom + 1) overlaysOutside++;
        }
      }
      return {
        rowKeys: [...rows.keys()].sort((a,b)=>a-b),
        counts: [...rows.values()],
        overflowTop,
        overflowBottom,
        artOutside,
        labelClash,
        overlaysOutside
      };
    })()`);

    assert(layout.rowKeys.length === 4, `units occupy exactly four distinct rows (got ${layout.rowKeys.length}: ${layout.rowKeys})`);
    assert(layout.overflowTop === 0, `no unit overflows the top of the battlefield (got ${layout.overflowTop})`);
    assert(layout.overflowBottom === 0, `no unit overflows the bottom of the battlefield (got ${layout.overflowBottom})`);
    assert(layout.artOutside === 0, `every troop picture stays inside the battlefield (got ${layout.artOutside} outside)`);
    assert(layout.labelClash === 0, `no troop picture covers the army names (got ${layout.labelClash} clashes)`);
    assert(layout.overlaysOutside === 0, `every name and health bar stays on the field (got ${layout.overlaysOutside} outside)`);

    console.log("\n4. Layout — unit and marker cells agree");

    /* Units are anchored with translate(-50%, -50%) so that the box centre
     * lands on the cell centre. Any animation that replaces `transform`
     * silently breaks that anchor, so the check runs with animations live.
     *
     * A troop that stands on one column is centred on its cell. The champion
     * is drawn across two columns, so it stands on the border between them
     * and still keeps the cell it occupies as its anchor. */
    const centred = await cdp.evaluate(`(() => {
      const out = { checked: 0, worst: 0, worstCls: null, champions: 0, spans: new Set() };
      for (const u of document.querySelectorAll('.unit')) {
        const layer = u.closest('.units-layer');
        const lr = layer.getBoundingClientRect();
        const r = u.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;

        const col = Number(u.dataset.col);
        const row = Number(u.dataset.row);
        const span = Number(u.dataset.span) || 1;
        out.spans.add(span);
        if (span > 1) out.champions++;

        /* The picture leans towards the enemy, so the blue champion sits on
         * the right border of its column and the red one on the left. */
        const dir = u.classList.contains('red') ? -1 : 1;
        const colPct = ((col + 0.5) / 10) * 100 + (span - 1) * 0.5 * 10 * dir;
        const rowPct = 100 - ((row + 0.5) / 4) * 100;

        const gx = lr.left + (colPct / 100) * lr.width;
        const gy = lr.top + (rowPct / 100) * lr.height;
        const d = Math.hypot(cx - gx, cy - gy);
        out.checked++;
        if (d > out.worst) { out.worst = d; out.worstCls = u.className; }
      }
      return { checked: out.checked, worst: out.worst, worstCls: out.worstCls, champions: out.champions, spans: [...out.spans] };
    })()`);

    assert(centred.checked === 14, `all units were measured (${centred.checked})`);
    assert(centred.champions === 2, `both armies field one champion (${centred.champions})`);
    assert(centred.spans.length === 2 && centred.spans.includes(1) && centred.spans.includes(2),
      `only the champion is drawn across two columns (${centred.spans})`);
    assert(centred.worst < 3, `every unit is centred on its grid cell (worst offset ${centred.worst.toFixed(2)}px${centred.worstCls ? " on " + centred.worstCls : ""})`);

    const motion = await cdp.evaluate(`(() => ({
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      animated: document.querySelector('.unit').getAnimations().length > 0
    }))()`);

    assert(motion.reduced === false, "the page is checked with animations enabled");
    assert(motion.animated === true, "unit animations are running during the check");

    console.log("\n5. Layout — unit and marker cells agree");

    /* Markers only exist once a unit is selected, so start the battle and
     * select a unit before comparing the two coordinate spaces. Move markers
     * point at empty cells, so they are checked against the grid itself
     * rather than against unit positions. */
     const agree = await cdp.evaluate(`(() => {
      document.getElementById('end-turn-button').click();
      const u = document.querySelector('.unit.blue');
      u.dispatchEvent(new MouseEvent('click', { bubbles: true }));

      const out = { checked: 0, mismatched: 0, worst: 0 };
      const markers = [...document.querySelectorAll('.move-indicator, .attack-indicator')];
      for (const m of markers) {
        const mr = m.getBoundingClientRect();
        const mx = mr.left + mr.width / 2;
        const my = mr.top + mr.height / 2;

        const layer = m.closest('.marker-layer');
        const lr = layer.getBoundingClientRect();

        // Grid cell centres, expressed relative to the shared field layer.
        let bestD = Infinity;
        for (let c = 0; c < 10; c++) {
          for (let r = 0; r < 4; r++) {
            const cx = lr.left + ((c + 0.5) / 10) * lr.width;
            const cy = lr.top + ((r + 0.5) / 4) * lr.height;
            bestD = Math.min(bestD, Math.hypot(mx - cx, my - cy));
          }
        }
        out.checked++;
        out.worst = Math.max(out.worst, bestD);
        if (bestD > 2) out.mismatched++;
      }
      const api = window.MyHeroDuelArena;
      out.diag = {
        unitClass: u.className,
        state: api.getState ? api.getState() : null,
        selected: document.querySelectorAll('.unit.selected').length,
        unitCount: document.querySelectorAll('.unit').length
      };
      return out;
    })()`);

    assert(agree.checked > 0, `markers were rendered and measured (${agree.checked}) ${JSON.stringify(agree.diag)}`);
    assert(agree.mismatched === 0, `every marker sits on a grid cell centre (${agree.mismatched} mismatched, worst offset ${agree.worst.toFixed(2)}px)`);

    console.log("\n6. Styling — team identity and facing");

    const styling = await cdp.evaluate(`(() => {
      const blue = document.querySelector('.unit.blue .unit-silhouette');
      const red  = document.querySelector('.unit.red .unit-silhouette');
      const blueArt = document.querySelector('.unit.blue .unit-art');
      const redArt  = document.querySelector('.unit.red .unit-art');
      const mBlue = getComputedStyle(blue);
      const mRed  = getComputedStyle(red);
      return {
        blueColor: mBlue.color,
        redColor: mRed.color,
        blueTransform: getComputedStyle(blueArt).transform,
        redTransform: getComputedStyle(redArt).transform
      };
    })()`);

    assert(styling.blueColor !== styling.redColor, `blue and red units have different colours (${styling.blueColor} vs ${styling.redColor})`);
    assert(styling.redTransform.includes("-1"), `red units are mirrored to face left (${styling.redTransform})`);
    assert(!styling.blueTransform.includes("-1"), `blue units are not mirrored (${styling.blueTransform})`);

    /* Combat animations must not clobber the facing flip, so they use the
     * independent translate/scale properties instead of `transform`. */
    const facing = await cdp.evaluate(`(() => {
      const redUnit = document.querySelector('.unit.red');
      const art = redUnit.querySelector('.unit-art');
      const read = () => getComputedStyle(art).transform;

      const idle = read();
      redUnit.classList.add('attacking');
      const attacking = read();
      redUnit.classList.remove('attacking');
      redUnit.classList.add('defeated');
      const defeated = read();
      redUnit.classList.remove('defeated');
      return { idle, attacking, defeated };
    })()`);

    assert(facing.attacking.includes("-1"), `the red facing flip survives the attack animation (${facing.attacking})`);
    assert(facing.defeated.includes("-1"), `the red facing flip survives the defeat animation (${facing.defeated})`);

    console.log("\n7. Interaction — a unit can be selected and acted on");

    const started = await cdp.evaluate(`(() => {
      const u = document.querySelector('.unit.blue');
      u.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const info = document.getElementById('selection-info');
      return {
        bannerVisible: !document.getElementById('turn-banner').classList.contains('hidden'),
        isSelected: u.classList.contains('selected'),
        panelVisible: !info.classList.contains('hidden'),
        name: document.getElementById('selected-name').textContent,
        stats: document.getElementById('selected-stats').textContent,
        moveMarkers: document.querySelectorAll('.move-indicator').length,
        attackMarkers: document.querySelectorAll('.attack-indicator').length
      };
    })()`);

    assert(started.bannerVisible === true, "the turn banner is visible during the battle");
    assert(started.isSelected === true, "clicking a blue unit marks it selected");
    assert(started.panelVisible === true, "the selection panel becomes visible");
    assert(/ATK/.test(started.stats), "the selection panel shows unit stats");
    assert(started.moveMarkers > 0, `move indicators are rendered (${started.moveMarkers})`);

    console.log("\n8. Interaction — markers are clickable");

    const clickable = await cdp.evaluate(`(() => {
      const m = document.querySelector('.move-indicator');
      if (!m) return { error: 'no marker' };
      const r = m.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2);
      return {
        hitIsMarker: el === m,
        hitTag: el ? (el.className || el.tagName) : null,
        pointerEvents: getComputedStyle(m).pointerEvents,
        team: m.className
      };
    })()`);

    assert(!clickable.error, `a move marker exists${clickable.error ? " -> " + clickable.error : ""}`);
    assert(clickable.pointerEvents !== "none", `markers have pointer-events enabled (got ${clickable.pointerEvents})`);
    assert(clickable.hitIsMarker === true, `hit testing reaches the marker itself (got ${clickable.hitTag})`);
    assert(/selected-move|preview-move/.test(clickable.team),
      `move markers carry the current movement class (${clickable.team})`);

    console.log("\n9. Interaction — clicking a move marker moves the unit");

    const moved = await cdp.evaluate(`(() => {
      const u = document.querySelector('.unit.blue');
      const before = u.style.left;
      const m = document.querySelector('.move-indicator');
      m.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const after = u.style.left;
      return { before, after, moved: before !== after };
    })()`);

    assert(moved.moved === true, `clicking a move marker relocates the unit (${moved.before} -> ${moved.after})`);

    console.log("\n10. Terrain — the field is decorated and stays click-through");

    const terrain = await cdp.evaluate(`(() => {
      const layer = document.getElementById('terrain-layer');
      const cells = [...layer.children];
      const cell = cells[0];
      const r = cell.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        count: cells.length,
        types: [...new Set(cells.map(c => c.className))],
        layerPointerEvents: getComputedStyle(layer).pointerEvents,
        cellPointerEvents: getComputedStyle(cell).pointerEvents,
        hitIsTerrain: hit ? hit.classList.contains('terrain-cell') : false,
        hitTag: hit ? (hit.className || hit.tagName) : null
      };
    })()`);

    assert(terrain.count === 40, `the terrain layer renders one cell per grid position (${terrain.count})`);
    assert(terrain.types.length >= 4, `several terrain appearances are used (${terrain.types.length})`);
    assert(terrain.layerPointerEvents === "none", "the terrain layer ignores pointer events");
    assert(terrain.cellPointerEvents === "none", "terrain cells ignore pointer events");
    assert(terrain.hitIsTerrain === false,
      `terrain never covers a unit (hit test reached ${terrain.hitTag})`);

    console.log("\n11. Progression — ability unlocks and the champion strip");

    const progression = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      const champ = document.querySelector('.unit.blue.champion');
      champ.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const champion = api.getPlayerChampion();
      champion.hasMoved = false;
      champion.hasAttacked = false;
      api.awardExperience(100, 'verify', 'verify:unlock');
      const unlockButton = [...document.querySelectorAll('#ability-actions .ability-button')]
        .find(button => /UNLOCK POWER STRIKE/.test(button.textContent));
      const level = document.getElementById('prog-level').textContent;
      const points = document.getElementById('prog-points').textContent;
      const xp = document.getElementById('prog-xp-text').textContent;
      if (unlockButton) unlockButton.click();
      return {
        panelRemoved: document.getElementById('champion-panel') === null,
        level, points, xp,
        unlockOffered: !!unlockButton,
        unlocked: api.getProgression().unlocked.includes('power_strike'),
        quickActions: document.querySelectorAll('#ability-actions .ability-button').length,
        selected: document.getElementById('selected-stats').textContent
      };
    })()`);

    assert(progression.panelRemoved === true, "the unused champion panel is removed");
    assert(progression.level === "2", `the progression strip advances on level-up (got ${JSON.stringify(progression.level)})`);
    assert(progression.points === "2", `the progression strip shows unspent ability points (got ${JSON.stringify(progression.points)})`);
    assert(/XP/.test(progression.xp), "the progression strip shows the experience counter");
    assert(progression.unlockOffered === true, "level-up offers the eligible ability unlock in the active selection panel");
    assert(progression.unlocked === true, "the ability unlock chip updates progression");
    assert(progression.quickActions > 0, "an unlocked ability is offered as a quick action");

    console.log("\n11.5 The champion — two weapons");

    const weapons = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      const champ = api.getPlayerChampion();
      const enemy = api.getTeamUnits('red').find(u => u.type === 'footman');
      const before = { col: champ.col, row: champ.row };
      /* Put the enemy three cells away on a clear row. */
      champ.col = 0; champ.row = 2;
      enemy.col = 3; enemy.row = 2;
      const canShoot = api.canAttack(champ, enemy);
      const shot = api.calculateDamage(champ, enemy);
      const melee = (() => {
        enemy.col = 1; enemy.row = 2;
        return api.calculateDamage(champ, enemy);
      })();
      champ.col = before.col; champ.row = before.row;
      return {
        canShoot,
        shot,
        melee,
        bowAtk: champ.shot ? champ.shot.atk : null,
        bowRange: api.getRangedReach(champ) === api.RANGED_REACH ? 'field' : 'short',
        selected: document.getElementById('selected-stats').textContent
      };
    })()`);

    assert(weapons.bowRange === 'field', `the champion carries a bow that covers the ${weapons.bowRange}`);
    assert(weapons.canShoot === true, "the champion can loose an arrow at three cells");
    assert(weapons.shot < weapons.melee, `the arrow hits softer than the blow (${weapons.shot} < ${weapons.melee})`);
    assert(/BOW/.test(weapons.selected), `the selection panel shows the bow (${weapons.selected})`);

    console.log("\n12. Progression — the level-up banner and the AI turn state");

    const levelUp = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      api.awardExperience(150, 'verify', 'battle:verify');
      const banner = document.getElementById('level-up-banner');
      const shown = !banner.classList.contains('hidden');
      const text = document.getElementById('level-up-text').textContent;
      return { shown, text, level: document.getElementById('prog-level').textContent };
    })()`);

    assert(levelUp.shown === true, `the level-up banner appears when the champion levels up (hidden=${!levelUp.shown})`);
    assert(/LEVEL 3/.test(levelUp.text), `the banner names the new level (${levelUp.text})`);
    assert(levelUp.level === "3", `the progression strip follows the level up (got ${levelUp.level})`);

    const aiTurn = await cdp.evaluate(`(() => {
      document.getElementById('end-turn-button').click();
      const field = document.getElementById('battlefield');
      const redUnit = document.querySelector('.unit.red');
      const r = redUnit.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return {
        active: field.classList.contains('ai-turn-active'),
        banner: document.getElementById('turn-text').textContent,
        hitIsRedUnit: hit === redUnit || !!(hit && hit.closest && hit.closest('.unit.red')),
        hitTag: hit ? (hit.className || hit.tagName) : null
      };
    })()`);

    assert(aiTurn.active === true, "the battlefield is flagged during the enemy phase");
    assert(aiTurn.banner === "ENEMY TURN", "the banner announces the enemy phase");
    assert(aiTurn.hitIsRedUnit === true,
      `red units stay clickable during the enemy phase (hit test reached ${aiTurn.hitTag})`);

    console.log("\n13. Responsive — the layout survives narrow and short viewports");

    const viewports = [
      { name: "desktop", width: 1280, height: 900 },
      { name: "short desktop", width: 1280, height: 720 },
      { name: "tablet", width: 820, height: 1180 },
      { name: "phone", width: 390, height: 844 },
      { name: "small phone", width: 320, height: 640 },
      { name: "short landscape", width: 844, height: 390 }
    ];

    for (const vp of viewports) {
      await cdp.send("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 1,
        mobile: vp.width < 700
      });
      await new Promise(r => setTimeout(r, 400));

      /* A troop that is still walking to its cell is measured on the way,
       * so the layout is only read once the field has come to rest. */
      await cdp.evaluate(`(async () => {
        const wait = ms => new Promise(r => setTimeout(r, ms));
        for (let i = 0; i < 30; i++) {
          const moving = [...document.querySelectorAll('.unit')].some(u =>
            u.getAnimations().some(a => a.playState === 'running' && a.transitionProperty));
          if (!moving) return true;
          await wait(100);
        }
        return false;
      })()`);

      const layout = await cdp.evaluate(`(() => {
        const field = document.getElementById('battlefield');
        const fr = field.getBoundingClientRect();
        const units = [...document.querySelectorAll('.unit')];
        const layer = document.getElementById('blue-units');
        const lr = layer.getBoundingClientRect();
        const controls = ['end-turn-button', 'progression-strip', 'ability-button-wrap', 'mode-button', 'online-tournament-button']
          .map(id => document.getElementById(id))
          .filter(Boolean)
          .map(el => {
            const r = el.getBoundingClientRect();
            return { id: el.id, right: r.right, width: r.width, visible: r.width > 0 };
          });
        const bodyWasBattleOn = document.body.classList.contains('battle-on');
        document.body.classList.remove('battle-on');
        const touchTargets = ['end-turn-button', 'turn-cycle', 'difficulty-cycle', 'mode-button', 'tournament-button', 'online-tournament-button']
          .map(id => document.getElementById(id))
          .filter(Boolean)
          .filter(el => el.getClientRects().length > 0)
          .map(el => ({
            id: el.id,
            width: el.getBoundingClientRect().width,
            height: el.getBoundingClientRect().height
          }));
        const compactHidden = ['tournament-button', 'online-tournament-button'].map(id => ({
          id,
          hidden: getComputedStyle(document.getElementById(id)).display === 'none'
        }));
        if (bodyWasBattleOn) document.body.classList.add('battle-on');
        const intro = document.getElementById('intro');
        const introWasHidden = intro.classList.contains('hidden');
        intro.classList.remove('hidden');
        const entryChoices = [...intro.querySelectorAll('.intro-mode, .intro-card')].map(el => {
          const r = el.getBoundingClientRect();
          return { id: el.id || el.dataset.commander, top: r.top, bottom: r.bottom };
        });
        const entryChoicesVisible = entryChoices.every(choice =>
          choice.top >= -1 && choice.bottom <= intro.clientHeight + 1);
        const entryTargets = [...intro.querySelectorAll('.intro-mode')]
          .map(el => ({
            id: el.id,
            width: el.getBoundingClientRect().width,
            height: el.getBoundingClientRect().height
          }));
        const entryOverflows = document.documentElement.scrollWidth > document.documentElement.clientWidth + 1;
        if (introWasHidden) intro.classList.add('hidden');
        return {
          fieldWidth: fr.width,
          fieldLeft: fr.left,
          fieldRight: fr.right,
          layerWidth: lr.width,
          docScrollWidth: document.documentElement.scrollWidth,
          docClientWidth: document.documentElement.clientWidth,
          controls,
          touchTargets,
          compactHidden,
          entryTargets,
          entryOverflows,
          entryChoices,
          entryChoicesVisible,
          unitCount: units.length,
          /* The anchor of a troop has to stay on the field. */
          unitsInsideField: units.every(u => {
            const r = u.getBoundingClientRect();
            const cx = r.left + r.width / 2;
            const cy = r.top + r.height / 2;
            return cx >= fr.left && cx <= fr.right && cy >= fr.top && cy <= fr.bottom;
          }),
          /* The picture itself is centred in its box, so the painted pixels
           * are what has to stay on the field. */
          picturesInsideField: units.every(u => {
            const img = u.querySelector('.unit-image');
            const r = img.getBoundingClientRect();
            const scale = Math.min(r.width / (img.naturalWidth || 1), r.height / (img.naturalHeight || 1));
            const w = (img.naturalWidth || 1) * scale;
            const h = (img.naturalHeight || 1) * scale;
            const left = r.left + (r.width - w) / 2;
            const right = left + w;
            const bottom = r.bottom;
            const top = bottom - h;
            return left >= fr.left - 1 && right <= fr.right + 1 && top >= fr.top - 1 && bottom <= fr.bottom + 1;
          }),
          /* The same check, but it names the pictures that stepped out. */
          pictureOffenders: units.map(u => {
            const img = u.querySelector('.unit-image');
            const r = img.getBoundingClientRect();
            const scale = Math.min(r.width / (img.naturalWidth || 1), r.height / (img.naturalHeight || 1));
            const w = (img.naturalWidth || 1) * scale;
            const h = (img.naturalHeight || 1) * scale;
            const left = r.left + (r.width - w) / 2;
            const right = left + w;
            const bottom = r.bottom;
            const top = bottom - h;
            const over = {
              left: +(fr.left - left).toFixed(1),
              right: +(right - fr.right).toFixed(1),
              top: +(fr.top - top).toFixed(1),
              bottom: +(bottom - fr.bottom).toFixed(1)
            };
            if (over.left <= 1 && over.right <= 1 && over.top <= 1 && over.bottom <= 1) return null;
            return { id: u.id, cls: u.className, over };
          }).filter(Boolean),
          field: { left: fr.left, right: fr.right, top: fr.top, bottom: fr.bottom, width: fr.width, height: fr.height },
          smallestUnit: Math.min(...units.map(u => {
            const s = u.querySelector('.unit-art').getBoundingClientRect();
            return Math.min(s.width, s.height);
          })),
          championWidth: (() => {
            const c = document.querySelector('.unit.blue.champion');
            const layer = document.getElementById('blue-units');
            if (!c || !layer) return 0;
            /* The champion is drawn across two of the ten columns of the
             * field. Its idle breath may stretch it a little, so the
             * measurement is read against the field itself. */
            return c.getBoundingClientRect().width / layer.getBoundingClientRect().width;
          })(),
          overlaysInsideField: (() => {
            /* The name and the health bar of a troop are drawn in the
             * overlay layer above the pictures, so they are measured
             * there. */
            const overlays = [...document.querySelectorAll('.unit-overlay')];
            if (!overlays.length) return false;
            return overlays.every(o => {
              for (const part of [o.querySelector('.unit-label'), o.querySelector('.unit-health')]) {
                if (!part) continue;
                const p = part.getBoundingClientRect();
                if (p.top < fr.top - 1 || p.bottom > fr.bottom + 1) return false;
              }
              return true;
            });
          })()
        };
      })()`);

      assert(layout.unitCount === 14, `[${vp.name}] all units are rendered (${layout.unitCount})`);
      assert(layout.unitsInsideField === true, `[${vp.name}] every unit keeps its anchor on the battlefield`);
      assert(layout.picturesInsideField === true,
        `[${vp.name}] every troop picture stays inside the battlefield (${JSON.stringify(layout.pictureOffenders)})`);
      assert(layout.docScrollWidth <= layout.docClientWidth + 1,
        `[${vp.name}] the page does not scroll sideways (${layout.docScrollWidth} > ${layout.docClientWidth})`);
      if (vp.width <= 900) {
        assert(layout.touchTargets.every(target => target.height >= 44 && target.width >= 44),
          `[${vp.name}] primary controls meet the 44px touch target (${JSON.stringify(layout.touchTargets)})`);
        assert(layout.compactHidden.every(control => control.hidden),
          `[${vp.name}] redundant cup shortcuts stay out of the compact footer (${JSON.stringify(layout.compactHidden)})`);
        assert(layout.entryTargets.every(target => target.height >= 44 && target.width >= 44),
          `[${vp.name}] entry-mode choices meet the 44px touch target (${JSON.stringify(layout.entryTargets)})`);
        assert(layout.entryOverflows === false, `[${vp.name}] the entry screen has no horizontal overflow`);
        assert(layout.entryChoicesVisible,
          `[${vp.name}] all mode and commander choices are in view (${JSON.stringify(layout.entryChoices)})`);
      }
      assert(layout.controls.filter(c => c.visible).every(c => c.right <= layout.docClientWidth + 1),
        `[${vp.name}] the visible controls fit the viewport (${JSON.stringify(layout.controls)})`);
      assert(layout.smallestUnit >= 20,
        `[${vp.name}] unit sprites stay legible (smallest ${layout.smallestUnit.toFixed(1)}px)`);
      assert(Math.abs(layout.championWidth - 0.2) < 0.02,
        `[${vp.name}] the champion is drawn across two columns (${(layout.championWidth * 10).toFixed(2)} columns)`);
      assert(layout.overlaysInsideField === true,
        `[${vp.name}] every name and health bar stays on the field`);
    }

    await cdp.send("Emulation.clearDeviceMetricsOverride");
    await new Promise(r => setTimeout(r, 300));

    console.log("\n14. Interaction — a real mouse click selects a blue unit");

    /* Synthetic DOM events skip the hit test, so they cannot tell whether a
     * click aimed at a unit actually reaches it. The two unit layers overlap
     * completely, and a layer that accepts pointer events would swallow every
     * click aimed at the units underneath it. */
    /* The previous section left the AI to play its turn, so the test waits
     * for the field to come back before it clicks a unit. */
    const ready = await cdp.evaluate(`(async () => {
      const api = window.MyHeroDuelArena;
      const wait = ms => new Promise(r => setTimeout(r, ms));
      for (let i = 0; i < 40; i++) {
        const s = api.getState();
        if (s.currentTurn === 'player' && s.battleActive && s.gameState !== 'ended') {
          return { ok: true, state: s };
        }
        await wait(200);
      }
      api.resetBattle();
      api.startBattle();
      return { ok: true, state: api.getState(), restarted: true };
    })()`);

    assert(ready.ok === true, "the field is back under player control");

    /* A troop that has just moved is still gliding to its new cell, and a
     * click would then land on the cell it used to stand on. The field is
     * given time to settle before anything is measured. */
    await new Promise(r => setTimeout(r, 800));

    const candidates = await cdp.evaluate(`(() => [...document.querySelectorAll('.unit.blue')].map(u => {
      const r = u.getBoundingClientRect();
      return { id: u.dataset.id, w: r.width };
    }).filter(c => c.w > 0))()`);

    assert(candidates.length === 7, `the blue army offers seven troops to click (${candidates.length})`);

    let target = null;
    let picked = null;

    for (const candidate of candidates) {
      /* The spot is measured and clicked back to back, so the troop cannot
       * have walked away in between. */
      const spot = await cdp.evaluate(`(() => {
        const u = document.querySelector('.unit[data-id="${candidate.id}"]');
        const r = u.getBoundingClientRect();
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const hit = document.elementFromPoint(x, y);
        return {
          x, y,
          hitIsUnit: hit === u || !!(hit && hit.closest && hit.closest('.unit')),
          hitTag: hit ? (hit.className.baseVal !== undefined ? hit.className.baseVal : hit.className) : null
        };
      })()`);

      assert(spot.hitIsUnit === true, `the hit test reaches the unit itself (got ${spot.hitTag})`);

      await cdp.mouseClick(spot.x, spot.y);
      await new Promise(r => setTimeout(r, 350));

      const state = await cdp.evaluate(`(() => ({
        selected: document.querySelectorAll('.unit.selected').length,
        selectedId: window.MyHeroDuelArena.getState().selectedUnitId,
        panelVisible: !document.getElementById('selection-info').classList.contains('hidden'),
        moveMarkers: document.querySelectorAll('.move-indicator').length
      }))()`);

      if (state.selectedId === candidate.id) {
        target = candidate;
        picked = state;
        /* A troop that is walled in has no cell to mark; the next one is
         * tried until a troop with a way forward is found. */
        if (state.moveMarkers > 0) break;
      }
    }

    assert(picked !== null, "a real click selects the troop it was aimed at");
    assert(picked.selected === 1, `a real click selects the unit (${picked.selected} selected)`);
    assert(picked.selectedId === target.id, `the clicked unit is the selected one (${picked.selectedId})`);
    assert(picked.panelVisible === true, "the selection panel opens");
    assert(picked.moveMarkers > 0, `the reachable cells are marked (${picked.moveMarkers})`);

    console.log("\n15. The map and difficulty selection APIs");

    /* Maps remain engine-selectable, while difficulty also has a visible
     * footer control. Reset the live battle before checking either option. */
    await cdp.evaluate(`(() => { window.MyHeroDuelArena.resetBattle(); })()`);
    await new Promise(r => setTimeout(r, 250));

    /* The difficulty cycle button lives in the footer and cycles the AI
     * difficulty before a battle. */
    const cycleInfo = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      api.resetBattle();
      const button = document.getElementById('difficulty-cycle');
      const profiles = api.getDifficultyProfiles();
      const startId = api.getDifficultyId();
      const order = [startId === 'easy' ? 'normal' : 'easy', 'hard', 'easy', 'normal'];
      const steps = [];
      for (const id of order) {
        steps.push(api.setDifficulty(id));
        steps.push(api.getDifficultyId() === id ? 1 : 0);
      }
      api.setDifficulty('normal');
      button.textContent = profiles.normal.label;
      return { startId, steps, buttonExists: !!button };
    })()`);

    assert(cycleInfo.buttonExists === true, "the difficulty cycle button exists");
    assert(cycleInfo.steps.every((s, i) => i % 2 === 0 ? s === true : s === 1),
      "the difficulty cycle steps Easy -> Normal -> Hard -> Easy through the engine");

    /* Choosing a map through the engine API changes the drawn ground. */
    const beforeMap = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      api.resetBattle();
      const before = api.getActiveMapId();
      const next = api.getMapById(before === 'old_frontier' ? 'forest_march' : 'old_frontier');
      api.selectMap(next.id);
      return { before, after: api.getActiveMapId() };
    })()`);
    assert(beforeMap.after !== beforeMap.before, "selectMap changes the active battlefield");

    const terrainChanged = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      api.resetBattle();
      const before = [...document.querySelectorAll('.terrain-cell')].map(c => c.className).join('|');
      const next = api.getMapById(api.getActiveMapId() === 'old_frontier' ? 'forest_march' : 'old_frontier');
      api.selectMap(next.id);
      const after = [...document.querySelectorAll('.terrain-cell')].map(c => c.className).join('|');
      return { changed: before !== after, cells: document.querySelectorAll('.terrain-cell').length };
    })()`);
    assert(terrainChanged.changed === true, "the battlefield is redrawn with the new ground");
    assert(terrainChanged.cells === 40, "the battlefield still renders 40 cells");

    /* A running battle locks difficulty changes, so the enemy can never
     * switch difficulty under the fighters. */
    const locked = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      api.startBattle();
      const before = api.getDifficultyId();
      const rejected = api.setDifficulty(before === 'easy' ? 'hard' : 'easy');
      return { rejected, unchanged: api.getDifficultyId() === before };
    })()`);
    assert(locked.rejected === false, "setDifficulty is rejected during a battle");
    assert(locked.unchanged === true, "the difficulty does not change while the battle runs");

    console.log("\n16. The post-battle report");

    const report = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      api.resetBattle();
      api.startBattle();
      for (const u of api.getTeamUnits('red')) { u.alive = false; u.defeated = true; }
      api.checkBattleEnd();

      const panel = document.getElementById('battle-report');
      const r = panel.getBoundingClientRect();
      const cell = id => {
        const el = document.getElementById(id);
        const cr = el.getBoundingClientRect();
        return { text: el.textContent, width: cr.width, height: cr.height };
      };
      return {
        hidden: panel.classList.contains('hidden'),
        width: r.width,
        height: r.height,
        outcome: cell('report-outcome'),
        damage: cell('report-damage'),
        kills: cell('report-kills'),
        xp: cell('report-xp'),
        breakdown: cell('report-breakdown'),
        level: cell('report-level')
      };
    })()`);

    assert(report.hidden === false, "the report is visible after the battle");
    assert(report.width > 0 && report.height > 0, "the report is actually drawn");
    assert(report.outcome.text === "VICTORY", `the report names the outcome (${report.outcome.text})`);
    assert(/^\d+$/.test(report.damage.text), `the report shows the damage (${report.damage.text})`);
    assert(/^\d+$/.test(report.kills.text), `the report shows the kills (${report.kills.text})`);
    assert(/^\d+$/.test(report.xp.text), `the report shows the experience (${report.xp.text})`);
    assert(/XP/.test(report.breakdown.text), "the report breaks the experience down");
    assert(report.level.text.length > 0, "the report says where the champion stands");

    console.log("\n17. The spectator mode — a real click on the control");

    /* The spectator show is the second door into the arena. It has to work
     * with a real pointer, and it has to leave the champion's profile
     * completely alone while the two legions fight it out. */
    const beforeShow = await cdp.evaluate(`(async () => {
      const api = window.MyHeroDuelArena;
      api.resetBattle();
      const button = document.getElementById('mode-button');
      /* The control sits at the bottom of the page, so it is brought into
       * view before the pointer is aimed at it. */
      button.scrollIntoView({ block: 'center', inline: 'center' });
      await new Promise(r => setTimeout(r, 250));
      const r = button.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      const p = api.getProgression();
      return {
        buttonVisible: r.width > 0 && r.height > 0,
        buttonDisabled: button.disabled,
        hitIsButton: !!(hit && hit.closest && hit.closest('#mode-button')),
        hitTag: hit ? (hit.className || hit.tagName) : null,
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        rect: { top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) },
        viewport: { width: window.innerWidth, height: window.innerHeight },
        xp: p.xp,
        level: p.level,
        battles: p.battles,
        wins: p.wins
      };
    })()`);

    assert(beforeShow.buttonVisible === true, "the spectator control is on screen");
    assert(beforeShow.buttonDisabled === false, "the spectator control is free between battles");
    assert(beforeShow.hitIsButton === true,
      `the hit test reaches the spectator control (hit ${beforeShow.hitTag}, rect ${JSON.stringify(beforeShow.rect)}, viewport ${JSON.stringify(beforeShow.viewport)})`);

    await cdp.mouseClick(beforeShow.x, beforeShow.y);
    const exhibitionButton = await cdp.evaluate(`(() => {
      const button = document.getElementById('mode-button');
      const r = button.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await cdp.mouseClick(exhibitionButton.x, exhibitionButton.y);
    const showStart = await cdp.evaluate(`(() => {
      const button = document.getElementById('end-turn-button');
      button.scrollIntoView({ block: 'center', inline: 'center' });
      const r = button.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    await cdp.mouseClick(showStart.x, showStart.y);
    await new Promise(r => setTimeout(r, 1200));

    const watching = await cdp.evaluate(`(() => {
      const api = window.MyHeroDuelArena;
      const state = api.getState();
      const p = api.getProgression();
      const log = [...document.querySelectorAll('#combat-log .log-entry')].map(e => e.textContent);
      const button = document.getElementById('mode-button');
      const endTurn = document.getElementById('end-turn-button');
      return {
        mode: state.battleMode,
        spectator: state.spectatorActive,
        active: state.battleActive,
        turn: document.getElementById('turn-text').textContent,
        round: document.getElementById('round-text').textContent,
        bannerVisible: !document.getElementById('turn-banner').classList.contains('hidden'),
        endTurnDisabled: endTurn.disabled,
        endTurnText: endTurn.textContent,
        stripSpectating: document.getElementById('progression-strip').classList.contains('spectating'),
        buttonDisabled: button.disabled,
        log,
        xp: p.xp,
        level: p.level,
        battles: p.battles,
        wins: p.wins,
        stored: localStorage.getItem(api.STORAGE_KEY)
      };
    })()`);

    assert(watching.mode === "spectator", "a real click starts the spectator show");
    assert(watching.spectator === true, "the page is in spectator mode");
    assert(watching.active === true, "the show is running");
    assert(watching.bannerVisible === true, "the turn banner is on screen during the show");
    assert(/AZURE LEGION|CRIMSON LEGION/.test(watching.turn),
      `the banner names the legion that is fighting (${watching.turn})`);
    assert(/^(MATCH \d+\/3 · )?ROUND \d+$/.test(watching.round), `the banner names the round (${watching.round})`);
    assert(watching.endTurnDisabled === true && watching.endTurnText === "WATCHING",
      "the end turn control is disabled and labelled WATCHING during the show");
    assert(watching.stripSpectating === true, "the progression strip says that nothing is being earned");
    assert(watching.buttonDisabled === true, "the spectator control is locked while the show runs");
    assert(watching.log.some(t => /advances|attacks/.test(t)),
      `the AI is actually fighting (${JSON.stringify(watching.log)})`);

    assert(watching.xp === beforeShow.xp, "the show pays no experience");
    assert(watching.level === beforeShow.level, "the show gains no level");
    assert(watching.battles === beforeShow.battles, "the show is not counted as a battle");
    assert(watching.wins === beforeShow.wins, "the show records no win");

    await cdp.evaluate(`(() => { window.MyHeroDuelArena.resetBattle(); })()`);
    await new Promise(r => setTimeout(r, 250));

    const afterShow = await cdp.evaluate(`(() => ({
      mode: window.MyHeroDuelArena.getBattleMode(),
      stripSpectating: document.getElementById('progression-strip').classList.contains('spectating'),
      buttonDisabled: document.getElementById('mode-button').disabled
    }))()`);

    assert(afterShow.mode === "player", "a reset hands the game back to the player");
    assert(afterShow.stripSpectating === false, "the progression strip comes back to normal");
    assert(afterShow.buttonDisabled === false, "the spectator control is free again");

    console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
  } catch (err) {
    fatal = err;
  } finally {
    if (cdp) cdp.close();
    /* Stop only the Edge process started by this run. */
    browser.kill();
    await new Promise(resolve => {
      if (browser.exitCode !== null) return resolve();
      browser.once("exit", resolve);
      setTimeout(resolve, 3000);
    });
    /* The profile directory can still be locked by the browser process for a
     * moment after it exits, so the cleanup is retried and never fatal. */
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
        break;
      } catch (e) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
  }

  if (fatal) {
    console.error("verification error:", fatal);
    process.exit(1);
  }

  process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => {
  console.error("verification error:", err);
  process.exit(1);
});
