/* Node 环境下的冒烟测试：验证 data.js 结构 + scorer.js 评分逻辑 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = __dirname;
const dataCode = fs.readFileSync(path.join(dir, 'data.js'), 'utf8');
const scorerCode = fs.readFileSync(path.join(dir, 'scorer.js'), 'utf8');

const sandbox = { window: {}, console };
sandbox.window.window = sandbox.window;
vm.createContext(sandbox);
vm.runInContext(dataCode, sandbox);
vm.runInContext(scorerCode, sandbox);

const D = sandbox.window.NG_DATA;
const S = sandbox.window.Scorer;

let fail = 0;
function ok(cond, msg) {
  console.log((cond ? '  PASS  ' : '  FAIL  ') + msg);
  if (!cond) fail++;
}

console.log('=== 1. 数据结构 ===');
ok(D && D.groups && D.groups.length === 9, '9 个大类');
const all = D.groups.flatMap(g => g.items);
ok(all.length === 34, '34 个分类项（32 模板类 + 2 附录）（实际 ' + all.length + '）');
const tplTypes = all.filter(i => i.template && i.template.steps && i.template.steps.length);
ok(tplTypes.length === 32, '32 个带模板的细分类型（实际 ' + tplTypes.length + '）');
const totalQ = all.reduce((a, i) => a + i.questions.length, 0);
ok(totalQ === D.meta.total, '题目总数与 meta.total 一致（' + totalQ + '）');
ok(all.find(i => i.code === 'X9').questions.length === 9, 'X9 保留 9 题');
ok(all.find(i => i.code === 'X1').questions.length === 4, 'X1 保留 4 题');
ok(!all.find(i => i.code === 'X9').questions.some(q => /海南/.test(q)), 'X9 已无海南相关表述');
const withTpl = all.filter(i => i.template && i.template.steps && i.template.steps.length);
ok(withTpl.length === 32, '32 类都有模板步骤（实际 ' + withTpl.length + '）');
const codes = all.map(i => i.code);
ok(new Set(codes).size === all.length, '分类编码无重复');
ok(all.every(i => i.template && Array.isArray(i.template.steps)), '每类都有 template.steps 字段');
ok(all.every(i => i.questions.every(q => q && q.length > 3)), '题目文本非空');
ok(all.every(i => !i.questions.some(q => /参考答案|答[:：]|【/.test(q))), '题目里不含答案标记');

console.log('\n=== 2. 模板内容抽样 ===');
const h1 = all.find(i => i.code === 'H1');
ok(/平级|指挥权|影响力/.test(h1.template.essence), 'H1 有"本质"说明');
ok(h1.template.steps.length >= 5, 'H1 步骤数 >=5（' + h1.template.steps.length + '）');
ok(/第一/.test(h1.template.steps[0]), 'H1 第一步以"第一"开头');
ok(!!h1.template.mnemonic, 'H1 有口诀');
const v2 = all.find(i => i.code === 'V2');
ok(v2.template.steps.length >= 5, 'V2 步骤数 >=5');

console.log('\n=== 3. 评分引擎 ===');
const goodAnswer = '第一，我先稳定情绪，不当场对质，先把手上的工作按节点做完。' +
  '第二，我先自查一遍，看看是不是分工没说清、沟通没到位。' +
  '第三，我会找私下、单独的场合和他沟通，摆事实、讲感受。' +
  '第四，把分工写成清单，节点对到日历，用工作成果说话，功劳不用争。' +
  '第五，如果是抢功推责、违规操作，我会先当面提醒，提醒不改再向领导反映。' +
  '最后，我会复盘一次，把这次的经验固化成流程，避免同类问题再发生。' +
  '在电网信通岗位上，我也想守住安全第一的原则，这和我的做法是一致的。';
const r1 = S.score(goodAnswer, h1.template, { code: 'H1', limitSec: 90 });
ok(r1.total >= 60, '优质作答得分 >=60（实际 ' + r1.total + '，' + r1.level + '）');
ok(r1.dims.length === 5, '5 个维度');
ok(r1.pointCount >= 4, '识别出多个要点（' + r1.pointCount + '）');
ok(r1.risks.length === 0, '优质作答无雷区');
ok(/结构/.test(r1.feedback) && /要点/.test(r1.feedback), '反馈含结构与要点评语');

const badAnswer = '我爸妈让我来的，反正我也不想去，关系户能安排吗，我不想加班。';
const r2 = S.score(badAnswer, h1.template, { code: 'H1', limitSec: 90 });
ok(r2.total < r1.total, '劣质作答分数更低（' + r2.total + ' < ' + r1.total + '）');
ok(r2.risks.length >= 2, '识别出多个雷区词（' + r2.risks.join(',') + '）');
ok(r2.level === 'bad', '劣质作答等级为 bad');

const empty = S.score('', h1.template, { code: 'H1', limitSec: 90 });
ok(empty.total === 0, '空作答得 0 分');

const noOrder = S.score('我觉得这种情况应该好好沟通然后把事情做好就行了。', h1.template, { code: 'H1', limitSec: 90 });
ok(noOrder.dims[0].v <= 12, '无分点时结构分偏低（' + noOrder.dims[0].v + '）');

console.log('\n=== 4. 追问生成 ===');
const f = S.followups('H1', goodAnswer);
ok(Array.isArray(f) && f.length >= 1, 'H1 有追问');
ok(S.followups('T1', '').length >= 1, 'T1 有追问');
ok(S.followups('E3', '').length >= 1, 'E3 有追问');

console.log('\n=== 5. 所有模板可被评分 ===');
let tplErr = 0;
all.forEach(i => {
  if (!i.template || !i.template.steps || !i.template.steps.length) return;
  try {
    const r = S.score('第一，我会先沟通。第二，我会记录。第三，我会复盘。', i.template, { code: i.code, limitSec: 90 });
    if (typeof r.total !== 'number') tplErr++;
  } catch (e) { tplErr++; console.log('    ERR ' + i.code + ': ' + e.message); }
});
ok(tplErr === 0, '32 类模板均可正常评分');

console.log('\n=== 5b. 附录类可安全评分（无模板） ===');
const x9 = all.find(i => i.code === 'X9');
const r3 = S.score('第一，定义。第二，原理。第三，应用。', x9.template, { code: 'X9', limitSec: 90 });
ok(typeof r3.total === 'number', 'X9 无模板时仍可评分（' + r3.total + '）');
ok(S.followups('X9', '').length >= 1, 'X9 有兜底追问');

console.log('\n=== 6. 权重 ===');
ok(r1.dims.reduce((a, d) => a + d.max, 0) === 100, '五维满分合计 100');
const dSum = r1.dims.reduce((a, d) => a + d.v, 0);
ok(Math.abs(dSum - r1.total) <= 1, '总分与各维度之和一致（' + dSum + ' vs ' + r1.total + '）');

console.log('\n' + (fail === 0 ? '全部通过 ✅' : fail + ' 项失败 ❌'));
process.exit(fail === 0 ? 0 : 1);
