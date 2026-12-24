(() => {
  "use strict";

  const CATALOG =
    window.COMPANION_CHARACTERS ||
    (window.PILGRIMAGE_DATA && window.PILGRIMAGE_DATA.companion_catalog) ||
    null;

  const ENABLED_KEY =
    (CATALOG && CATALOG.default_storage_key) || "ig_quadrilogy_companion_enabled_v1";
  const OUTFIT_KEY =
    (CATALOG && CATALOG.outfit_storage_key) || "ig_quadrilogy_companion_outfits_v1";
  const BASE_CANDIDATES =
    (CATALOG && Array.isArray(CATALOG.asset_base_candidates) && CATALOG.asset_base_candidates.length
      ? CATALOG.asset_base_candidates
      : ["./assets/characters", "./assets_local/characters", "./characters"]
    ).map((b) => String(b).replace(/\/+$/, ""));

  const CHARACTERS = (CATALOG && Array.isArray(CATALOG.characters) ? CATALOG.characters : []).slice();
  const CHAR_BY_ID = new Map(CHARACTERS.map((c) => [c.id, c]));

  const REDUCED_MOTION_MQ =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  let cachedWorkingBase = null;
  let allBasesUnavailable = false;
  let availabilityProbePromise = null;
  let outfitPrefs = loadOutfitPrefs();
  const allActors = new Set();

  function isReducedMotion() {
    return Boolean(REDUCED_MOTION_MQ && REDUCED_MOTION_MQ.matches);
  }

  function loadEnabled() {
    try {
      const raw = localStorage.getItem(ENABLED_KEY);
      if (raw === null) return true;
      return raw !== "false" && raw !== "0";
    } catch (_) {
      return true;
    }
  }

  function saveEnabled(flag) {
    try {
      localStorage.setItem(ENABLED_KEY, flag ? "true" : "false");
    } catch (_) {
      // ignore storage errors
    }
  }

  function loadOutfitPrefs() {
    try {
      const raw = localStorage.getItem(OUTFIT_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveOutfitPrefs() {
    try {
      localStorage.setItem(OUTFIT_KEY, JSON.stringify(outfitPrefs));
    } catch (_) {
      // ignore storage errors
    }
  }

  function getCharacters() {
    return CHARACTERS;
  }

  function getCharacter(charId) {
    return CHAR_BY_ID.get(charId) || null;
  }

  function getOutfit(charId, outfitId) {
    const ch = getCharacter(charId);
    if (!ch || !Array.isArray(ch.outfits) || !ch.outfits.length) return null;
    if (outfitId) {
      const exact = ch.outfits.find((o) => o.id === outfitId);
      if (exact) return exact;
    }
    const savedId = outfitPrefs[charId];
    if (savedId) {
      const saved = ch.outfits.find((o) => o.id === savedId);
      if (saved) return saved;
    }
    return ch.outfits.find((o) => o.id === ch.default_outfit) || ch.outfits[0];
  }

  function getSelectedOutfitId(charId) {
    const outfit = getOutfit(charId);
    return outfit ? outfit.id : null;
  }

  function setSelectedOutfitId(charId, outfitId) {
    const ch = getCharacter(charId);
    if (!ch || !Array.isArray(ch.outfits)) return null;
    const matched = ch.outfits.find((o) => o.id === outfitId);
    if (!matched) return null;
    outfitPrefs[charId] = matched.id;
    saveOutfitPrefs();
    return matched.id;
  }

  function joinAssetUrl(base, relPath) {
    const cleanRel = String(relPath || "").replace(/^\/+/, "");
    return `${base}/${cleanRel}`;
  }

  function deriveFacePatchRelPath(relPath) {
    if (!relPath || !relPath.endsWith(".webp")) return null;
    if (relPath.endsWith("_face.webp")) return relPath;
    return relPath.replace(/\.webp$/, "_face.webp");
  }

  function preloadAndDecode(url) {
    return new Promise((resolve) => {
      if (!url) {
        resolve({ ok: false, url });
        return;
      }
      const img = new Image();
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        resolve({ ok, url, img: ok ? img : null });
      };
      img.onload = () => {
        if (typeof img.decode === "function") {
          img
            .decode()
            .then(() => done(true))
            .catch(() => done(true));
        } else {
          done(true);
        }
      };
      img.onerror = () => done(false);
      img.src = url;
    });
  }

  async function resolveIdleAcrossBases(idleRelPath) {
    if (!idleRelPath) return { ok: false, base: null, url: null };

    if (cachedWorkingBase) {
      const quickUrl = joinAssetUrl(cachedWorkingBase, idleRelPath);
      const quickRes = await preloadAndDecode(quickUrl);
      if (quickRes.ok) {
        return { ok: true, base: cachedWorkingBase, url: quickUrl };
      }
    }

    if (allBasesUnavailable) {
      return { ok: false, base: null, url: null };
    }

    for (const base of BASE_CANDIDATES) {
      if (base === cachedWorkingBase) continue;
      const candidateUrl = joinAssetUrl(base, idleRelPath);
      const res = await preloadAndDecode(candidateUrl);
      if (res.ok) {
        cachedWorkingBase = base;
        allBasesUnavailable = false;
        return { ok: true, base, url: candidateUrl };
      }
    }

    if (!cachedWorkingBase) {
      allBasesUnavailable = true;
    }
    return { ok: false, base: null, url: null };
  }

  /**
   * 优先加载同画布局部面部差分图 (*_face.webp)；若未生成则平滑降级回原整图 (*.webp)
   */
  async function resolveExprPreferFacePatch(base, fullRelPath) {
    if (!base || !fullRelPath) return { ok: false, url: null, isFacePatch: false };
    const faceRel = deriveFacePatchRelPath(fullRelPath);
    if (faceRel) {
      const faceUrl = joinAssetUrl(base, faceRel);
      const faceRes = await preloadAndDecode(faceUrl);
      if (faceRes.ok) {
        return { ok: true, url: faceUrl, isFacePatch: true };
      }
    }
    const fullUrl = joinAssetUrl(base, fullRelPath);
    const fullRes = await preloadAndDecode(fullUrl);
    return { ok: fullRes.ok, url: fullRes.ok ? fullUrl : null, isFacePatch: false };
  }

  function randBetween(minMs, maxMs) {
    return Math.round(minMs + Math.random() * (maxMs - minMs));
  }

  /**
   * CompanionSpriteActor
   * - 底层 idle.webp 永远常驻 opacity: 1 锁定不动
   * - 上层仅叠加局部面部差分图 (blink_face.webp / smile_face.webp) 做柔和过渡
   * - 纯前台运行有限状态机（IDLE | BLINKING | SMILING）：不可见或后台时 0 计时器空转
   */
  class CompanionSpriteActor {
    constructor(hostEl, options = {}) {
      this.hostEl = hostEl;
      this.options = options;
      this.charId = null;
      this.outfitId = null;
      this.state = "IDLE"; // "IDLE" | "BLINKING" | "SMILING"
      this.active = false;
      this.paused = false;
      this.hasSprite = false;
      this.hasBlink = false;
      this.hasSmile = false;
      this.usingFacePatch = false;
      this.loadToken = 0;

      this.timers = {
        entranceDelay: null,
        blinkWait: null,
        blinkHold: null,
        doubleBlink: null,
        smileWait: null,
        smileHold: null
      };

      this.rootEl = document.createElement("div");
      this.rootEl.className = "companion-actor";
      this.rootEl.hidden = true;
      this.rootEl.dataset.state = "IDLE";

      this.breatheEl = document.createElement("div");
      this.breatheEl.className = "companion-breathe-wrap";

      this.idleImg = this._createLayerImg("layer-idle");
      this.blinkImg = this._createLayerImg("layer-blink");
      this.smileImg = this._createLayerImg("layer-smile");

      this.breatheEl.appendChild(this.idleImg);
      this.breatheEl.appendChild(this.blinkImg);
      this.breatheEl.appendChild(this.smileImg);
      this.rootEl.appendChild(this.breatheEl);

      if (this.hostEl) {
        this.hostEl.innerHTML = "";
        this.hostEl.appendChild(this.rootEl);
      }

      this._onVisibilityChange = () => {
        if (document.hidden) {
          this.pause();
        } else if (this.active && this.hasSprite && this._isHostForeground()) {
          this.resume();
        }
      };
      document.addEventListener("visibilitychange", this._onVisibilityChange);
      allActors.add(this);
    }

    _createLayerImg(layerClass) {
      const img = document.createElement("img");
      img.className = `companion-layer ${layerClass}`;
      img.alt = "";
      img.decoding = "async";
      img.draggable = false;
      img.setAttribute("aria-hidden", "true");
      img.onerror = () => {
        if (img === this.idleImg) {
          this._hideSilently();
        } else if (img === this.blinkImg) {
          this.hasBlink = false;
          this._clearBlinkTimers();
          if (this.state === "BLINKING") this._setState("IDLE");
        } else if (img === this.smileImg) {
          this.hasSmile = false;
          this._clearSmileTimers();
          if (this.state === "SMILING") this._setState("IDLE");
        }
      };
      return img;
    }

    _isHostForeground() {
      if (document.hidden || !this.hostEl || !this.rootEl.isConnected) return false;
      if (this.hostEl.hidden || this.rootEl.hidden) return false;
      if (typeof this.options.isForeground === "function" && !this.options.isForeground()) {
        return false;
      }
      const style = window.getComputedStyle(this.hostEl);
      if (style.display === "none" || style.visibility === "hidden") return false;
      return true;
    }

    _canTick() {
      return Boolean(this.active && !this.paused && this.hasSprite && this._isHostForeground());
    }

    _clearTimer(key) {
      if (this.timers[key] !== null) {
        clearTimeout(this.timers[key]);
        this.timers[key] = null;
      }
    }

    _clearBlinkTimers() {
      this._clearTimer("blinkWait");
      this._clearTimer("blinkHold");
      this._clearTimer("doubleBlink");
    }

    _clearSmileTimers() {
      this._clearTimer("entranceDelay");
      this._clearTimer("smileWait");
      this._clearTimer("smileHold");
    }

    _clearAllTimers() {
      this._clearBlinkTimers();
      this._clearSmileTimers();
    }

    getActiveTimerCount() {
      return Object.values(this.timers).filter((id) => id !== null).length;
    }

    _hideSilently() {
      this._clearAllTimers();
      this.hasSprite = false;
      this.hasBlink = false;
      this.hasSmile = false;
      this._setState("IDLE");
      this.rootEl.hidden = true;
      this.rootEl.classList.remove("is-ready", "is-switching");
      if (typeof this.options.onAvailabilityChange === "function") {
        this.options.onAvailabilityChange(false, this.charId, this.outfitId);
      }
    }

    _setState(nextState) {
      this.state = nextState;
      this.rootEl.dataset.state = nextState;
      this.blinkImg.hidden = !this.hasBlink;
      this.smileImg.hidden = !this.hasSmile;
    }

    _scheduleBlink() {
      this._clearBlinkTimers();
      if (!this._canTick() || !this.hasBlink || this.state !== "IDLE") {
        return;
      }

      const waitMs = isReducedMotion() ? randBetween(6800, 11200) : randBetween(3000, 6200);
      this.timers.blinkWait = setTimeout(() => {
        this.timers.blinkWait = null;
        if (!this._canTick() || this.state !== "IDLE" || !this.hasBlink) return;
        this._runSingleBlink(true);
      }, waitMs);
    }

    _runSingleBlink(allowDouble) {
      if (!this._canTick() || this.state !== "IDLE" || !this.hasBlink) return;
      this._setState("BLINKING");
      // 柔和眨眼：65ms 闭眼淡入 + 115~140ms 保持 + 85ms 睁眼淡出
      const holdMs = randBetween(115, 140);
      this.timers.blinkHold = setTimeout(() => {
        this.timers.blinkHold = null;
        if (this.state !== "BLINKING") return;
        this._setState("IDLE");

        if (allowDouble && !isReducedMotion() && Math.random() < 0.14) {
          this.timers.doubleBlink = setTimeout(() => {
            this.timers.doubleBlink = null;
            if (!this._canTick() || this.state !== "IDLE" || !this.hasBlink) return;
            this._runSingleBlink(false);
          }, 150);
        } else {
          this._scheduleBlink();
        }
      }, holdMs);
    }

    _scheduleAutoSmile() {
      this._clearTimer("smileWait");
      this._clearTimer("smileHold");
      if (!this._canTick() || !this.hasSmile) return;

      const waitMs = randBetween(13000, 24000);
      this.timers.smileWait = setTimeout(() => {
        this.timers.smileWait = null;
        if (!this._canTick() || !this.hasSmile) return;
        if (this.state === "BLINKING") {
          this.timers.smileWait = setTimeout(() => {
            this.timers.smileWait = null;
            this._enterSmiling(randBetween(2600, 3800));
          }, 260);
          return;
        }
        this._enterSmiling(randBetween(2600, 3800));
      }, waitMs);
    }

    _enterSmiling(durationMs) {
      if (!this._canTick() || !this.hasSmile) return;
      this._clearBlinkTimers();
      this._clearTimer("smileHold");
      this._setState("SMILING");

      this.timers.smileHold = setTimeout(() => {
        this.timers.smileHold = null;
        if (this.state !== "SMILING") return;
        this._setState("IDLE");
        if (this._canTick()) {
          this._scheduleBlink();
          this._scheduleAutoSmile();
        }
      }, durationMs);
    }

    _startForegroundSchedule({ entranceSmile = false } = {}) {
      this._clearAllTimers();
      this._setState("IDLE");
      if (!this._canTick()) return;

      if (entranceSmile && this.hasSmile) {
        // 先以干净的 IDLE 状态稳定呈现约 320ms，再柔和进入欢迎微笑，杜绝进场错位
        this.timers.entranceDelay = setTimeout(() => {
          this.timers.entranceDelay = null;
          if (!this._canTick()) return;
          this._enterSmiling(2800);
        }, 320);
      } else {
        this._scheduleBlink();
        this._scheduleAutoSmile();
      }
    }

    /**
     * 暂停前台调度（清空所有活跃计时器并强制面部归零）
     */
    pause() {
      this.paused = true;
      this._clearAllTimers();
      this.rootEl.classList.add("is-paused");
      this._setState("IDLE");
    }

    /**
     * 仅在确认前台可见时从 t=0 重启前台调度
     */
    resume({ entranceSmile = false } = {}) {
      if (!this.active || !this.hasSprite) return;
      this.paused = false;
      this.rootEl.classList.remove("is-paused");
      if (!this._isHostForeground()) {
        this._clearAllTimers();
        this._setState("IDLE");
        return;
      }
      this._startForegroundSchedule({ entranceSmile });
    }

    /**
     * 确定性硬复位停机：清空全部旧定时器、作废异步加载、面部层强制 opacity: 0、隐藏节点
     */
    stop() {
      this.loadToken += 1;
      this.active = false;
      this.paused = false;
      this._clearAllTimers();
      this._setState("IDLE");
      this.rootEl.hidden = true;
      this.rootEl.classList.remove("is-ready", "is-paused", "is-switching");
    }

    // 兼容别名
    hide() {
      this.stop();
    }

    destroy() {
      this.stop();
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
      allActors.delete(this);
      if (this.hostEl && this.rootEl.parentNode === this.hostEl) {
        this.hostEl.removeChild(this.rootEl);
      }
    }

    /**
     * 挂载或防闪烁切换角色/服装皮肤
     * @param {string} charId
     * @param {object} opts { outfitId?, entranceSmile?: boolean, persistOutfit?: boolean, isOutfitSwitch?: boolean }
     */
    async mount(charId, opts = {}) {
      const ch = getCharacter(charId);
      if (!ch) {
        this.stop();
        return false;
      }

      const outfit = getOutfit(charId, opts.outfitId);
      if (!outfit || !outfit.sprites || !outfit.sprites.idle) {
        this.stop();
        return false;
      }

      if (opts.persistOutfit && opts.outfitId) {
        setSelectedOutfitId(charId, outfit.id);
      }

      const isSameCharSwitch = Boolean(opts.isOutfitSwitch && this.hasSprite && this.charId === ch.id);

      // 关键修复：进入任何异步加载之前，立刻清空旧定时器并同步将面部层强制归零回 IDLE
      const token = ++this.loadToken;
      this._clearAllTimers();
      this._setState("IDLE");
      this.active = true;
      this.paused = false;
      this.charId = ch.id;
      this.outfitId = outfit.id;

      if (!isSameCharSwitch) {
        this.rootEl.classList.remove("is-ready");
      } else {
        this.rootEl.classList.add("is-switching");
      }

      // 防闪烁离屏解码：先解码目标 idle.webp
      const idleResolved = await resolveIdleAcrossBases(outfit.sprites.idle);
      if (token !== this.loadToken || !this.active) {
        return false;
      }

      if (!idleResolved.ok || !idleResolved.base) {
        this._hideSilently();
        return false;
      }

      const base = idleResolved.base;
      // 并行预解码局部面部差分贴片 (*_face.webp 优先，缺失自动降级原整图)
      const [blinkRes, smileRes] = await Promise.all([
        resolveExprPreferFacePatch(base, outfit.sprites.blink),
        resolveExprPreferFacePatch(base, outfit.sprites.smile)
      ]);

      if (token !== this.loadToken || !this.active) {
        return false;
      }

      // 再次确保无残留定时器，同步替换三层 src，并锁定底层 idle 常驻
      this._clearAllTimers();
      this.hasSprite = true;
      this.hasBlink = Boolean(blinkRes.ok);
      this.hasSmile = Boolean(smileRes.ok);
      this.usingFacePatch = Boolean(
        (blinkRes.ok && blinkRes.isFacePatch) || (smileRes.ok && smileRes.isFacePatch)
      );

      this.idleImg.src = idleResolved.url;
      if (this.hasBlink) {
        this.blinkImg.src = blinkRes.url;
        this.blinkImg.hidden = false;
      } else {
        this.blinkImg.removeAttribute("src");
        this.blinkImg.hidden = true;
      }

      if (this.hasSmile) {
        this.smileImg.src = smileRes.url;
        this.smileImg.hidden = false;
      } else {
        this.smileImg.removeAttribute("src");
        this.smileImg.hidden = true;
      }

      this.rootEl.dataset.charId = ch.id;
      this.rootEl.dataset.outfitId = outfit.id;
      this.rootEl.dataset.patchMode = this.usingFacePatch ? "face" : "full";
      this.rootEl.style.setProperty("--char-theme", ch.theme_color || "#8e2e3a");
      this.rootEl.hidden = false;
      this.rootEl.classList.remove("is-paused", "is-switching");
      this._setState("IDLE");

      if (typeof this.options.onAvailabilityChange === "function") {
        this.options.onAvailabilityChange(true, ch.id, outfit.id);
      }

      requestAnimationFrame(() => {
        if (token !== this.loadToken || !this.active || !this.hasSprite) return;
        this.rootEl.classList.add("is-ready");
        if (this._isHostForeground()) {
          this._startForegroundSchedule({ entranceSmile: Boolean(opts.entranceSmile) });
        } else {
          this._clearAllTimers();
        }
      });

      return true;
    }

    async switchOutfit(targetOutfitId) {
      if (!this.charId) return false;
      return this.mount(this.charId, {
        outfitId: targetOutfitId,
        entranceSmile: false,
        persistOutfit: true,
        isOutfitSwitch: true
      });
    }
  }

  async function resolveIdleUrl(charId, outfitId) {
    const outfit = getOutfit(charId, outfitId);
    if (!outfit || !outfit.sprites || !outfit.sprites.idle) return null;
    const res = await resolveIdleAcrossBases(outfit.sprites.idle);
    return res.ok ? res.url : null;
  }

  function getCachedAvailability() {
    if (cachedWorkingBase) return true;
    if (allBasesUnavailable) return false;
    return null;
  }

  async function probeAvailability() {
    if (cachedWorkingBase) return true;
    if (allBasesUnavailable) return false;
    if (availabilityProbePromise) return availabilityProbePromise;

    const firstChar = CHARACTERS[0];
    const firstOutfit = firstChar ? getOutfit(firstChar.id) : null;
    const probePath = firstOutfit && firstOutfit.sprites && firstOutfit.sprites.idle;
    if (!probePath) {
      allBasesUnavailable = true;
      return false;
    }

    availabilityProbePromise = resolveIdleAcrossBases(probePath)
      .then((res) => Boolean(res && res.ok))
      .catch(() => false)
      .finally(() => {
        availabilityProbePromise = null;
      });
    return availabilityProbePromise;
  }

  window.CompanionEngine = {
    catalog: CATALOG,
    getCharacters,
    getCharacter,
    getOutfit,
    getSelectedOutfitId,
    setSelectedOutfitId,
    loadEnabled,
    saveEnabled,
    resolveIdleUrl,
    getCachedAvailability,
    probeAvailability,
    createActor(hostEl, options) {
      return new CompanionSpriteActor(hostEl, options);
    },
    getTotalActiveTimers() {
      let total = 0;
      allActors.forEach((a) => {
        total += a.getActiveTimerCount();
      });
      return total;
    },
    resetBaseCache() {
      cachedWorkingBase = null;
      allBasesUnavailable = false;
      availabilityProbePromise = null;
    }
  };
})();
