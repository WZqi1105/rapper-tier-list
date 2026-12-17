(function () {
  "use strict";

  const STORAGE_KEY = "rapper_tier_list_v1";
  const DEFAULT_TITLE = "从夯到拉";
  const LEGACY_DEFAULT_TITLE = "国外说唱歌手从夯到拉";

  const TIERS = [
    { id: "goat", label: "goat", color: "#f785f6", isLong: false },
    { id: "amazing", label: "amazing", color: "#bb7fbb", isLong: false },
    { id: "great", label: "great", color: "#8181ef", isLong: false },
    { id: "good", label: "good", color: "#85c1f7", isLong: false },
    { id: "decent", label: "decent", color: "#87fafd", isLong: false },
    { id: "mid", label: "mid", color: "#82f689", isLong: false },
    { id: "not-good", label: "not good", color: "#bcfc8a", isLong: false },
    { id: "fucking-ass", label: "fucking ass", color: "#fcfd7d", isLong: false },
    { id: "unknown", label: "haven't listened to enough/\u200Bdon't know", color: "#fce281", isLong: true },
    { id: "why-on-list", label: "why did they even put you on this list", color: "#cecece", isLong: true }
  ];

  // 旧 5 档向新 10 档的平滑迁移映射（保留已有排位不丢失）
  const LEGACY_TIER_MAP = {
    hang: "goat",
    dingjian: "amazing",
    renshangren: "great",
    npc: "mid",
    lawanle: "fucking-ass"
  };

  function createEmptyTiers() {
    const map = {};
    TIERS.forEach((t) => {
      map[t.id] = [];
    });
    return map;
  }

  // 运行时数据状态
  let state = {
    title: DEFAULT_TITLE,
    tiers: createEmptyTiers(),
    pool: [],
    customRappers: []
  };

  // id -> rapper 对象映射表
  const rapperMap = new Map();
  // 已转换好的正方形 DataURL 缓存（确保导出 PNG 时零空白卡且无拉伸）
  const dataUrlCache = new Map();

  // DOM 引用
  const titleInput = document.getElementById("board-title");
  const editTitleBtn = document.getElementById("edit-title-btn");
  const rankedCounter = document.getElementById("ranked-counter");
  const poolCountEl = document.getElementById("pool-count");
  const poolListEl = document.getElementById("pool-list");
  const resetBtn = document.getElementById("reset-btn");
  const exportBtn = document.getElementById("export-btn");
  const addForm = document.getElementById("add-form");
  const addInput = document.getElementById("add-input");
  const addBtn = document.getElementById("add-btn");
  const addStatus = document.getElementById("add-status");

  const confirmModal = document.getElementById("confirm-modal");
  const confirmCancel = document.getElementById("confirm-cancel");
  const confirmOk = document.getElementById("confirm-ok");

  const exportModal = document.getElementById("export-modal");
  const exportClose = document.getElementById("export-close");
  const exportPreviewImg = document.getElementById("export-preview-img");
  const exportDownloadLink = document.getElementById("export-download-link");
  const exportMeta = document.getElementById("export-meta");
  const toastEl = document.getElementById("toast");

  let toastTimer = null;

  function showToast(msg, duration = 2400) {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.hidden = true;
    }, duration);
  }

  function setAddStatus(msg, type = "") {
    addStatus.textContent = msg;
    addStatus.className = "status-line" + (type ? ` is-${type}` : "");
  }

  function rebuildRapperMap() {
    rapperMap.clear();
    (window.PRESET_RAPPERS || []).forEach((r) => {
      rapperMap.set(r.id, { ...r, isCustom: false });
    });
    (state.customRappers || []).forEach((r) => {
      rapperMap.set(r.id, { ...r, isCustom: true });
    });
  }

  function getDefaultState() {
    const presetIds = (window.PRESET_RAPPERS || []).map((r) => r.id);
    return {
      title: DEFAULT_TITLE,
      tiers: createEmptyTiers(),
      pool: presetIds,
      customRappers: []
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        state = getDefaultState();
        rebuildRapperMap();
        return;
      }
      const parsed = JSON.parse(raw);
      const next = getDefaultState();
      if (typeof parsed.title === "string" && parsed.title.trim()) {
        const savedTitle = parsed.title.trim();
        next.title = savedTitle === LEGACY_DEFAULT_TITLE ? DEFAULT_TITLE : savedTitle;
      }
      if (Array.isArray(parsed.customRappers)) {
        next.customRappers = parsed.customRappers.filter(
          (item) => item && item.id && item.name && item.photo
        );
      }

      // 先建立映射，确保只保留有效 id 且不遗漏任何歌手
      state = next;
      rebuildRapperMap();

      const seen = new Set();
      let migrated = false;

      // 先读取新 10 档排位
      TIERS.forEach((t) => {
        const list = parsed.tiers && Array.isArray(parsed.tiers[t.id]) ? parsed.tiers[t.id] : [];
        next.tiers[t.id] = list.filter((id) => {
          if (!rapperMap.has(id) || seen.has(id)) return false;
          seen.add(id);
          return true;
        });
      });

      // 兼容旧 5 档排位数据，按档位语义平滑迁移到新 10 档，不清空已有排位
      if (parsed.tiers && typeof parsed.tiers === "object") {
        Object.keys(LEGACY_TIER_MAP).forEach((oldKey) => {
          const oldList = Array.isArray(parsed.tiers[oldKey]) ? parsed.tiers[oldKey] : [];
          if (!oldList.length) return;
          const targetKey = LEGACY_TIER_MAP[oldKey];
          oldList.forEach((id) => {
            if (!rapperMap.has(id) || seen.has(id)) return;
            next.tiers[targetKey].push(id);
            seen.add(id);
            migrated = true;
          });
        });
      }

      const savedPool = Array.isArray(parsed.pool) ? parsed.pool : [];
      next.pool = savedPool.filter((id) => {
        if (!rapperMap.has(id) || seen.has(id)) return false;
        seen.add(id);
        return true;
      });

      // 把可能新增但不在 saved 列表里的歌手补回待排区
      rapperMap.forEach((_, id) => {
        if (!seen.has(id)) {
          next.pool.push(id);
          seen.add(id);
        }
      });

      state = next;
      if (migrated) {
        saveState();
      }
    } catch (err) {
      console.warn("读取本地排位失败，使用默认配置：", err);
      state = getDefaultState();
      rebuildRapperMap();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (err) {
      console.warn("保存到 localStorage 失败：", err);
    }
  }

  function syncStateFromDOM() {
    TIERS.forEach((t) => {
      const zone = document.getElementById(`tier-${t.id}`);
      state.tiers[t.id] = Array.from(zone.querySelectorAll(".rapper-card")).map(
        (el) => el.dataset.id
      );
    });
    state.pool = Array.from(poolListEl.querySelectorAll(".rapper-card")).map(
      (el) => el.dataset.id
    );
    saveState();
    updateCounters();
    renderPoolEmptyHint();
  }

  function updateCounters() {
    const total = rapperMap.size;
    const inPool = state.pool.length;
    const ranked = Math.max(0, total - inPool);
    rankedCounter.textContent = `已排 ${ranked} / ${total}`;
    poolCountEl.textContent = String(inPool);
  }

  function renderPoolEmptyHint() {
    const existingHint = poolListEl.querySelector(".pool-empty-hint");
    const hasCards = poolListEl.querySelector(".rapper-card") !== null;
    if (!hasCards && !existingHint) {
      const hint = document.createElement("div");
      hint.className = "pool-empty-hint";
      hint.textContent = "全部歌手都排完啦！可继续拖动微调，或上方搜索添加新歌手。";
      poolListEl.appendChild(hint);
    } else if (hasCards && existingHint) {
      existingHint.remove();
    }
  }

  function createFallbackAvatarDataUrl(name) {
    const canvas = document.createElement("canvas");
    canvas.width = 240;
    canvas.height = 240;
    const ctx = canvas.getContext("2d");

    ctx.fillStyle = "#262522";
    ctx.fillRect(0, 0, 240, 240);

    const initials = name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0].toUpperCase())
      .join("") || "?";

    ctx.fillStyle = "#f4f3ef";
    ctx.font = "800 76px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(initials, 120, 124);
    return canvas.toDataURL("image/png");
  }

  function createCardElement(rapper) {
    const card = document.createElement("div");
    card.className = "rapper-card";
    card.dataset.id = rapper.id;
    card.title = rapper.name;

    const photoBox = document.createElement("div");
    photoBox.className = "rapper-photo-box";

    const img = document.createElement("img");
    img.className = "rapper-photo";
    img.alt = rapper.name;
    img.decoding = "async";
    if (/^https?:\/\//i.test(rapper.photo)) {
      img.crossOrigin = "anonymous";
    }
    img.src = rapper.photo;
    img.addEventListener("error", () => {
      if (rapper.remoteUrl && img.src !== rapper.remoteUrl && !img.dataset.triedRemote) {
        img.dataset.triedRemote = "1";
        img.crossOrigin = "anonymous";
        img.src = rapper.remoteUrl;
      } else {
        img.src = createFallbackAvatarDataUrl(rapper.name);
      }
    });

    photoBox.appendChild(img);
    card.appendChild(photoBox);

    if (rapper.isCustom) {
      const removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "card-remove-btn";
      removeBtn.textContent = "×";
      removeBtn.title = `移除 ${rapper.name}`;
      removeBtn.setAttribute("aria-label", `移除 ${rapper.name}`);
      removeBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        removeCustomRapper(rapper.id);
      });
      card.appendChild(removeBtn);
    }

    const label = document.createElement("div");
    label.className = "rapper-name";
    const labelText = document.createElement("span");
    labelText.className = "rapper-name-text";
    labelText.textContent = rapper.name;
    label.appendChild(labelText);
    card.appendChild(label);

    return card;
  }

  // 保持手机端档位区卡片与待排区 5 列卡片尺寸严格一致
  function syncCardSize() {
    if (window.innerWidth <= 640 && poolListEl) {
      const style = window.getComputedStyle(poolListEl);
      const padX = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
      const gap = parseFloat(style.columnGap) || parseFloat(style.gap) || 4;
      const innerWidth = poolListEl.clientWidth - padX;
      if (innerWidth > 100) {
        const colWidth = Math.floor(((innerWidth - gap * 4) / 5) * 100) / 100;
        document.documentElement.style.setProperty("--card-size", `${colWidth}px`);
      }
    } else {
      document.documentElement.style.removeProperty("--card-size");
    }
  }

  function renderAll() {
    if (titleInput) {
      titleInput.value = state.title || DEFAULT_TITLE;
    }
    document.title = state.title || DEFAULT_TITLE;

    TIERS.forEach((t) => {
      const zone = document.getElementById(`tier-${t.id}`);
      zone.innerHTML = "";
      state.tiers[t.id].forEach((id) => {
        const rapper = rapperMap.get(id);
        if (rapper) {
          zone.appendChild(createCardElement(rapper));
        }
      });
    });

    poolListEl.innerHTML = "";
    state.pool.forEach((id) => {
      const rapper = rapperMap.get(id);
      if (rapper) {
        poolListEl.appendChild(createCardElement(rapper));
      }
    });

    updateCounters();
    renderPoolEmptyHint();
  }

  function initSortable() {
    const isTouchDevice =
      "ontouchstart" in window || (navigator.maxTouchPoints && navigator.maxTouchPoints > 0);

    const containers = [
      ...TIERS.map((t) => document.getElementById(`tier-${t.id}`)),
      poolListEl
    ];

    containers.forEach((container) => {
      new Sortable(container, {
        group: "rappers",
        animation: 170,
        draggable: ".rapper-card",
        filter: ".card-remove-btn, .pool-empty-hint",
        preventOnFilter: false,
        ghostClass: "sortable-ghost",
        chosenClass: "sortable-chosen",
        dragClass: "sortable-drag",
        forceFallback: true,
        fallbackOnBody: true,
        fallbackTolerance: 4,
        swapThreshold: 0.65,
        delay: isTouchDevice ? 90 : 0,
        delayOnTouchOnly: true,
        touchStartThreshold: 6,
        onStart() {
          document.body.classList.add("is-dragging");
        },
        onEnd() {
          document.body.classList.remove("is-dragging");
          containers.forEach((el) => el.classList.remove("is-drag-over"));
          syncStateFromDOM();
        },
        onMove(evt) {
          containers.forEach((el) => el.classList.remove("is-drag-over"));
          if (evt.to && evt.to.classList.contains("tier-dropzone")) {
            evt.to.classList.add("is-drag-over");
          }
          return true;
        }
      });
    });
  }

  // 删除自定义添加的歌手
  function removeCustomRapper(id) {
    state.customRappers = state.customRappers.filter((r) => r.id !== id);
    TIERS.forEach((t) => {
      state.tiers[t.id] = state.tiers[t.id].filter((x) => x !== id);
    });
    state.pool = state.pool.filter((x) => x !== id);
    rebuildRapperMap();
    saveState();
    renderAll();
    showToast("已移除自定义歌手");
  }

  // 搜索添加名单外歌手：先查 Wikipedia REST API 本人照片，查不到再用 iTunes Search API 专辑封面兜底
  async function fetchWikipediaPortrait(query) {
    const candidates = [];

    // 1. 直接按输入名称尝试 REST page/summary
    const directTitle = query.trim().replace(/\s+/g, "_");
    candidates.push(directTitle);

    // 2. 用 MediaWiki Search API (origin=* 支持 CORS) 找最匹配的说唱/音乐人词条
    try {
      const searchUrl =
        "https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=5&format=json&origin=*&srsearch=" +
        encodeURIComponent(`${query} rapper OR musician`);
      const res = await fetch(searchUrl);
      if (res.ok) {
        const data = await res.json();
        const hits = (data.query && data.query.search) || [];
        hits.forEach((h) => {
          const t = h.title.replace(/\s+/g, "_");
          if (!candidates.includes(t)) candidates.push(t);
        });
      }
    } catch (_) {
      // 忽略单次搜索异常，继续后续候选
    }

    // 3. 逐个请求 Wikipedia REST API page/summary 取真实照片缩略图（跳过 svg 签名/图标）
    for (const title of candidates.slice(0, 4)) {
      try {
        const summaryUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(
          title
        )}`;
        const res = await fetch(summaryUrl);
        if (!res.ok) continue;
        const data = await res.json();
        if (data.type === "disambiguation") continue;
        const thumb = data.thumbnail && data.thumbnail.source;
        if (!thumb) continue;
        // 过滤掉非照片的 SVG 签名或纯图标
        if (/\.svg(\.png)?(\?|$)/i.test(thumb)) continue;
        return {
          displayName: query.trim(),
          photo: thumb,
          source: "wikipedia"
        };
      } catch (_) {
        // 继续尝试下一个候选
      }
    }
    return null;
  }

  async function fetchItunesAlbumFallback(query) {
    const url =
      "https://itunes.apple.com/search?media=music&entity=album&limit=5&term=" +
      encodeURIComponent(query.trim());
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = await res.json();
    const results = data.results || [];
    if (!results.length) return null;

    const qLower = query.trim().toLowerCase();
    const matched =
      results.find((r) => (r.artistName || "").toLowerCase().includes(qLower)) || results[0];

    if (!matched || !matched.artworkUrl100) return null;
    return {
      displayName: matched.artistName || query.trim(),
      photo: matched.artworkUrl100.replace("100x100bb", "400x400bb"),
      source: "itunes_album"
    };
  }

  function makeUniqueId(name) {
    const base =
      "custom-" +
      (name
        .toLowerCase()
        .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, "-")
        .replace(/^-+|-+$/g, "") || "artist");
    if (!rapperMap.has(base)) return base;
    return `${base}-${Date.now().toString(36)}`;
  }

  async function handleAddRapper(e) {
    e.preventDefault();
    const query = addInput.value.trim();
    if (!query) {
      setAddStatus("请输入要添加的歌手名字", "error");
      addInput.focus();
      return;
    }

    // 检查是否已存在同名歌手
    const exists = Array.from(rapperMap.values()).find(
      (r) => r.name.toLowerCase() === query.toLowerCase()
    );
    if (exists) {
      setAddStatus(`「${exists.name}」已经在榜单或待排区里了`, "error");
      return;
    }

    addBtn.disabled = true;
    addBtn.textContent = "查询中…";
    setAddStatus("正在查询维基百科本人照片…");

    try {
      let found = await fetchWikipediaPortrait(query);
      if (!found) {
        setAddStatus("未查到维基本人照片，正在用 iTunes 专辑封面兜底…");
        found = await fetchItunesAlbumFallback(query);
      }

      if (!found) {
        setAddStatus(`未找到「${query}」的照片或专辑封面，请尝试英文全名`, "error");
        return;
      }

      const newRapper = {
        id: makeUniqueId(query),
        name: query,
        photo: found.photo,
        remoteUrl: found.photo,
        source: found.source,
        isCustom: true
      };

      state.customRappers.push(newRapper);
      // 放到待排区最前面，方便用户一眼看到并直接拖走
      state.pool.unshift(newRapper.id);
      rebuildRapperMap();
      saveState();

      // 局部插入到待排区首位
      const emptyHint = poolListEl.querySelector(".pool-empty-hint");
      if (emptyHint) emptyHint.remove();
      poolListEl.prepend(createCardElement(newRapper));
      updateCounters();

      addInput.value = "";
      if (found.source === "wikipedia") {
        setAddStatus(`已添加「${newRapper.name}」（维基百科本人照片）`, "ok");
      } else {
        setAddStatus(`已添加「${newRapper.name}」（未查到维基本人照片，已用 iTunes 专辑封面兜底）`, "ok");
      }
      showToast(`已添加 ${newRapper.name}`);
    } catch (err) {
      console.error(err);
      setAddStatus("查询失败，请检查网络连接后重试", "error");
    } finally {
      addBtn.disabled = false;
      addBtn.textContent = "添加";
    }
  }

  // 把任意图片按 object-fit: cover + center 20% 精确裁成 240x240 正方形 DataURL，彻底避免 html2canvas 跨域空白与人像拉伸
  function cropImageToSquareDataUrl(imgEl) {
    const size = 240;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    const nw = imgEl.naturalWidth || imgEl.width;
    const nh = imgEl.naturalHeight || imgEl.height;
    if (!nw || !nh) {
      throw new Error("Image has zero dimensions");
    }

    const side = Math.min(nw, nh);
    const sx = (nw - side) / 2;
    const sy = Math.max(0, (nh - side) * 0.2);

    ctx.fillStyle = "#161616";
    ctx.fillRect(0, 0, size, size);
    ctx.drawImage(imgEl, sx, sy, side, side, 0, 0, size, size);
    return canvas.toDataURL("image/png");
  }

  function loadImageAsDataUrl(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      if (/^https?:\/\//i.test(url)) {
        img.crossOrigin = "anonymous";
      }
      img.onload = () => {
        try {
          resolve(cropImageToSquareDataUrl(img));
        } catch (err) {
          reject(err);
        }
      };
      img.onerror = () => reject(new Error("Image load failed"));
      img.src = url;
    });
  }

  async function fetchBlobToDataUrl(url) {
    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      return await loadImageAsDataUrl(objectUrl);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  async function resolveCardSquareDataUrl(rapper) {
    const cacheKey = `${rapper.id}::${rapper.photo}`;
    if (dataUrlCache.has(cacheKey)) {
      return dataUrlCache.get(cacheKey);
    }

    // 1. 优先复用页面上已加载完成的 <img>（零额外请求）
    const liveCard = document.querySelector(`.rapper-card[data-id="${CSS.escape(rapper.id)}"] img`);
    if (liveCard && liveCard.complete && liveCard.naturalWidth > 0) {
      try {
        const d = cropImageToSquareDataUrl(liveCard);
        dataUrlCache.set(cacheKey, d);
        return d;
      } catch (_) {
        // 如果原图因跨域污染无法直接读像素，继续下面兜底
      }
    }

    // 2. 带 crossOrigin 直接加载原图
    try {
      const d = await loadImageAsDataUrl(rapper.photo);
      dataUrlCache.set(cacheKey, d);
      return d;
    } catch (_) {
      // 继续尝试 fetch blob
    }

    // 3. 通过 fetch(mode: 'cors') 转 Blob 再裁切
    try {
      const d = await fetchBlobToDataUrl(rapper.photo);
      dataUrlCache.set(cacheKey, d);
      return d;
    } catch (_) {
      // 继续尝试跨域图片代理兜底（仅对外部 URL）
    }

    // 4. 外部无 CORS 头图片的公共图片代理兜底
    if (/^https?:\/\//i.test(rapper.photo)) {
      try {
        const proxyUrl =
          "https://images.weserv.nl/?url=" +
          encodeURIComponent(rapper.photo.replace(/^https?:\/\//i, "")) +
          "&w=240&h=240&fit=cover&a=top&output=png";
        const d = await loadImageAsDataUrl(proxyUrl);
        dataUrlCache.set(cacheKey, d);
        return d;
      } catch (_) {
        // 最终走姓名首字母占位图，绝不留空白
      }
    }

    const fallback = createFallbackAvatarDataUrl(rapper.name);
    dataUrlCache.set(cacheKey, fallback);
    return fallback;
  }

  // 构建 1080px 高清导出舞台并导出 PNG
  async function handleExportPng() {
    if (typeof window.html2canvas !== "function") {
      showToast("导出库 html2canvas 未加载，请刷新重试");
      return;
    }

    exportBtn.disabled = true;
    const origText = exportBtn.textContent;
    exportBtn.textContent = "生成中…";

    let stage = null;
    try {
      const boardTitle = (titleInput && titleInput.value ? titleInput.value : DEFAULT_TITLE).trim() || DEFAULT_TITLE;

      // 收集已排入 10 个档位的全部歌手并并发转成正方形 DataURL
      const rankedIds = [];
      TIERS.forEach((t) => {
        state.tiers[t.id].forEach((id) => rankedIds.push(id));
      });

      const resolvedMap = new Map();
      await Promise.all(
        rankedIds.map(async (id) => {
          const r = rapperMap.get(id);
          if (!r) return;
          const dataUrl = await resolveCardSquareDataUrl(r);
          resolvedMap.set(id, dataUrl);
        })
      );

      // 搭建离屏 1080px 舞台（无标题，直接完整呈现 10 档分级表）
      stage = document.createElement("div");
      stage.className = "export-stage";

      if (titleInput) {
        const titleEl = document.createElement("h1");
        titleEl.className = "export-stage-title";
        titleEl.textContent = boardTitle;
        stage.appendChild(titleEl);
      }

      const boardEl = document.createElement("div");
      boardEl.className = "export-stage-board";

      TIERS.forEach((t) => {
        const row = document.createElement("div");
        row.className = "export-stage-row";

        const label = document.createElement("div");
        label.className = "export-stage-label" + (t.isLong ? " export-stage-label--long" : "");
        label.style.backgroundColor = t.color;
        label.textContent = t.label;
        row.appendChild(label);

        const zone = document.createElement("div");
        zone.className = "export-stage-zone";

        state.tiers[t.id].forEach((id) => {
          const rapper = rapperMap.get(id);
          if (!rapper) return;
          const card = document.createElement("div");
          card.className = "export-stage-card";

          const img = document.createElement("img");
          img.src = resolvedMap.get(id) || createFallbackAvatarDataUrl(rapper.name);
          img.alt = rapper.name;
          card.appendChild(img);

          const nameEl = document.createElement("div");
          nameEl.className = "export-stage-card-name";
          nameEl.textContent = rapper.name;
          card.appendChild(nameEl);

          zone.appendChild(card);
        });

        row.appendChild(zone);
        boardEl.appendChild(row);
      });

      stage.appendChild(boardEl);

      const footer = document.createElement("div");
      footer.className = "export-stage-footer";
      footer.innerHTML = `<span>已排 ${rankedIds.length} / ${rapperMap.size} 位</span><span>从夯到拉 · 榜单图</span>`;
      stage.appendChild(footer);

      document.body.appendChild(stage);

      // 等待离屏内联 dataURL 图片全部解码完毕
      const stageImgs = Array.from(stage.querySelectorAll("img"));
      await Promise.all(
        stageImgs.map(
          (img) =>
            img.complete ||
            new Promise((resolve) => {
              img.onload = resolve;
              img.onerror = resolve;
            })
        )
      );

      // scale: 1.5 -> 1080 * 1.5 = 1620px 宽，足够清晰发抖音
      const canvas = await window.html2canvas(stage, {
        width: 1080,
        windowWidth: 1200,
        scale: 1.5,
        backgroundColor: "#f4f3ef",
        useCORS: true,
        allowTaint: false,
        logging: false
      });

      const pngDataUrl = canvas.toDataURL("image/png");
      const safeFileName =
        boardTitle.replace(/[\\/:*?"<>|]+/g, "").trim() || DEFAULT_TITLE;

      exportPreviewImg.src = pngDataUrl;
      exportDownloadLink.href = pngDataUrl;
      exportDownloadLink.download = `${safeFileName}.png`;
      exportMeta.textContent = `尺寸 ${canvas.width} × ${canvas.height} px · 可直接发抖音`;
      exportModal.hidden = false;

      // 自动触发一次下载（桌面端和支持的手机浏览器直接保存）
      const autoLink = document.createElement("a");
      autoLink.href = pngDataUrl;
      autoLink.download = `${safeFileName}.png`;
      document.body.appendChild(autoLink);
      autoLink.click();
      autoLink.remove();

      showToast("高清 PNG 已生成");
    } catch (err) {
      console.error("导出 PNG 失败：", err);
      showToast("导出失败，请重试");
    } finally {
      if (stage && stage.parentNode) {
        stage.remove();
      }
      exportBtn.disabled = false;
      exportBtn.textContent = origText;
    }
  }

  // 事件绑定
  function bindEvents() {
    if (titleInput) {
      titleInput.addEventListener("input", () => {
        state.title = titleInput.value.trim() || DEFAULT_TITLE;
        document.title = state.title;
        saveState();
      });

      titleInput.addEventListener("blur", () => {
        if (!titleInput.value.trim()) {
          titleInput.value = DEFAULT_TITLE;
          state.title = DEFAULT_TITLE;
          document.title = DEFAULT_TITLE;
          saveState();
        }
      });

      titleInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          titleInput.blur();
        }
      });
    }

    if (editTitleBtn && titleInput) {
      editTitleBtn.addEventListener("click", () => {
        titleInput.focus();
        titleInput.select();
      });
    }

    addForm.addEventListener("submit", handleAddRapper);

    resetBtn.addEventListener("click", () => {
      confirmModal.hidden = false;
    });

    confirmCancel.addEventListener("click", () => {
      confirmModal.hidden = true;
    });

    confirmModal.addEventListener("click", (e) => {
      if (e.target === confirmModal) confirmModal.hidden = true;
    });

    confirmOk.addEventListener("click", () => {
      const allIds = [];
      TIERS.forEach((t) => {
        state.tiers[t.id] = [];
      });
      // 保留所有自定义歌手和预置歌手，全部归回待排区
      state.customRappers.forEach((r) => allIds.push(r.id));
      (window.PRESET_RAPPERS || []).forEach((r) => allIds.push(r.id));
      state.pool = allIds;
      saveState();
      renderAll();
      confirmModal.hidden = true;
      showToast("已清空排位，全部放回待排区");
    });

    exportBtn.addEventListener("click", handleExportPng);

    exportClose.addEventListener("click", () => {
      exportModal.hidden = true;
    });

    exportModal.addEventListener("click", (e) => {
      if (e.target === exportModal) exportModal.hidden = true;
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        confirmModal.hidden = true;
        exportModal.hidden = true;
      }
    });
  }

  // 初始化
  loadState();
  renderAll();
  syncCardSize();
  window.addEventListener("resize", syncCardSize);
  initSortable();
  bindEvents();
})();
