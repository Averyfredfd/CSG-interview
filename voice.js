/* ============================================================
   voice.js —— 语音输入（双引擎，桌面版与手机版共用）
   ------------------------------------------------------------
   引擎 A「浏览器识别」：Web Speech API，免费即时，
       但 Chrome 依赖 Google 语音服务器，国内网络通常不可达
       （报 network 错误）。手机浏览器多数根本不支持。
   引擎 B「AI 转写」：录音 → POST /audio/transcriptions
       （OpenAI 兼容，国内厂商如硅基流动/百炼/智谱均支持），
       国内可用，且手机端同样有效。
   ============================================================ */
window.Voice = (function () {
  'use strict';

  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  var cfg = {
    mode: 'auto',        // auto | browser | asr
    asrBase: '',         // OpenAI 兼容 base，如 https://api.siliconflow.cn/v1
    asrKey: '',
    asrModel: 'whisper-1',
    asrLang: 'zh'
  };

  var ui = {
    textarea: null,
    toast: null,
    onLabel: null,       // function(on)
    onStatus: null,      // function(msg)
    onError: null        // function(msg, hint)  hint: 'settings' 表示应引导去设置页
  };

  var st = {
    on: false,
    engine: null,        // 'browser' | 'asr'
    sr: null,            // SpeechRecognition 实例
    mr: null,            // MediaRecorder 实例
    stream: null,
    chunks: [],
    base: '',
    final: '',
    ended: false
  };

  // ---------- 小工具 ----------
  function toast(m, t) { if (ui.toast) ui.toast(m, t); }
  function status(m) { if (ui.onStatus) ui.onStatus(m); }
  function label(on) { if (ui.onLabel) ui.onLabel(on); }
  // 语音出错时给一个「不会一闪而过」的提示通道（手机版 toast 2.4 秒就没了，
  // 用户只会看到「点了就没反应」，不知道该去设置里配置转写接口）
  function fail(msg, hint) {
    toast(msg, 'err');
    if (ui.onError) ui.onError(msg, hint);
  }

  function getText() { return ui.textarea ? ui.textarea.value : ''; }
  function setText(v) {
    if (!ui.textarea) return;
    ui.textarea.value = v;
    ui.textarea.dispatchEvent(new Event('input'));
  }
  function appendLine(text) {
    var base = st.base;
    setText((base ? base + '\n' : '') + text);
  }

  function secureOK() {
    // localhost / https 都算安全上下文
    return window.isSecureContext !== false;
  }
  function browserSupported() {
    return !!SR && secureOK();
  }
  function recorderSupported() {
    return !!(window.MediaRecorder && navigator.mediaDevices &&
      navigator.mediaDevices.getUserMedia);
  }
  function asrEndpoint() {
    var base = (cfg.asrBase || '').trim().replace(/\/+$/, '');
    if (!base) return '';
    if (!/\/v\d/.test(base)) base += '/v1';
    return base + '/audio/transcriptions';
  }
  function asrReady() {
    return !!(cfg.asrKey && cfg.asrModel && asrEndpoint() && recorderSupported());
  }

  // ---------- 引擎选择 ----------
  // 说明：auto 模式不能「浏览器优先」。
  //   桌面 Chrome 有 SpeechRecognition，但它的识别服务在 Google 云上，
  //   国内网络必然不可达 —— 一旦优先选它，用户点一下就会立刻失败并被
  //   误认为「自动取消」。所以 auto 的优先级是：ASR（已配置则直接可用，
  //   国内稳定）→ 浏览器识别（未配 ASR 时的兜底）。
  function pickEngine() {
    if (cfg.mode === 'browser') return 'browser';
    if (cfg.mode === 'asr') return 'asr';
    // auto：国内可用性优先
    if (asrReady()) return 'asr';
    if (browserSupported()) return 'browser';
    return 'browser';
  }

  // ---------- 引擎 A：浏览器识别 ----------
  // 把官方错误码翻译成用户能懂的说明
  function browserErrMsg(code) {
    switch (code) {
      case 'not-allowed':
        return '麦克风权限被拒绝，请在浏览器地址栏允许麦克风后重试';
      case 'service-not-allowed':
        return '浏览器语音服务被禁用';
      case 'audio-capture':
        return '找不到麦克风设备';
      case 'no-speech':
        return '没有检测到语音，请再试一次';
      case 'aborted':
        return '语音识别已取消';
      case 'language-not-supported':
        return '浏览器不支持中文识别';
      case 'bad-grammar':
        return '语音识别内部错误，请重试';
      case 'network':
        return '浏览器语音识别需要访问 Google 语音服务，国内网络通常不可达。请在「设置」里配置 AI 转写，或在「语音输入方式」里选「AI 转写」';
      default:
        return '语音识别出错（' + (code || '未知') + '）';
    }
  }

  function startBrowser() {
    if (!SR) {
      fail('当前浏览器不支持语音识别（iPhone 的 Safari 就不支持）。\n请在「设置 → 语音转写设置」里配置转写接口，改用「录音 → AI 转写」，手机端同样有效。', 'settings');
      return;
    }
    if (!secureOK()) {
      fail('语音识别需要 HTTPS 或 localhost 环境', 'settings');
      return;
    }
    var rec;
    try { rec = new SR(); }
    catch (e) { toast('无法创建语音识别：' + e.message, 'err'); return; }

    rec.lang = 'zh-CN';
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    st.base = getText().trim();
    st.final = '';
    st.sr = rec;
    st.ended = false;
    st.on = true;
    st.engine = 'browser';

    rec.onstart = function () {
      label(true);
      status('正在聆听…请开始口述');
    };

    rec.onresult = function (ev) {
      var interim = '';
      for (var i = ev.resultIndex; i < ev.results.length; i++) {
        var r = ev.results[i];
        if (r.isFinal) st.final += r[0].transcript;
        else interim += r[0].transcript;
      }
      var cur = st.base;
      if (st.final) cur += (cur ? '\n' : '') + st.final;
      if (interim) cur += (cur ? '\n' : '') + interim;
      setText(cur);
      status('正在聆听…（已识别 ' + st.final.length + ' 字）');
    };

    rec.onerror = function (ev) {
      st.ended = true;
      st.sr = null;
      st.on = false;
      st.engine = null;
      label(false);
      status('');
      toast(browserErrMsg(ev.error), 'err');

      // 浏览器识别依赖 Google 服务，国内基本不可用 —— 自动切到 AI 转写
      if ((ev.error === 'network' || ev.error === 'service-not-allowed') && asrReady()) {
        cfg.mode = 'asr';
        // 直接接着开录，不要让用户再点一次（手机上「点一下就取消」体验极差）
        toast('浏览器识别不可用，已切换为「AI 转写」', 'ok');
        startASR();
      } else if (ev.error === 'network' || ev.error === 'service-not-allowed') {
        cfg.mode = 'asr';
        fail('浏览器语音识别需要访问 Google 语音服务，国内网络通常不可达。\n请在「设置 → 语音转写设置」里填一个国内可访问的转写接口（Base / API Key / 模型名），之后语音输入就能正常用了。', 'settings');
      } else if (ev.error === 'not-allowed') {
        fail('麦克风权限被拒绝。请在浏览器地址栏的「权限」里允许本站使用麦克风，然后重试。', 'permission');
      }
    };

    rec.onend = function () {
      if (st.ended) return;
      st.ended = true;
      st.sr = null;
      st.on = false;
      st.engine = null;
      label(false);
      status('');
      if (st.final) {
        appendLine(st.final);
        toast('语音转写完成，请检查后提交', 'ok');
      } else {
        toast('没有识别到语音内容', 'err');
      }
    };

    try {
      rec.start();
      label(true);
      status('正在启动麦克风…');
    } catch (e) {
      st.on = false;
      st.sr = null;
      label(false);
      toast('无法启动语音识别：' + e.message, 'err');
    }
  }

  // ---------- 引擎 B：录音 + AI 转写 ----------
  function cleanupStream() {
    if (st.stream) {
      try { st.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) { }
      st.stream = null;
    }
  }

  function startASR() {
    if (!recorderSupported()) {
      toast('当前浏览器不支持录音，请用 Chrome / Edge / Safari', 'err');
      return;
    }
    if (!secureOK()) {
      toast('录音需要 HTTPS 或 localhost 环境', 'err');
      return;
    }
    if (!asrReady()) {
      var why = !asrEndpoint() ? '未填写 ASR 的 Base 地址'
        : !cfg.asrKey ? '未填写 ASR 的 API Key'
          : !cfg.asrModel ? '未填写转写模型名'
            : '浏览器不支持录音';
      fail('还不能用 AI 转写：' + why + '。\n请到「设置 → 语音转写设置」填写 Base / API Key / 模型名。', 'settings');
      return;
    }

    st.base = getText().trim();
    status('正在请求麦克风…');

    navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      st.stream = stream;
      st.chunks = [];

      var mime = '';
      var cands = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
      for (var i = 0; i < cands.length; i++) {
        if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(cands[i])) { mime = cands[i]; break; }
      }

      var mr;
      try {
        mr = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      } catch (e) {
        cleanupStream();
        toast('无法启动录音：' + e.message, 'err');
        status('');
        return;
      }

      st.mr = mr;
      st.on = true;
      st.engine = 'asr';

      mr.ondataavailable = function (e) { if (e.data && e.data.size) st.chunks.push(e.data); };
      mr.onstop = function () { stopASRAndTranscribe(mr.mimeType || mime || 'audio/webm'); };
      mr.start();

      label(true);
      status('正在录音…说完再点一次按钮停止');
    }).catch(function (e) {
      st.on = false;
      st.engine = null;
      label(false);
      status('');
      var name = e && e.name;
      var m = name === 'NotAllowedError' ? '麦克风权限被拒绝，请在浏览器设置里允许麦克风'
        : name === 'NotFoundError' || name === 'DevicesNotFoundError' ? '找不到麦克风设备'
          : name === 'NotReadableError' ? '麦克风被其它程序占用'
            : '无法访问麦克风：' + (e && e.message ? e.message : e);
      toast(m, 'err');
    });
  }

  function stopASRAndTranscribe(mime) {
    cleanupStream();
    st.mr = null;
    st.on = false;
    st.engine = null;
    label(false);

    var blob = new Blob(st.chunks, { type: mime });
    st.chunks = [];

    if (!blob.size) {
      status('');
      toast('没有录到声音，请检查麦克风', 'err');
      return;
    }

    status('正在转写…（时长越长越慢）');

    var ext = mime.indexOf('mp4') >= 0 ? 'm4a'
      : mime.indexOf('ogg') >= 0 ? 'ogg' : 'webm';

    var fd = new FormData();
    fd.append('file', blob, 'voice.' + ext);
    fd.append('model', cfg.asrModel || 'whisper-1');
    if (cfg.asrLang) fd.append('language', cfg.asrLang);

    fetch(asrEndpoint(), {
      method: 'POST',
      headers: { 'Authorization': 'Bearer ' + cfg.asrKey },
      body: fd
    }).then(function (r) {
      return r.text().then(function (t) {
        if (!r.ok) throw new Error(r.status + ' ' + t.slice(0, 200));
        try { return JSON.parse(t); } catch (e) { throw new Error('返回不是 JSON：' + t.slice(0, 120)); }
      });
    }).then(function (j) {
      var txt = j.text
        || (j.data && j.data.text)
        || (j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content)
        || '';
      txt = String(txt).trim();
      if (!txt) {
        toast('没有识别到文字，请再说一次', 'err');
        return;
      }
      appendLine(txt);
      toast('转写完成，请检查后提交', 'ok');
    }).catch(function (e) {
      toast('转写失败：' + (e && e.message ? e.message : e), 'err');
    }).then(function () {
      status('');
    });
  }

  // ---------- 对外接口 ----------
  return {
    init: function (opts) {
      ui.textarea = opts.textarea || null;
      ui.toast = opts.toast || null;
      ui.onLabel = opts.onLabel || null;
      ui.onStatus = opts.onStatus || null;
      ui.onError = opts.onError || null;
    },
    configure: function (o) {
      o = o || {};
      cfg.mode = o.mode || cfg.mode || 'auto';
      if (o.asrBase != null) cfg.asrBase = String(o.asrBase || '');
      if (o.asrKey != null) cfg.asrKey = String(o.asrKey || '');
      if (o.asrModel != null) cfg.asrModel = String(o.asrModel || '');
      if (o.asrLang != null) cfg.asrLang = String(o.asrLang || '');
    },
    start: function () {
      if (st.on) { return this.stop(); }
      var eng = pickEngine();
      if (eng === 'asr') startASR();
      else startBrowser();
    },
    stop: function () {
      if (st.sr) {
        st.ended = true;
        try { st.sr.stop(); } catch (e) { }
        st.sr = null;
      }
      if (st.mr && st.mr.state !== 'inactive') {
        try { st.mr.stop(); } catch (e) { cleanupStream(); }
      } else {
        cleanupStream();
      }
      st.on = false;
      st.engine = null;
      label(false);
      status('');
    },
    isOn: function () { return st.on; },
    engine: function () { return st.engine; },
    browserSupported: browserSupported,
    recorderSupported: recorderSupported,
    asrReady: asrReady,
    // 供诊断用
    diagnose: function () {
      return {
        secure: secureOK(),
        browserSpeech: !!SR,
        browserUsable: browserSupported(),
        recorder: recorderSupported(),
        asrEndpoint: asrEndpoint(),
        asrKey: cfg.asrKey || '',
        asrReady: asrReady(),
        mode: cfg.mode,
        model: cfg.asrModel
      };
    }
  };
})();
