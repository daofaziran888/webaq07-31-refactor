// 印次回执的试办判定与撤换/再出件办理。
// 核心判定 evaluateReceipt 是纯计算（传入 records 即可），
// 保证“能领勘误 / 先等复核 / 只可查回 / 补领整份”的区分稳定可测。

import {
  appendEditionEvent,
  createEdition,
  findChildEditions,
  getEdition,
  listEditions,
  snapshotCandidateItems,
  toEditionItem,
  type Edition,
  type EditionItem,
} from './editions'
import { listProofs, type Proof } from './records'

export type TrialCode =
  | 'not-found'
  | 'unchanged' // 原印次各题仍是当前准印考生题
  | 'wait-review' // 有题被退回，但替换稿尚未全部准印
  | 'ready-erratum' // 替换稿已准印，可办理撤换、出一份勘误
  | 'erratum-issued' // 勘误已出具，考务可领取
  | 'archive-wait' // 旧件已转为只可查回，替换稿仍在复核
  | 'ready-reissue' // 旧件归档且替换已确认，可补领整份
  | 'reissue-issued' // 补领整份已出具，考务可领取

export interface ChangedItem {
  number: string
  oldProofId: string
  oldProof?: Proof
  /** 同试卷、同题号的最新已准印考生替换稿；没有则为 null。 */
  replacement: Proof | null
}

export interface ReceiptTrial {
  code: TrialCode
  editionId: string
  edition?: Edition
  changed: ChangedItem[]
  errata: Edition[]
  reissues: Edition[]
  pendingNumbers: string[]
  readyNumbers: string[]
}

function findReplacement(proofs: Proof[], base: Edition, oldItem: EditionItem): Proof | null {
  let replacement: Proof | null = null
  for (const proof of proofs) {
    if (proof.paper !== base.paper) continue
    if (proof.number !== oldItem.number) continue
    if (proof.audience !== '考生' || proof.status !== '准印') continue
    if (proof.id === oldItem.proofId) continue
    // 数组顺序即登记顺序，靠后的是更新的替换稿。
    replacement = proof
  }
  return replacement
}

/**
 * 持同一印次回执试办：对照原印次快照、当前校样状态与已办理的子印次，
 * 给出考务此刻能办什么的明确结论。任何结论都不把旧题正文当作新件内容。
 */
export function evaluateReceipt(
  editionId: string,
  proofs: Proof[] = listProofs(),
  editions: Edition[] = listEditions(),
): ReceiptTrial {
  const id = editionId.trim()
  const edition = editions.find((entry) => entry.id === id)
  if (!edition) {
    return {
      code: 'not-found',
      editionId: id,
      changed: [],
      errata: [],
      reissues: [],
      pendingNumbers: [],
      readyNumbers: [],
    }
  }

  const changed: ChangedItem[] = []
  for (const item of edition.items) {
    const source = proofs.find((proof) => proof.id === item.proofId)
    const stillApproved =
      source &&
      source.paper === edition.paper &&
      source.audience === '考生' &&
      source.status === '准印'
    if (stillApproved) continue
    const replacement = findReplacement(proofs, edition, item)
    changed.push({ number: item.number, oldProofId: item.proofId, oldProof: source, replacement })
  }

  const errata = findChildEditions(edition.id, '勘误')
  const reissues = findChildEditions(edition.id, '补领整份')
  const pendingNumbers = changed.filter((entry) => !entry.replacement).map((entry) => entry.number)
  const readyNumbers = changed.filter((entry) => entry.replacement).map((entry) => entry.number)
  const replacementsReady = changed.length > 0 && pendingNumbers.length === 0

  let code: TrialCode
  if (reissues.length > 0) {
    code = 'reissue-issued'
  } else if (errata.length > 0) {
    code = 'erratum-issued'
  } else if (edition.state === '只可查回') {
    code = replacementsReady ? 'ready-reissue' : 'archive-wait'
  } else if (changed.length === 0) {
    code = 'unchanged'
  } else {
    code = replacementsReady ? 'ready-erratum' : 'wait-review'
  }

  return { code, editionId: edition.id, edition, changed, errata, reissues, pendingNumbers, readyNumbers }
}

