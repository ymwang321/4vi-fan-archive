// ===== fan-archive-static 核心脚本 =====
// 纯原生 JS，不依赖框架。所有数据来自 data/*.json。

(function () {
  'use strict';

  const site = {};

  // ---------- 数据加载 ----------
  async function loadJSON(path) {
    const res = await fetch(path);
    if (!res.ok) throw new Error('加载失败 ' + path);
    return res.json();
  }

  function parseDate(s) {
    if (!s) return null;
    const parts = s.split('-').map(function (p) { return parseInt(p, 10); });
    if (parts.length !== 3 || parts.some(function (n) { return isNaN(n); })) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function sortByDateDesc(items) {
    return items.slice().sort(function (a, b) {
      const da = parseDate(a.date), db = parseDate(b.date);
      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;
      return db - da;
    });
  }

  // 升序：时间越远越靠前
  function sortByDateAsc(items) {
    return items.slice().sort(function (a, b) {
      const da = parseDate(a.date), db = parseDate(b.date);
      if (!da && !db) return 0;
      if (!da) return 1;
      if (!db) return -1;
      return da - db;
    });
  }

  function cleanUrl(u) {
    if (!u) return '';
    return u.trim();
  }

  // ---------- 首页 ----------
  site.initHome = async function () {
    const [materials, photos] = await Promise.all([
      loadJSON('data/materials.json').catch(function () { return []; }),
      loadJSON('data/photos.json').catch(function () { return []; })
    ]);

    // 最近收录：按日期倒序取前 8 条
    const latest = sortByDateDesc(materials).slice(0, 8);
    const list = document.getElementById('homeLatest');
    if (list && latest.length) {
      list.innerHTML = latest.map(function (m, i) {
        const url = cleanUrl(m.url);
        return (
          '<li>' +
            '<a href="' + url + '" target="_blank" rel="noopener noreferrer">' +
              '<span class="latest-index">' + String(i + 1).padStart(2, '0') + '</span>' +
              '<span class="latest-body">' +
                '<strong>' + escapeHtml(m.title || '') + '</strong>' +
                '<span>' + escapeHtml((m.category || '') + (m.date ? ' · ' + m.date : '')) + '</span>' +
              '</span>' +
              '<span class="latest-arrow" aria-hidden="true">↗</span>' +
            '</a>' +
          '</li>'
        );
      }).join('');
    }

    // 照片预览（entry-mosaic）：取前 3 张
    const mosaic = document.getElementById('homePreview');
    if (mosaic && photos.length) {
      mosaic.innerHTML = photos.slice(0, 3).map(function (p) {
        return '<img src="' + p.imageUrl + '" alt="" loading="lazy" onerror="this.style.display=\'none\'">';
      }).join('');
    }
  };

  // ---------- 考古区 ----------
  site.initArchive = async function () {
    const materials = await loadJSON('data/materials.json').catch(function () { return []; });
    const params = new URLSearchParams(location.search);
    const activeTag = params.get('tag');
    renderArchive(materials, activeTag);
  };

  function renderArchive(materials, activeTag) {
    const filtersEl = document.getElementById('archiveFilters');
    const listEl = document.getElementById('archiveList');
    const emptyEl = document.getElementById('archiveEmpty');

    // 自动提取分类（按出现顺序去重）
    const cats = [];
    const seen = {};
    materials.forEach(function (m) {
      const c = m.category;
      if (c && !seen[c]) { seen[c] = 1; cats.push(c); }
    });

    const counts = {};
    counts['全部'] = materials.length;
    cats.forEach(function (c) {
      counts[c] = materials.filter(function (m) { return m.category === c; }).length;
    });

    // 渲染筛选按钮
    filtersEl.innerHTML = '<a class="chip' + (!activeTag ? ' is-active' : '') + '" href="archive.html">全部 <span class="chip-count">' + counts['全部'] + '</span></a>' +
      cats.map(function (c) {
        return '<a class="chip' + (activeTag === c ? ' is-active' : '') + '" href="archive.html?tag=' + encodeURIComponent(c) + '">' +
          escapeHtml(c) + ' <span class="chip-count">' + counts[c] + '</span></a>';
      }).join('');

    // 筛选
    const items = activeTag ? materials.filter(function (m) { return m.category === activeTag; }) : materials;
    const sorted = sortByDateAsc(items);

    if (!sorted.length) {
      listEl.innerHTML = '';
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    listEl.innerHTML = sorted.map(function (m) {
      const url = cleanUrl(m.url);
      const linksHtml = (m.links && m.links.length)
        ? '<div class="extra-links">' + m.links.map(function (l) {
            return '<a href="' + cleanUrl(l.url) + '" target="_blank" rel="noopener noreferrer">' +
              '<span>' + escapeHtml(l.label || '') + '</span><span aria-hidden="true">↗</span></a>';
          }).join('') + '</div>'
        : '';
      const linkBtn = url
        ? '<a class="material-go" href="' + url + '" target="_blank" rel="noopener noreferrer">去看 ↗</a>'
        : '';
      return (
        '<article class="material" data-category="' + escapeAttr(m.category || '') + '">' +
          '<div class="material-main">' +
            '<span class="tag">' + escapeHtml(m.category || '') + '</span>' +
            '<h2>' + escapeHtml(m.title || '') + '</h2>' +
            (m.summary ? '<p>' + escapeHtml(m.summary) + '</p>' : '') +
            linksHtml +
          '</div>' +
          '<div class="material-side">' +
            (m.date ? '<time>' + escapeHtml(m.date) + '</time>' : '') +
            linkBtn +
          '</div>' +
        '</article>'
      );
    }).join('');
  }

  // ---------- 照片区 ----------
  site.initPhotos = async function () {
    const photos = await loadJSON('data/photos.json').catch(function () { return []; });
    const params = new URLSearchParams(location.search);
    const activeTag = params.get('tag');
    renderPhotos(photos, activeTag);
    initLightbox();
  };

  function renderPhotos(photos, activeTag) {
    const filtersEl = document.getElementById('photoFilters');
    const galleryEl = document.getElementById('photoGallery');
    const emptyEl = document.getElementById('photoEmpty');

    const cats = [];
    const seen = {};
    photos.forEach(function (p) {
      const c = p.category;
      if (c && !seen[c]) { seen[c] = 1; cats.push(c); }
    });

    const counts = {};
    counts['全部'] = photos.length;
    cats.forEach(function (c) {
      counts[c] = photos.filter(function (p) { return p.category === c; }).length;
    });

    filtersEl.innerHTML = '<a class="chip' + (!activeTag ? ' is-active' : '') + '" href="photos.html">全部 <span class="chip-count">' + counts['全部'] + '</span></a>' +
      cats.map(function (c) {
        return '<a class="chip' + (activeTag === c ? ' is-active' : '') + '" href="photos.html?tag=' + encodeURIComponent(c) + '">' +
          escapeHtml(c) + ' <span class="chip-count">' + counts[c] + '</span></a>';
      }).join('');

    const items = activeTag ? photos.filter(function (p) { return p.category === activeTag; }) : photos;

    if (!items.length) {
      galleryEl.innerHTML = '';
      emptyEl.hidden = false;
      return;
    }
    emptyEl.hidden = true;

    galleryEl.innerHTML = items.map(function (p, idx) {
      const realIndex = photos.indexOf(p);   // 在完整 photos 里的真实位置
      return (
        '<button type="button" class="photo-card" ' +
          'data-full="' + escapeAttr(p.imageUrl || '') + '" ' +
          'data-title="' + escapeAttr(p.title || '') + '" ' +
          'data-desc="' + escapeAttr(p.description || '') + '" ' +
          'data-category="' + escapeAttr(p.category || '') + '" ' +
          'data-real="' + realIndex + '" ' +
          'aria-label="放大预览：' + escapeAttr(p.title || '') + '">' +
          '<img src="' + escapeAttr(p.imageUrl || '') + '" alt="' + escapeAttr(p.title || '') + '" loading="lazy">' +
          '<span class="photo-veil">' +
            '<span class="photo-title">' + escapeHtml(p.title || '') + '</span>' +
            '<span class="photo-cat">' + escapeHtml(p.category || '') + '</span>' +
          '</span>' +
        '</button>'
      );
    }).join('');
  }

  // ---------- 灯箱 ----------
  function initLightbox() {
    var cards = Array.prototype.slice.call(document.querySelectorAll('.photo-card'));
    var lightbox = document.getElementById('lightbox');
    if (!cards.length || !lightbox) return;

    var img = document.getElementById('lbImage');
    var title = document.getElementById('lbTitle');
    var meta = document.getElementById('lbMeta');
    var desc = document.getElementById('lbDesc');
    var stage = lightbox.querySelector('.lb-stage');
    var current = 0;

    cards.forEach(function (card, idx) {
      card.addEventListener('click', function () { open(idx); });
    });

    function render(idx) {
      var card = cards[idx];
      var full = card.dataset.full || '';
      img.src = full;
      img.alt = card.dataset.title || '';
      title.textContent = card.dataset.title || '';
      meta.textContent = (card.dataset.category || '') + ' · ' + (idx + 1) + ' / ' + cards.length;

      var d = card.dataset.desc || '';
      desc.textContent = d;
      desc.style.display = d ? '' : 'none';

      stage.classList.remove('is-fresh');
      void stage.offsetWidth;
      stage.classList.add('is-fresh');
    }

    function open(idx) {
      current = idx;
      render(current);
      lightbox.hidden = false;
      lightbox.setAttribute('aria-hidden', 'false');
      document.body.classList.add('no-scroll');
      document.getElementById('lbClose').focus();
    }

    function close() {
      lightbox.hidden = true;
      lightbox.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('no-scroll');
      if (cards[current]) cards[current].focus();
    }

    function step(delta) {
      current = (current + delta + cards.length) % cards.length;
      render(current);
    }

    document.getElementById('lbClose').addEventListener('click', close);
    document.getElementById('lbPrev').addEventListener('click', function (e) { e.stopPropagation(); step(-1); });
    document.getElementById('lbNext').addEventListener('click', function (e) { e.stopPropagation(); step(1); });
    lightbox.addEventListener('click', function (e) { if (e.target === lightbox) close(); });

    document.addEventListener('keydown', function (e) {
      if (lightbox.hidden) return;
      if (e.key === 'Escape') close();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    });

    var touchStartX = 0, touchStartY = 0;
    lightbox.addEventListener('touchstart', function (e) {
      touchStartX = e.changedTouches[0].clientX;
      touchStartY = e.changedTouches[0].clientY;
    }, { passive: true });
    lightbox.addEventListener('touchend', function (e) {
      var dx = e.changedTouches[0].clientX - touchStartX;
      var dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        step(dx < 0 ? 1 : -1);
      }
    }, { passive: true });
  }

  // ---------- 工具 ----------
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c];
    });
  }
  function escapeAttr(s) { return escapeHtml(s); }

  window.site = site;
})();
