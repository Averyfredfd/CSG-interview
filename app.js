/* ============================================================
   app.js —— 面试系统主逻辑
   ============================================================ */
(function () {
  'use strict';

  var D = window.NG_DATA;
  var LS = {
    hist: 'ng_hist_v1',
    cfg: 'ng_cfg_v1',
    pf: 'ng_pf_v1',
    done: 'ng_done_v1'
  };

  // ---------- 扁平化分类 ----------
  var ALL = [];
  D.groups.forEach(function (g) {
    g.items.forEach(function (it) {
      ALL.push({
        code: it.code, name: it.name, count: it.count,
        questions: it.questions, template: it.template, group: g.name
      });
    });
  });
  var BY_CODE = {};
  ALL.forEach(function (a) { BY_CODE[a.code] = a; });

  var CORE_CODES = ['H1', 'H2', 'H3', 'H5', 'H6', 'H7', 'H8', 'H9',
    'T1', 'T2', 'T3', 'T4', 'P1', 'P2', 'P3',
    'S1', 'S2', 'S3', 'S4', 'M1', 'M2', 'M3', 'M4',
    'V1', 'V2', 'V3', 'V4'];

  var DIFF_LEVELS = {
    easy: { codes: CORE_CODES.slice(0, 14), desc: '第一轮：重点打磨结构与分点' },
    mid: { codes: CORE_CODES.slice(8), desc: '第二轮：加入观点、动机与压力题' },
    hard: { codes: ['H2', 'H3', 'H5', 'H6', 'H8', 'T1', 'T2', 'T3', 'T4',
      'P1', 'P2', 'P3', 'V2', 'V3', 'M3', 'M4'], desc: '第三轮：压力面，含质疑、突发与原则题' }
  };

  // ---------- DOM ----------
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    metaLine: $('metaLine'), setupPanel: $('setupPanel'), ivPanel: $('ivPanel'),
    reviewPanel: $('reviewPanel'), ivCat: $('ivCat'), ivProgress: $('ivProgress'),
    ivTimer: $('ivTimer'), qNo: $('qNo'), qText: $('qText'), qEssence: $('qEssence'),
    answerBox: $('answerBox'), ivWordCount: $('ivWordCount'), tplPanel: $('tplPanel'),
    bankList: $('bankList'), bankSearch: $('bankSearch'), bankFilter: $('bankFilter'),
    bankCount: $('bankCount'), tplList: $('tplList'), tplSearch: $('tplSearch'),
    tplCount: $('tplCount'), histList: $('histList'), histStats: $('histStats'),
    histCount: $('histCount'), customList: $('customList'), customCats: $('customCats'),
    reviewSummary: $('reviewSummary'), reviewList: $('reviewList'),
    modal: $('modal'), modalBody: $('modalBody'), toast: $('toast'),
    btnVoice: $('btnVoice'), voiceIcon: $('voiceIcon'), voiceLabel: $('voiceLabel'),
    voiceStatus: $('voiceStatus')
  };

  // ---------- 状态 ----------
  var state = {
    session: null,   // {list:[{cat,q}], idx, results:[]}
    timer: null,
    bankFilterCode: '',
    selectedCats: {},
    voice: { rec: null, on: false, baseText: '', finalText: '' }
  };

  // ---------- 存储 ----------
  function load(k, def) {
    try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; }
    catch (e) { return def; }
  }
  function save(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { }
  }
  function getHist() { return load(LS.hist, []); }
  function setHist(h) { save(LS.hist, h.slice(0, 300)); }
  function getDone() { return load(LS.done, {}); }
  function setDone(d) { save(LS.done, d); }

  function toast(msg, type) {
    els.toast.textContent = msg;
    els.toast.className = 'toast ' + (type || '');
    els.toast.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { els.toast.classList.add('hidden'); }, 2600);
  }

  // ---------- 初始化 ----------
  function init() {
    els.metaLine.textContent = '题库 ' + D.meta.total + ' 道 · 细分类型 ' + D.meta.templateCount +
      ' 类 · 规则评分离线可用';

    // tab
    document.querySelectorAll('.tab').forEach(function (t) {
      t.addEventListener('click', function () {
        document.querySelectorAll('.tab').forEach(function (x) { x.classList.remove('active'); });
        document.querySelectorAll('.view').forEach(function (x) { x.classList.remove('active'); });
        t.classList.add('active');
        $('view-' + t.dataset.view).classList.add('active');
        if (t.dataset.view === 'bank') renderBank();
        if (t.dataset.view === 'templates') renderTemplates();
        if (t.dataset.view === 'history') renderHistory();
      });
    });

    // 分类筛选下拉
    D.groups.forEach(function (g) {
      var og = document.createElement('optgroup');
      og.label = g.name;
      g.items.forEach(function (it) {
        var o = document.createElement('option');
        o.value = it.code;
        o.textContent = it.code + ' ' + it.name + '（' + it.count + '）';
        og.appendChild(o);
      });
      els.bankFilter.appendChild(og);
    });

    // 自选分类 chips
    D.groups.forEach(function (g) {
      var box = document.createElement('div');
      box.className = 'chipset';
      var lab = document.createElement('p');
      lab.className = 'hint';
      lab.style.margin = '8px 0 0';
      lab.textContent = g.name;
      els.customList.appendChild(lab);
      g.items.forEach(function (it) {
        if (!it.count) return;
        var c = document.createElement('div');
        c.className = 'chip';
        c.dataset.code = it.code;
        c.innerHTML = '<span class="code">' + it.code + '</span>' +
          '<span>' + esc(it.name.replace(/^[^\s]*\s*/, '')) + '</span>' +
          '<span class="n">' + it.count + '</span>';
        c.addEventListener('click', function () {
          state.selectedCats[it.code] = !state.selectedCats[it.code];
          c.classList.toggle('on', !!state.selectedCats[it.code]);
        });
        box.appendChild(c);
      });
      els.customList.appendChild(box);
    });

    $('optScope').addEventListener('change', function () {
      els.customCats.classList.toggle('hidden', this.value !== 'custom');
    });
    $('btnStart').addEventListener('click', function () { startSession(false); });
    $('btnQuick').addEventListener('click', function () { startSession(true); });
    $('btnSubmit').addEventListener('click', submitAnswer);
    $('btnSkip').addEventListener('click', function () { submitAnswer(true); });
    $('btnReveal').addEventListener('click', revealTemplate);
    $('btnVoice').addEventListener('click', startVoice);
    $('voiceErrX').addEventListener('click', hideVoiceErr);
    $('voiceErrGo').addEventListener('click', function () {
      stopVoice();
      document.querySelector('.tab[data-view=settings]').click();
    });
    $('btnRestart').addEventListener('click', function () { startSession(false); });
    $('btnBackSetup').addEventListener('click', function () {
      els.reviewPanel.classList.add('hidden');
      els.setupPanel.classList.remove('hidden');
    });

    els.answerBox.addEventListener('input', function () {
      els.ivWordCount.textContent = Scorer.cnLen(this.value) + ' 字';
    });
    els.answerBox.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submitAnswer(); }
    });

    els.bankSearch.addEventListener('input', renderBank);
    els.bankFilter.addEventListener('change', function () {
      state.bankFilterCode = this.value; renderBank();
    });
    els.tplSearch.addEventListener('input', renderTemplates);

    $('btnSaveCfg').addEventListener('click', saveCfg);
    $('btnTestAI').addEventListener('click', testAI);
    $('btnTestAsr').addEventListener('click', testAsr);
    $('optVoice').addEventListener('change', applyVoiceCfg);
    $('btnSavePf').addEventListener('click', savePf);
    $('btnClearHist').addEventListener('click', function () {
      if (confirm('确定清空全部练习记录？')) { setHist([]); renderHistory(); toast('已清空', 'ok'); }
    });
    $('modalX').addEventListener('click', closeModal);
    els.modal.addEventListener('click', function (e) { if (e.target === els.modal) closeModal(); });

    loadCfgUI();
    loadPfUI();
    initVoice();
    renderHistory();
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  // ---------- 选题 ----------
  function pickCodes() {
    var scope = $('optScope').value;
    var diff = $('optDiff').value;
    var codes;
    if (scope === 'custom') {
      codes = Object.keys(state.selectedCats).filter(function (c) { return state.selectedCats[c]; });
      if (!codes.length) { toast('请至少勾选一个分类', 'err'); return null; }
    } else if (scope === 'human') {
      codes = DIFF_LEVELS[diff].codes.filter(function (c) {
        return c[0] === 'H' || c[0] === 'T';
      });
    } else if (scope === 'core') {
      codes = DIFF_LEVELS[diff].codes;
    } else {
      codes = ALL.filter(function (a) { return a.count > 0; }).map(function (a) { return a.code; });
    }
    return codes;
  }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }

  function startSession(quick) {
    var codes = pickCodes();
    if (!codes) return;
    var n = quick ? 1 : parseInt($('optCount').value, 10);
    var limit = parseInt($('optTimer').value, 10);
    var pool = [];
    codes.forEach(function (c) {
      var cat = BY_CODE[c];
      if (!cat || !cat.count) return;
      cat.questions.forEach(function (q) { pool.push({ cat: cat, q: q }); });
    });
    if (!pool.length) { toast('所选分类没有可用题目', 'err'); return; }

    var picked = [];
    var usedPerCat = {};
    // 尽量每个分类均匀取题
    shuffle(pool);
    var buckets = {};
    pool.forEach(function (p) { (buckets[p.cat.code] = buckets[p.cat.code] || []).push(p); });
    var order = shuffle(codes.filter(function (c) { return buckets[c]; }));
    var i = 0;
    while (picked.length < n && i < 1000) {
      var progressed = false;
      for (var k = 0; k < order.length && picked.length < n; k++) {
        var arr = buckets[order[k]];
        if (arr && arr.length) {
          picked.push(arr.shift());
          progressed = true;
        }
      }
      if (!progressed) break;
      i++;
    }
    if (!picked.length) { toast('抽题失败，请更换分类范围', 'err'); return; }

    state.session = {
      list: picked, idx: 0, results: [],
      limit: limit,
      showTpl: $('optShowTpl').value,
      useAI: $('optAI').value === 'on',
      diff: $('optDiff').value,
      scope: $('optScope').value
    };

    els.setupPanel.classList.add('hidden');
    els.reviewPanel.classList.add('hidden');
    els.ivPanel.classList.remove('hidden');
    renderQuestion();
  }

  function renderQuestion() {
    var s = state.session;
    stopVoice();
    var cur = s.list[s.idx];
    els.ivCat.textContent = cur.cat.code + ' · ' + cur.cat.name;
    els.ivProgress.textContent = '第 ' + (s.idx + 1) + ' / ' + s.list.length + ' 题';
    els.qNo.textContent = s.idx + 1;
    els.qText.textContent = cur.q;
    els.answerBox.value = '';
    els.ivWordCount.textContent = '0 字';
    els.tplPanel.classList.add('hidden');
    els.tplPanel.innerHTML = '';

    if (s.showTpl === 'before' && cur.cat.template && cur.cat.template.essence) {
      els.qEssence.textContent = '答题提示：' + cur.cat.template.essence;
      els.qEssence.classList.remove('hidden');
    } else {
      els.qEssence.classList.add('hidden');
    }
    els.answerBox.focus();
    startTimer();
  }

  function startTimer() {
    stopTimer();
    var s = state.session;
    if (!s.limit) { els.ivTimer.textContent = '不限时'; els.ivTimer.className = 'iv-timer'; return; }
    var left = s.limit;
    els.ivTimer.className = 'iv-timer';
    updateTimerText(left);
    state.timer = setInterval(function () {
      left--;
      updateTimerText(left);
      if (left <= 0) { stopTimer(); toast('本题时间到，请提交', 'err'); }
    }, 1000);
  }
  function updateTimerText(left) {
    var m = Math.floor(Math.max(0, left) / 60), s = Math.max(0, left) % 60;
    els.ivTimer.textContent = m + ':' + (s < 10 ? '0' : '') + s;
    els.ivTimer.className = 'iv-timer' + (left <= 15 ? ' over' : (left <= 30 ? ' warn' : ''));
  }
  function stopTimer() { if (state.timer) { clearInterval(state.timer); state.timer = null; } }

  function revealTemplate() {
    var cur = state.session.list[state.session.idx];
    els.tplPanel.innerHTML = renderTplBody(cur.cat.template);
    els.tplPanel.classList.remove('hidden');
  }

  function renderTplBody(tpl) {
    if (!tpl || !tpl.steps || !tpl.steps.length) return '<h4>该类型无专门模板（附录题）</h4>';
    var h = '<h4>' + esc(tpl.code) + ' · ' + esc(tpl.name) + '</h4>';
    if (tpl.essence) h += '<div class="tpl-ess">本质：' + esc(tpl.essence) + '</div>';
    h += '<ol>';
    tpl.steps.forEach(function (s) { h += '<li>' + esc(s.replace(/^第[一二三四五六七八九十]+[，,、]?/, '')) + '</li>'; });
    h += '</ol>';
    if (tpl.quote) h += '<div class="mp"><b>可套句式：</b>' + esc(tpl.quote) + '</div>';
    if (tpl.mnemonic) h += '<div class="mp"><b>口诀：</b>' + esc(tpl.mnemonic) + '</div>';
    return h;
  }

  // ---------- 语音输入（双引擎，逻辑在 voice.js） ----------
  function initVoice() {
    if (!window.Voice) return;
    window.Voice.init({
      textarea: els.answerBox,
      toast: toast,
      onLabel: function (on) {
        state.voice.on = !!on;
        els.btnVoice.classList.toggle('rec', !!on);
        els.voiceIcon.textContent = on ? '⏹' : '🎤';
        els.voiceLabel.textContent = on ? '停止' : '语音输入';
      },
      onStatus: function (msg) {
        if (msg) {
          els.voiceStatus.textContent = msg;
          els.voiceStatus.classList.remove('hidden');
        } else {
          els.voiceStatus.classList.add('hidden');
          els.voiceStatus.textContent = '';
        }
      },
      onError: function (msg, hint) { showVoiceErr(msg, hint); }
    });
    applyVoiceCfg();
  }

  // 语音出错的常驻提示条（不自动消失，直到用户关闭或重新开始录音）
  function showVoiceErr(msg, hint) {
    var box = $('voiceErr');
    if (!box) return;
    $('voiceErrTxt').textContent = msg;
    box.classList.remove('hidden');
    $('voiceErrGo').classList.toggle('hidden', hint !== 'settings');
  }
  function hideVoiceErr() {
    var box = $('voiceErr');
    if (box) box.classList.add('hidden');
  }

  function applyVoiceCfg() {
    if (!window.Voice) return;
    var c = load(LS.cfg, {});
    var sel = $('optVoice');
    window.Voice.configure({
      mode: sel ? sel.value : (c.asrMode || 'auto'),
      // ASR 未单独配置时，复用上面的 AI 配置
      asrBase: c.asrBase || c.base || '',
      asrKey: c.asrKey || c.key || '',
      asrModel: c.asrModel || 'whisper-1',
      asrLang: 'zh'
    });
  }

  function startVoice() {
    if (!window.Voice) { toast('语音模块未加载', 'err'); return; }
    hideVoiceErr();
    applyVoiceCfg();
    window.Voice.start();
  }
  function stopVoice() {
    if (window.Voice) window.Voice.stop();
  }

  // ---------- 提交 ----------
  function submitAnswer(skipped) {
    var s = state.session;
    if (!s) return;
    stopTimer();
    stopVoice();
    var cur = s.list[s.idx];
    var answer = els.answerBox.value.trim();
    var rule = Scorer.score(answer, cur.cat.template, {
      code: cur.cat.code, limitSec: s.limit
    });
    var rec = {
      code: cur.cat.code, catName: cur.cat.name, group: cur.cat.group,
      q: cur.q, answer: answer, skipped: !!skipped,
      score: rule, ai: null, ts: Date.now()
    };
    s.results.push(rec);
    s.idx++;
    if (s.idx < s.list.length) {
      renderQuestion();
    } else {
      finishSession();
    }
  }

  function finishSession() {
    var s = state.session;
    els.ivPanel.classList.add('hidden');
    els.reviewPanel.classList.remove('hidden');
    renderReview();
    // 存历史
    var hist = getHist();
    hist.unshift({
      ts: Date.now(),
      scope: s.scope, diff: s.diff,
      avg: Math.round(s.results.reduce(function (a, r) { return a + r.score.total; }, 0) / s.results.length),
      items: s.results.map(function (r) {
        return { code: r.code, q: r.q, score: r.score.total, len: r.answer.length, skipped: r.skipped };
      })
    });
    setHist(hist);
    // 标记已练
    var done = getDone();
    s.results.forEach(function (r) {
      done[r.q] = (done[r.q] || 0) + 1;
    });
    setDone(done);

    if (s.useAI) {
      requestAIReview(s.results);
    }
  }

  // ---------- 复盘渲染 ----------
  function renderReview() {
    var s = state.session;
    var rs = s.results;
    var avg = Math.round(rs.reduce(function (a, r) { return a + r.score.total; }, 0) / rs.length);
    var byCat = {};
    rs.forEach(function (r) {
      (byCat[r.code] = byCat[r.code] || []).push(r.score.total);
    });
    var weak = Object.keys(byCat).map(function (c) {
      return { code: c, avg: Math.round(byCat[c].reduce(function (a, b) { return a + b; }, 0) / byCat[c].length) };
    }).sort(function (a, b) { return a.avg - b.avg; });

    var h = '<div class="review-summary">';
    h += statBox(avg + '', '本轮平均分', avg >= 80 ? 's-good' : (avg >= 60 ? 's-mid' : 's-bad'));
    h += statBox(rs.length + '', '答题数', '');
    h += statBox(String(Math.max.apply(null, rs.map(function (r) { return r.score.total; }))), '最高分', 's-good');
    h += statBox(String(Math.min.apply(null, rs.map(function (r) { return r.score.total; }))), '最低分', 's-bad');
    h += '</div>';

    if (weak.length) {
      h += '<p class="hint">本轮最弱类型：<b>' + weak[0].code + ' ' +
        esc((BY_CODE[weak[0].code] || {}).name || '') + '（' + weak[0].avg + ' 分）</b>' +
        '，建议到「模板」页重点练这一类。</p>';
    }

    // 分类均值条
    h += '<div style="margin:10px 0 18px">';
    weak.slice().reverse().forEach(function (w) {
      h += '<div class="kv"><span class="kk">' + w.code + '</span>' +
        '<span style="flex:1" class="bar"><i style="width:' + w.avg + '%"></i></span>' +
        '<span>' + w.avg + '</span></div>';
    });
    h += '</div>';

    els.reviewSummary.innerHTML = h;

    // 逐题
    var lh = '';
    rs.forEach(function (r, i) {
      var sc = r.score;
      var cls = sc.level === 'good' ? 's-good' : (sc.level === 'mid' ? 's-mid' : 's-bad');
      lh += '<div class="rv" data-i="' + i + '">';
      lh += '<div class="rv-h"><span class="t">' + (i + 1) + '. [' + r.code + '] ' + esc(r.q) + '</span>' +
        '<span class="s ' + cls + '">' + sc.total + ' 分</span></div>';
      lh += '<div class="rv-b">';
      lh += '<p class="hint" style="margin-bottom:8px">' + esc(r.catName) + '</p>';
      sc.dims.forEach(function (d) {
        lh += '<div class="kv"><span class="kk">' + d.key + '</span>' +
          '<span style="flex:1" class="bar"><i style="width:' + Math.round(d.v / d.max * 100) + '%"></i></span>' +
          '<span>' + d.v + '/' + d.max + '</span>' +
          '<span class="meta">' + esc(d.note || '') + '</span></div>';
      });
      lh += '<div class="feedback">' + esc(sc.feedback) + '</div>';
      if (sc.risks.length) {
        lh += '<div class="kv" style="margin-top:8px"><span class="kk hit-bad">雷区</span>' +
          '<span class="hit-bad">' + sc.risks.join('、') + '</span></div>';
      }
      lh += '<div class="kv"><span class="kk">我的回答</span><span>' +
        (r.answer ? esc(r.answer) : '<i class="meta">（未作答）</i>') + '</span></div>';
      lh += '<div class="kv"><span class="kk">标准模板</span><span>' + renderTplBody(BY_CODE[r.code].template) + '</span></div>';
      lh += '<div class="kv"><span class="kk">可能追问</span><span>' +
        Scorer.followups(r.code, r.answer).map(esc).join(' / ') + '</span></div>';
      lh += '<div class="kv ai-row" data-i="' + i + '"><span class="kk">AI 点评</span>' +
        '<span class="meta">（生成中…）</span></div>';
      lh += '</div></div>';
    });
    els.reviewList.innerHTML = lh;

    els.reviewList.querySelectorAll('.rv-h').forEach(function (hd) {
      hd.addEventListener('click', function () { hd.parentNode.classList.toggle('open'); });
    });
    els.reviewList.querySelectorAll('.rv').forEach(function (v) { v.classList.add('open'); });
  }

  function statBox(v, k, cls) {
    return '<div class="stat"><div class="v ' + cls + '">' + v + '</div><div class="k">' + k + '</div></div>';
  }

  // ---------- 题库 ----------
  function renderBank() {
    var kw = (els.bankSearch.value || '').trim().toLowerCase();
    var code = state.bankFilterCode;
    var done = getDone();
    var h = '';
    var shown = 0;
    D.groups.forEach(function (g) {
      var items = g.items.filter(function (it) {
        if (code && it.code !== code) return false;
        if (!kw) return true;
        return it.questions.some(function (q) { return q.toLowerCase().indexOf(kw) >= 0; }) ||
          it.name.toLowerCase().indexOf(kw) >= 0;
      });
      if (!items.length) return;
      h += '<div class="bank-cat"><h3>' + esc(g.name) + '</h3>';
      items.forEach(function (it) {
        h += '<div style="margin-bottom:10px"><div style="display:flex;align-items:center;gap:8px;margin-bottom:4px">' +
          '<span class="tagcode">' + it.code + '</span>' +
          '<b style="font-size:13.5px">' + esc(it.name) + '</b>' +
          '<span class="meta">' + it.count + ' 题</span>' +
          '<button class="btn tiny" data-cat="' + it.code + '">练这一类</button></div>';
        it.questions.forEach(function (q, i) {
          shown++;
          var d = done[q] ? ' <span class="meta">· 练过 ' + done[q] + ' 次</span>' : '';
          h += '<div class="qrow"><span class="n">' + (i + 1) + '</span>' +
            '<span class="q">' + esc(q) + d + '</span></div>';
        });
        h += '</div>';
      });
      h += '</div>';
    });
    if (!shown) h = '<p class="hint">没有匹配的题目。</p>';
    els.bankList.innerHTML = h;
    els.bankCount.textContent = shown + ' 题';
    els.bankList.querySelectorAll('button[data-cat]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.selectedCats = {};
        state.selectedCats[b.dataset.cat] = true;
        $('optScope').value = 'custom';
        els.customCats.classList.remove('hidden');
        document.querySelectorAll('.chip').forEach(function (c) {
          c.classList.toggle('on', c.dataset.code === b.dataset.cat);
        });
        document.querySelector('.tab[data-view="interview"]').click();
        $('btnStart').click();
      });
    });
  }

  // ---------- 模板 ----------
  function renderTemplates() {
    var kw = (els.tplSearch.value || '').trim().toLowerCase();
    var h = '';
    var n = 0;
    ALL.forEach(function (a) {
      if (!a.template || !a.template.steps || !a.template.steps.length) return;
      if (kw) {
        var hay = (a.code + a.name + (a.template.essence || '') + a.template.steps.join('')).toLowerCase();
        if (hay.indexOf(kw) < 0) return;
      }
      n++;
      h += '<div class="tpl-card">';
      h += '<div class="tpl-head"><span class="nm"><span class="cd">' + a.code + '</span>' +
        esc(a.name) + '</span><span class="meta">' + a.group + ' · ' + a.count + ' 题</span></div>';
      h += '<div class="tpl-body">' + renderTplBody(a.template) +
        '<div style="margin-top:10px"><button class="btn tiny" data-cat="' + a.code + '">用这一类开练</button></div></div>';
      h += '</div>';
    });
    if (!n) h = '<p class="hint">没有匹配的模板。</p>';
    els.tplList.innerHTML = h;
    els.tplCount.textContent = n + ' 套模板';
    els.tplList.querySelectorAll('.tpl-head').forEach(function (hd) {
      hd.addEventListener('click', function () { hd.parentNode.classList.toggle('open'); });
    });
    els.tplList.querySelectorAll('button[data-cat]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.selectedCats = {}; state.selectedCats[b.dataset.cat] = true;
        $('optScope').value = 'custom';
        els.customCats.classList.remove('hidden');
        document.querySelectorAll('.chip').forEach(function (c) {
          c.classList.toggle('on', c.dataset.code === b.dataset.cat);
        });
        document.querySelector('.tab[data-view="interview"]').click();
        $('btnStart').click();
      });
    });
  }

  // ---------- 历史 ----------
  function renderHistory() {
    var hist = getHist();
    els.histCount.textContent = hist.length + ' 轮记录';
    if (!hist.length) {
      els.histStats.innerHTML = '';
      els.histList.innerHTML = '<p class="hint">还没有练习记录，去「模拟面试」开始第一轮吧。</p>';
      return;
    }
    var allItems = [];
    hist.forEach(function (h) { allItems = allItems.concat(h.items || []); });
    var avg = allItems.length ? Math.round(allItems.reduce(function (a, r) { return a + r.score; }, 0) / allItems.length) : 0;
    var best = allItems.length ? Math.max.apply(null, allItems.map(function (r) { return r.score; })) : 0;
    var byCat = {};
    allItems.forEach(function (r) { (byCat[r.code] = byCat[r.code] || []).push(r.score); });
    var catAvg = Object.keys(byCat).map(function (c) {
      return { code: c, avg: Math.round(byCat[c].reduce(function (a, b) { return a + b; }, 0) / byCat[c].length), n: byCat[c].length };
    }).sort(function (a, b) { return a.avg - b.avg; });

    var sh = '<div class="stat"><div class="v">' + avg + '</div><div class="k">总平均分</div></div>' +
      '<div class="stat"><div class="v s-good">' + best + '</div><div class="k">最高分</div></div>' +
      '<div class="stat"><div class="v">' + allItems.length + '</div><div class="k">累计答题</div></div>' +
      '<div class="stat"><div class="v">' + catAvg.length + '</div><div class="k">覆盖类型</div></div>';
    els.histStats.innerHTML = sh;

    var lh = '<h3 style="font-size:14px;margin:16px 0 8px">各类型得分（低→高）</h3>';
    catAvg.forEach(function (c) {
      lh += '<div class="kv"><span class="kk">' + c.code + ' ' +
        esc(((BY_CODE[c.code] || {}).name || '').replace(/^[^\s]*\s*/, '')) + '</span>' +
        '<span style="flex:1" class="bar"><i style="width:' + c.avg + '%"></i></span>' +
        '<span>' + c.avg + '（' + c.n + '题）</span></div>';
    });
    lh += '<h3 style="font-size:14px;margin:18px 0 8px">历史轮次</h3>';
    hist.slice(0, 60).forEach(function (h, i) {
      lh += '<div class="hrow"><span class="q">' + esc(scopeName(h.scope) + ' · ' + diffName(h.diff) +
        ' · ' + (h.items || []).length + ' 题') + '</span>' +
        '<span class="d">' + new Date(h.ts).toLocaleString('zh-CN') + '</span>' +
        '<span class="s ' + (h.avg >= 80 ? 's-good' : (h.avg >= 60 ? 's-mid' : 's-bad')) + '">' + h.avg + ' 分</span>' +
        '<button class="btn tiny" data-h="' + i + '">详情</button></div>';
    });
    els.histList.innerHTML = lh;

    els.histList.querySelectorAll('button[data-h]').forEach(function (b) {
      b.addEventListener('click', function () {
        var h = hist[parseInt(b.dataset.h, 10)];
        var body = '<h3 style="margin-bottom:12px">本轮明细</h3>';
        (h.items || []).forEach(function (it) {
          body += '<div class="rv open"><div class="rv-h"><span class="t">[' + it.code + '] ' +
            esc(it.q) + '</span><span class="s ' + (it.score >= 80 ? 's-good' : (it.score >= 60 ? 's-mid' : 's-bad')) +
            '">' + it.score + ' 分</span></div></div>';
        });
        showModal(body);
      });
    });
  }

  function scopeName(s) {
    return { core: '核心类型', all: '全部类型', human: '人际+突发', custom: '自选分类' }[s] || s;
  }
  function diffName(d) {
    return { easy: '基础轮', mid: '进阶轮', hard: '压力轮' }[d] || d;
  }

  // ---------- 设置 ----------
  function loadCfgUI() {
    var c = load(LS.cfg, {});
    $('cfgProvider').value = c.provider || 'openai';
    $('cfgBase').value = c.base || '';
    $('cfgKey').value = c.key || '';
    $('cfgModel').value = c.model || '';
    $('cfgAsrBase').value = c.asrBase || '';
    $('cfgAsrKey').value = c.asrKey || '';
    $('cfgAsrModel').value = c.asrModel || '';
    $('optVoice').value = c.asrMode || 'auto';
  }
  function saveCfg() {
    var c = {
      provider: $('cfgProvider').value,
      base: $('cfgBase').value.trim(),
      key: $('cfgKey').value.trim(),
      model: $('cfgModel').value.trim(),
      asrBase: $('cfgAsrBase').value.trim(),
      asrKey: $('cfgAsrKey').value.trim(),
      asrModel: $('cfgAsrModel').value.trim(),
      asrMode: $('optVoice').value
    };
    save(LS.cfg, c);
    applyVoiceCfg();
    $('cfgMsg').textContent = '已保存到本机浏览器。';
    toast('设置已保存', 'ok');
  }

  // 语音转写自检：检查环境 + 实际发一次请求
  function testAsr() {
    var msg = $('asrMsg');
    var cfg = {
      asrBase: $('cfgAsrBase').value.trim() || $('cfgBase').value.trim(),
      asrKey: $('cfgAsrKey').value.trim() || $('cfgKey').value.trim(),
      asrModel: $('cfgAsrModel').value.trim() || 'whisper-1',
      asrMode: $('optVoice').value
    };
    save(LS.cfg, {
      provider: $('cfgProvider').value, base: $('cfgBase').value.trim(),
      key: $('cfgKey').value.trim(), model: $('cfgModel').value.trim(),
      asrBase: $('cfgAsrBase').value.trim(), asrKey: $('cfgAsrKey').value.trim(),
      asrModel: $('cfgAsrModel').value.trim(), asrMode: $('optVoice').value
    });
    applyVoiceCfg();

    var d = window.Voice ? window.Voice.diagnose() : null;
    if (!d) { msg.textContent = '语音模块未加载'; return; }

    var lines = [];
    lines.push('安全环境：' + (d.secure ? '✓' : '✗ 需要 https 或 localhost'));
    lines.push('浏览器识别：' + (d.browserSpeech ? '✓ 支持' : '✗ 不支持'));
    lines.push('录音能力：' + (d.recorder ? '✓ 支持' : '✗ 不支持'));
    lines.push('转写接口：' + (d.asrEndpoint || '✗ 未填写 Base'));
    lines.push('AI 转写就绪：' + (d.asrReady ? '✓ 可以录音上文字' : '✗ 配置不完整'));

    if (!d.asrReady) {
      lines.push('');
      lines.push('提示：浏览器识别依赖 Google 语音服务，国内通常不可用；');
      lines.push('建议配置一个国内可访问的 OpenAI 兼容转写接口。');
      msg.innerHTML = lines.map(function (s) { return esc(s); }).join('<br>');
      return;
    }

    msg.textContent = '正在测试转写接口…';
    // 用一段极短的静音 wav 探活，避免必须录音
    fetch(d.asrEndpoint, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + (cfg.asrKey || '') },
      body: (function () {
        var fd = new FormData();
        fd.append('model', cfg.asrModel);
        fd.append('file', new Blob([silentWav()], { type: 'audio/wav' }), 'test.wav');
        return fd;
      })()
    }).then(function (r) {
      return r.text().then(function (t) {
        lines.push('');
        if (r.ok) lines.push('接口连通 ✓（返回：' + t.slice(0, 150) + '）');
        else lines.push('接口返回 ' + r.status + '：' + t.slice(0, 200));
        msg.innerHTML = lines.map(function (s) { return esc(s); }).join('<br>');
      });
    }).catch(function (e) {
      lines.push('');
      lines.push('连接失败：' + (e.message || e));
      msg.innerHTML = lines.map(function (s) { return esc(s); }).join('<br>');
    });
  }

  // 生成 0.2 秒静音 wav，仅用于探活
  function silentWav() {
    var sr = 8000, n = Math.floor(sr * 0.2);
    var buf = new ArrayBuffer(44 + n * 2);
    var dv = new DataView(buf);
    function str(off, s) { for (var i = 0; i < s.length; i++) dv.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true);
    dv.setUint16(22, 1, true); dv.setUint32(24, sr, true);
    dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true);
    str(36, 'data'); dv.setUint32(40, n * 2, true);
    return buf;
  }
  function loadPfUI() {
    var p = load(LS.pf, {});
    $('pfSchool').value = p.school || '';
    $('pfYear').value = p.year || '';
    $('pfProject').value = p.project || '';
    $('pfWeak').value = p.weak || '';
    $('pfAdjust').value = p.adjust || 'yes';
    $('pfUnit').value = p.unit || '';
  }
  function savePf() {
    var p = {
      school: $('pfSchool').value.trim(), year: $('pfYear').value.trim(),
      project: $('pfProject').value.trim(), weak: $('pfWeak').value.trim(),
      adjust: $('pfAdjust').value, unit: $('pfUnit').value.trim()
    };
    save(LS.pf, p);
    $('pfMsg').textContent = '已保存。';
    toast('素材卡已保存', 'ok');
  }

  // ---------- AI 点评 ----------
  function buildPrompt(rec) {
    var tpl = BY_CODE[rec.code].template;
    var steps = (tpl.steps || []).map(function (s, i) {
      return (i + 1) + '. ' + s.replace(/^第[一二三四五六七八九十]+[，,、]?/, '');
    }).join('\n');
    var pf = load(LS.pf, {});
    return '你是南方电网人力资源部门的面试考官，正在考核信息通信岗（信通岗）校招生。\n' +
      '考生背景：' + (pf.school || '（未填）') + ' ' + (pf.year || '') +
      '；项目：' + (pf.project || '（未填）') + '；短板：' + (pf.weak || '（未填）') +
      '；目标单位：' + (pf.unit || '南网') + '；是否接受调剂：' + (pf.adjust === 'yes' ? '服从' : '有顾虑') + '\n\n' +
      '【题目类型】' + rec.code + ' ' + rec.catName + '\n' +
      '【考官提问】' + rec.q + '\n\n' +
      '【考生回答】\n' + (rec.answer || '（未作答）') + '\n\n' +
      '【该类标准答题模板要点】\n' + (steps || '（无）') + '\n' +
      (tpl.essence ? '【本质】' + tpl.essence + '\n' : '') + '\n' +
      '请按以下格式点评（用中文，务实、具体、像真实考官，控制在 350 字内）：\n' +
      '1. 总体评价：一句话。\n' +
      '2. 踩中的模板要点：列出答对的点。\n' +
      '3. 缺失的模板要点：列出没答到或答偏的点（对照上面的模板逐条说）。\n' +
      '4. 雷区与风险：如出现逃避、抱怨、硬编、缺乏岗位关联等。\n' +
      '5. 改进后的示范作答：给出 120-180 字的参考回答，直接可念。\n' +
      '6. 可能追加的追问：1-2 个。';
  }

  function requestAIReview(results) {
    var cfg = load(LS.cfg, {});
    if (!cfg.key || !cfg.model) {
      markAINone('未配置模型密钥，已跳过 AI 点评（规则评分照常可用）。');
      return;
    }
    var i = 0;
    function next() {
      if (i >= results.length) return;
      var rec = results[i];
      callAI(cfg, buildPrompt(rec)).then(function (txt) {
        if (txt) {
          rec.ai = txt;
          paintAI(i, txt);
        } else {
          paintAI(i, 'AI 点评失败，可稍后在设置中检查密钥与模型名。');
        }
        i++;
        next();
      }).catch(function (e) {
        paintAI(i, 'AI 调用失败：' + (e && e.message ? e.message : '未知错误'));
        i++;
        next();
      });
    }
    next();
  }

  function markAINone(msg) {
    document.querySelectorAll('.ai-row').forEach(function (r) {
      r.innerHTML = '<span class="kk">AI 点评</span><span class="meta">' + esc(msg) + '</span>';
    });
  }

  function paintAI(i, txt) {
    var row = document.querySelector('.ai-row[data-i="' + i + '"]');
    if (!row) return;
    row.innerHTML = '<span class="kk">AI 点评</span><span></span>';
    var sp = row.querySelector('span:last-child');
    sp.innerHTML = '<div class="feedback ai">' + esc(txt) + '</div>';
  }

  function callAI(cfg, prompt) {
    if (cfg.provider === 'gemini') {
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(cfg.model || 'gemini-2.5-flash') + ':generateContent?key=' + encodeURIComponent(cfg.key);
      var body = {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.6, maxOutputTokens: 1200 }
      };
      return fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error(r.status + ' ' + t.slice(0, 160)); });
        return r.json();
      }).then(function (j) {
        var c = j.candidates && j.candidates[0];
        return c && c.content && c.content.parts ? c.content.parts.map(function (p) { return p.text; }).join('') : '';
      });
    }
    // OpenAI 兼容
    var base = (cfg.base || '').trim();
    if (!base) {
      base = /gemini/i.test(cfg.model || '') ? 'https://generativelanguage.googleapis.com/v1beta/openai' : 'https://api.openai.com/v1';
    }
    if (!/\/v\d/.test(base)) base = base.replace(/\/+$/, '') + '/v1';
    var url = base.replace(/\/+$/, '') + '/chat/completions';
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify({
        model: cfg.model, messages: [{ role: 'user', content: prompt }],
        temperature: 0.6, max_tokens: 1200
      })
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(r.status + ' ' + t.slice(0, 160)); });
      return r.json();
    }).then(function (j) {
      return j.choices && j.choices[0] ? (j.choices[0].message.content || '') : '';
    });
  }

  function testAI() {
    var cfg = {
      provider: $('cfgProvider').value,
      base: $('cfgBase').value.trim(),
      key: $('cfgKey').value.trim(),
      model: $('cfgModel').value.trim()
    };
    if (!cfg.key || !cfg.model) { $('cfgMsg').textContent = '请先填写 API Key 和模型名。'; return; }
    $('cfgMsg').textContent = '测试中…';
    callAI(cfg, '只回复两个字：正常').then(function (t) {
      $('cfgMsg').textContent = '连通成功：' + (t || '(空回复)').slice(0, 60);
    }).catch(function (e) {
      $('cfgMsg').textContent = '失败：' + (e.message || e);
    });
  }

  // ---------- modal ----------
  function showModal(html) {
    els.modalBody.innerHTML = html;
    els.modal.classList.remove('hidden');
  }
  function closeModal() { els.modal.classList.add('hidden'); }

  document.addEventListener('DOMContentLoaded', init);
})();