export interface TrialDescription {
  tone: 'info' | 'ok' | 'warn' | 'bad'
  title: string
  detail: string
  /** 界面主操作标识，组件据此显示按钮。 */
  action: 'none' | 'issue-erratum' | 'collect-erratum' | 'archive' | 'issue-reissue' | 'collect-reissue' | 'reissue'
}

export function describeTrial(trial: ReceiptTrial): TrialDescription {
  const eid = trial.editionId
  const numbers = trial.changed.map((entry) => `第 ${entry.number} 题`).join('、')
  switch (trial.code) {
    case 'not-found':
      return {
        tone: 'bad',
        title: `查无印次回执 ${eid}`,
        detail: '请核对印次编号；原印次只在本机印务台账中查回，回执号须与签发记录一致。',
        action: 'none',
      }
    case 'unchanged':
      return {
        tone: 'ok',
        title: `印次 ${eid} 的签发内容仍全部为准印`,
        detail: '回执对应题目与当前考生准印决定一致，可继续按当前决定签发；原印次内容保持原样。',
        action: 'reissue',
      }
    case 'wait-review':
      return {
        tone: 'warn',
        title: '先等复核：暂不能领取勘误或整份',
        detail: `${numbers} 已被退回整题，同题号替换稿尚未登记准印。考务此刻只能查回原印次，不能把旧题内容重新混入新件。`,
        action: 'none',
      }
    case 'ready-erratum':
      return {
        tone: 'ok',
        title: '可接收一份勘误',
        detail: `${numbers} 的准印替换稿已就绪。下一班可从原预览办理撤换，就原印次 ${eid} 出具一张只含替换题的更正件。`,
        action: 'issue-erratum',
      }
    case 'erratum-issued': {
      const latest = trial.errata[trial.errata.length - 1]
      return {
        tone: 'ok',
        title: `勘误件 ${latest?.id ?? ''} 已出具，考务可领取`,
        detail: `原印次 ${eid} 的失效题已由勘误件替换（${trial.readyNumbers.map((n) => `第 ${n} 题`).join('、')}）；原印次旧内容仍可查回，不会混入勘误。`,
        action: 'collect-erratum',
      }
    }
    case 'archive-wait':
      return {
        tone: 'warn',
        title: '旧件只可查回，替换稿等待重新确认',
        detail: `印次 ${eid} 已归档为只可查回；${numbers} 的替换稿尚未准印，考务须先等复核，确认后才能补领整份。`,
        action: 'none',
      }
    case 'ready-reissue':
      return {
        tone: 'ok',
        title: '可补领整份',
        detail: `旧印次 ${eid} 保持只可查回；${numbers} 的替换题已重新准印，可按当前准印决定出具完整考生件供考务补领。`,
        action: 'issue-reissue',
      }
    case 'reissue-issued': {
      const latest = trial.reissues[trial.reissues.length - 1]
      return {
        tone: 'ok',
        title: `补领整份 ${latest?.id ?? ''} 已出具，考务可领取`,
        detail: `原印次 ${eid} 仅保留查回；新整份已包含全部当前准印考生题，且不含已退回的旧题内容。`,
        action: 'collect-reissue',
      }
    }
  }
}

/** 考务点“试办查询”时留痕。 */
export function recordReceiptCheck(editionId: string, actor?: string): ReceiptTrial {
  const trial = evaluateReceipt(editionId)
  if (trial.edition) {
    const desc = describeTrial(trial)
    appendEditionEvent(
      editionId,
      { type: '试办查询', text: `考务持回执试办：${desc.title}`, actor: actor?.trim() || undefined },
    )
  }
  return evaluateReceipt(editionId)
}

