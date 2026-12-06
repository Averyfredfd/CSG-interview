/* ============================================================
   scorer.js —— 本地规则评分引擎
   纯前端、零依赖、可离线运行
   ============================================================ */
(function (global) {
  'use strict';

  // ---------- 通用词库 ----------
  var RISK_WORDS = [
    '我爸妈让我来的', '家里让我来的', '父母让我', '你们随便定', '都行听你们的',
    '我没缺点', '没有缺点', '太追求完美', '我不想加班', '不愿意加班',
    '我不行', '我做不到', '完全不会', '一点不会', '没学过', '没碰过',
    '关系户', '有没有内部', '走后门', '你们有提成吗', '工资多少钱', '给多少钱',
    '吐槽', '这公司真烂', '不想干了', '离职了不干了', '我讨厌', '烦死了'
  ];

  var NICE_WORDS = [
    '第一', '第二', '第三', '第四', '第五', '首先', '其次', '再次', '最后',
    '复盘', '总结', '机制', '流程', '记录', '留痕', '预案', '清单', '台账',
    '安全', '责任', '原则', '沟通', '汇报', '请示', '确认', '反馈', '协同',
    '效率', '规范', '标准', '措施', '方案', '落实', '整改', '提升', '优化',
    '南网', '电网', '基层', '服从', '长期', '成长', '学习', '现场', '规程',
    '人民电业', '万家灯火', '安全第一', '预防为主', '两票', '五防'
  ];

  var EMPTY_WORDS = [
    '我觉得', '我认为', '首先我要说', '嗯', '啊', '那个', '这个', '然后',
    '就是', '反正', '大概', '差不多', '反正就是', '你懂的'
  ];

  var STRUCTURE_WORDS = ['第一', '第二', '第三', '第四', '第五', '第六',
    '首先', '其次', '再次', '最后', '一是', '二是', '三是', '一方面', '另一方面'];

  // 各细分类的“关键得分点”：命中越多说明踩到了该类的答题要点
  var CATEGORY_KEYWORDS = {
    H1: ['私下', '沟通', '情绪', '自查', '分工', '机制', '结果', '原则', '提醒', '不越级'],
    H2: ['接受', '不辩解', '复盘', '澄清', '私下', '汇报', '留痕', '稳定', '负责'],
    H3: ['理解', '私下', '方案', '建议', '执行', '服从', '不私下', '保留意见', '风险'],
    H5: ['规矩', '分工', '标准', '方法', '请教', '老同志', '激励', '表扬', '考核', '沟通'],
    H6: ['共同目标', '对接', '时间表', '纪要', '催办', '升级', '协调', '不是告状', '责任'],
    H7: ['安抚', '核实', '情绪', '依据', '时限', '上报', '回访', '用户', '现场'],
    H8: ['原则', '规定', '不能办', '替代', '婉拒', '耐心', '解释', '合规', '风险'],
    H9: ['放下', '尊重', '学习', '主动', '师傅', '融入', '目标', '基层', '观察', '规矩'],
    T1: ['安全', '隔离', '报告', '分工', '复电', '抢修', '记录', '预案', '应急', '供电'],
    T2: ['清单', '优先级', '排序', '请示', '并行', '告知', '留痕', '协调', '计划'],
    T3: ['止损', '收回', '报告', '原因', '补救', '承担', '道歉', '流程', '核对', '复核'],
    T4: ['稳定', '顺序', '请示', '准备', '过渡', '统一', '记录', '沟通', '控场', '灵活'],
    P1: ['承认', '不足', '经验', '事实', '数据', '改进', '学习', '服从', '路径'],
    P2: ['冷静', '了解', '沟通', '汇报', '澄清', '情绪', '结果', '记录', '不抱怨'],
    P3: ['压力', '方法', '运动', '复盘', '拆解', '求助', '心态', '调节', '目标'],
    S1: ['我是', '大学', '专业', '项目', '实习', '证书', '结果', '南网', '岗位', '长期'],
    S2: ['背景', '任务', '行动', '结果', '数据', '负责', '遇到', '解决', '迁移', '复盘'],
    S3: ['优点', '缺点', '改进', '经历', '举例', '爱好', '真实', '岗位'],
    S4: ['家庭', '支持', '稳定', '长期', '规划', '选择', '态度', '感谢'],
    M1: ['南网', '人民电业', '万家灯火', '西电东送', '数字电网', '可靠', '责任', '长期', '专业'],
    M2: ['岗位', '职责', '规划', '安全', '网络', '通信', '数据', '学习', '成长'],
    M3: ['服从', '调剂', '基层', '安排', '准备', '长期', '接受', '一线', '吃苦'],
    M4: ['加班', '准备', '服从', '平台', '成长', '薪资', 'offer', '长期', '稳定'],
    V1: ['理解', '本质', '一方面', '另一方面', '例子', '岗位', '南网', '总结', '联系'],
    V2: ['两者', '都有道理', '角度', '前提', '选择', '统一', '岗位', '结合'],
    V3: ['现象', '态度', '原因', '影响', '措施', '个人', '社会', '规范', '建议'],
    V4: ['双碳', '新型电力系统', '数字电网', '大瓦特', '源网荷储', '通信', '安全', '信通', '难点'],
    G1: ['目标', '方案', '分工', '预算', '物资', '预案', '签到', '记录', '总结', '落实'],
    G2: ['议题', '材料', '通知', '会前', '会中', '会后', '纪要', '督办', '限时', '效率'],
    E1: ['TCP', '确认', '重传', '序号', '窗口', '拓扑', '防火墙', '隔离', '加密', '等级保护'],
    E2: ['进程', '死锁', '虚拟存储', '链表', '查找', '复杂度', '数据库', '独立', '模式', '并发'],
    E3: ['单工', '半双工', '全双工', '卫星', '5G', 'IEC61850', 'SDH', 'OTN', '时延', '可靠']
  };

  var TEMPLATE_STEP_HINTS = null; // 由 app.js 注入：从模板的步骤标题中提取关键词

  // ---------- 工具 ----------
  function cnLen(s) { return (s || '').replace(/\s/g, '').length; }

  function countMatches(text, words) {
    var n = 0, list = [];
    words.forEach(function (w) {
      if (w && text.indexOf(w) >= 0) { n++; list.push(w); }
    });
    return { count: n, list: list };
  }

  function splitPoints(text) {
    // 把回答按顺序词切成要点
    var re = /(第一[，,、]?|第二[，,、]?|第三[，,、]?|第四[，,、]?|第五[，,、]?|第六[，,、]?|首先[，,、]?|其次[，,、]?|再次[，,、]?|最后[，,、]?|一是|二是|三是|一方面|另一方面)/g;
    var marks = [], m;
    while ((m = re.exec(text)) !== null) { marks.push(m.index); }
    if (marks.length === 0) return [text];
    var parts = [];
    for (var i = 0; i < marks.length; i++) {
      var start = marks[i];
      var end = (i + 1 < marks.length) ? marks[i + 1] : text.length;
      var seg = text.slice(start, end).trim();
      if (seg) parts.push(seg);
    }
    return parts;
  }

  function countOrderWords(text) {
    var words = ['第一', '第二', '第三', '第四', '第五', '第六', '第七',
      '首先', '其次', '再次', '最后', '一是', '二是', '三是', '四是',
      '一方面', '另一方面', '第一点', '第二点', '第三点'];
    var seen = {};
    words.forEach(function (w) {
      var idx = text.indexOf(w);
      while (idx >= 0) { seen[w] = (seen[w] || 0) + 1; idx = text.indexOf(w, idx + 1); }
    });
    var total = 0;
    Object.keys(seen).forEach(function (k) { total += seen[k]; });
    return { total: total, kinds: Object.keys(seen).length, detail: seen };
  }

  // ---------- 主评分 ----------
  /**
   * @param {string} answer 考生作答
   * @param {object} tpl    该细分类模板 {steps:[...], essence, mnemonic}
   * @param {object} opts   {code, limitSec}
   */
  function score(answer, tpl, opts) {
    opts = opts || {};
    var text = (answer || '').trim();
    var len = cnLen(text);
    var L = [];

    if (!text) {
      return {
        total: 0, level: 'bad',
        dims: [
          { key: '结构分', v: 0, max: 25, note: '未作答' },
          { key: '要点分', v: 0, max: 25, note: '未作答' },
          { key: '表达分', v: 0, max: 20, note: '未作答' },
          { key: '岗位契合', v: 0, max: 15, note: '未作答' },
          { key: '规范分', v: 0, max: 15, note: '未作答' }
        ],
        risks: [], goods: [], missing: [], points: [], feedback: '没有作答内容，无法评分。',
        len: 0, pointCount: 0, limitHit: false
      };
    }

    // ---- 1. 结构分（25）：分点数量 + 顺序词 ----
    var ow = countOrderWords(text);
    var pointCount = splitPoints(text).length;
    var structV = 0;
    if (ow.kinds >= 2) structV += 8;         // 用了多种顺序词
    else if (ow.kinds === 1) structV += 5;
    else structV += 2;                          // 完全没分点
    if (pointCount >= 3) structV += 10;
    else if (pointCount === 2) structV += 6;
    else structV += 3;
    if (/第一|首先/.test(text)) structV += 4;    // 有明确的"第一"
    else structV += 1;
    if (/(最后|收口|总结|复盘|以后|下次|后续)/.test(text)) structV += 3;
    structV = Math.min(25, structV);

    // ---- 2. 要点分（25）：命中该分类的关键得分点 ----
    var code = opts.code || '';
    var kws = CATEGORY_KEYWORDS[code] || [];
    var kh = countMatches(text, kws);
    var kwV = Math.min(15, kh.count * 3);

    // 模板步骤覆盖：把每个步骤标题切成关键词，看有没有被答到
    var missing = [], covered = 0;
    if (tpl && tpl.steps && tpl.steps.length) {
      tpl.steps.forEach(function (st) {
        var stepKw = extractStepKeywords(st);
        var hit = countMatches(text, stepKw);
        if (hit.count > 0) covered++; else missing.push(st.replace(/，$/, ''));
      });
      var coverRatio = covered / tpl.steps.length;
      kwV += Math.round(coverRatio * 10);
    }
    var kwTotal = Math.min(25, kwV);

    // ---- 3. 表达分（20）：长度、字数密度、空话 ----
    var expV = 0;
    var limit = opts.limitSec || 0;
    var expected = limit ? Math.round(limit * 3.6) : 330;   // 约 3.6 字/秒
    var ratio = len / expected;
    if (ratio >= 0.8 && ratio <= 1.35) expV = 16;
    else if (ratio >= 0.5 && ratio < 0.8) expV = 12;
    else if (ratio > 1.35 && ratio <= 1.8) expV = 11;
    else if (ratio < 0.5) expV = 7;
    else expV = 6;
    var empty = countMatches(text, EMPTY_WORDS);
    var fillerRatio = empty.count / Math.max(1, len / 12);
    if (fillerRatio > 0.35) expV -= 4;
    else if (fillerRatio > 0.2) expV -= 2;
    if (len >= 120 && /[0-9０-９]/.test(text)) expV += 4;   // 有数字（量化）
    else if (/比如|例如|上次|之前|有一次/.test(text)) expV += 3;
    if (/[。！？]/.test(text) && len > 80) expV += 1;
    expV = Math.max(0, Math.min(20, expV));

    // ---- 4. 岗位契合（15）：南网关键词 + 专业/岗位关键词 ----
    var ngH = countMatches(text, ['南网', '电网', '人民电业', '万家灯火', '安全第一',
      '预防为主', '两票', '五防', '调度', '变电站', '供电', '线缆', '抢修', '现场', '规程']);
    var jobH = countMatches(text, ['信通', '网络', '通信', '数据', '安全', '系统', '服务器',
      '协议', '传输', '运维', '机房', '等保', '加密', '隔离', '监控', '平台', '终端']);
    var jobV = Math.min(15, ngH.count * 2 + jobH.count * 1.5);

    // ---- 5. 规范分（15）：雷区词（扣分） ----
    var risks = [], goods = [];
    var riskHits = countMatches(text, RISK_WORDS);
    risks = riskHits.list;
    var goodHits = countMatches(text, NICE_WORDS);
    goods = goodHits.list;
    var normV = 15 - riskHits.count * 5;
    if (/(谢谢考官|谢谢您|我的回答完毕|请考官指正)/.test(text)) normV += 1;
    normV = Math.max(0, Math.min(15, normV));

    var total = structV + kwTotal + expV + Math.round(jobV) + normV;
    total = Math.max(0, Math.min(100, total));

    var level = total >= 80 ? 'good' : (total >= 60 ? 'mid' : 'bad');

    // ---- 生成反馈 ----
    var fb = [];
    fb.push('【结构】' + (ow.kinds >= 2
      ? '分点清晰，用到了 ' + ow.kinds + ' 类顺序词，' + pointCount + ' 个要点，听感很好。'
      : (ow.kinds === 1
        ? '只有一种顺序词，建议改用“第一、第二、第三”交替出现，层次更清楚。'
        : '几乎没有顺序词，考官很难抓住你的重点。开头就写“第一”，结尾写“最后”。')));
    fb.push('【要点】' + (kh.count
      ? '命中了本类关键得分点：' + kh.list.slice(0, 6).join('、') + '。'
      : '没有出现本类的关键得分点，建议对照模板补齐。'));
    if (missing.length) {
      fb.push('【模板对照】以下模板步骤未被覆盖：' + missing.slice(0, 4).map(function (s) {
        return s.replace(/^第[一二三四五六七八九十]+[，,、]?/, '');
      }).join('；') + '。');
    } else if (tpl && tpl.steps && tpl.steps.length) {
      fb.push('【模板对照】模板的 ' + tpl.steps.length + ' 个步骤全部覆盖到了，非常完整。');
    }
    fb.push('【长度】' + len + ' 字' + (limit
      ? '，本轮限时 ' + limit + ' 秒（参考 ' + expected + ' 字），' + (ratio < 0.8 ? '偏短，可再补一条例子。' : (ratio > 1.35 ? '偏长，考场上容易超时，建议压缩铺垫。' : '长度合适。'))
      : '。'));
    if (risks.length) {
      fb.push('【雷区】出现：' + risks.join('、') + '——这些在南网面试里是直接扣分项，必须改。');
    }
    if (goods.length >= 5) {
      fb.push('【亮点】' + goods.slice(0, 6).join('、') + ' 这些表述在考官眼里是加分的。');
    }
    if (ngH.count) {
      fb.push('【岗位】提到了南网/电网具体场景（' + ngH.list.slice(0, 4).join('、') + '），岗位契合度不错。');
    } else {
      fb.push('【岗位】没有结合电网实际，建议在结尾补一句与信通岗的关联。');
    }

    return {
      total: total,
      level: level,
      dims: [
        { key: '结构分', v: structV, max: 25, note: '顺序词 ' + ow.kinds + ' 类 / ' + pointCount + ' 点' },
        { key: '要点分', v: kwTotal, max: 25, note: '关键点命中 ' + kh.count + ' 个' + (tpl && tpl.steps && tpl.steps.length ? '，模板覆盖 ' + covered + '/' + tpl.steps.length : '') },
        { key: '表达分', v: expV, max: 20, note: len + ' 字' + (empty.count ? '，空话偏多' : '') },
        { key: '岗位契合', v: Math.round(jobV), max: 15, note: '南网/专业词 ' + (ngH.count + jobH.count) + ' 个' },
        { key: '规范分', v: normV, max: 15, note: risks.length ? '踩雷区 ' + risks.length + ' 处' : '无雷区' }
      ],
      risks: risks, goods: goods, missing: missing, points: splitPoints(text),
      feedback: fb.join('\n'),
      len: len, pointCount: pointCount, limitHit: (limit > 0 && len > expected * 1.6)
    };
  }

  // 从模板步骤标题里抽出可用于匹配的关键字
  function extractStepKeywords(step) {
    if (!step) return [];
    var s = step.replace(/^第[一二三四五六七八九十]+[，,、]?/, '').replace(/[。；;，,、]$/, '');
    // 取标题里 2-4 字的中文词块
    var segs = s.split(/[、，,。；;\s]+/).filter(Boolean);
    var out = [];
    segs.forEach(function (seg) {
      if (seg.length >= 2 && seg.length <= 6) out.push(seg);
      else if (seg.length > 6) {
        for (var i = 0; i + 2 <= seg.length && i < 12; i += 2) out.push(seg.substr(i, 2));
      }
    });
    // 补充常见同义扩展
    var SYN = {
      '私下': ['私下', '单独', '一对一', '背后', '会下'],
      '沟通': ['沟通', '交流', '谈', '说清', '解释'],
      '复盘': ['复盘', '总结', '回顾', '反思'],
      '澄清': ['澄清', '说明', '解释', '讲清'],
      '汇报': ['汇报', '报告', '请示', '反馈'],
      '留痕': ['留痕', '记录', '纪要', '书面', '台账'],
      '安全': ['安全', '风险', '隐患', '隔离'],
      '应急': ['应急', '预案', '抢修', '处置'],
      '请示': ['请示', '汇报', '报告', '商量'],
      '拒绝': ['拒绝', '婉拒', '不能办', '解释'],
      '替代': ['替代', '另一条', '其他办法', '建议'],
      '服从': ['服从', '接受', '听从', '按要求'],
      '安抚': ['安抚', '先听', '理解', '情绪'],
      '核实': ['核实', '了解', '弄清楚', '查清'],
      '定调': ['本质', '关键', '核心', '原则'],
      '亮点': ['亮点', '优势', '特长', '数据', '结果'],
      '量化': ['量化', '数据', '指标', '百分比', '提升', '降低'],
      '迁移': ['迁移', '对应', '可以用在', '同样', '类似'],
      '承认': ['承认', '确实存在', '不足', '短板'],
      '路径': ['路径', '计划', '打算', '接下来', '三个月'],
      '情绪': ['情绪', '心态', '冷静', '平复'],
      '目标': ['目标', '规划', '阶段', '第一步'],
      '要素': ['人、财、物、时、地', '分工', '预算', '物料', '场地', '时间'],
      '预案': ['预案', '应急方案', '备选', '替代方案'],
      '结构': ['定义', '原理', '分类', '条件', '特点'],
      '边界': ['局限', '不足', '挡不住', '防不了', '瓶颈']
    };
    Object.keys(SYN).forEach(function (k) {
      if (s.indexOf(k) >= 0) out = out.concat(SYN[k]);
    });
    return out;
  }

  // ---------- 追问生成 ----------
  var FOLLOWUPS = {
    H1: ['你刚才说的“先自查”，如果查出来确实是对方的责任呢？', '如果私下沟通后他还是不配合，你会升级吗？升级给谁？'],
    H2: ['如果领导批评的确实不是你的问题，你会怎么澄清？', '汇报坏消息时，你具体怎么开口？给个逐字的开场。'],
    H3: ['你提了方案领导没采纳，接下来你打算怎么办？', '如果领导固执且方案有明显风险，你会坚持到哪一步？'],
    H5: ['老同志不配合，你具体怎么让他配合？给一个动作。', '如果下属能力不够又推不动，你怎么带？'],
    H6: ['对方部门一直不配合，你的升级路径具体是什么？', '跨部门沟通中，谁来对最终结果负责？'],
    H7: ['客户情绪已经失控了，你第一句话说什么？', '如果这个停电确实是我们的问题，你怎么向用户解释？'],
    H8: ['如果这个托你的人是你很亲近的人呢？', '拒绝之后他反复找你怎么办？'],
    H9: ['老同事不教你，你具体怎么主动？', '分到基层三年，你打算怎么让自己不后悔？'],
    T1: ['故障还没查明，你的第一条指令是什么？', '抢修过程中你亲自做什么？'],
    T2: ['两项任务确实都做不完，你选哪个？依据是什么？', '你还没来得及请示领导就到了节点，怎么办？'],
    T3: ['文件已经发出去了，怎么止损？', '这次错误之后，你打算在哪一步加一道校验？'],
    T4: ['领导突然点你发言，你没准备，第一句怎么说？', '会议材料两个部门不一致，你怎么处理？'],
    P1: ['你说经验不足，那入职前三个月你打算怎么补？', '除了课程，你还做过什么能证明能力的事？'],
    P2: ['如果领导一直不认可你，你还会继续这样干吗？', '被抢功这件事，你打算怎么处理？'],
    P3: ['压力最大那次，你具体做了什么动作？', '如果连续加班一周，你怎么调节？'],
    S1: ['你说你做的项目，为什么它和信通岗有关？', '用 60 秒重讲一遍你的项目。'],
    S2: ['这个项目里你负责哪一部分？其他部分谁做的？', '结果有数据吗？没有数据你凭什么说有效？'],
    S3: ['你说的这个缺点，最近一次真的改进了吗？举一个例子。', '你最大的优点，麻烦用一个具体事件证明。'],
    S4: ['如果不能留在家乡你怎么安排？', '家里人对你的选择是什么态度？'],
    M1: ['你说南网好，具体好在哪里？说一个你了解的事实。', '如果给你国网和南网两个 offer，你怎么选？'],
    M2: ['信通岗具体做什么？你能说出三条职责吗？', '三年后你想成为什么样的人？'],
    M3: ['调剂到最偏远的乡镇，你家里怎么安排？', '如果五年都不回市里，你能接受吗？'],
    M4: ['如果这个岗位要长期值夜班，你怎么看？', '为什么你说南网是你的第一选择？'],
    V1: ['这句话放到南网这个具体场景里，怎么理解？', '举一个你自己身上的例子。'],
    V2: ['如果两种情况同时发生，你先选哪个？', '你自己更认同哪一边？为什么？'],
    V3: ['这个现象你支持还是反对？一句话给态度。', '如果由你来提一条建议，你提什么？'],
    V4: ['双碳背景下，信通岗最大的技术挑战是什么？', '你说数字电网，那安全怎么保证？'],
    G1: ['这次活动的预算和场地怎么定？', '如果一半的人临时不来了，你怎么调整？'],
    G2: ['你说要限时，具体怎么控？', '会后你拿什么证明会开得有效果？'],
    E1: ['TCP 保证可靠靠哪几个机制？各解决什么问题？', '防火墙挡不住什么？'],
    E2: ['死锁的四个必要条件是什么？打破哪个最容易？', '为什么折半查找不能用于链表？'],
    E3: ['为什么电网通信更看重可靠而不是速率？', 'IEC61850 用在什么地方？']
  };

  function followups(code, answer) {
    var list = FOLLOWUPS[code] || FOLLOWUPS.S1;
    // 依据答案长度挑一个更贴的
    var len = cnLen(answer || '');
    if (len > 500 && list.length > 1) return [list[1]];
    return [list[0]];
  }

  global.Scorer = {
    score: score,
    followups: followups,
    cnLen: cnLen,
    splitPoints: splitPoints,
    countOrderWords: countOrderWords,
    CATEGORY_KEYWORDS: CATEGORY_KEYWORDS,
    RISK_WORDS: RISK_WORDS
  };
})(window);
