(function () {
  'use strict';

  const STORAGE_KEY = 'kline_data';
  const MA_SETTINGS_KEY = 'kline_ma_settings';

  const COLORS = {
    up: '#ef5350',
    down: '#26a69a',
    grid: '#333',
    text: '#888',
    ma5: '#ffb74d',
    ma10: '#64b5f6',
    ma20: '#ba68c8',
    bg: '#16213e'
  };

  let state = {
    data: [],
    maSettings: { ma5: true, ma10: true, ma20: true },
    hoverIndex: -1
  };

  const canvas = document.getElementById('chart');
  const ctx = canvas.getContext('2d');
  const tooltip = document.getElementById('tooltip');
  const addForm = document.getElementById('addForm');
  const dataList = document.getElementById('dataList');
  const exportBtn = document.getElementById('exportBtn');
  const importInput = document.getElementById('importInput');
  const clearBtn = document.getElementById('clearBtn');
  const dateInput = document.getElementById('date');

  const chartPadding = { top: 40, right: 60, bottom: 50, left: 60 };

  function init() {
    loadFromStorage();
    setupEventListeners();
    setDefaultDate();
    resizeCanvas();
    render();
    window.addEventListener('resize', () => {
      resizeCanvas();
      render();
    });
  }

  function setDefaultDate() {
    const today = new Date();
    const yyyy = today.getFullYear();
    const mm = String(today.getMonth() + 1).padStart(2, '0');
    const dd = String(today.getDate()).padStart(2, '0');
    dateInput.value = `${yyyy}-${mm}-${dd}`;
  }

  function loadFromStorage() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        state.data = JSON.parse(saved);
        sortData();
      }
    } catch (e) {
      state.data = [];
    }
    try {
      const maSaved = localStorage.getItem(MA_SETTINGS_KEY);
      if (maSaved) {
        state.maSettings = JSON.parse(maSaved);
        document.getElementById('ma5').checked = state.maSettings.ma5;
        document.getElementById('ma10').checked = state.maSettings.ma10;
        document.getElementById('ma20').checked = state.maSettings.ma20;
      }
    } catch (e) {
      // use defaults
    }
  }

  function saveToStorage() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
    localStorage.setItem(MA_SETTINGS_KEY, JSON.stringify(state.maSettings));
  }

  function sortData() {
    state.data.sort((a, b) => new Date(a.date) - new Date(b.date));
  }

  function setupEventListeners() {
    addForm.addEventListener('submit', handleAdd);
    exportBtn.addEventListener('click', handleExport);
    importInput.addEventListener('change', handleImport);
    clearBtn.addEventListener('click', handleClear);

    document.getElementById('ma5').addEventListener('change', (e) => {
      state.maSettings.ma5 = e.target.checked;
      saveToStorage();
      render();
    });
    document.getElementById('ma10').addEventListener('change', (e) => {
      state.maSettings.ma10 = e.target.checked;
      saveToStorage();
      render();
    });
    document.getElementById('ma20').addEventListener('change', (e) => {
      state.maSettings.ma20 = e.target.checked;
      saveToStorage();
      render();
    });

    canvas.addEventListener('mousemove', handleMouseMove);
    canvas.addEventListener('mouseleave', handleMouseLeave);
  }

  function handleAdd(e) {
    e.preventDefault();
    const date = document.getElementById('date').value;
    const open = parseFloat(document.getElementById('open').value);
    const high = parseFloat(document.getElementById('high').value);
    const low = parseFloat(document.getElementById('low').value);
    const close = parseFloat(document.getElementById('close').value);

    if (!date || isNaN(open) || isNaN(high) || isNaN(low) || isNaN(close)) {
      alert('请填写完整且有效的数据');
      return;
    }

    if (high < Math.max(open, close) || low > Math.min(open, close)) {
      alert('最高价必须 ≥ 开盘/收盘价，最低价必须 ≤ 开盘/收盘价');
      return;
    }

    const existing = state.data.findIndex(d => d.date === date);
    if (existing >= 0) {
      if (!confirm('该日期已存在，是否覆盖？')) return;
      state.data[existing] = { date, open, high, low, close };
    } else {
      state.data.push({ date, open, high, low, close });
    }

    sortData();
    saveToStorage();
    addForm.reset();
    setDefaultDate();
    render();
  }

  function handleDelete(index) {
    if (!confirm('确定删除这条数据？')) return;
    state.data.splice(index, 1);
    saveToStorage();
    state.hoverIndex = -1;
    render();
  }

  function handleExport() {
    if (state.data.length === 0) {
      alert('没有数据可导出');
      return;
    }
    const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kline_data_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function handleImport(e) {
    const file = e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const imported = JSON.parse(ev.target.result);
        if (!Array.isArray(imported)) throw new Error('格式错误');
        const valid = imported.every(d =>
          d.date && !isNaN(d.open) && !isNaN(d.high) && !isNaN(d.low) && !isNaN(d.close)
        );
        if (!valid) throw new Error('数据格式不正确');
        if (confirm(`导入 ${imported.length} 条数据？将覆盖现有数据。`)) {
          state.data = imported;
          sortData();
          saveToStorage();
          render();
        }
      } catch (err) {
        alert('导入失败：' + err.message);
      }
      e.target.value = '';
    };
    reader.readAsText(file);
  }

  function handleClear() {
    if (state.data.length === 0) return;
    if (!confirm('确定清空所有数据？此操作不可恢复。')) return;
    state.data = [];
    saveToStorage();
    state.hoverIndex = -1;
    render();
  }

  function handleMouseMove(e) {
    if (state.data.length === 0) {
      state.hoverIndex = -1;
      updateTooltip();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const mouseX = e.clientX - rect.left;
    const dim = getChartDimensions();
    const candleWidth = dim.chartWidth / state.data.length;
    const index = Math.floor((mouseX - chartPadding.left) / candleWidth);
    if (index >= 0 && index < state.data.length) {
      state.hoverIndex = index;
    } else {
      state.hoverIndex = -1;
    }
    updateTooltip();
    render();
  }

  function handleMouseLeave() {
    state.hoverIndex = -1;
    updateTooltip();
    render();
  }

  function updateTooltip() {
    if (state.hoverIndex < 0 || state.hoverIndex >= state.data.length) {
      tooltip.className = 'tooltip';
      tooltip.textContent = '鼠标悬停在K线上查看详情';
      return;
    }
    const d = state.data[state.hoverIndex];
    const change = d.close - d.open;
    const changePct = ((change / d.open) * 100).toFixed(2);
    const cls = change >= 0 ? 'up' : 'down';
    const sign = change >= 0 ? '+' : '';
    tooltip.className = 'tooltip active';
    tooltip.innerHTML = `
      <div><strong>${d.date}</strong></div>
      <div>开: ${d.open.toFixed(2)} | 高: ${d.high.toFixed(2)} | 低: ${d.low.toFixed(2)} | 收: ${d.close.toFixed(2)}</div>
      <div class="${cls}">涨跌: ${sign}${change.toFixed(2)} (${sign}${changePct}%)</div>
    `;
  }

  function calculateMA(period) {
    const result = [];
    for (let i = 0; i < state.data.length; i++) {
      if (i < period - 1) {
        result.push(null);
      } else {
        let sum = 0;
        for (let j = i - period + 1; j <= i; j++) {
          sum += state.data[j].close;
        }
        result.push(sum / period);
      }
    }
    return result;
  }

  function resizeCanvas() {
    const parent = canvas.parentElement;
    const rect = parent.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = (rect.width - 30) * dpr;
    canvas.height = (rect.height - 30) * dpr;
    canvas.style.width = (rect.width - 30) + 'px';
    canvas.style.height = (rect.height - 30) + 'px';
    ctx.scale(dpr, dpr);
  }

  function getChartDimensions() {
    const dpr = window.devicePixelRatio || 1;
    return {
      width: canvas.width / dpr,
      height: canvas.height / dpr,
      chartWidth: (canvas.width / dpr) - chartPadding.left - chartPadding.right,
      chartHeight: (canvas.height / dpr) - chartPadding.top - chartPadding.bottom
    };
  }

  function render() {
    renderDataList();
    renderChart();
    updateTooltip();
  }

  function renderDataList() {
    if (state.data.length === 0) {
      dataList.innerHTML = '<div class="empty">暂无数据，请在上方添加</div>';
      return;
    }
    const reversed = [...state.data].reverse();
    dataList.innerHTML = reversed.map((d, i) => {
      const realIndex = state.data.length - 1 - i;
      const change = d.close - d.open;
      const cls = change >= 0 ? 'up' : 'down';
      const sign = change >= 0 ? '+' : '';
      return `
        <div class="data-item">
          <div class="info">
            <div class="date">${d.date}</div>
            <div class="prices">
              O:${d.open.toFixed(2)} H:${d.high.toFixed(2)} L:${d.low.toFixed(2)} C:${d.close.toFixed(2)}
              <span class="${cls}">(${sign}${change.toFixed(2)})</span>
            </div>
          </div>
          <button class="delete-btn" data-index="${realIndex}">删除</button>
        </div>
      `;
    }).join('');

    dataList.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.getAttribute('data-index'));
        handleDelete(idx);
      });
    });
  }

  function renderChart() {
    const dim = getChartDimensions();

    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, dim.width, dim.height);

    if (state.data.length === 0) {
      ctx.fillStyle = COLORS.text;
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('暂无数据，请在左侧添加K线数据', dim.width / 2, dim.height / 2);
      return;
    }

    let minPrice = Infinity;
    let maxPrice = -Infinity;
    state.data.forEach(d => {
      if (d.low < minPrice) minPrice = d.low;
      if (d.high > maxPrice) maxPrice = d.high;
    });

    const ma5 = calculateMA(5);
    const ma10 = calculateMA(10);
    const ma20 = calculateMA(20);

    if (state.maSettings.ma5) ma5.forEach(v => { if (v !== null) { if (v < minPrice) minPrice = v; if (v > maxPrice) maxPrice = v; } });
    if (state.maSettings.ma10) ma10.forEach(v => { if (v !== null) { if (v < minPrice) minPrice = v; if (v > maxPrice) maxPrice = v; } });
    if (state.maSettings.ma20) ma20.forEach(v => { if (v !== null) { if (v < minPrice) minPrice = v; if (v > maxPrice) maxPrice = v; } });

    const priceRange = maxPrice - minPrice;
    const padding = priceRange * 0.05;
    minPrice -= padding;
    maxPrice += padding;

    drawGrid(dim, minPrice, maxPrice);
    drawCandles(dim, minPrice, maxPrice);

    if (state.maSettings.ma5) drawMA(dim, ma5, COLORS.ma5, minPrice, maxPrice);
    if (state.maSettings.ma10) drawMA(dim, ma10, COLORS.ma10, minPrice, maxPrice);
    if (state.maSettings.ma20) drawMA(dim, ma20, COLORS.ma20, minPrice, maxPrice);

    drawLegend(dim);

    if (state.hoverIndex >= 0) {
      drawHoverLine(dim, state.hoverIndex, minPrice, maxPrice);
    }
  }

  function drawGrid(dim, minPrice, maxPrice) {
    const priceStep = (maxPrice - minPrice) / 5;

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 0.5;

    for (let i = 0; i <= 5; i++) {
      const y = chartPadding.top + (dim.chartHeight / 5) * i;
      ctx.beginPath();
      ctx.moveTo(chartPadding.left, y);
      ctx.lineTo(chartPadding.left + dim.chartWidth, y);
      ctx.stroke();

      const price = maxPrice - priceStep * i;
      ctx.fillStyle = COLORS.text;
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(price.toFixed(2), chartPadding.left - 5, y + 4);
      ctx.textAlign = 'left';
      ctx.fillText(price.toFixed(2), chartPadding.left + dim.chartWidth + 5, y + 4);
    }

    const n = state.data.length;
    const dateStep = Math.max(1, Math.floor(n / 8));
    ctx.textAlign = 'center';
    for (let i = 0; i < n; i += dateStep) {
      const x = chartPadding.left + (dim.chartWidth / n) * (i + 0.5);
      ctx.beginPath();
      ctx.moveTo(x, chartPadding.top + dim.chartHeight);
      ctx.lineTo(x, chartPadding.top + dim.chartHeight + 5);
      ctx.stroke();
      ctx.fillText(state.data[i].date.slice(5), x, chartPadding.top + dim.chartHeight + 20);
    }
  }

  function drawCandles(dim, minPrice, maxPrice) {
    const n = state.data.length;
    const candleWidth = dim.chartWidth / n;
    const bodyWidth = Math.max(2, candleWidth * 0.7);

    const priceToY = (price) => {
      return chartPadding.top + dim.chartHeight - ((price - minPrice) / (maxPrice - minPrice)) * dim.chartHeight;
    };

    state.data.forEach((d, i) => {
      const x = chartPadding.left + candleWidth * i + candleWidth / 2;
      const isUp = d.close >= d.open;
      const color = isUp ? COLORS.up : COLORS.down;

      const highY = priceToY(d.high);
      const lowY = priceToY(d.low);
      const openY = priceToY(d.open);
      const closeY = priceToY(d.close);

      const bodyTop = Math.min(openY, closeY);
      const bodyBottom = Math.max(openY, closeY);
      const bodyHeight = Math.max(1, bodyBottom - bodyTop);

      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, highY);
      ctx.lineTo(x, lowY);
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.fillRect(x - bodyWidth / 2, bodyTop, bodyWidth, bodyHeight);

      if (i === state.hoverIndex) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.strokeRect(x - bodyWidth / 2 - 1, bodyTop - 1, bodyWidth + 2, bodyHeight + 2);
      }
    });
  }

  function drawMA(dim, maData, color, minPrice, maxPrice) {
    const n = state.data.length;
    const candleWidth = dim.chartWidth / n;

    const priceToY = (price) => {
      return chartPadding.top + dim.chartHeight - ((price - minPrice) / (maxPrice - minPrice)) * dim.chartHeight;
    };

    ctx.strokeStyle = color;
    ctx.lineWidth = 1.5;

    let pathStarted = false;
    ctx.beginPath();

    for (let i = 0; i < n; i++) {
      if (maData[i] === null) {
        if (pathStarted) {
          ctx.stroke();
          ctx.beginPath();
          pathStarted = false;
        }
        continue;
      }
      const x = chartPadding.left + candleWidth * i + candleWidth / 2;
      const y = priceToY(maData[i]);
      if (!pathStarted) {
        ctx.moveTo(x, y);
        pathStarted = true;
      } else {
        ctx.lineTo(x, y);
      }
    }

    if (pathStarted) {
      ctx.stroke();
    }
  }

  function drawLegend(dim) {
    const items = [];
    if (state.maSettings.ma5) items.push({ label: 'MA5', color: COLORS.ma5 });
    if (state.maSettings.ma10) items.push({ label: 'MA10', color: COLORS.ma10 });
    if (state.maSettings.ma20) items.push({ label: 'MA20', color: COLORS.ma20 });

    if (items.length === 0) return;

    let x = chartPadding.left + 10;
    const y = 15;

    ctx.font = '12px sans-serif';
    ctx.textAlign = 'left';

    items.forEach(item => {
      ctx.fillStyle = item.color;
      ctx.fillRect(x, y - 8, 12, 2);
      ctx.fillStyle = '#fff';
      ctx.fillText(item.label, x + 16, y);
      x += 60;
    });
  }

  function drawHoverLine(dim, index, minPrice, maxPrice) {
    const n = state.data.length;
    const candleWidth = dim.chartWidth / n;
    const x = chartPadding.left + candleWidth * index + candleWidth / 2;

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, chartPadding.top);
    ctx.lineTo(x, chartPadding.top + dim.chartHeight);
    ctx.stroke();
    ctx.setLineDash([]);

    const d = state.data[index];
    const labels = [
      { text: d.date, color: '#fff' }
    ];

    if (state.maSettings.ma5) {
      const ma5 = calculateMA(5);
      if (ma5[index] !== null) labels.push({ text: `MA5: ${ma5[index].toFixed(2)}`, color: COLORS.ma5 });
    }
    if (state.maSettings.ma10) {
      const ma10 = calculateMA(10);
      if (ma10[index] !== null) labels.push({ text: `MA10: ${ma10[index].toFixed(2)}`, color: COLORS.ma10 });
    }
    if (state.maSettings.ma20) {
      const ma20 = calculateMA(20);
      if (ma20[index] !== null) labels.push({ text: `MA20: ${ma20[index].toFixed(2)}`, color: COLORS.ma20 });
    }

    const tooltipX = x + 10;
    let tooltipY = chartPadding.top + 10;
    const maxTextWidth = Math.max(...labels.map(l => ctx.measureText(l.text).width)) + 20;
    const boxHeight = labels.length * 20 + 10;

    ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.fillRect(tooltipX, tooltipY, maxTextWidth, boxHeight);

    ctx.font = '11px sans-serif';
    ctx.textAlign = 'left';
    labels.forEach((label, i) => {
      ctx.fillStyle = label.color;
      ctx.fillText(label.text, tooltipX + 8, tooltipY + 16 + i * 20);
    });
  }

  init();
})();
