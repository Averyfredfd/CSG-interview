/* ============================================================
   mobile.js —— 手机版主逻辑（独立于 app.js，可单独使用）
   ============================================================ */
(function () {
  'use strict';

  var D = window.NG_DATA;
  var S = window.Scorer;
  var LS = { hist: 'ng_hist_v1', cfg: 'ng_cfg_v1', pf: 'ng_pf_v1', done: 'ng_done_v1' };

  var ALL = [];
  D.groups.forEach(function (g) {
    g.items.forEach(function (it) {
      ALL.push({ code: it.code, name: it.name, count: it.count, questions: it.questions, template: it.template, group: g.name });
    });
  });
  var BY_CODE = {};
  ALL.forEach(function (a) { BY_CODE[a.code] = a; });

  var CORE_CODES = ['H1', 'H2', 'H3', 'H5', 'H6', 'H7', 'H8', 'H9',
    'T1', 'T2', 'T3', 'T4', 'P1', 'P2', 'P3',
    'S1', 'S2', 'S3', 'S4', 'M1', 'M2', 'M3', 'M4',
    'V1', 'V2', 'V3', 'V4'];
  var DIFF = {
    easy: CORE_CODES.slice(0, 14),
    mid: CORE_CODES.slice(8),
    hard: ['H2', 'H3', 'H5', 'H6', 'H8', 'T1', 'T2', 'T3', 'T4', 'P1', 'P2', 'P3', 'V2', 'V3', 'M3', 'M4']
  };

  var $ = function (id) { return document.getElementById(id); };
  var state = {
    view: 'home',
    session: null, timer: null,
    opts: { count: 5, scope: 'core', diff: 'easy', timer: 0, tpl: 'after', ai: 'off' },
    selCats: {},
    bankFilter: '',
    voice: { rec: null, on: false, base: '', final: '', ended: false },
    voiceHideT: 0
  };

  // ---------- 存储 ----------
  function load(k, def) { try { var v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch (e) { return def; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  function getHist() { return load(LS.hist, []); }
  function setHist(h) { save(LS.hist, h.slice(0, 200)); }
  function getDone() { return load(LS.done, {}); }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function toast(msg, type) {
    var t = $('toast');
    t.textContent = msg;
    t.className = 'toast ' + (type || '');
    t.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.add('hidden'); }, 2400);
  }

  // ---------- 视图切换 ----------
  var VIEW_TITLE = {
    home: '南方电网信通岗', iv: '模拟面试中', review: '本轮复盘',
    bank: '题库', tpl: '答题模板', hist: '练习记录', set: '设置'
  };
  function go(v) {
    state.view = v;
    document.querySelectorAll('.view').forEach(function (x) { x.classList.remove('active'); });
    $('v-' + v).classList.add('active');
    document.querySelectorAll('#mnav button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.v === v ||
        (v === 'iv' || v === 'review') && b.dataset.v === 'home');
    });
    $('mTitle').textContent = VIEW_TITLE[v] || '南方电网信通岗';
    $('mBack').classList.toggle('hidden', !(v === 'review' || v === 'iv'));
    window.scrollTo(0, 0);
    if (v === 'bank') renderBank();
    if (v === 'tpl') renderTpl();
    if (v === 'hist') renderHist();
  }

  // ---------- 分段控件 ----------
  function bindSeg(id, onPick) {
    var box = $(id);
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      box.querySelectorAll('button').forEach(function (x) { x.classList.remove('on'); });
      b.classList.add('on');
      onPick(b.dataset.v);
    });
  }

  // ---------- 选题 ----------
  function pickCodes() {
    var o = state.opts;
    if (o.scope === 'custom') {
      var c = Object.keys(state.selCats).filter(function (k) { return state.selCats[k]; });
      if (!c.length) { toast('请先勾选至少一个分类', 'err'); return null; }
      return c;
    }
    if (o.scope === 'human') {
      return DIFF[o.diff].filter(function (c) { return c[0] === 'H' || c[0] === 'T'; });
    }
    if (o.scope === 'core') return DIFF[o.diff];
    return ALL.filter(function (a) { return a.count > 0; }).map(function (a) { return a.code; });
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
    var n = quick ? 1 : state.opts.count;
    var pool = [];
    codes.forEach(function (c) {
      var cat = BY_CODE[c];
      if (!cat || !cat.count) return;
      cat.questions.forEach(function (q) { pool.push({ cat: cat, q: q }); });
    });
    if (!pool.length) { toast('所选分类没有可用题目', 'err'); return; }

    shuffle(pool);
    var buckets = {};
    pool.forEach(function (p) { (buckets[p.cat.code] = buckets[p.cat.code] || []).push(p); });
    var order = shuffle(codes.filter(function (c) { return buckets[c]; }));
    var picked = [], i = 0;
    while (picked.length < n && i < 1000) {
      var prog = false;
      for (var k = 0; k < order.length && picked.length < n; k++) {
        if (buckets[order[k]] && buckets[order[k]].length) { picked.push(buckets[order[k]].shift()); prog = true; }
      }
      if (!prog) break;
      i++;
    }
    if (!picked.length) { toast('抽题失败，请更换分类范围', 'err'); return; }

    state.session = {
      list: picked, idx: 0, results: [],
      limit: state.opts.timer, showTpl: state.opts.tpl,
      useAI: state.opts.ai === 'on', diff: state.opts.diff, scope: state.opts.scope
    };
    go('iv');
    renderQuestion();
  }

  function renderQuestion() {
    var s = state.session;
    stopVoice();
    var cur = s.list[s.idx];
    $('ivCat').textContent = cur.cat.code + ' · ' + cur.cat.name;
    $('ivProgress').textContent = '第 ' + (s.idx + 1) + ' / ' + s.list.length + ' 题';
    $('qText').textContent = cur.q;
    $('mAnswer').value = '';
    $('mWordCount').textContent = '0 字';
    $('tplPanel').classList.add('hidden');
    $('tplPanel').innerHTML = '';
    if (s.showTpl === 'before' && cur.cat.template && cur.cat.template.essence) {
      $('qEssence').textContent = '答题提示：' + cur.cat.template.essence;
      $('qEssence').classList.remove('hidden');
    } else {
      $('qEssence').classList.add('hidden');
    }
    startTimer();
  }

  // ---------- 计时 ----------
  function startTimer() {
    stopTimer();
    var s = state.session;
    if (!s.limit) { $('ivTimer').textContent = '不限时'; $('ivTimer').className = 'iv-timer'; return; }
    var left = s.limit;
    $('ivTimer').className = 'iv-timer';
    paint(left);
    state.timer = setInterval(function () {
      left--; paint(left);
      if (left <= 0) { stopTimer(); toast('本题时间到，请提交', 'err'); }
    }, 1000);
  }
  function paint(left) {
    var m = Math.floor(Math.max(0, left) / 60), s = Math.max(0, left) % 60;
    $('ivTimer').textContent = m + ':' + (s < 10 ? '0' : '') + s;
    $('ivTimer').className = 'iv-timer' + (left <= 15 ? ' over' : (left <= 30 ? ' warn' : ''));
  }
  function stopTimer() { if (state.timer) { clearInterval(state.timer); state.timer = null; } }

  // ---------- 模板 ----------
  function tplBody(tpl) {
    if (!tpl || !tpl.steps || !tpl.steps.length) return '<p class="hint">该类型无专门模板（附录题）</p>';
    var h = '<div class="tpl-ess">本质：' + esc(tpl.essence) + '</div><ol>';
    tpl.steps.forEach(function (s) {
      h += '<li>' + esc(s.replace(/^第[一二三四五六七八九十]+[，,、]?/, '')) + '</li>';
    });
    h += '</ol>';
    if (tpl.quote) h += '<div class="mp"><b>可套句式：</b>' + esc(tpl.quote) + '</div>';
    if (tpl.mnemonic) h += '<div class="mp"><b>口诀：</b>' + esc(tpl.mnemonic) + '</div>';
    return h;
  }
  function revealTpl() {
    var cur = state.session.list[state.session.idx];
    var p = $('tplPanel');
    p.innerHTML = '<div class="tpl-ess"><b>' + esc(cur.cat.code + ' · ' + cur.cat.name) + '</b></div>' + tplBody(cur.cat.template);
    p.classList.remove('hidden');
    p.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // ---------- 语音输入（双引擎，逻辑在 voice.js） ----------
  function voiceUI(on, msg) {
    state.voice.on = !!on;
    $('btnVoice').textContent = on ? '⏹' : '🎤';
    $('btnVoice').classList.toggle('rec', !!on);
    if (msg) { $('voiceStatus').textContent = msg; $('voiceStatus').classList.remove('hidden'); }
    else if (!on) { $('voiceStatus').classList.add('hidden'); $('voiceStatus').textContent = ''; }
  }
  function initVoice() {
    if (!window.Voice) return;
    window.Voice.init({
      textarea: $('mAnswer'),
      toast: toast,
      onLabel: function (on) { voiceUI(on); },
      onStatus: function (msg) {
        if (msg) { $('voiceStatus').textContent = msg; $('voiceStatus').classList.remove('hidden'); }
        else { $('voiceStatus').classList.add('hidden'); $('voiceStatus').textContent = ''; }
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
    box.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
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
    else voiceUI(false);
  }

  function countWords() { $('mWordCount').textContent = S.cnLen($('mAnswer').value) + ' 字'; }

  // ---------- 提交 ----------
  function submitAnswer(skipped) {
    var s = state.session;
    if (!s) return;
    stopTimer(); stopVoice();
    var cur = s.list[s.idx];
    var answer = $('mAnswer').value.trim();
    var rule = S.score(answer, cur.cat.template, { code: cur.cat.code, limitSec: s.limit });
    s.results.push({
      code: cur.cat.code, catName: cur.cat.name, group: cur.cat.group,
      q: cur.q, answer: answer, skipped: !!skipped, score: rule, ai: null, ts: Date.now()
    });
    s.idx++;
    if (s.idx < s.list.length) renderQuestion();
    else finishSession();
  }

  function finishSession() {
    var s = state.session;
    var rs = s.results;
    var avg = rs.length ? Math.round(rs.reduce(function (a, r) { return a + r.score.total; }, 0) / rs.length) : 0;
    var hist = getHist();
    hist.unshift({
      ts: Date.now(), scope: s.scope, diff: s.diff, avg: avg,
      items: rs.map(function (r) { return { code: r.code, q: r.q, score: r.score.total }; })
    });
    setHist(hist);
    renderReview();
    go('review');
    if (s.useAI) requestAI(rs);
  }

  // ---------- 复盘 ----------
  function renderReview() {
    var rs = state.session.results;
    var scores = rs.map(function (r) { return r.score.total; });
    var avg = scores.length ? Math.round(scores.reduce(function (a, b) { return a + b; }, 0) / scores.length) : 0;
    var hi = scores.length ? Math.max.apply(null, scores) : 0;
    var lo = scores.length ? Math.min.apply(null, scores) : 0;

    var byCat = {};
    rs.forEach(function (r) {
      (byCat[r.code] = byCat[r.code] || []).push(r.score.total);
    });
    var catAvg = Object.keys(byCat).map(function (c) {
      var a = byCat[c];
      return { code: c, avg: Math.round(a.reduce(function (x, y) { return x + y; }, 0) / a.length) };
    });
    var weak = catAvg.slice().sort(function (a, b) { return a.avg - b.avg; })[0];

    var h = statBox(avg, '本轮平均分') + statBox(rs.length, '答题数') +
      statBox(hi, '最高分') + statBox(lo, '最低分');
    if (weak) {
      h += '<div style="grid-column:1/-1;font-size:12.5px;color:var(--txt2);margin-top:2px">' +
        '最弱类型：<b style="color:var(--accent)">' + esc(weak.code + ' ' + ((BY_CODE[weak.code] || {}).name || '')) +
        '</b>（' + weak.avg + ' 分），建议重点练这一类。</div>';
    }
    $('reviewSummary').innerHTML = h;

    var lh = '';
    rs.forEach(function (r, i) {
      var sc = r.score;
      var cls = sc.level === 'good' ? 's-good' : (sc.level === 'mid' ? 's-mid' : 's-bad');
      lh += '<div class="rv open"><div class="rv-h"><span class="t">[' + r.code + '] ' + esc(r.q) +
        '</span><span class="s ' + cls + '">' + sc.total + ' 分</span></div><div class="rv-b">';
      lh += '<div class="meta" style="margin-bottom:8px">' + esc(r.catName) + '</div>';
      sc.dims.forEach(function (d) {
        lh += '<div class="kv"><span class="kk">' + esc(d.key) + '</span>' +
          '<span style="flex:1"><span class="bar"><i style="width:' + Math.round(d.v / d.max * 100) + '%"></i></span></span>' +
          '<span>' + d.v + '/' + d.max + '</span></div>';
      });
      lh += '<div class="feedback">' + esc(sc.feedback) + '</div>';
      if (sc.risks.length) {
        lh += '<div class="kv"><span class="kk hit-bad">雷区</span><span class="hit-bad">' + sc.risks.join('、') + '</span></div>';
      }
      lh += '<div class="kv"><span class="kk">我的回答</span><span>' +
        (r.answer ? esc(r.answer) : '<i style="color:var(--txt2)">（未作答）</i>') + '</span></div>';
      lh += '<div class="kv"><span class="kk">标准模板</span><span>' + tplBody(BY_CODE[r.code].template) + '</span></div>';
      lh += '<div class="kv"><span class="kk">可能追问</span><span>' +
        S.followups(r.code, r.answer).map(esc).join(' / ') + '</span></div>';
      lh += '<div class="kv ai-row" data-i="' + i + '"><span class="kk">AI 点评</span><span class="meta">（生成中…）</span></div>';
      lh += '</div></div>';
    });
    $('reviewList').innerHTML = lh;
  }

  function statBox(v, k) {
    return '<div class="stat"><div class="v">' + v + '</div><div class="k">' + k + '</div></div>';
  }

  // ---------- 题库 ----------
  function renderBank() {
    var kw = ($('bankSearch').value || '').trim().toLowerCase();
    var code = state.bankFilter;
    var h = '', shown = 0;
    D.groups.forEach(function (g) {
      var items = g.items.filter(function (it) {
        if (code && it.code !== code) return false;
        if (!kw) return true;
        return it.questions.some(function (q) { return q.toLowerCase().indexOf(kw) >= 0; }) ||
          it.name.toLowerCase().indexOf(kw) >= 0;
      });
      if (!items.length) return;
      h += '<div class="cat-title">' + esc(g.name) + '</div>';
      items.forEach(function (it) {
        h += '<div style="margin-bottom:14px"><div style="display:flex;align-items:center;gap:7px;margin-bottom:4px">' +
          '<span class="cd" style="font-size:10.5px;color:var(--accent);font-weight:700">' + it.code + '</span>' +
          '<b style="font-size:12.5px;flex:1">' + esc(it.name) + '</b>' +
          '<span class="meta">' + it.count + ' 题</span></div>';
        it.questions.forEach(function (q, i) {
          shown++;
          h += '<div class="qrow"><span class="n">' + (i + 1) + '.</span><span class="q">' + esc(q) + '</span></div>';
        });
      });
    });
    if (!shown) h = '<p class="hint">没有匹配的题目。</p>';
    $('bankList').innerHTML = h;
    $('bankCount').textContent = shown + ' 题';
  }

  // ---------- 模板 ----------
  function renderTpl() {
    var kw = ($('tplSearch').value || '').trim().toLowerCase();
    var h = '', n = 0;
    ALL.forEach(function (a) {
      if (!a.template || !a.template.steps || !a.template.steps.length) return;
      if (kw) {
        var hay = (a.code + a.name + (a.template.essence || '') + a.template.steps.join('')).toLowerCase();
        if (hay.indexOf(kw) < 0) return;
      }
      n++;
      h += '<div class="tpl-card"><div class="tpl-head"><span class="nm"><span class="cd">' + a.code + '</span>' +
        esc(a.name) + '</span><span class="arw">›</span></div>' +
        '<div class="tpl-body">' + tplBody(a.template) +
        '<button class="btn sm" data-cat="' + a.code + '" style="width:100%;margin-top:6px">用这一类开练</button>' +
        '</div></div>';
    });
    if (!n) h = '<p class="hint">没有匹配的模板。</p>';
    $('tplList').innerHTML = h;
    $('tplCount').textContent = n + ' 套模板';

    $('tplList').querySelectorAll('.tpl-head').forEach(function (hd) {
      hd.addEventListener('click', function () { hd.parentNode.classList.toggle('open'); });
    });
    $('tplList').querySelectorAll('button[data-cat]').forEach(function (b) {
      b.addEventListener('click', function (e) {
        e.stopPropagation();
        state.selCats = {}; state.selCats[b.dataset.cat] = true;
        state.opts.scope = 'custom';
        syncSeg('segScope', 'custom');
        go('home');
        setTimeout(function () { startSession(false); }, 100);
      });
    });
  }

  // ---------- 记录 ----------
  function renderHist() {
    var hist = getHist();
    var all = [];
    hist.forEach(function (h) { (h.items || []).forEach(function (i) { all.push(i.score); }); });
    var avg = all.length ? Math.round(all.reduce(function (a, b) { return a + b; }, 0) / all.length) : 0;
    $('histStats').innerHTML = statBox(hist.length, '轮次') + statBox(all.length, '答题总数') +
      statBox(avg, '平均分') + statBox(all.length ? Math.max.apply(null, all) : 0, '最高分');

    var lh = '';
    hist.forEach(function (h, i) {
      lh += '<div class="hrow" data-h="' + i + '"><span class="q">' +
        esc(scopeName(h.scope) + ' · ' + diffName(h.diff)) + '<br>' +
        '<span class="d">' + (h.items ? h.items.length : 0) + ' 题 · 平均 ' + h.avg + ' 分</span></span>' +
        '<span class="d">' + new Date(h.ts).toLocaleDateString('zh-CN') + '<br>›</span></div>';
    });
    if (!lh) lh = '<p class="hint">还没有练习记录，先去「练习」开一轮吧。</p>';
    $('histList').innerHTML = lh;
    $('histList').querySelectorAll('.hrow').forEach(function (r) {
      r.addEventListener('click', function () {
        var h = hist[parseInt(r.dataset.h, 10)];
        var body = '<h3>本轮明细</h3>';
        (h.items || []).forEach(function (it) {
          body += '<div class="rv open"><div class="rv-h"><span class="t">[' + it.code + '] ' + esc(it.q) +
            '</span><span class="s ' + (it.score >= 80 ? 's-good' : (it.score >= 60 ? 's-mid' : 's-bad')) +
            '">' + it.score + ' 分</span></div></div>';
        });
        openSheet(body);
      });
    });
  }
  function scopeName(s) { return { core: '核心类型', all: '全部类型', human: '人际+突发', custom: '自选分类' }[s] || s; }
  function diffName(d) { return { easy: '基础轮', mid: '进阶轮', hard: '压力轮' }[d] || d; }

  // ---------- 设置 / AI ----------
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
    save(LS.cfg, {
      provider: $('cfgProvider').value, base: $('cfgBase').value.trim(),
      key: $('cfgKey').value.trim(), model: $('cfgModel').value.trim(),
      asrBase: $('cfgAsrBase').value.trim(), asrKey: $('cfgAsrKey').value.trim(),
      asrModel: $('cfgAsrModel').value.trim(), asrMode: $('optVoice').value
    });
    applyVoiceCfg();
    $('cfgMsg').textContent = '已保存到本机浏览器。';
    toast('设置已保存', 'ok');
  }
  // 语音转写自检：检查环境 + 实际发一次请求
  function testAsr() {
    var msg = $('asrMsg');
    var c = load(LS.cfg, {});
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
      msg.innerHTML = lines.map(esc).join('<br>');
      return;
    }

    msg.textContent = '正在测试转写接口…';
    fetch(d.asrEndpoint, {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + (d.asrKey || '') },
      body: (function () {
        var fd = new FormData();
        fd.append('model', d.model);
        fd.append('file', new Blob([silentWav()], { type: 'audio/wav' }), 'test.wav');
        return fd;
      })()
    }).then(function (r) {
      return r.text().then(function (t) {
        lines.push('');
        if (r.ok) lines.push('接口连通 ✓（返回：' + t.slice(0, 150) + '）');
        else lines.push('接口返回 ' + r.status + '：' + t.slice(0, 200));
        msg.innerHTML = lines.map(esc).join('<br>');
      });
    }).catch(function (e) {
      lines.push('');
      lines.push('连接失败：' + (e.message || e));
      msg.innerHTML = lines.map(esc).join('<br>');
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
    save(LS.pf, {
      school: $('pfSchool').value.trim(), year: $('pfYear').value.trim(),
      project: $('pfProject').value.trim(), weak: $('pfWeak').value.trim(),
      adjust: $('pfAdjust').value, unit: $('pfUnit').value.trim()
    });
    $('pfMsg').textContent = '已保存。';
    toast('素材卡已保存', 'ok');
  }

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

  function requestAI(results) {
    var cfg = load(LS.cfg, {});
    if (!cfg.key || !cfg.model) {
      document.querySelectorAll('.ai-row').forEach(function (r) {
        r.innerHTML = '<span class="kk">AI 点评</span><span class="meta">未配置密钥，已跳过（规则评分照常可用）</span>';
      });
      return;
    }
    var i = 0;
    (function next() {
      if (i >= results.length) return;
      var rec = results[i];
      callAI(cfg, buildPrompt(rec)).then(function (txt) {
        paintAI(i, txt || 'AI 点评失败，可在设置中检查密钥与模型名。');
      }).catch(function (e) {
        paintAI(i, 'AI 调用失败：' + (e && e.message ? e.message : '未知错误'));
      }).then(function () { i++; next(); });
    })();
  }
  function paintAI(i, txt) {
    var row = document.querySelector('.ai-row[data-i="' + i + '"]');
    if (!row) return;
    row.innerHTML = '<span class="kk">AI 点评</span><span><div class="feedback ai">' + esc(txt) + '</div></span>';
  }
  function callAI(cfg, prompt) {
    if (cfg.provider === 'gemini') {
      var url = 'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(cfg.model || 'gemini-2.5-flash') + ':generateContent?key=' + encodeURIComponent(cfg.key);
      return fetch(url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6, maxOutputTokens: 1200 } })
      }).then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error(r.status + ' ' + t.slice(0, 160)); });
        return r.json();
      }).then(function (j) {
        var c = j.candidates && j.candidates[0];
        return c && c.content && c.content.parts ? c.content.parts.map(function (p) { return p.text; }).join('') : '';
      });
    }
    var base = (cfg.base || '').trim();
    if (!base) base = /gemini/i.test(cfg.model || '') ? 'https://generativelanguage.googleapis.com/v1beta/openai' : 'https://api.openai.com/v1';
    if (!/\/v\d/.test(base)) base = base.replace(/\/+$/, '') + '/v1';
    var url = base.replace(/\/+$/, '') + '/chat/completions';
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.key },
      body: JSON.stringify({ model: cfg.model, messages: [{ role: 'user', content: prompt }], temperature: 0.6, max_tokens: 1200 })
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(r.status + ' ' + t.slice(0, 160)); });
      return r.json();
    }).then(function (j) {
      return j.choices && j.choices[0] ? (j.choices[0].message.content || '') : '';
    });
  }
  function testAI() {
    var cfg = {
      provider: $('cfgProvider').value, base: $('cfgBase').value.trim(),
      key: $('cfgKey').value.trim(), model: $('cfgModel').value.trim()
    };
    if (!cfg.key || !cfg.model) { $('cfgMsg').textContent = '请先填写 API Key 和模型名。'; return; }
    $('cfgMsg').textContent = '测试中…';
    callAI(cfg, '只回复两个字：正常').then(function (t) {
      $('cfgMsg').textContent = '连通成功：' + (t || '(空回复)').slice(0, 60);
    }).catch(function (e) { $('cfgMsg').textContent = '失败：' + (e.message || e); });
  }

  // ---------- 底部弹层 ----------
  function openSheet(html) {
    $('sheetBody').innerHTML = html;
    $('sheet').classList.remove('hidden');
  }
  function closeSheet() { $('sheet').classList.add('hidden'); }

  // ---------- 分段同步 ----------
  function syncSeg(id, v) {
    $(id).querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.dataset.v === v);
    });
  }

  // ---------- 初始化 ----------
  function init() {
    $('metaLine').textContent = '题库 ' + D.meta.total + ' 道 · ' + D.meta.templateCount + ' 类细分';

    // 底部导航
    $('mnav').addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      stopVoice(); stopTimer();
      go(b.dataset.v);
    });
    $('mBack').addEventListener('click', function () { stopVoice(); stopTimer(); go('home'); });

    // 分段控件
    bindSeg('segCount', function (v) { state.opts.count = parseInt(v, 10); });
    bindSeg('segScope', function (v) {
      state.opts.scope = v;
      $('scopeHuman').hidden = (v !== 'custom');
    });
    bindSeg('segDiff', function (v) { state.opts.diff = v; });
    bindSeg('segTimer', function (v) { state.opts.timer = parseInt(v, 10); });
    bindSeg('segTpl', function (v) { state.opts.tpl = v; });
    bindSeg('segAI', function (v) { state.opts.ai = v; });

    // 分类 chips（自选）
    var chips = $('catChips');
    D.groups.forEach(function (g) {
      var row = document.createElement('div');
      row.className = 'hscroll';
      row.style.marginBottom = '2px';
      g.items.forEach(function (it) {
        if (!it.count) return;
        var c = document.createElement('button');
        c.className = 'chip';
        c.dataset.code = it.code;
        c.innerHTML = esc(it.code + ' ' + it.name.replace(/^[^\s]*\s*/, '')) + '<span class="n">' + it.count + '</span>';
        c.addEventListener('click', function () {
          state.selCats[it.code] = !state.selCats[it.code];
          c.classList.toggle('on', !!state.selCats[it.code]);
        });
        row.appendChild(c);
      });
      chips.appendChild(row);
    });

    // 题库分类筛选 chips
    var fc = $('bankFilter');
    var allChip = document.createElement('button');
    allChip.className = 'chip on';
    allChip.textContent = '全部';
    allChip.addEventListener('click', function () {
      state.bankFilter = '';
      fc.querySelectorAll('.chip').forEach(function (c) { c.classList.remove('on'); });
      allChip.classList.add('on');
      renderBank();
    });
    fc.appendChild(allChip);
    D.groups.forEach(function (g) {
      g.items.forEach(function (it) {
        if (!it.count) return;
        var c = document.createElement('button');
        c.className = 'chip';
        c.innerHTML = esc(it.code) + '<span class="n">' + it.count + '</span>';
        c.addEventListener('click', function () {
          state.bankFilter = it.code;
          fc.querySelectorAll('.chip').forEach(function (x) { x.classList.remove('on'); });
          c.classList.add('on');
          renderBank();
        });
        fc.appendChild(c);
      });
    });

    // 面试动作
    $('btnStart').addEventListener('click', function () { startSession(false); });
    $('btnQuick').addEventListener('click', function () { startSession(true); });
    $('btnSubmit').addEventListener('click', function () { submitAnswer(false); });
    $('btnSkip').addEventListener('click', function () { submitAnswer(true); });
    $('btnReveal').addEventListener('click', revealTpl);
    $('btnVoice').addEventListener('click', startVoice);
    $('voiceErrX').addEventListener('click', hideVoiceErr);
    $('voiceErrGo').addEventListener('click', function () { stopVoice(); go('set'); });
    $('btnRestart').addEventListener('click', function () { go('home'); setTimeout(function () { startSession(false); }, 80); });
    $('btnHome').addEventListener('click', function () { go('home'); });
    $('mAnswer').addEventListener('input', countWords);

    // 搜索
    $('bankSearch').addEventListener('input', renderBank);
    $('tplSearch').addEventListener('input', renderTpl);

    // 记录
    $('btnClearHist').addEventListener('click', function () {
      if (!confirm('确定清空全部练习记录？')) return;
      setHist([]); renderHist(); toast('已清空', 'ok');
    });

    // 设置
    $('btnSaveCfg').addEventListener('click', saveCfg);
    $('btnTestAI').addEventListener('click', testAI);
    $('btnTestAsr').addEventListener('click', testAsr);
    $('btnSavePf').addEventListener('click', savePf);
    $('optVoice').addEventListener('change', applyVoiceCfg);
    loadCfgUI(); loadPfUI();
    initVoice();

    // 弹层
    $('sheetX').addEventListener('click', closeSheet);
    $('sheet').addEventListener('click', function (e) { if (e.target === $('sheet')) closeSheet(); });

    // 添加到主屏幕引导
    $('a2hsClose').addEventListener('click', function () {
      $('a2hs').classList.add('hidden');
      try { localStorage.setItem('ng_a2hs_v1', '1'); } catch (e) { }
    });
    var standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    var seen = false;
    try { seen = !!localStorage.getItem('ng_a2hs_v1'); } catch (e) { }
    if (!standalone && !seen) setTimeout(function () { $('a2hs').classList.remove('hidden'); }, 1200);

    // 离开页面时停止录音。
    // 注意：移动端申请麦克风权限时系统弹窗也会触发 visibilitychange(hidden=true)，
    // 若此时立即 stopVoice()，用户刚点语音就被「自动取消」。
    // 因此延迟判定：真正切后台会持续 hidden，而权限弹窗关闭后马上恢复可见。
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden || !state.voice.on) return;
      clearTimeout(state.voiceHideT);
      state.voiceHideT = setTimeout(function () {
        if (document.hidden && state.voice.on) stopVoice();
      }, 1200);
    });
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) clearTimeout(state.voiceHideT);
    });

    go('home');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