/** 把旧印次转为只可查回（路径 B 的第一步）。 */
export function archiveEdition(editionId: string, actor?: string): Edition | undefined {
  return appendEditionEvent(
    editionId,
    {
      type: '归档',
      text: '旧件转为只可查回，保留历史与原内容核查，不再作为新发件来源',
      actor: actor?.trim() || undefined,
    },
    '只可查回',
  )
}

/**
 * 路径 A：从原印次办理一次撤换，出具一张勘误。
 * 仅当每个失效题都有同题号、已准印的考生替换稿时才可办理；
 * 勘误快照只取替换稿，绝不携带旧题正文。
 */
export function issueErratum(baseEditionId: string, actor?: string): Edition {
  const trial = evaluateReceipt(baseEditionId)
  if (!trial.edition) throw new Error('找不到该印次回执')
  if (trial.code !== 'ready-erratum') {
    const desc = describeTrial(trial)
    throw new Error(desc.title)
  }
  const proofs = listProofs()
  const items: EditionItem[] = trial.changed
    .filter((entry) => entry.replacement)
    .map((entry) => toEditionItem(entry.replacement as Proof))
  const erratum = createEdition({
    paper: trial.edition.paper,
    kind: '勘误',
    items,
    basedOn: trial.edition.id,
    actor,
    eventText: `就原印次 ${trial.edition.id} 办理撤换，出具勘误 ${items.map((item) => `第 ${item.number} 题`).join('、')}`,
  })
  appendEditionEvent(
    trial.edition.id,
    {
      type: '出勘误',
      text: `已从原预览办理撤换，出具勘误印次 ${erratum.id}（${items.length} 题）`,
      actor: actor?.trim() || undefined,
    },
    '已出勘误',
  )
  return erratum
}

/** 路径 B：旧件归档并重新确认后，按当前准印决定补领一整份。 */
export function issueReissue(baseEditionId: string, actor?: string): Edition {
  const trial = evaluateReceipt(baseEditionId)
  if (!trial.edition) throw new Error('找不到该印次回执')
  if (trial.code !== 'ready-reissue') {
    const desc = describeTrial(trial)
    throw new Error(desc.title)
  }
  const proofs = listProofs()
  const items = snapshotCandidateItems(proofs, trial.edition.paper)
  if (!items.length) throw new Error('当前试卷没有可签发的准印考生题')
  const reissue = createEdition({
    paper: trial.edition.paper,
    kind: '补领整份',
    items,
    basedOn: trial.edition.id,
    actor,
    eventText: `旧印次 ${trial.edition.id} 归档后补领整份，共 ${items.length} 题`,
  })
  appendEditionEvent(
    trial.edition.id,
    {
      type: '补领整份',
      text: `已按重新确认的准印决定补领整份 ${reissue.id}（${items.length} 题）`,
      actor: actor?.trim() || undefined,
    },
    '已补领整份',
  )
  return reissue
}

/** 重新领取已出具的勘误 / 补领件（按快照重建，内容与原交付一致），并记录领取。 */
export function recordCollection(editionId: string, actor?: string): Edition | undefined {
  const edition = getEdition(editionId)
  if (!edition) return undefined
  appendEditionEvent(
    editionId,
    { type: '领取', text: `考务领取${edition.kind}件（${edition.items.length} 题）`, actor: actor?.trim() || undefined },
  )
  return getEdition(editionId)
}

/** 印务窗口主入口：按当前准印决定签发一份完整初签考生件并登记印次。 */
export function issueInitialEdition(paper: string, actor?: string): Edition {
  const proofs = listProofs()
  const items = snapshotCandidateItems(proofs, paper)
  if (!items.length) throw new Error('当前试卷没有已准印的考生题，不能签发考生校样')
  return createEdition({
    paper,
    kind: '初签',
    items,
    actor,
    eventText: `印务窗口签发考生校样，共 ${items.length} 题（与考生预览同一准印决定）`,
  })
}
