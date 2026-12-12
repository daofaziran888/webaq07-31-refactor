// @ts-nocheck
import { describe, it, expect, beforeEach } from 'vitest'

// Node 环境没有浏览器 localStorage / document；这里只给持久化层一个内存桩，
// 纯判定逻辑（evaluateReceipt / describeTrial / 渲染字符串）不依赖 DOM。
const memoryStorage = (): Storage => {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    clear: () => map.clear(),
    getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
    key: (index: number) => Array.from(map.keys())[index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, String(value)),
  } as unknown as Storage
}

beforeEach(() => {
  ;(globalThis as any).localStorage = memoryStorage()
})

import { registerProof, markProof, listProofs } from '../records'
import { createEdition, listEditions } from '../editions'
import { evaluateReceipt, describeTrial, archiveEdition } from '../workflow'
import { printableProofs, renderCandidateBody, renderHtmlDocument, escapeText } from '../candidate'

function registerAll() {
  const q1 = registerProof({
    paper: 'CX-2026', number: '1', audience: '考生', note: '备注一',
    body: '<p>计算 <strong>12+8</strong></p><ol><li>对齐</li><li>进位</li></ol>',
  })
  const q2 = registerProof({
    paper: 'CX-2026', number: '2', audience: '考生', note: '',
    body: '<ul><li>甲</li><li>乙</li></ul>',
  })
  const q3old = registerProof({
    paper: 'CX-2026', number: '3', audience: '考生', note: '旧题备注',
    body: '<p>旧题内容-RETRO-7781 <em>旧强调</em></p><ol><li>旧步骤</li></ol>',
  })
  registerProof({ paper: 'CX-2026', number: '9', audience: '内部', note: '内部题', body: '<p>内部</p>' })
  return { q1, q2, q3old }
}

function initialEdition(proofs: ReturnType<typeof listProofs>, ids: string[]) {
  const items = proofs
    .filter((p) => ids.includes(p.id))
    .map((p) => ({
      proofId: p.id, number: p.number, audience: p.audience,
      bodyHTML: `<section-body-${p.number}>`, enteredAt: p.enteredAt,
    }))
  return createEdition({ paper: 'CX-2026', kind: '初签', items })
}

describe('考生选择器（预览/下载共用）', () => {
  it('只保留同试卷、考生用途、准印状态的题，且保持登记顺序', () => {
    registerAll()
    const before = listProofs()
    expect(printableProofs(before, 'CX-2026').map((p) => p.number)).toEqual([])
    for (const p of before.filter((p) => p.audience === '考生')) markProof(p.id, '准印')
    const after = listProofs()
    expect(printableProofs(after, 'CX-2026').map((p) => p.number)).toEqual(['1', '2', '3'])
    // 内部题即使准印也不进入考生件
    const internal = after.find((p) => p.number === '9')!
    markProof(internal.id, '准印')
    expect(printableProofs(listProofs(), 'CX-2026').map((p) => p.number)).toEqual(['1', '2', '3'])
    // 别的试卷不混入
    expect(printableProofs(listProofs(), 'OTHER').length).toBe(0)
  })

  it('escapeText 转义题号/试卷号中的特殊字符', () => {
    expect(escapeText('第<"x">&')).toBe('第&lt;&quot;x&quot;&gt;&amp;')
  })

  it('预览正文片段与独立文档共用同一段 body，章节标记逐字一致', () => {
    const items = [{ number: '3', html: '<p>新题 <strong>重点</strong></p><ol><li>a</li><li>b</li></ol>' }]
    const body = renderCandidateBody('CX-2026', items)
    const doc = renderHtmlDocument('考生校样 CX-2026', body)
    expect(body).toContain('<h1>考生校样 CX-2026</h1>')
    expect(body).toContain('<section><h2>第 3 题</h2><div><p>新题 <strong>重点</strong></p><ol><li>a</li><li>b</li></ol></div></section>')
    expect(doc).toContain(body)
    expect(doc).toContain('<!doctype html>')
    // 渲染结果不生成任何属性（输入正文已是清洗后 HTML；题号经转义）
    expect(body).not.toMatch(/\s(class|style|id|data-)=/)
  })
})

