(() => {
  "use strict";

  const PROGRESS_KEY = "ig_quadrilogy_pilgrimage_progress_v2";
  const SPOILER_KEY = "ig_quadrilogy_cleared_works_v1";
  const PLAN_KEY = "ig_quadrilogy_travel_plan_v1";

  const DEFAULT_REPO_URL = "https://github.com/ligengyukari/Innocent-grey-pilgrimage-maps";
  const DATA = window.PILGRIMAGE_DATA;
  const SITE_CFG = window.SITE_CONFIG || {
    githubRepoUrl: DEFAULT_REPO_URL,
    newSpotTemplate: "new-spot.yml",
    correctionTemplate: "correction.yml"
  };

  if (!DATA || !Array.isArray(DATA.spots)) {
    document.body.innerHTML =
      '<div style="padding:32px;font-family:sans-serif;color:#8e2e3a;">未加载到数据文件（web/data.js）。请先运行 python scripts/validate_and_build.py 生成数据。</div>';
    return;
  }

  const WORK_ORDER = ["cartagra", "kara1", "kara2", "kara3"];
  const REGION_ORDER = ["东京圈", "中部北陆", "西日本", "北海道及其他"];
  const ALL_CONFIDENCES = ["高-多源交叉确认", "中-单源明确考据", "低-出处存疑或推测"];
  const DAY_COLORS = ["#8e2e3a", "#3f5e4b", "#394b63", "#a67c42", "#6e3552", "#3b6670", "#7c5233"];
  const UNASSIGNED_COLOR = "#6b625b";

  const WORKS_META = DATA.works_meta || {
    cartagra: { id: "cartagra", name: "恋狱～月狂病～", short: "恋狱", era: "昭和26年 (1951)", color: "#6E3552" },
    kara1: { id: "kara1", name: "壳之少女", short: "壳之少女", era: "昭和31年 (1956)", color: "#8E2E3A" },
    kara2: { id: "kara2", name: "虚之少女", short: "虚之少女", era: "昭和10年代 / 昭和32–33年", color: "#394B63" },
    kara3: { id: "kara3", name: "天之少女", short: "天之少女", era: "昭和33年 / 昭和39年", color: "#5B6E4A" }
  };

  const VALID_SPOT_IDS = new Set(DATA.spots.map((s) => s.id));
  const SPOTS_BY_ID = new Map(DATA.spots.map((s) => [s.id, s]));

  const initialProgress = loadProgress();
  const initialPlan = loadTravelPlan(initialProgress);

  const state = {
    view: "map", // "map" | "chapters" | "plan"
    mobileTab: "map", // "map" | "list" | "chapters" | "plan"
    category: "", // "" | "cg_pilgrimage" | "historical_prototype"
    confidences: new Set(ALL_CONFIDENCES),
    work: "",
    area: "",
    status: "",
    search: "",
    coreOnly: false,
    showRoutes: true,
    basemap: "pale", // "pale" | "std"
    selectedSpotId: null,
    clearedWorks: loadClearedWorks(),
    tempUnlockedKeys: new Set(),
    progress: initialProgress,
    plan: initialPlan
  };

  const els = {
    appTitle: document.getElementById("appTitle"),
    appSubtitle: document.getElementById("appSubtitle"),
    verifiedBadge: document.getElementById("verifiedBadge"),
    btnContributeToggle: document.getElementById("btnContributeToggle"),
    contributeDropdown: document.getElementById("contributeDropdown"),
    linkNewSpotIssue: document.getElementById("linkNewSpotIssue"),
    linkCorrectionIssue: document.getElementById("linkCorrectionIssue"),
    linkIssueChoose: document.getElementById("linkIssueChoose"),
    btnExportProgress: document.getElementById("btnExportProgress"),
    btnImportProgress: document.getElementById("btnImportProgress"),
    importFileInput: document.getElementById("importFileInput"),
    btnMobileFilterToggle: document.getElementById("btnMobileFilterToggle"),
    controlBar: document.getElementById("controlBar"),
    catalogFiltersRow: document.getElementById("catalogFiltersRow"),
    statVisibleSpots: document.getElementById("statVisibleSpots"),
    statSpotsSub: document.getElementById("statSpotsSub"),
    statWorksLine: document.getElementById("statWorksLine"),
    statRefsCount: document.getElementById("statRefsCount"),
    statWikiSub: document.getElementById("statWikiSub"),
    statProgressText: document.getElementById("statProgressText"),
    statProgressFill: document.getElementById("statProgressFill"),
    statPlanText: document.getElementById("statPlanText"),
    tabMapView: document.getElementById("tabMapView"),
    tabChaptersView: document.getElementById("tabChaptersView"),
    tabPlanView: document.getElementById("tabPlanView"),
    tabPlanCount: document.getElementById("tabPlanCount"),
    mobPlanCount: document.getElementById("mobPlanCount"),
    viewMap: document.getElementById("viewMap"),
    viewChapters: document.getElementById("viewChapters"),
    spotListPane: document.getElementById("spotListPane"),
    planPane: document.getElementById("planPane"),
    planSummarySub: document.getElementById("planSummarySub"),
    planDaysContainer: document.getElementById("planDaysContainer"),
    btnPlanAddDay: document.getElementById("btnPlanAddDay"),
    btnPlanAutoSort: document.getElementById("btnPlanAutoSort"),
    btnPlanExportMd: document.getElementById("btnPlanExportMd"),
    btnPlanExportCsv: document.getElementById("btnPlanExportCsv"),
    btnPlanClear: document.getElementById("btnPlanClear"),
    spoilerToggles: document.getElementById("spoilerToggles"),
    btnSpoilerClearAll: document.getElementById("btnSpoilerClearAll"),
    btnSpoilerProtectAll: document.getElementById("btnSpoilerProtectAll"),
    categorySegment: document.getElementById("categorySegment"),
    confidencePills: document.getElementById("confidencePills"),
    filterWork: document.getElementById("filterWork"),
    filterArea: document.getElementById("filterArea"),
    filterStatus: document.getElementById("filterStatus"),
    filterSearch: document.getElementById("filterSearch"),
    toggleCoreOnly: document.getElementById("toggleCoreOnly"),
    btnResetFilters: document.getElementById("btnResetFilters"),
    listResultCount: document.getElementById("listResultCount"),
    spotList: document.getElementById("spotList"),
    toggleRoutes: document.getElementById("toggleRoutes"),
    routeToggleLabel: document.getElementById("routeToggleLabel"),
    btnBasePale: document.getElementById("btnBasePale"),
    btnBaseStd: document.getElementById("btnBaseStd"),
    mapLegend: document.getElementById("mapLegend"),
    chaptersJumpPills: document.getElementById("chaptersJumpPills"),
    chaptersContainer: document.getElementById("chaptersContainer"),
    mobileBottomNav: document.getElementById("mobileBottomNav"),
    drawerBackdrop: document.getElementById("drawerBackdrop"),
    detailDrawer: document.getElementById("detailDrawer"),
    drawerBadges: document.getElementById("drawerBadges"),
    drawerTitleCn: document.getElementById("drawerTitleCn"),
    drawerTitleJp: document.getElementById("drawerTitleJp"),
    drawerBody: document.getElementById("drawerBody"),
    btnDrawerPlan: document.getElementById("btnDrawerPlan"),
    btnDrawerLocate: document.getElementById("btnDrawerLocate"),
    btnCloseDrawer: document.getElementById("btnCloseDrawer"),
    toast: document.getElementById("toast")
  };

  let map = null;
  let tileLayers = {};
  let clusterGroup = null;
  let routeLayerGroup = null;
  let planLayerGroup = null;
  const markersById = new Map();
  let toastTimer = null;

  /* ==================== 本地持久化 ==================== */

  function loadProgress() {
    try {
      const raw = localStorage.getItem(PROGRESS_KEY) || localStorage.getItem("ig_trilogy_pilgrimage_progress_v1");
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify(state.progress));
    } catch (_) {
      showToast("本地存储不可用，请使用导出功能备份进度");
    }
  }

  function sanitizePlan(rawPlan) {
    const plan = {
      dayCount: 1,
      days: {
        unassigned: [],
        day_1: []
      }
    };
    if (!rawPlan || typeof rawPlan !== "object") return plan;

    const rawDays = rawPlan.days && typeof rawPlan.days === "object" ? rawPlan.days : {};
    let maxDay = Math.max(1, Number(rawPlan.dayCount) || 1);
    Object.keys(rawDays).forEach((k) => {
      const m = /^day_(\d+)$/.exec(k);
      if (m) maxDay = Math.max(maxDay, Number(m[1]));
    });
    plan.dayCount = maxDay;

    const seen = new Set();
    const cleanList = (arr) => {
      if (!Array.isArray(arr)) return [];
      const out = [];
      arr.forEach((id) => {
        if (typeof id === "string" && VALID_SPOT_IDS.has(id) && !seen.has(id)) {
          seen.add(id);
          out.push(id);
        }
      });
      return out;
    };

    plan.days.unassigned = cleanList(rawDays.unassigned);
    for (let i = 1; i <= plan.dayCount; i++) {
      const key = `day_${i}`;
      plan.days[key] = cleanList(rawDays[key]);
    }
    return plan;
  }

  function loadTravelPlan(progressObj) {
    try {
      const raw = localStorage.getItem(PLAN_KEY);
      if (raw) {
        return sanitizePlan(JSON.parse(raw));
      }
    } catch (_) {
      // fallback below
    }
    // 兼容迁移：若旧版有 mark === "want" 的点位，自动迁入「待安排」
    const migrated = sanitizePlan(null);
    Object.entries(progressObj || {}).forEach(([id, rec]) => {
      if (rec && rec.mark === "want" && VALID_SPOT_IDS.has(id)) {
        migrated.days.unassigned.push(id);
      }
    });
    return migrated;
  }

  function saveTravelPlan() {
    try {
      localStorage.setItem(PLAN_KEY, JSON.stringify(state.plan));
    } catch (_) {
      showToast("本地存储不可用，请使用导出功能备份行程");
    }
  }

  function loadClearedWorks() {
    const defaults = { cartagra: false, kara1: false, kara2: false, kara3: false };
    try {
      const raw = localStorage.getItem(SPOILER_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return { ...defaults, ...(parsed && typeof parsed === "object" ? parsed : {}) };
    } catch (_) {
      return defaults;
    }
  }

  function saveClearedWorks() {
    try {
      localStorage.setItem(SPOILER_KEY, JSON.stringify(state.clearedWorks));
    } catch (_) {
      // ignore
    }
  }

  /* ==================== 打卡 & 旅行计划操作 ==================== */

  function getSpotProgress(id) {
    return state.progress[id] || { mark: "none", note: "" };
  }

  function isSpotChecked(id) {
    return getSpotProgress(id).mark === "done";
  }

  function setSpotProgress(id, patch) {
    const prev = getSpotProgress(id);
    const next = { ...prev, ...patch, updatedAt: new Date().toISOString() };
    if (next.mark === "none" && !next.note.trim()) {
      delete state.progress[id];
    } else {
      state.progress[id] = next;
    }
    saveProgress();
    updateProgressStats();
  }

  function getPlanDayKeys() {
    const keys = ["unassigned"];
    for (let i = 1; i <= state.plan.dayCount; i++) {
      keys.push(`day_${i}`);
    }
    return keys;
  }

  function getDayLabel(dayKey) {
    if (dayKey === "unassigned") return "待安排";
    const m = /^day_(\d+)$/.exec(dayKey);
    return m ? `Day ${m[1]}` : dayKey;
  }

  function getDayColor(dayKey) {
    if (dayKey === "unassigned") return UNASSIGNED_COLOR;
    const m = /^day_(\d+)$/.exec(dayKey);
    const idx = m ? (Number(m[1]) - 1) % DAY_COLORS.length : 0;
    return DAY_COLORS[idx];
  }

  function getAllPlannedSpotIds() {
    const out = [];
    getPlanDayKeys().forEach((k) => {
      (state.plan.days[k] || []).forEach((id) => out.push(id));
    });
    return out;
  }

  function findSpotPlanDay(spotId) {
    for (const key of getPlanDayKeys()) {
      if ((state.plan.days[key] || []).includes(spotId)) return key;
    }
    return null;
  }

  function isInPlan(spotId) {
    return findSpotPlanDay(spotId) !== null;
  }

  function addSpotToPlan(spotId, targetDay = "unassigned") {
    if (!VALID_SPOT_IDS.has(spotId) || isInPlan(spotId)) return;
    if (!state.plan.days[targetDay]) state.plan.days[targetDay] = [];
    state.plan.days[targetDay].push(spotId);
    saveTravelPlan();
    updateProgressStats();
  }

  function removeSpotFromPlan(spotId) {
    getPlanDayKeys().forEach((k) => {
      state.plan.days[k] = (state.plan.days[k] || []).filter((id) => id !== spotId);
    });
    saveTravelPlan();
    updateProgressStats();
  }

  function toggleSpotInPlan(spotId) {
    if (isInPlan(spotId)) {
      removeSpotFromPlan(spotId);
      showToast("已从旅行计划移除");
    } else {
      addSpotToPlan(spotId, "unassigned");
      showToast("已加入旅行计划（待安排）");
    }
    renderAll({ refitMap: false });
    if (state.selectedSpotId === spotId && els.detailDrawer.classList.contains("open")) {
      renderDrawer(spotId);
    }
  }

  function moveSpotToDay(spotId, targetDay) {
    const currentDay = findSpotPlanDay(spotId);
    if (!currentDay || currentDay === targetDay) return;
    state.plan.days[currentDay] = state.plan.days[currentDay].filter((id) => id !== spotId);
    if (!state.plan.days[targetDay]) state.plan.days[targetDay] = [];
    state.plan.days[targetDay].push(spotId);
    saveTravelPlan();
    renderPlanPane();
    if (state.view === "plan") renderPlanMap({ refit: true });
    showToast(`已分配至「${getDayLabel(targetDay)}」`);
  }

  function reorderSpotInDay(dayKey, index, delta) {
    const arr = state.plan.days[dayKey] || [];
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= arr.length) return;
    const tmp = arr[index];
    arr[index] = arr[nextIdx];
    arr[nextIdx] = tmp;
    saveTravelPlan();
    renderPlanPane();
    if (state.view === "plan") renderPlanMap({ refit: false });
  }

  function addPlanDay() {
    state.plan.dayCount += 1;
    const newKey = `day_${state.plan.dayCount}`;
    state.plan.days[newKey] = [];
    saveTravelPlan();
    renderPlanPane();
    showToast(`已新增「Day ${state.plan.dayCount}」`);
  }

  function deleteEmptyDay(dayKey) {
    const m = /^day_(\d+)$/.exec(dayKey);
    if (!m) return;
    const dayNum = Number(m[1]);
    if (dayNum <= 1) return;
    if ((state.plan.days[dayKey] || []).length > 0) {
      showToast("仅支持删除空天数，请先移出该日点位");
      return;
    }
    // 顺移后续天数编号，保持 Day 1..N 连续
    for (let i = dayNum; i < state.plan.dayCount; i++) {
      state.plan.days[`day_${i}`] = state.plan.days[`day_${i + 1}`] || [];
    }
    delete state.plan.days[`day_${state.plan.dayCount}`];
    state.plan.dayCount -= 1;
    saveTravelPlan();
    renderPlanPane();
    if (state.view === "plan") renderPlanMap({ refit: false });
    showToast("已删除空天数");
  }

  function autoSortPlanByArea() {
    const total = getAllPlannedSpotIds().length;
    if (!total) {
      showToast("旅行计划为空，请先加入点位");
      return;
    }
    const compareSpots = (idA, idB) => {
      const a = SPOTS_BY_ID.get(idA);
      const b = SPOTS_BY_ID.get(idB);
      if (!a || !b) return 0;
      const rDiff = REGION_ORDER.indexOf(a.region_group) - REGION_ORDER.indexOf(b.region_group);
      if (rDiff !== 0) return rDiff;
      const areaDiff = a.area.localeCompare(b.area, "zh-CN");
      if (areaDiff !== 0) return areaDiff;
      return (a.route_order ?? 999) - (b.route_order ?? 999);
    };
    getPlanDayKeys().forEach((k) => {
      if (Array.isArray(state.plan.days[k])) {
        state.plan.days[k].sort(compareSpots);
      }
    });
    saveTravelPlan();
    renderPlanPane();
    if (state.view === "plan") renderPlanMap({ refit: true });
    showToast("已按大区、地理片区与推荐序号完成顺路排序");
  }

  function exportPlanMarkdown() {
    const allIds = getAllPlannedSpotIds();
    if (!allIds.length) {
      showToast("旅行计划为空，无法导出");
      return;
    }
    const lines = [
      "# Innocent Grey 昭和四部曲 · 个人圣地巡礼行程单",
      "",
      `> 导出日期：${new Date().toISOString().slice(0, 10)} ｜ 计划总点数：${allIds.length} 处`,
      ""
    ];
    getPlanDayKeys().forEach((dayKey) => {
      const ids = state.plan.days[dayKey] || [];
      if (!ids.length) return;
      lines.push(`## ${getDayLabel(dayKey)}（${ids.length} 处）`, "");
      ids.forEach((id, idx) => {
        const s = SPOTS_BY_ID.get(id);
        if (!s) return;
        const gmaps = `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`;
        const note = getSpotProgress(id).note.trim();
        const catLabel = s.category === "cg_pilgrimage" ? "原CG取景巡礼" : "历史原型参考";
        lines.push(`### ${idx + 1}. ${s.name_cn}（${s.name_jp}）`);
        lines.push(`- **片区与主线**：${s.region_group} · ${s.area} ｜ ${catLabel} ｜ ${s.confidence}`);
        lines.push(`- **开放状态与时间**：${s.status} ｜ ${s.opening_hours}`);
        lines.push(`- **最近车站与步行**：${s.nearest_station}（${s.walk_minutes}）`);
        lines.push(`- **Google Maps 导航**：[点击打开精准坐标](${gmaps})（\`${s.lat}, ${s.lng}\`）`);
        if (s.review_note) lines.push(`- **排雷/复核提醒**：${s.review_note}`);
        lines.push(`- **实用贴士**：${s.tips}`);
        if (note) lines.push(`- **我的备注**：${note}`);
        lines.push("");
      });
    });
    downloadFile(
      lines.join("\n"),
      `ig_travel_plan_${new Date().toISOString().slice(0, 10)}.md`,
      "text/markdown;charset=utf-8"
    );
    showToast("Markdown 行程单已导出");
  }

  function csvCell(val) {
    const str = String(val ?? "");
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  function exportPlanCsv() {
    const allIds = getAllPlannedSpotIds();
    if (!allIds.length) {
      showToast("旅行计划为空，无法导出");
      return;
    }
    const header = [
      "行程分组",
      "当日顺序",
      "点位名称",
      "日文原名",
      "所属区域",
      "纬度",
      "经度",
      "开放与现状",
      "交通与实用提示",
      "Google Maps 导航"
    ];
    const rows = [header.map(csvCell).join(",")];
    getPlanDayKeys().forEach((dayKey) => {
      const ids = state.plan.days[dayKey] || [];
      ids.forEach((id, idx) => {
        const s = SPOTS_BY_ID.get(id);
        if (!s) return;
        const gmaps = `https://www.google.com/maps/search/?api=1&query=${s.lat},${s.lng}`;
        const row = [
          getDayLabel(dayKey),
          dayKey === "unassigned" ? "-" : String(idx + 1),
          s.name_cn,
          s.name_jp,
          `${s.region_group} / ${s.area}`,
          s.lat,
          s.lng,
          `${s.status}｜${s.confidence}｜${s.opening_hours}`,
          `${s.nearest_station}（${s.walk_minutes}）｜${s.tips}`,
          gmaps
        ];
        rows.push(row.map(csvCell).join(","));
      });
    });
    downloadFile(
      rows.join("\r\n"),
      `ig_travel_plan_${new Date().toISOString().slice(0, 10)}.csv`,
      "text/csv;charset=utf-8"
    );
    showToast("旅行计划 CSV 已导出（可直接导入 Google My Maps）");
  }

  function clearPlan() {
    if (!getAllPlannedSpotIds().length) {
      showToast("旅行计划已是空的");
      return;
    }
    if (!window.confirm("确定要清空当前全部旅行计划与天数安排吗？")) return;
    state.plan = sanitizePlan(null);
    saveTravelPlan();
    renderAll({ refitMap: false });
    if (state.selectedSpotId && els.detailDrawer.classList.contains("open")) {
      renderDrawer(state.selectedSpotId);
    }
    showToast("已清空旅行计划");
  }

  function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /* ==================== 辅助函数 ==================== */

  function isRefBlurred(spotId, ref, refIndex) {
    if (!ref || !ref.is_spoiler) return false;
    if (state.clearedWorks[ref.work_id]) return false;
    return !state.tempUnlockedKeys.has(`${spotId}::ref::${refIndex}`);
  }

  function isLocalCgBlurred(spot) {
    const hasProtectedSpoiler = (spot.game_refs || []).some(
      (ref) => ref.is_spoiler && !state.clearedWorks[ref.work_id]
    );
    if (!hasProtectedSpoiler) return false;
    return !state.tempUnlockedKeys.has(`${spot.id}::cg`);
  }

  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 2600);
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function getRepoBaseUrl() {
    const raw = String((SITE_CFG && SITE_CFG.githubRepoUrl) || "").trim().replace(/\/+$/, "");
    if (!raw || !/^https?:\/\//i.test(raw) || raw.includes("YOUR_USERNAME")) {
      return DEFAULT_REPO_URL;
    }
    return raw;
  }

  function buildIssueChooseUrl() {
    return `${getRepoBaseUrl()}/issues/new/choose`;
  }

  function buildIssueUrl(template, extraParams = {}) {
    const base = getRepoBaseUrl();
    const tpl = String(template || "").trim();
    if (!tpl) {
      return `${base}/issues/new/choose`;
    }
    const params = new URLSearchParams({ template: tpl, ...extraParams });
    return `${base}/issues/new?${params.toString()}`;
  }

  function getAreaColor(area) {
    return (DATA.area_styles && DATA.area_styles[area] && DATA.area_styles[area].color) || "#8e2e3a";
  }

  function getWorkColor(workId) {
    return (WORKS_META[workId] && WORKS_META[workId].color) || "#8e2e3a";
  }

  function getWorkName(workId, short = false) {
    const m = WORKS_META[workId];
    if (!m) return workId;
    return short ? m.short : m.name;
  }

  function getCategoryLabel(cat) {
    return cat === "historical_prototype" ? "历史原型参考" : "原CG取景巡礼";
  }

  function getStatusClass(status) {
    switch (status) {
      case "正常开放":
        return "pill-status-open";
      case "限时或需预约":
        return "pill-status-limited";
      case "仅限外观远观":
        return "pill-status-exterior";
      case "已闭店或拆迁":
        return "pill-status-demolished";
      default:
        return "pill-status-avoid";
    }
  }

  function getConfidenceClass(conf) {
    if (conf === "高-多源交叉确认") return "pill-conf-high";
    if (conf === "中-单源明确考据") return "pill-conf-mid";
    return "pill-conf-low";
  }

  function getSourceTypeClass(type) {
    switch (type) {
      case "日文考据博客":
        return "stype-jp";
      case "中文游记":
        return "stype-cn";
      case "Anitabi":
        return "stype-anitabi";
      case "Google Maps":
        return "stype-gmaps";
      default:
        return "stype-official";
    }
  }

  function isVisitableCore(spot) {
    return spot.status !== "已闭店或拆迁" && spot.status !== "私有禁入或避雷";
  }

  function getStatusAlertHtml(spot, compact = false) {
    if (spot.status === "私有禁入或避雷") {
      const txt = spot.review_note || "私有设施/敏感场所，严禁未经许可擅入。";
      return compact
        ? `<div class="card-alert-banner card-alert-red"><strong>禁入提醒：</strong>${escapeHtml(txt)}</div>`
        : `<div class="callout-box callout-warning"><strong>私有禁入 / 合规警示：</strong>${escapeHtml(txt)}</div>`;
    }
    if (spot.status === "已闭店或拆迁") {
      const txt = spot.review_note || "原昭和历史建筑已拆除或彻底改建，仅具地理打卡或历史追忆意义。";
      return compact
        ? `<div class="card-alert-banner card-alert-amber"><strong>已拆迁/改建：</strong>${escapeHtml(txt)}</div>`
        : `<div class="callout-box callout-amber"><strong>已闭店或拆迁提醒：</strong>${escapeHtml(txt)}</div>`;
    }
    if (spot.status === "仅限外观远观") {
      const txt = spot.review_note || "现役设施或大范围设定地，请严守礼仪仅于公道远观，勿入非公开区域。";
      return compact
        ? `<div class="card-alert-banner card-alert-amber"><strong>仅限远观：</strong>${escapeHtml(txt)}</div>`
        : `<div class="callout-box callout-amber"><strong>仅限外观远观提醒：</strong>${escapeHtml(txt)}</div>`;
    }
    return "";
  }

  /* ==================== 筛选 ==================== */

  function getFilteredSpots() {
    const q = state.search.trim().toLowerCase();
    return DATA.spots
      .filter((spot) => {
        if (state.category && spot.category !== state.category) return false;
        if (!state.confidences.has(spot.confidence)) return false;
        if (state.coreOnly && !isVisitableCore(spot)) return false;
        if (state.work && !(spot.works || []).includes(state.work)) return false;
        if (state.area && spot.area !== state.area) return false;
        if (state.status && spot.status !== state.status) return false;
        if (q) {
          const haystack = [
            spot.name_cn,
            spot.name_jp,
            spot.area,
            spot.region_group,
            spot.address,
            spot.nearest_station,
            spot.tips,
            spot.review_note,
            getCategoryLabel(spot.category),
            ...(spot.works || []).map((w) => getWorkName(w)),
            ...(spot.game_refs || []).flatMap((r) => [
              r.chapter,
              r.scene_title,
              r.camera_angle,
              ...(r.characters || []),
              !r.is_spoiler || state.clearedWorks[r.work_id] ? r.scene_summary : ""
            ])
          ]
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (a.route_order ?? 999) - (b.route_order ?? 999));
  }

  /* ==================== 初始化与地图 ==================== */

  function initHeaderAndFilters() {
    if (DATA.meta) {
      els.appTitle.textContent = DATA.meta.title || "Innocent Grey 昭和四部曲圣地巡礼档案";
      els.appSubtitle.textContent = DATA.meta.subtitle || "";
      els.verifiedBadge.textContent = `核验基准：${DATA.meta.verified_date || "2026-12-08"}`;
    }

    if (els.linkNewSpotIssue) {
      els.linkNewSpotIssue.href = buildIssueUrl(SITE_CFG.newSpotTemplate || "new-spot.yml");
    }
    if (els.linkCorrectionIssue) {
      els.linkCorrectionIssue.href = buildIssueUrl(SITE_CFG.correctionTemplate || "correction.yml");
    }
    if (els.linkIssueChoose) {
      els.linkIssueChoose.href = buildIssueChooseUrl();
    }

    const regions = DATA.region_groups || REGION_ORDER;
    const areasByRegion = new Map();
    regions.forEach((rg) => areasByRegion.set(rg, new Set()));
    DATA.spots.forEach((s) => {
      if (!areasByRegion.has(s.region_group)) areasByRegion.set(s.region_group, new Set());
      areasByRegion.get(s.region_group).add(s.area);
    });
    areasByRegion.forEach((areaSet, rg) => {
      if (!areaSet.size) return;
      const groupEl = document.createElement("optgroup");
      groupEl.label = rg;
      Array.from(areaSet).forEach((area) => {
        const opt = document.createElement("option");
        opt.value = area;
        opt.textContent = area;
        groupEl.appendChild(opt);
      });
      els.filterArea.appendChild(groupEl);
    });

    syncSpoilerTogglesUI();
    syncConfidencePillsUI();
  }

  function syncSpoilerTogglesUI() {
    els.spoilerToggles.querySelectorAll("[data-cleared-work]").forEach((cb) => {
      const wid = cb.dataset.clearedWork;
      const checked = Boolean(state.clearedWorks[wid]);
      cb.checked = checked;
      const pill = cb.closest(".spoiler-pill");
      if (pill) pill.classList.toggle("cleared", checked);
    });
  }

  function syncConfidencePillsUI() {
    els.confidencePills.querySelectorAll("[data-conf]").forEach((btn) => {
      const active = state.confidences.has(btn.dataset.conf);
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  function syncCategorySegmentUI() {
    els.categorySegment.querySelectorAll("[data-category]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.category === state.category);
    });
  }

  function initMap() {
    const gsiAttribution =
      '地图底图：<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener noreferrer">地理院タイル（国土地理院）</a>';

    map = L.map("map", {
      center: [35.71, 139.68],
      zoom: 11,
      maxZoom: 18,
      zoomControl: true
    });

    tileLayers.pale = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/pale/{z}/{x}/{y}.png", {
      attribution: gsiAttribution,
      maxZoom: 18
    });

    tileLayers.std = L.tileLayer("https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", {
      attribution: gsiAttribution,
      maxZoom: 18
    });

    tileLayers.pale.addTo(map);
    routeLayerGroup = L.layerGroup().addTo(map);
    planLayerGroup = L.layerGroup().addTo(map);

    if (typeof L.markerClusterGroup === "function") {
      clusterGroup = L.markerClusterGroup({
        maxClusterRadius: 42,
        spiderfyOnMaxZoom: true,
        showCoverageOnHover: false,
        zoomToBoundsOnClick: true,
        iconCreateFunction: (cluster) => {
          const count = cluster.getChildCount();
          const cls = count >= 10 ? "ig-cluster-bubble cluster-lg" : "ig-cluster-bubble";
          const size = count >= 10 ? 44 : 38;
          return L.divIcon({
            html: `<div class="${cls}">${count}</div>`,
            className: "ig-cluster-icon",
            iconSize: L.point(size, size)
          });
        }
      });
      clusterGroup.addTo(map);
    } else {
      clusterGroup = L.layerGroup().addTo(map);
    }
  }

  function switchBasemap(key) {
    if (!map || state.basemap === key || !tileLayers[key]) return;
    Object.values(tileLayers).forEach((layer) => {
      if (map.hasLayer(layer)) map.removeLayer(layer);
    });
    tileLayers[key].addTo(map);
    state.basemap = key;
    els.btnBasePale.classList.toggle("active", key === "pale");
    els.btnBaseStd.classList.toggle("active", key === "std");
  }

  function createCatalogPinIcon(spot, isSelected) {
    const isHist = spot.category === "historical_prototype";
    const isLow = spot.confidence === "低-出处存疑或推测";
    const bg = getAreaColor(spot.area);
    const label = String(spot.route_order);
    const checkDot = isSpotChecked(spot.id) ? '<i class="pin-check-dot" title="已打卡"></i>' : "";
    const qBadge = isLow ? '<i class="pin-question-badge" title="低置信度/存疑">?</i>' : "";

    const shapeClass = isHist ? "pin-hist" : "pin-cg";
    const lowClass = isLow ? "pin-low-conf" : "";
    const selClass = isSelected ? "pin-selected" : "";

    return L.divIcon({
      className: "custom-pin-wrapper",
      html: `<div class="custom-pin ${shapeClass} ${lowClass} ${selClass}" style="background:${bg};"><span>${label}</span>${qBadge}${checkDot}</div>`,
      iconSize: [28, 28],
      iconAnchor: [14, 14],
      popupAnchor: [0, -16]
    });
  }

  function createPlanPinIcon(spot, dayKey, seqLabel) {
    const color = getDayColor(dayKey);
    const isHist = spot.category === "historical_prototype";
    return L.divIcon({
      className: "custom-pin-wrapper",
      html: `<div class="plan-map-pin ${isHist ? "plan-pin-hist" : ""}" style="background:${color};">${escapeHtml(
        seqLabel
      )}</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -17]
    });
  }

  function buildSpotPopupHtml(spot, extraSubtitle = "") {
    const worksText = (spot.works || []).map((w) => getWorkName(w, true)).join(" / ");
    const planned = isInPlan(spot.id);
    return `
      <div class="popup-box">
        <div class="popup-title">${escapeHtml(spot.name_cn)}</div>
        <div class="popup-sub">${extraSubtitle ? `${escapeHtml(extraSubtitle)} · ` : ""}${escapeHtml(
      worksText
    )} · ${escapeHtml(spot.status)}</div>
        <div style="font-size:11.5px;color:#5c534c;">${escapeHtml(spot.nearest_station)}（${escapeHtml(
      spot.walk_minutes
    )}）</div>
        <div class="popup-actions">
          <button type="button" class="btn btn-primary btn-sm" data-popup-detail="${spot.id}">详情考据</button>
          <button type="button" class="btn ${planned ? "btn-plan-added" : "btn-outline"} btn-sm" data-popup-plan="${
      spot.id
    }">${planned ? "✓ 已在计划" : "+ 加入计划"}</button>
        </div>
      </div>
    `;
  }

  function bindPopupButtons(spotId) {
    const btnDetail = document.querySelector(`[data-popup-detail="${spotId}"]`);
    if (btnDetail) btnDetail.addEventListener("click", () => openDrawer(spotId));
    const btnPlan = document.querySelector(`[data-popup-plan="${spotId}"]`);
    if (btnPlan) btnPlan.addEventListener("click", () => toggleSpotInPlan(spotId));
  }

  function renderCatalogMap(spots) {
    if (!map) return;
    planLayerGroup.clearLayers();
    clusterGroup.clearLayers();
    routeLayerGroup.clearLayers();
    markersById.clear();

    const visibleIds = new Set(spots.map((s) => s.id));
    const spotsById = new Map(spots.map((s) => [s.id, s]));

    if (state.showRoutes && Array.isArray(DATA.routes)) {
      DATA.routes.forEach((route) => {
        const latlngs = (route.spot_ids || [])
          .filter((id) => visibleIds.has(id))
          .map((id) => {
            const s = spotsById.get(id);
            return [s.lat, s.lng];
          });
        if (latlngs.length >= 2) {
          const line = L.polyline(latlngs, {
            color: route.color || "#8e2e3a",
            weight: 3,
            opacity: 0.72,
            dashArray: "7 6"
          });
          line.bindTooltip(route.name, { sticky: true });
          line.addTo(routeLayerGroup);
        }
      });
    }

    spots.forEach((spot) => {
      const marker = L.marker([spot.lat, spot.lng], {
        icon: createCatalogPinIcon(spot, spot.id === state.selectedSpotId),
        zIndexOffset: spot.id === state.selectedSpotId ? 700 : 200
      });

      marker.bindPopup(buildSpotPopupHtml(spot));
      marker.on("click", () => {
        selectSpot(spot.id, { openDrawer: true, scrollCard: true, panMap: false });
      });
      marker.on("popupopen", () => bindPopupButtons(spot.id));

      clusterGroup.addLayer(marker);
      markersById.set(spot.id, marker);
    });

    // 底部图例：主线形状 + 低置信度标识 + 活跃片区色标
    const activeAreas = Array.from(new Set(spots.map((s) => s.area))).slice(0, 12);
    const areasHtml = activeAreas
      .map((area) => {
        const shortName = (DATA.area_styles && DATA.area_styles[area] && DATA.area_styles[area].short) || area;
        return `<span class="legend-item"><i class="legend-dot" style="background:${getAreaColor(
          area
        )};"></i>${escapeHtml(shortName)}</span>`;
      })
      .join("");

    els.mapLegend.innerHTML = `
      <div class="legend-row legend-shapes-row">
        <span class="legend-item"><i class="legend-shape-cg"></i>圆形：原CG取景巡礼</span>
        <span class="legend-item"><i class="legend-shape-hist"></i>方徽：历史原型参考</span>
        <span class="legend-item"><i class="legend-shape-low">?</i>琥珀框：低置信度</span>
      </div>
      <div class="legend-row">${areasHtml}</div>
    `;
  }

  function renderPlanMap({ refit = true } = {}) {
    if (!map) return;
    clusterGroup.clearLayers();
    routeLayerGroup.clearLayers();
    planLayerGroup.clearLayers();
    markersById.clear();

    const plannedSpots = [];
    const legendItems = [];

    getPlanDayKeys().forEach((dayKey) => {
      const ids = state.plan.days[dayKey] || [];
      if (!ids.length) return;
      const color = getDayColor(dayKey);
      const dayLabel = getDayLabel(dayKey);
      legendItems.push(
        `<span class="legend-item"><i class="legend-dot" style="background:${color};"></i>${escapeHtml(
          dayLabel
        )}（${ids.length}）</span>`
      );

      const latlngs = [];
      ids.forEach((id, idx) => {
        const spot = SPOTS_BY_ID.get(id);
        if (!spot) return;
        plannedSpots.push(spot);
        latlngs.push([spot.lat, spot.lng]);

        const seqLabel = dayKey === "unassigned" ? "待" : String(idx + 1);
        const marker = L.marker([spot.lat, spot.lng], {
          icon: createPlanPinIcon(spot, dayKey, seqLabel),
          zIndexOffset: dayKey === "unassigned" ? 200 : 400 + idx
        });
        marker.bindPopup(buildSpotPopupHtml(spot, `${dayLabel}${dayKey === "unassigned" ? "" : ` · 第 ${idx + 1} 站`}`));
        marker.on("click", () => openDrawer(spot.id));
        marker.on("popupopen", () => bindPopupButtons(spot.id));
        marker.addTo(planLayerGroup);
        markersById.set(spot.id, marker);
      });

      if (latlngs.length >= 2 && dayKey !== "unassigned") {
        const line = L.polyline(latlngs, {
          color,
          weight: 4,
          opacity: 0.85
        });
        line.bindTooltip(`${dayLabel} 行程路线（${ids.length} 站）`, { sticky: true });
        line.addTo(planLayerGroup);
      }
    });

    els.mapLegend.innerHTML = legendItems.length
      ? `<div class="legend-row legend-shapes-row"><span>旅行计划路线图例（编号为当日顺序）</span></div><div class="legend-row">${legendItems.join(
          ""
        )}</div>`
      : `<div class="legend-row">旅行计划暂无点位，可在「地理路线视图」或「作品篇章视图」中点击「+ 加入计划」。</div>`;

    if (refit && plannedSpots.length) {
      fitMapToSpots(plannedSpots, 13);
    }
  }

  function fitMapToSpots(spots, maxZoom = 13) {
    if (!map || !spots.length) return;
    if (spots.length === 1) {
      map.setView([spots[0].lat, spots[0].lng], Math.min(maxZoom, 15));
      return;
    }
    const bounds = L.latLngBounds(spots.map((s) => [s.lat, s.lng]));
    map.fitBounds(bounds, { padding: [46, 46], maxZoom });
  }

  function jumpToRegion(regionKey) {
    document.querySelectorAll("[data-region-jump]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.regionJump === regionKey);
    });
    const sourceSpots =
      state.view === "plan"
        ? getAllPlannedSpotIds().map((id) => SPOTS_BY_ID.get(id)).filter(Boolean)
        : getFilteredSpots();
    const target =
      regionKey === "all" ? sourceSpots : sourceSpots.filter((s) => s.region_group === regionKey);
    if (!target.length) {
      showToast(`当前视图下「${regionKey}」暂无点位`);
      return;
    }
    fitMapToSpots(target, regionKey === "all" ? 6 : regionKey === "东京圈" ? 12 : 11);
  }

  /* ==================== 列表、旅行计划面板与篇章视图渲染 ==================== */

  function renderSpotList(spots) {
    els.listResultCount.textContent = `显示 ${spots.length} 个点位`;
    if (!spots.length) {
      els.spotList.innerHTML =
        '<div class="empty-state">当前筛选条件下暂无匹配点位（请检查置信度胶囊是否至少选中一项，或点击「重置」）。</div>';
      return;
    }

    els.spotList.innerHTML = spots
      .map((spot) => {
        const color = getAreaColor(spot.area);
        const isHist = spot.category === "historical_prototype";
        const isLow = spot.confidence === "低-出处存疑或推测";
        const isSelected = spot.id === state.selectedSpotId;
        const checked = isSpotChecked(spot.id);
        const planned = isInPlan(spot.id);
        const hasProtectedSpoiler = (spot.game_refs || []).some(
          (r) => r.is_spoiler && !state.clearedWorks[r.work_id]
        );

        const worksPills = (spot.works || [])
          .map((w) => `<span class="pill pill-work-${w}">${escapeHtml(getWorkName(w, true))}</span>`)
          .join("");

        const alertHtml = getStatusAlertHtml(spot, true);

        return `
          <article class="spot-card ${isSelected ? "selected" : ""}"
            style="--area-color:${color};"
            data-spot-id="${spot.id}">
            <div class="spot-card-top">
              <div class="spot-order-title">
                <span class="order-badge ${isHist ? "badge-hist" : ""} ${
          isLow ? "badge-low-conf" : ""
        }" title="${escapeHtml(getCategoryLabel(spot.category))}">${isLow ? "?" : spot.route_order}</span>
                <div style="min-width:0;">
                  <div class="spot-name-cn">${escapeHtml(spot.name_cn)}</div>
                  <div class="spot-name-jp">${escapeHtml(spot.name_jp)}</div>
                </div>
              </div>
              <div class="card-quick-actions">
                <button type="button" class="quick-action-btn ${planned ? "state-plan" : ""}" data-quick-plan="${
          spot.id
        }" title="加入或移出旅行计划">${planned ? "✓ 已在计划" : "+ 加入计划"}</button>
                <button type="button" class="quick-action-btn ${checked ? "state-done" : ""}" data-quick-check="${
          spot.id
        }" title="切换已打卡状态">${checked ? "✓ 已打卡" : "+ 打卡"}</button>
              </div>
            </div>
            <div class="spot-meta-badges">
              <span class="pill ${isHist ? "pill-cat-hist" : "pill-cat-cg"}">${escapeHtml(
          getCategoryLabel(spot.category)
        )}</span>
              ${worksPills}
              <span class="pill pill-area">${escapeHtml(spot.area)}</span>
              <span class="pill ${getStatusClass(spot.status)}">${escapeHtml(spot.status)}</span>
              <span class="pill ${getConfidenceClass(spot.confidence)}">${escapeHtml(spot.confidence)}</span>
              ${hasProtectedSpoiler ? '<span class="pill pill-spoiler">含剧透保护</span>' : ""}
              ${spot.needs_manual_review ? '<span class="pill pill-manual">待复核</span>' : ""}
            </div>
            ${alertHtml}
            <div class="spot-card-foot">
              ${escapeHtml(spot.nearest_station)} · ${escapeHtml(spot.walk_minutes)}
            </div>
          </article>
        `;
      })
      .join("");

    els.spotList.querySelectorAll(".spot-card").forEach((card) => {
      card.addEventListener("click", (e) => {
        const planBtn = e.target.closest("[data-quick-plan]");
        if (planBtn) {
          e.stopPropagation();
          toggleSpotInPlan(planBtn.dataset.quickPlan);
          return;
        }
        const checkBtn = e.target.closest("[data-quick-check]");
        if (checkBtn) {
          e.stopPropagation();
          toggleSpotChecked(checkBtn.dataset.quickCheck);
          return;
        }
        const id = card.dataset.spotId;
        selectSpot(id, { openDrawer: true, scrollCard: false, panMap: true });
      });
    });
  }

  function toggleSpotChecked(spotId) {
    const nextMark = isSpotChecked(spotId) ? "none" : "done";
    setSpotProgress(spotId, { mark: nextMark });
    showToast(nextMark === "done" ? "已标记「已打卡」" : "已取消打卡标记");
    renderAll({ refitMap: false });
    if (state.selectedSpotId === spotId && els.detailDrawer.classList.contains("open")) {
      renderDrawer(spotId);
    }
  }

  function renderPlanPane() {
    const allIds = getAllPlannedSpotIds();
    els.planSummarySub.textContent = `共 ${allIds.length} 处计划点位 · ${state.plan.dayCount} 天行程 · 地图已同步当日连线`;

    const dayKeys = getPlanDayKeys();
    const dayOptionsHtml = (currentDay) =>
      dayKeys
        .map(
          (k) =>
            `<option value="${k}" ${k === currentDay ? "selected" : ""}>${escapeHtml(getDayLabel(k))}</option>`
        )
        .join("");

    els.planDaysContainer.innerHTML = dayKeys
      .map((dayKey) => {
        const ids = state.plan.days[dayKey] || [];
        const color = getDayColor(dayKey);
        const dayNumMatch = /^day_(\d+)$/.exec(dayKey);
        const canDeleteDay = dayNumMatch && Number(dayNumMatch[1]) > 1 && ids.length === 0;

        const itemsHtml = ids.length
          ? ids
              .map((id, idx) => {
                const spot = SPOTS_BY_ID.get(id);
                if (!spot) return "";
                const seqLabel = dayKey === "unassigned" ? "待" : String(idx + 1);
                const alertHtml = getStatusAlertHtml(spot, true);
                return `
                  <div class="plan-spot-item" style="--day-color:${color};">
                    <div class="plan-spot-top">
                      <div class="plan-spot-main" data-plan-focus="${spot.id}">
                        <span class="plan-seq-badge">${seqLabel}</span>
                        <div style="min-width:0;">
                          <div class="plan-spot-name">${escapeHtml(spot.name_cn)}</div>
                          <div class="plan-spot-meta">${escapeHtml(spot.area)} · ${escapeHtml(
                  spot.nearest_station
                )}（${escapeHtml(spot.walk_minutes)}）</div>
                        </div>
                      </div>
                      <span class="pill ${getStatusClass(spot.status)}">${escapeHtml(spot.status)}</span>
                    </div>
                    ${alertHtml}
                    <div class="plan-spot-controls">
                      <select class="plan-day-select" data-move-spot="${spot.id}" aria-label="分配至天数">
                        ${dayOptionsHtml(dayKey)}
                      </select>
                      <div class="plan-order-btns">
                        <button type="button" class="plan-mini-btn" data-reorder-day="${dayKey}" data-reorder-idx="${idx}" data-reorder-delta="-1" ${
                  idx === 0 ? "disabled" : ""
                } title="上移">↑</button>
                        <button type="button" class="plan-mini-btn" data-reorder-day="${dayKey}" data-reorder-idx="${idx}" data-reorder-delta="1" ${
                  idx === ids.length - 1 ? "disabled" : ""
                } title="下移">↓</button>
                        <button type="button" class="plan-mini-btn btn-remove" data-remove-plan="${spot.id}" title="移出计划">×</button>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join("")
          : `<div class="plan-day-empty">${
              dayKey === "unassigned"
                ? "暂无待安排点位；在地图/列表/篇章页点击「+ 加入计划」即可添加。"
                : "当日暂无安排，可通过点位下方下拉框分配至此天。"
            }</div>`;

        return `
          <div class="plan-day-card">
            <div class="plan-day-head">
              <div class="plan-day-title-wrap">
                <i class="day-color-dot" style="background:${color};"></i>
                <span class="plan-day-title">${escapeHtml(getDayLabel(dayKey))}</span>
                <span class="plan-day-count">${ids.length} 处</span>
              </div>
              ${
                canDeleteDay
                  ? `<button type="button" class="mini-link-btn" data-delete-day="${dayKey}">删除空天数</button>`
                  : ""
              }
            </div>
            <div class="plan-day-list">${itemsHtml}</div>
          </div>
        `;
      })
      .join("");

    els.planDaysContainer.querySelectorAll("[data-plan-focus]").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.dataset.planFocus;
        const spot = SPOTS_BY_ID.get(id);
        if (spot && map) {
          map.flyTo([spot.lat, spot.lng], Math.max(map.getZoom(), 14), { duration: 0.4 });
          const marker = markersById.get(id);
          if (marker) marker.openPopup();
        }
        openDrawer(id);
      });
    });

    els.planDaysContainer.querySelectorAll("[data-move-spot]").forEach((sel) => {
      sel.addEventListener("change", () => moveSpotToDay(sel.dataset.moveSpot, sel.value));
    });

    els.planDaysContainer.querySelectorAll("[data-reorder-day]").forEach((btn) => {
      btn.addEventListener("click", () => {
        reorderSpotInDay(
          btn.dataset.reorderDay,
          Number(btn.dataset.reorderIdx),
          Number(btn.dataset.reorderDelta)
        );
      });
    });

    els.planDaysContainer.querySelectorAll("[data-remove-plan]").forEach((btn) => {
      btn.addEventListener("click", () => toggleSpotInPlan(btn.dataset.removePlan));
    });

    els.planDaysContainer.querySelectorAll("[data-delete-day]").forEach((btn) => {
      btn.addEventListener("click", () => deleteEmptyDay(btn.dataset.deleteDay));
    });
  }

  function renderChaptersView(spots) {
    const sections = WORK_ORDER.map((workId) => {
      if (state.work && state.work !== workId) return null;
      const items = [];
      spots.forEach((spot) => {
        (spot.game_refs || []).forEach((ref, refIndex) => {
          if (ref.work_id === workId) {
            items.push({ spot, ref, refIndex });
          }
        });
      });
      return { workId, meta: WORKS_META[workId], items };
    }).filter((sec) => sec && sec.items.length > 0);

    els.chaptersJumpPills.innerHTML = sections
      .map(
        (sec) =>
          `<button type="button" class="jump-pill" data-jump-work="work-sec-${sec.workId}">《${escapeHtml(
            sec.meta.name
          )}》（${sec.items.length}）</button>`
      )
      .join("");

    els.chaptersJumpPills.querySelectorAll("[data-jump-work]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const el = document.getElementById(btn.dataset.jumpWork);
        if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    });

    if (!sections.length) {
      els.chaptersContainer.innerHTML =
        '<div class="empty-state">当前筛选条件下暂无对应作品篇章场景记录。</div>';
      return;
    }

    els.chaptersContainer.innerHTML = sections
      .map((sec) => {
        const cardsHtml = sec.items
          .map(({ spot, ref, refIndex }) => {
            const areaColor = getAreaColor(spot.area);
            const isHist = spot.category === "historical_prototype";
            const planned = isInPlan(spot.id);
            const blurred = isRefBlurred(spot.id, ref, refIndex);
            const unlockKey = `${spot.id}::ref::${refIndex}`;
            const otherWorks = (spot.works || []).filter((w) => w !== sec.workId);
            const crossHtml = otherWorks.length
              ? `<div class="ch-cross-works">
                  <span>跨作关联点位：</span>
                  ${otherWorks
                    .map(
                      (w) =>
                        `<span class="pill pill-work-${w}">${escapeHtml(getWorkName(w, true))}</span>`
                    )
                    .join("")}
                </div>`
              : "";

            return `
              <article class="chapter-card" style="--area-color:${areaColor};">
                <div class="ch-card-head">
                  <span class="ch-chapter-tag">${escapeHtml(ref.chapter)}</span>
                  <span class="pill ${getStatusClass(spot.status)}">${escapeHtml(spot.status)}</span>
                </div>
                <div class="ch-spot-title">${escapeHtml(spot.name_cn)}</div>
                <div class="ch-scene-title">
                  ${escapeHtml(ref.scene_title)}
                  ${ref.is_spoiler ? '<span class="pill pill-spoiler" style="margin-left:5px;">剧透</span>' : ""}
                </div>
                <div class="spot-meta-badges" style="margin-top:0;">
                  <span class="pill ${isHist ? "pill-cat-hist" : "pill-cat-cg"}">${escapeHtml(
              getCategoryLabel(spot.category)
            )}</span>
                  <span class="pill pill-area">${escapeHtml(spot.area)}</span>
                  <span class="pill ${getConfidenceClass(spot.confidence)}">${escapeHtml(spot.confidence)}</span>
                </div>
                <div class="ch-chars">
                  ${(ref.characters || [])
                    .map((c) => `<span class="char-chip">${escapeHtml(c)}</span>`)
                    .join("")}
                </div>
                <div class="spoiler-shield ${blurred ? "is-blurred" : ""}">
                  <div class="spoiler-content">
                    <p class="ref-summary">${escapeHtml(ref.scene_summary)}</p>
                    <div class="ref-camera"><strong>机位提示：</strong>${escapeHtml(ref.camera_angle)}</div>
                  </div>
                  ${
                    blurred
                      ? `<div class="spoiler-overlay">
                          <span class="spoiler-overlay-note">涉及《${escapeHtml(sec.meta.short)}》核心剧透，已自动遮罩</span>
                          <button type="button" class="btn-spoiler-unlock" data-unlock-key="${escapeHtml(
                            unlockKey
                          )}">我已了解，临时查看剧透</button>
                        </div>`
                      : ""
                  }
                </div>
                ${crossHtml}
                <div class="ch-actions">
                  <button type="button" class="btn btn-sm ${planned ? "btn-plan-added" : "btn-outline"}" data-ch-plan="${
              spot.id
            }">${planned ? "✓ 已在计划" : "+ 加入计划"}</button>
                  <button type="button" class="btn btn-sm btn-outline" data-ch-locate="${spot.id}">地图定位</button>
                  <button type="button" class="btn btn-sm btn-primary" data-ch-detail="${spot.id}">详情与考据</button>
                </div>
              </article>
            `;
          })
          .join("");

        return `
          <div class="work-section-group" id="work-sec-${sec.workId}" style="--work-color:${sec.meta.color};">
            <div class="work-section-header">
              <span class="work-section-node"></span>
              <h3 class="work-section-title">《${escapeHtml(sec.meta.name)}》</h3>
              <span class="work-section-era">${escapeHtml(sec.meta.era)}</span>
              <span class="work-section-era">${sec.items.length} 条场景记录</span>
            </div>
            <div class="chapters-cards">${cardsHtml}</div>
          </div>
        `;
      })
      .join("");

    els.chaptersContainer.querySelectorAll("[data-unlock-key]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tempUnlockedKeys.add(btn.dataset.unlockKey);
        renderChaptersView(getFilteredSpots());
      });
    });

    els.chaptersContainer.querySelectorAll("[data-ch-plan]").forEach((btn) => {
      btn.addEventListener("click", () => toggleSpotInPlan(btn.dataset.chPlan));
    });

    els.chaptersContainer.querySelectorAll("[data-ch-detail]").forEach((btn) => {
      btn.addEventListener("click", () => openDrawer(btn.dataset.chDetail));
    });

    els.chaptersContainer.querySelectorAll("[data-ch-locate]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.chLocate;
        switchMainView("map");
        setMobileTab("map");
        selectSpot(id, { openDrawer: false, scrollCard: true, panMap: true });
      });
    });
  }

  /* ==================== 详情抽屉 ==================== */

  function selectSpot(spotId, { openDrawer: shouldOpen = true, scrollCard = false, panMap = true } = {}) {
    state.selectedSpotId = spotId;
    const spot = SPOTS_BY_ID.get(spotId);
    if (!spot) return;

    els.spotList.querySelectorAll(".spot-card").forEach((card) => {
      const active = card.dataset.spotId === spotId;
      card.classList.toggle("selected", active);
      if (active && scrollCard) {
        card.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });

    if (state.view === "map") {
      markersById.forEach((marker, id) => {
        const s = SPOTS_BY_ID.get(id);
        if (!s) return;
        marker.setIcon(createCatalogPinIcon(s, id === spotId));
        marker.setZIndexOffset(id === spotId ? 700 : 200);
      });
    }

    if (panMap && map) {
      const marker = markersById.get(spotId);
      if (state.view === "map" && marker && typeof clusterGroup.zoomToShowLayer === "function") {
        clusterGroup.zoomToShowLayer(marker, () => {
          map.setView([spot.lat, spot.lng], Math.max(map.getZoom(), 15));
          marker.openPopup();
        });
      } else {
        map.flyTo([spot.lat, spot.lng], Math.max(map.getZoom(), 15), { duration: 0.45 });
        if (marker) marker.openPopup();
      }
    }

    if (shouldOpen) {
      openDrawer(spotId);
    }
  }

  function openDrawer(spotId) {
    state.selectedSpotId = spotId;
    renderDrawer(spotId);
    els.drawerBackdrop.hidden = false;
    els.detailDrawer.classList.add("open");
    els.detailDrawer.setAttribute("aria-hidden", "false");
  }

  function closeDrawer() {
    els.detailDrawer.classList.remove("open");
    els.detailDrawer.setAttribute("aria-hidden", "true");
    els.drawerBackdrop.hidden = true;
  }

  function collectCgReferenceLinks(spot) {
    const seen = new Set();
    const out = [];
    (spot.game_refs || []).forEach((ref) => {
      (ref.cg_reference_links || []).forEach((lk) => {
        if (lk && lk.url && !seen.has(lk.url)) {
          seen.add(lk.url);
          out.push(lk);
        }
      });
    });
    return out;
  }

  function renderDrawer(spotId) {
    const spot = SPOTS_BY_ID.get(spotId);
    if (!spot) return;

    const prog = getSpotProgress(spot.id);
    const checked = isSpotChecked(spot.id);
    const planned = isInPlan(spot.id);
    const planDay = findSpotPlanDay(spot.id);
    const isHist = spot.category === "historical_prototype";
    const gmapsNavUrl = `https://www.google.com/maps/search/?api=1&query=${spot.lat},${spot.lng}`;
    const spotCorrectionUrl = buildIssueUrl(SITE_CFG.correctionTemplate || "correction.yml", {
      title: `[勘误] ${spot.id} ${spot.name_cn}`
    });

    // 更新抽屉头部快捷加入计划按钮
    els.btnDrawerPlan.textContent = planned ? `✓ 已在计划 (${getDayLabel(planDay)})` : "+ 加入计划";
    els.btnDrawerPlan.classList.toggle("btn-plan-added", planned);
    els.btnDrawerPlan.classList.toggle("btn-outline", !planned);

    const worksBadges = (spot.works || [])
      .map((w) => `<span class="pill pill-work-${w}">${escapeHtml(getWorkName(w, true))}</span>`)
      .join("");

    els.drawerBadges.innerHTML = `
      <span class="pill ${isHist ? "pill-cat-hist" : "pill-cat-cg"}">${escapeHtml(
      getCategoryLabel(spot.category)
    )}</span>
      ${worksBadges}
      <span class="pill pill-area">${escapeHtml(spot.area)}</span>
      <span class="pill ${getStatusClass(spot.status)}">${escapeHtml(spot.status)}</span>
      <span class="pill ${getConfidenceClass(spot.confidence)}">${escapeHtml(spot.confidence)}</span>
      ${spot.needs_manual_review ? '<span class="pill pill-manual">待人工复核</span>' : ""}
    `;
    els.drawerTitleCn.textContent = `#${String(spot.route_order).padStart(2, "0")} ${spot.name_cn}`;
    els.drawerTitleJp.textContent = spot.name_jp;

    const statusAlertBanner = getStatusAlertHtml(spot, false);

    const wiki = spot.wikimedia_image;
    const wikiCardHtml = wiki
      ? `
        <div class="media-card">
          <div class="media-card-head">现实地标实景照（Wikimedia 自由许可）</div>
          <img class="wiki-photo" src="${escapeHtml(wiki.thumb_url)}" alt="${escapeHtml(
          spot.name_cn
        )} 实景照片" loading="lazy" />
          <div class="wiki-credit">
            Photo by <strong>${escapeHtml(wiki.author)}</strong> · ${escapeHtml(wiki.license)}<br />
            <a href="${escapeHtml(wiki.page_url)}" target="_blank" rel="noopener noreferrer">查看 Wikimedia 原图与许可详情 ↗</a>
          </div>
        </div>
      `
      : `
        <div class="media-card">
          <div class="media-card-head">现实地标实景照（版权合规）</div>
          <div class="media-empty-note">
            <span>暂未匹配到高相关性 Wikimedia Commons 自由许可实景照。</span>
            <span>为严守版权规范，本项目不搬运未经授权的第三方博客照片，可点击下方「考据来源」浏览原博实拍。</span>
          </div>
        </div>
      `;

    const cgLinks = collectCgReferenceLinks(spot);
    const cgFilename = spot.local_cg_filename || `${spot.id}_cg.jpg`;
    const cgLinksHtml = cgLinks.length
      ? `<div class="cg-ref-links-list">
          ${cgLinks
            .slice(0, 4)
            .map(
              (lk) =>
                `<a class="cg-ref-btn" href="${escapeHtml(
                  lk.url
                )}" target="_blank" rel="noopener noreferrer">↗ ${escapeHtml(lk.title)}</a>`
            )
            .join("")}
        </div>`
      : `<div style="font-size:11.5px;color:var(--text-muted);">暂无公开对比图直达页，请查阅下方参考来源。</div>`;

    const cgCardHtml = `
      <div class="media-card" id="drawerCgCard">
        <div class="media-card-head">查看游戏原图与考据对比</div>
        <div id="localCgContainer" hidden></div>
        <div class="cg-ref-card-body">
          ${cgLinksHtml}
          <div class="local-cg-hint">
            本地私有挂载：放入 <code>web/assets_local/${escapeHtml(cgFilename)}</code> 后刷新自动预览（已 .gitignore）
          </div>
        </div>
      </div>
    `;

    const refsHtml = (spot.game_refs || [])
      .map((ref, idx) => {
        const wColor = getWorkColor(ref.work_id);
        const wName = getWorkName(ref.work_id);
        const blurred = isRefBlurred(spot.id, ref, idx);
        const unlockKey = `${spot.id}::ref::${idx}`;
        const refLinks = (ref.cg_reference_links || [])
          .map(
            (lk) =>
              `<a class="source-link" style="font-size:11.5px;color:var(--accent-crimson);" href="${escapeHtml(
                lk.url
              )}" target="_blank" rel="noopener noreferrer">↗ ${escapeHtml(lk.title)}</a>`
          )
          .join(" · ");

        return `
          <div class="ref-card" style="--work-color:${wColor};">
            <div class="ref-card-head">
              <span class="pill pill-work-${ref.work_id}">《${escapeHtml(wName)}》</span>
              <span class="ch-chapter-tag">${escapeHtml(ref.chapter)}</span>
              ${ref.is_spoiler ? '<span class="pill pill-spoiler">剧透预警</span>' : ""}
            </div>
            <div class="ref-scene-title">${escapeHtml(ref.scene_title)}</div>
            <div class="ch-chars" style="margin-bottom:5px;">
              ${(ref.characters || [])
                .map((c) => `<span class="char-chip">${escapeHtml(c)}</span>`)
                .join("")}
            </div>
            <div class="spoiler-shield ${blurred ? "is-blurred" : ""}">
              <div class="spoiler-content">
                <p class="ref-summary">${escapeHtml(ref.scene_summary)}</p>
                <div class="ref-camera"><strong>机位与构图提示：</strong>${escapeHtml(ref.camera_angle)}</div>
                ${refLinks ? `<div style="margin-top:6px;">${refLinks}</div>` : ""}
              </div>
              ${
                blurred
                  ? `<div class="spoiler-overlay">
                      <span class="spoiler-overlay-note">涉及《${escapeHtml(
                        getWorkName(ref.work_id, true)
                      )}》核心剧透，已模糊保护</span>
                      <button type="button" class="btn-spoiler-unlock" data-drawer-unlock="${escapeHtml(
                        unlockKey
                      )}">我已了解，临时查看剧透</button>
                    </div>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");

    const sourcesHtml = (spot.sources || [])
      .map(
        (src) => `
        <li class="source-item">
          <span class="source-type-tag ${getSourceTypeClass(src.type)}">${escapeHtml(src.type)}</span>
          <a class="source-link" href="${escapeHtml(
            src.url
          )}" target="_blank" rel="noopener noreferrer">${escapeHtml(src.title)}</a>
        </li>
      `
      )
      .join("");

    els.drawerBody.innerHTML = `
      ${statusAlertBanner}

      <!-- 个人打卡、旅行计划与笔记 -->
      <section class="drawer-section">
        <h3 class="drawer-section-title">
          <span>个人打卡、行程与备注</span>
          <span style="font-family:var(--font-sans);font-size:11px;font-weight:400;color:var(--text-muted);" id="drawerSaveState">自动保存至本地</span>
        </h3>
        <div class="checkin-controls">
          <button type="button" class="checkin-seg ${planned ? "active-plan" : ""}" id="btnDrawerPlanBody">
            ${planned ? `✓ 已在旅行计划（${escapeHtml(getDayLabel(planDay))}）` : "+ 加入旅行计划"}
          </button>
          <button type="button" class="checkin-seg ${checked ? "active-done" : ""}" id="btnDrawerCheckBody">
            ${checked ? "✓ 已打卡" : "+ 标记为已打卡"}
          </button>
        </div>
        <textarea class="note-textarea" id="drawerNoteInput" placeholder="记录你的出行备忘、机位实拍心得或天气记录...">${escapeHtml(
          prog.note || ""
        )}</textarea>
      </section>

      <!-- 合规实景照 & 作品出处对照区 -->
      <section class="drawer-section">
        <h3 class="drawer-section-title">
          <span>实景影像与作品名场面对照</span>
          <span style="font-family:var(--font-sans);font-size:11px;font-weight:400;color:var(--text-muted);">共 ${(spot.game_refs || []).length} 条场景</span>
        </h3>
        <div class="media-grid">
          ${wikiCardHtml}
          ${cgCardHtml}
        </div>
        ${refsHtml}
      </section>

      <!-- 出行与排雷信息区 -->
      <section class="drawer-section">
        <h3 class="drawer-section-title">
          <span>出行交通与现状提醒</span>
          <span style="font-family:var(--font-mono);font-size:11px;font-weight:400;color:var(--text-muted);">${spot.lat}, ${spot.lng}</span>
        </h3>

        ${
          spot.needs_manual_review && spot.review_note && !statusAlertBanner
            ? `<div class="callout-box callout-review"><strong>待人工复核说明：</strong>${escapeHtml(
                spot.review_note
              )}</div>`
            : ""
        }

        <div class="info-kv-grid">
          <div class="info-k">所属地区</div>
          <div class="info-v">${escapeHtml(spot.region_group)} · ${escapeHtml(spot.area)}</div>
          <div class="info-k">详细地址</div>
          <div class="info-v">${escapeHtml(spot.address || "未核实")}</div>
          <div class="info-k">最近车站</div>
          <div class="info-v">${escapeHtml(spot.nearest_station)}（${escapeHtml(spot.walk_minutes)}）</div>
          <div class="info-k">开放时间</div>
          <div class="info-v">${escapeHtml(spot.opening_hours)}</div>
          <div class="info-k">最佳时段</div>
          <div class="info-v">${escapeHtml(spot.best_time)}</div>
        </div>

        <div class="callout-box callout-tips">
          <strong>实用与避坑贴士：</strong>${escapeHtml(spot.tips)}
        </div>

        <div class="nav-cta-row">
          <a class="btn btn-primary btn-sm" href="${gmapsNavUrl}" target="_blank" rel="noopener noreferrer">
            Google Maps 精准导航
          </a>
          <button type="button" class="btn btn-outline btn-sm" id="btnCopyCoords">复制经纬度</button>
          <a class="btn btn-ghost btn-sm" href="${spotCorrectionUrl}" target="_blank" rel="noopener noreferrer">
            提交此点位勘误
          </a>
        </div>
      </section>

      <!-- 可追溯考据来源区 -->
      <section class="drawer-section">
        <h3 class="drawer-section-title">
          <span>可追溯考据来源</span>
          <span style="font-family:var(--font-sans);font-size:11px;font-weight:400;color:var(--text-muted);">${(spot.sources || []).length} 条核验链接</span>
        </h3>
        <ul class="source-list">${sourcesHtml}</ul>
      </section>
    `;

    // file:// 本地打开时静默探测私有游戏截图
    if (location.protocol === "file:" && cgFilename) {
      const probe = new Image();
      probe.onload = () => {
        const container = document.getElementById("localCgContainer");
        if (!container || state.selectedSpotId !== spot.id) return;
        const cgUnlockKey = `${spot.id}::cg`;
        const blurredNow = isLocalCgBlurred(spot);
        container.hidden = false;
        container.innerHTML = `
          <div class="spoiler-shield ${blurredNow ? "is-blurred" : ""}">
            <div class="spoiler-content">
              <img class="wiki-photo" src="./assets_local/${escapeHtml(cgFilename)}" alt="本地私有游戏截图" />
            </div>
            ${
              blurredNow
                ? `<div class="spoiler-overlay">
                    <span class="spoiler-overlay-note">本地剧透截图已模糊保护</span>
                    <button type="button" class="btn-spoiler-unlock" data-drawer-unlock="${escapeHtml(
                      cgUnlockKey
                    )}">临时查看截图</button>
                  </div>`
                : ""
            }
          </div>
        `;
        container.querySelectorAll("[data-drawer-unlock]").forEach((btn) => {
          btn.addEventListener("click", () => {
            state.tempUnlockedKeys.add(btn.dataset.drawerUnlock);
            renderDrawer(spot.id);
          });
        });
      };
      probe.src = `./assets_local/${cgFilename}`;
    }

    els.drawerBody.querySelectorAll("[data-drawer-unlock]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.tempUnlockedKeys.add(btn.dataset.drawerUnlock);
        renderDrawer(spot.id);
      });
    });

    document.getElementById("btnDrawerPlanBody").addEventListener("click", () => toggleSpotInPlan(spot.id));
    document.getElementById("btnDrawerCheckBody").addEventListener("click", () => toggleSpotChecked(spot.id));

    const noteInput = document.getElementById("drawerNoteInput");
    const saveStateEl = document.getElementById("drawerSaveState");
    noteInput.addEventListener("input", () => {
      setSpotProgress(spot.id, { note: noteInput.value });
      if (saveStateEl) saveStateEl.textContent = "已实时保存";
    });

    document.getElementById("btnCopyCoords").addEventListener("click", async () => {
      const text = `${spot.lat}, ${spot.lng}`;
      try {
        await navigator.clipboard.writeText(text);
        showToast(`已复制坐标：${text}`);
      } catch (_) {
        showToast(`坐标：${text}`);
      }
    });
  }

  /* ==================== 统计与视图切换 ==================== */

  function updateSummaryStats(filteredSpots) {
    const allSpots = DATA.spots;
    els.statVisibleSpots.textContent = String(filteredSpots.length);
    els.statSpotsSub.textContent = `/ ${allSpots.length} 处全量点位`;

    els.statWorksLine.innerHTML = WORK_ORDER.map((w) => {
      const cnt = filteredSpots.filter((s) => (s.works || []).includes(w)).length;
      return `<span class="work-mini-chip" style="background:${getWorkColor(w)};">${escapeHtml(
        getWorkName(w, true)
      )} ${cnt}</span>`;
    }).join("");

    let totalRefs = 0;
    let wikiHits = 0;
    filteredSpots.forEach((s) => {
      totalRefs += (s.game_refs || []).length;
      if (s.wikimedia_image) wikiHits += 1;
    });
    els.statRefsCount.textContent = String(totalRefs);
    els.statWikiSub.textContent = `条场景 · ${wikiHits} 处实景图`;

    updateProgressStats();
  }

  function updateProgressStats() {
    const visitable = DATA.spots.filter((s) => isVisitableCore(s));
    const visitableDone = visitable.filter((s) => isSpotChecked(s.id)).length;
    const totalDone = DATA.spots.filter((s) => isSpotChecked(s.id)).length;
    const planCount = getAllPlannedSpotIds().length;
    const pct = visitable.length ? Math.round((visitableDone / visitable.length) * 100) : 0;

    els.statProgressText.textContent = `${visitableDone} / ${visitable.length} 可游览点已打卡（${pct}%）`;
    els.statProgressFill.style.width = `${pct}%`;
    els.statPlanText.textContent = `旅行计划：${planCount} 处 · 累计打卡：${totalDone} 处`;
    els.tabPlanCount.textContent = String(planCount);
    els.mobPlanCount.textContent = String(planCount);
  }

  function switchMainView(viewName) {
    state.view = viewName;
    const isMap = viewName === "map";
    const isChapters = viewName === "chapters";
    const isPlan = viewName === "plan";

    els.tabMapView.classList.toggle("active", isMap);
    els.tabMapView.setAttribute("aria-selected", String(isMap));
    els.tabChaptersView.classList.toggle("active", isChapters);
    els.tabChaptersView.setAttribute("aria-selected", String(isChapters));
    els.tabPlanView.classList.toggle("active", isPlan);
    els.tabPlanView.setAttribute("aria-selected", String(isPlan));

    // 目录筛选行在旅行计划视图下收起以减少视觉干扰
    els.catalogFiltersRow.hidden = isPlan;

    // 视图一 & 视图三共享 #viewMap 容器
    const showWorkspace = isMap || isPlan;
    els.viewMap.classList.toggle("active", showWorkspace);
    els.viewMap.hidden = !showWorkspace;
    els.viewMap.dataset.workspaceMode = isPlan ? "plan" : "catalog";

    els.spotListPane.hidden = !isMap;
    els.planPane.hidden = !isPlan;
    els.routeToggleLabel.hidden = isPlan;

    els.viewChapters.classList.toggle("active", isChapters);
    els.viewChapters.hidden = !isChapters;

    if (showWorkspace && map) {
      setTimeout(() => {
        map.invalidateSize();
        if (isPlan) {
          renderPlanPane();
          renderPlanMap({ refit: true });
        } else {
          renderCatalogMap(getFilteredSpots());
        }
      }, 50);
    }
  }

  function setMobileTab(tabName) {
    state.mobileTab = tabName;
    els.mobileBottomNav.querySelectorAll("[data-mobile-tab]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mobileTab === tabName);
    });
    if (tabName === "chapters") {
      switchMainView("chapters");
    } else if (tabName === "plan") {
      els.viewMap.dataset.mobileMode = "plan";
      switchMainView("plan");
    } else {
      els.viewMap.dataset.mobileMode = tabName;
      switchMainView("map");
    }
  }

  function renderAll({ refitMap = false } = {}) {
    const filtered = getFilteredSpots();
    updateSummaryStats(filtered);
    renderSpotList(filtered);
    renderPlanPane();
    renderChaptersView(filtered);

    if (state.view === "plan") {
      renderPlanMap({ refit: refitMap });
    } else {
      renderCatalogMap(filtered);
      if (refitMap && filtered.length) {
        fitMapToSpots(filtered, 12);
      }
    }
  }

  /* ==================== 事件绑定 ==================== */

  function bindEvents() {
    els.tabMapView.addEventListener("click", () => {
      els.viewMap.dataset.mobileMode = "map";
      switchMainView("map");
      els.mobileBottomNav.querySelectorAll("[data-mobile-tab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mobileTab === "map");
      });
    });

    els.tabChaptersView.addEventListener("click", () => {
      switchMainView("chapters");
      els.mobileBottomNav.querySelectorAll("[data-mobile-tab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mobileTab === "chapters");
      });
    });

    els.tabPlanView.addEventListener("click", () => {
      els.viewMap.dataset.mobileMode = "plan";
      switchMainView("plan");
      els.mobileBottomNav.querySelectorAll("[data-mobile-tab]").forEach((b) => {
        b.classList.toggle("active", b.dataset.mobileTab === "plan");
      });
    });

    els.mobileBottomNav.querySelectorAll("[data-mobile-tab]").forEach((btn) => {
      btn.addEventListener("click", () => setMobileTab(btn.dataset.mobileTab));
    });

    els.btnMobileFilterToggle.addEventListener("click", () => {
      els.controlBar.classList.toggle("mobile-open");
      const open = els.controlBar.classList.contains("mobile-open");
      els.btnMobileFilterToggle.textContent = open ? "收起筛选" : "筛选与防剧透";
    });

    // 勘误/投稿下拉（点击内部链接时延迟关闭，避免同步隐藏导致新标签页导航被中断）
    const closeContributeDropdown = () => {
      els.contributeDropdown.hidden = true;
      els.btnContributeToggle.setAttribute("aria-expanded", "false");
    };
    els.btnContributeToggle.addEventListener("click", (e) => {
      e.stopPropagation();
      const willOpen = els.contributeDropdown.hidden;
      els.contributeDropdown.hidden = !willOpen;
      els.btnContributeToggle.setAttribute("aria-expanded", String(willOpen));
    });
    document.addEventListener("click", (e) => {
      if (els.contributeDropdown.hidden) return;
      if (els.contributeDropdown.contains(e.target)) {
        setTimeout(closeContributeDropdown, 150);
        return;
      }
      closeContributeDropdown();
    });

    // 防剧透开关
    els.spoilerToggles.querySelectorAll("[data-cleared-work]").forEach((cb) => {
      cb.addEventListener("change", () => {
        state.clearedWorks[cb.dataset.clearedWork] = cb.checked;
        saveClearedWorks();
        syncSpoilerTogglesUI();
        renderAll({ refitMap: false });
        if (state.selectedSpotId && els.detailDrawer.classList.contains("open")) {
          renderDrawer(state.selectedSpotId);
        }
      });
    });

    els.btnSpoilerClearAll.addEventListener("click", () => {
      WORK_ORDER.forEach((w) => (state.clearedWorks[w] = true));
      saveClearedWorks();
      syncSpoilerTogglesUI();
      renderAll({ refitMap: false });
      if (state.selectedSpotId && els.detailDrawer.classList.contains("open")) {
        renderDrawer(state.selectedSpotId);
      }
      showToast("已设为全部通关：所有剧透内容已展开");
    });

    els.btnSpoilerProtectAll.addEventListener("click", () => {
      WORK_ORDER.forEach((w) => (state.clearedWorks[w] = false));
      state.tempUnlockedKeys.clear();
      saveClearedWorks();
      syncSpoilerTogglesUI();
      renderAll({ refitMap: false });
      if (state.selectedSpotId && els.detailDrawer.classList.contains("open")) {
        renderDrawer(state.selectedSpotId);
      }
      showToast("已开启全系列防剧透保护");
    });

    // 主线分段切换
    els.categorySegment.querySelectorAll("[data-category]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.category = btn.dataset.category;
        syncCategorySegmentUI();
        renderAll({ refitMap: true });
      });
    });

    // 3 级置信度多选胶囊
    els.confidencePills.querySelectorAll("[data-conf]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.dataset.conf;
        if (state.confidences.has(val)) {
          state.confidences.delete(val);
        } else {
          state.confidences.add(val);
        }
        syncConfidencePillsUI();
        renderAll({ refitMap: false });
      });
    });

    els.filterWork.addEventListener("change", () => {
      state.work = els.filterWork.value;
      renderAll({ refitMap: true });
    });
    els.filterArea.addEventListener("change", () => {
      state.area = els.filterArea.value;
      renderAll({ refitMap: true });
    });
    els.filterStatus.addEventListener("change", () => {
      state.status = els.filterStatus.value;
      renderAll({ refitMap: true });
    });
    els.filterSearch.addEventListener("input", () => {
      state.search = els.filterSearch.value;
      renderAll({ refitMap: false });
    });
    els.toggleCoreOnly.addEventListener("change", () => {
      state.coreOnly = els.toggleCoreOnly.checked;
      renderAll({ refitMap: false });
    });

    els.btnResetFilters.addEventListener("click", () => {
      state.category = "";
      state.confidences = new Set(ALL_CONFIDENCES);
      state.work = "";
      state.area = "";
      state.status = "";
      state.search = "";
      state.coreOnly = false;
      syncCategorySegmentUI();
      syncConfidencePillsUI();
      els.filterWork.value = "";
      els.filterArea.value = "";
      els.filterStatus.value = "";
      els.filterSearch.value = "";
      els.toggleCoreOnly.checked = false;
      renderAll({ refitMap: false });
      jumpToRegion("东京圈");
      showToast("已重置全部筛选条件");
    });

    // 地图控制
    els.toggleRoutes.addEventListener("change", () => {
      state.showRoutes = els.toggleRoutes.checked;
      if (state.view === "map") renderCatalogMap(getFilteredSpots());
    });

    document.querySelectorAll("[data-region-jump]").forEach((btn) => {
      btn.addEventListener("click", () => jumpToRegion(btn.dataset.regionJump));
    });

    els.btnBasePale.addEventListener("click", () => switchBasemap("pale"));
    els.btnBaseStd.addEventListener("click", () => switchBasemap("std"));

    // 旅行计划工具条
    els.btnPlanAddDay.addEventListener("click", addPlanDay);
    els.btnPlanAutoSort.addEventListener("click", autoSortPlanByArea);
    els.btnPlanExportMd.addEventListener("click", exportPlanMarkdown);
    els.btnPlanExportCsv.addEventListener("click", exportPlanCsv);
    els.btnPlanClear.addEventListener("click", clearPlan);

    // 详情抽屉
    els.btnCloseDrawer.addEventListener("click", closeDrawer);
    els.drawerBackdrop.addEventListener("click", closeDrawer);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && els.detailDrawer.classList.contains("open")) {
        closeDrawer();
      }
    });

    els.btnDrawerPlan.addEventListener("click", () => {
      if (!state.selectedSpotId) return;
      toggleSpotInPlan(state.selectedSpotId);
    });

    els.btnDrawerLocate.addEventListener("click", () => {
      if (!state.selectedSpotId) return;
      const id = state.selectedSpotId;
      closeDrawer();
      if (state.view === "plan" && isInPlan(id)) {
        els.viewMap.dataset.mobileMode = "map";
        const spot = SPOTS_BY_ID.get(id);
        if (spot && map) {
          map.invalidateSize();
          map.flyTo([spot.lat, spot.lng], Math.max(map.getZoom(), 15), { duration: 0.45 });
          const marker = markersById.get(id);
          if (marker) marker.openPopup();
        }
      } else {
        switchMainView("map");
        setMobileTab("map");
        selectSpot(id, { openDrawer: false, scrollCard: true, panMap: true });
      }
    });

    // 导出 / 导入打卡进度 + 旅行计划 JSON（向下兼容旧版导出文件）
    els.btnExportProgress.addEventListener("click", () => {
      const payload = {
        app: "Innocent Grey Showa Quadrilogy Pilgrimage Archive",
        version: 3,
        exported_at: new Date().toISOString(),
        cleared_works: state.clearedWorks,
        progress: state.progress,
        travel_plan: state.plan
      };
      downloadFile(
        JSON.stringify(payload, null, 2),
        `ig_pilgrimage_backup_${new Date().toISOString().slice(0, 10)}.json`,
        "application/json;charset=utf-8"
      );
      showToast("打卡进度与旅行计划 JSON 已导出");
    });

    els.btnImportProgress.addEventListener("click", () => {
      els.importFileInput.value = "";
      els.importFileInput.click();
    });

    els.importFileInput.addEventListener("change", (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || "{}"));
          const importedProgress =
            parsed.progress && typeof parsed.progress === "object" ? parsed.progress : parsed;
          if (!importedProgress || typeof importedProgress !== "object" || Array.isArray(importedProgress)) {
            throw new Error("无效格式");
          }
          state.progress = { ...state.progress, ...importedProgress };
          saveProgress();

          if (parsed.cleared_works && typeof parsed.cleared_works === "object") {
            state.clearedWorks = { ...state.clearedWorks, ...parsed.cleared_works };
            saveClearedWorks();
            syncSpoilerTogglesUI();
          }

          if (parsed.travel_plan && typeof parsed.travel_plan === "object") {
            state.plan = sanitizePlan(parsed.travel_plan);
            saveTravelPlan();
          } else {
            // 兼容旧版备份：将其中 mark === "want" 的点位合并入「待安排」
            Object.entries(importedProgress).forEach(([id, rec]) => {
              if (rec && rec.mark === "want" && VALID_SPOT_IDS.has(id) && !isInPlan(id)) {
                state.plan.days.unassigned.push(id);
              }
            });
            saveTravelPlan();
          }

          renderAll({ refitMap: false });
          if (state.selectedSpotId && els.detailDrawer.classList.contains("open")) {
            renderDrawer(state.selectedSpotId);
          }
          showToast("已成功导入打卡进度与旅行计划");
        } catch (_) {
          showToast("导入失败：请选择有效的 JSON 备份文件");
        }
      };
      reader.readAsText(file, "utf-8");
    });
  }

  // 启动初始化
  initHeaderAndFilters();
  initMap();
  bindEvents();
  renderAll({ refitMap: false });

  setTimeout(() => {
    if (map) {
      map.invalidateSize();
      jumpToRegion("东京圈");
    }
  }, 60);
})();