describe('印次回执试办状态机', () => {
  it('查无回执 → not-found', () => {
    const trial = evaluateReceipt('NO-SUCH-EDITION', [], [])
    expect(trial.code).toBe('not-found')
    expect(describeTrial(trial).action).toBe('none')
  })

  it('原印次题目仍全部准印 → unchanged', () => {
    const { q1, q2, q3old } = registerAll()
    for (const p of listProofs().filter((p) => p.audience === '考生')) markProof(p.id, '准印')
    const e0 = initialEdition(listProofs(), [q1.id, q2.id, q3old.id])
    const trial = evaluateReceipt(e0.id)
    expect(trial.code).toBe('unchanged')
    expect(describeTrial(trial).action).toBe('reissue')
  })

  it('退回整题且替换稿未准印 → wait-review，明确先等复核', () => {
    const { q1, q2, q3old } = registerAll()
    for (const p of listProofs().filter((p) => p.audience === '考生')) markProof(p.id, '准印')
    const e0 = initialEdition(listProofs(), [q1.id, q2.id, q3old.id])
    markProof(q3old.id, '退回')
    // 新替换稿已登记但仍是待校
    registerProof({ paper: 'CX-2026', number: '3', audience: '考生', note: '', body: '<p>新题-REPLACED</p>' })
    const trial = evaluateReceipt(e0.id)
    expect(trial.code).toBe('wait-review')
    expect(trial.pendingNumbers).toEqual(['3'])
    expect(describeTrial(trial).title).toContain('先等复核')
    expect(describeTrial(trial).action).toBe('none')
  })

  it('同题号替换稿准印后 → ready-erratum，可出一份勘误', () => {
    const { q1, q2, q3old } = registerAll()
    for (const p of listProofs().filter((p) => p.audience === '考生')) markProof(p.id, '准印')
    const e0 = initialEdition(listProofs(), [q1.id, q2.id, q3old.id])
    markProof(q3old.id, '退回')
    const replacement = registerProof({ paper: 'CX-2026', number: '3', audience: '考生', note: '', body: '<p>新题-REPLACED-3392</p>' })
    markProof(replacement.id, '准印')
    const trial = evaluateReceipt(e0.id)
    expect(trial.code).toBe('ready-erratum')
    expect(trial.readyNumbers).toEqual(['3'])
    expect(trial.changed[0].replacement?.id).toBe(replacement.id)
    expect(describeTrial(trial).action).toBe('issue-erratum')
  })

  it('勘误子印次出具后 → erratum-issued，考务可领取', () => {
    const { q3old } = registerAll()
    for (const p of listProofs().filter((p) => p.audience === '考生')) markProof(p.id, '准印')
    const e0 = initialEdition(listProofs(), [q3old.id])
    markProof(q3old.id, '退回')
    const replacement = registerProof({ paper: 'CX-2026', number: '3', audience: '考生', note: '', body: '<p>新题</p>' })
    markProof(replacement.id, '准印')
    const errata = createEdition({
      paper: 'CX-2026', kind: '勘误', basedOn: e0.id,
      items: [{ proofId: replacement.id, number: '3', audience: '考生', bodyHTML: '<p>新题</p>', enteredAt: replacement.enteredAt }],
    })
    const trial = evaluateReceipt(e0.id)
    expect(trial.code).toBe('erratum-issued')
    expect(trial.errata.map((e) => e.id)).toContain(errata.id)
    expect(describeTrial(trial).action).toBe('collect-erratum')
  })

  it('路径B：归档后替换未确认 → archive-wait；确认后 → ready-reissue', () => {
    const { q3old } = registerAll()
    for (const p of listProofs().filter((p) => p.audience === '考生')) markProof(p.id, '准印')
    const e0 = initialEdition(listProofs(), [q3old.id])
    markProof(q3old.id, '退回')
    archiveEdition(e0.id, '下一班')
    expect(listEditions().find((e) => e.id === e0.id)?.state).toBe('只可查回')
    expect(evaluateReceipt(e0.id).code).toBe('archive-wait')

    const replacement = registerProof({ paper: 'CX-2026', number: '3', audience: '考生', note: '', body: '<p>补领新题</p>' })
    markProof(replacement.id, '准印')
    const trial = evaluateReceipt(e0.id)
    expect(trial.code).toBe('ready-reissue')
    expect(describeTrial(trial).action).toBe('issue-reissue')
  })

  it('补领整份子印次存在后 → reissue-issued', () => {
    const { q3old } = registerAll()
    for (const p of listProofs().filter((p) => p.audience === '考生')) markProof(p.id, '准印')
    const e0 = initialEdition(listProofs(), [q3old.id])
    markProof(q3old.id, '退回')
    const replacement = registerProof({ paper: 'CX-2026', number: '3', audience: '考生', note: '', body: '<p>新题</p>' })
    markProof(replacement.id, '准印')
    archiveEdition(e0.id)
    createEdition({
      paper: 'CX-2026', kind: '补领整份', basedOn: e0.id,
      items: [{ proofId: replacement.id, number: '3', audience: '考生', bodyHTML: '<p>新题</p>', enteredAt: replacement.enteredAt }],
    })
    expect(evaluateReceipt(e0.id).code).toBe('reissue-issued')
  })
})
