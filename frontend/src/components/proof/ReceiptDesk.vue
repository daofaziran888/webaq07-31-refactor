<template>
  <section class="receipt-desk" aria-label="印次回执与领件">
    <div class="desk-head">
      <h3>印次回执 · 查回与考务试办</h3>
      <p class="muted">每次签发都登记不可变印次；持同一回执可查回原内容，并区分现在能领勘误、补领整份还是先等复核。</p>
    </div>

    <form class="filter-bar receipt-query" @submit.prevent="runCheck">
      <label class="filter-item receipt-field">
        <span>印次编号（回执号）</span>
        <input v-model.trim="queryId" list="edition-id-list" placeholder="例如 YC-20261212-AB12-01" aria-label="印次编号" />
        <datalist id="edition-id-list">
          <option v-for="edition in editions" :key="edition.id" :value="edition.id" />
        </datalist>
      </label>
      <label class="filter-item receipt-field actor-field">
        <span>办理人 / 班次（可选）</span>
        <input v-model.trim="actor" placeholder="如下一班" aria-label="办理人或班次" />
      </label>
      <button class="btn primary" type="submit" data-testid="receipt-check">持回执试办</button>
      <label class="filter-item receipt-field">
        <span>或从台账选择</span>
        <select v-model="selectedId" aria-label="选择印次">
          <option value="" disabled>选择印次</option>
          <option v-for="edition in editions" :key="edition.id" :value="edition.id">
            {{ edition.id }}｜{{ edition.paper }}｜{{ edition.kind }}｜{{ edition.state }}
          </option>
        </select>
      </label>
    </form>

    <div
      v-if="trial.code !== 'not-found' && trial.edition"
      class="trial-banner"
      :class="`tone-${desc.tone}`"
      role="status"
      data-testid="receipt-trial-result"
      :data-code="trial.code"
    >
      <div class="trial-title" data-testid="trial-title">{{ desc.title }}</div>
      <p class="trial-detail">{{ desc.detail }}</p>
      <ul v-if="trial.changed.length" class="changed-list" data-testid="changed-items">
        <li v-for="changed in trial.changed" :key="changed.oldProofId">
          第 {{ changed.number }} 题：原签发稿（{{ changed.oldProof?.status ?? '记录缺失' }}）
          <template v-if="changed.replacement">
            → 同题号替换稿已<span class="ok-text">准印</span>（{{ changed.replacement.id.slice(0, 8) }}…）
          </template>
          <template v-else>
            → 同题号替换稿<span class="warn-text">尚未准印</span>
          </template>
        </li>
      </ul>
      <div class="trial-actions">
        <button
          v-if="desc.action === 'issue-erratum'"
          type="button"
          class="btn primary"
          data-testid="action-issue-erratum"
          @click="doIssueErratum"
        >办理撤换 · 出一张更正（勘误）并下载</button>
        <button
          v-if="desc.action === 'collect-erratum'"
          type="button"
          class="btn primary"
          data-testid="action-collect-erratum"
          @click="doCollectErrata"
        >领取勘误件（下载）</button>
        <button
          v-if="canArchive"
          type="button"
          class="btn"
          data-testid="action-archive"
          @click="doArchive"
        >旧件转为只可查回</button>
        <button
          v-if="desc.action === 'issue-reissue'"
          type="button"
          class="btn primary"
          data-testid="action-issue-reissue"
          @click="doIssueReissue"
        >重新确认 · 补领整份并下载</button>
        <button
          v-if="desc.action === 'collect-reissue'"
          type="button"
          class="btn primary"
          data-testid="action-collect-reissue"
          @click="doCollectReissue"
        >领取补领整份（下载）</button>
        <button
          v-if="desc.action === 'reissue'"
          type="button"
          class="btn"
          data-testid="action-reissue-current"
          @click="doReissueCurrent"
        >按当前准印决定再出考生校样</button>
        <button type="button" class="btn ghost" data-testid="action-view-base" @click="openView(trial.edition!)">
          查回原印次内容
        </button>
        <button type="button" class="btn ghost" @click="doDownloadReceipt(trial.edition!)">下载回执 JSON</button>
      </div>
    </div>
    <div v-else-if="trial.code === 'not-found'" class="trial-banner tone-bad" role="status" data-testid="receipt-trial-result">
      <div class="trial-title">{{ desc.title }}</div>
      <p class="trial-detail">{{ desc.detail }}</p>
    </div>
    <p v-if="actionMessage" class="action-message" :data-tone="messageTone" role="status" data-testid="receipt-action-message">{{ actionMessage }}</p>

    <div class="table-scroll editions-table-wrap">
      <table class="data-table editions-table">
        <thead>
          <tr>
            <th>印次编号</th><th>试卷号</th><th>类型</th><th>状态</th><th>签发时间</th><th>题数</th><th>原印次</th><th>办理</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="edition in editions" :key="edition.id" :data-edition-id="edition.id">
            <td class="mono">{{ edition.id }}</td>
            <td>{{ edition.paper }}</td>
            <td>{{ edition.kind }}</td>
            <td><span class="state-tag" :data-state="edition.state">{{ edition.state }}</span></td>
            <td class="nowrap">{{ formatTime(edition.createdAt) }}</td>
            <td>{{ edition.items.length }}</td>
            <td class="mono">{{ edition.basedOn ?? '—' }}</td>
            <td>
              <button type="button" class="btn small" :data-testid="`view-${edition.id}`" @click="openView(edition)">查回</button>
              <button type="button" class="btn small" @click="doDownloadReceipt(edition)">回执</button>
              <button type="button" class="btn small" @click="selectEdition(edition.id)">试办</button>
            </td>
          </tr>
          <tr v-if="!editions.length"><td colspan="8">尚无印次记录；在印务窗口签发考生校样后自动登记。</td></tr>
        </tbody>
      </table>
    </div>

    <div v-if="viewing" class="modal-backdrop" @click.self="closeView">
      <div class="modal receipt-modal" role="dialog" aria-modal="true" :aria-label="`印次 ${viewing.id} 查回`">
        <div class="modal-head">
          <h3>原印次查回 · {{ viewing.id }}</h3>
          <button type="button" class="btn small" aria-label="关闭" @click="closeView">关闭</button>
        </div>
        <p class="muted">
          {{ viewing.paper }} ｜ {{ viewing.kind }} ｜ {{ viewing.state }} ｜ {{ formatTime(viewing.createdAt) }}
          <template v-if="viewing.basedOn"> ｜ 针对原印次 {{ viewing.basedOn }}</template>
        </p>
        <div class="snapshot-paper" data-testid="edition-snapshot" v-html="editionBodyHTML(viewing)"></div>
        <h4>办理记录</h4>
        <ol class="event-list">
          <li v-for="(event, index) in viewing.events" :key="index">
            <span class="muted">{{ formatTime(event.at) }}</span> {{ event.type }}：{{ event.text }}
            <span v-if="event.actor" class="muted">（{{ event.actor }}）</span>
          </li>
        </ol>
        <div class="modal-actions">
          <button type="button" class="btn primary" @click="doDownloadEdition(viewing)">下载该印次公开件</button>
          <button type="button" class="btn" @click="doDownloadReceipt(viewing)">下载回执 JSON</button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useEditions, useProofs } from '@/proof/useProofStore'
import { lastEditionId, listEditions, type Edition } from '@/proof/editions'
import { evaluateReceipt, describeTrial, recordReceiptCheck, archiveEdition, issueErratum, issueReissue, recordCollection, issueInitialEdition } from '@/proof/workflow'
import { downloadEditionDocument, downloadEditionReceipt, downloadTextFile, editionBodyHTML } from '@/proof/printing'
import { buildCandidateDocument, candidateFileName } from '@/proof/candidate'
import { listProofs } from '@/proof/records'

const props = defineProps<{ focusEditionId?: string; actor?: string }>()

const editions = useEditions()
const proofs = useProofs()
const actor = ref(props.actor ?? '')
const queryId = ref(props.focusEditionId ?? lastEditionId())
const selectedId = ref(props.focusEditionId ?? lastEditionId() ?? '')
const viewing = ref<Edition | null>(null)
const actionMessage = ref('')
const messageTone = ref<'ok' | 'bad'>('ok')

watch(() => props.actor, (value) => { if (value) actor.value = value })
watch(() => props.focusEditionId, (value) => {
  if (value) {
    selectedId.value = value
    queryId.value = value
  }
})

// 台账首次加载后若没有选中项，落到最近一次印次。
watch(editions, (list) => {
  if (!selectedId.value && list.length) selectedId.value = lastEditionId() || list[0].id
}, { immediate: true })

const trial = computed(() => evaluateReceipt(selectedId.value || queryId.value, proofs.value, editions.value))
const desc = computed(() => describeTrial(trial.value))
// 路径 B：在旧初签件仍有效、但题已撤回/待替换时，可由下一班/考务把旧件归档为只可查回。
const canArchive = computed(() =>
  trial.value.edition?.kind === '初签'
  && ['wait-review', 'ready-erratum', 'unchanged'].includes(trial.value.code),
)

function setMessage(text: string, tone: 'ok' | 'bad' = 'ok'): void {
  actionMessage.value = text
  messageTone.value = tone
}

function formatTime(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { hour12: false })
}

function selectEdition(id: string): void {
  selectedId.value = id
  queryId.value = id
  setMessage(`已选择印次 ${id}，可点击“持回执试办”核对领件资格。`)
}

function runCheck(): void {
  const id = queryId.value.trim() || selectedId.value
  if (!id) {
    setMessage('请输入或选择印次编号', 'bad')
    return
  }
  selectedId.value = id
  try {
    const result = recordReceiptCheck(id, actor.value)
    setMessage(`试办完成：${describeTrial(result).title}`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : String(error), 'bad')
  }
}

function refreshAfterAction(): void {
  // 落盘事件会经 useEditions/useProofs 订阅刷新；这里再读一次兜底。
  editions.value = listEditions()
  proofs.value = listProofs()
}

function doIssueErratum(): void {
  try {
    const erratum = issueErratum(selectedId.value, actor.value)
    downloadEditionDocument(erratum)
    refreshAfterAction()
    setMessage(`已办理撤换并下载勘误 ${erratum.id}（仅含替换题，原旧题未混入）`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : String(error), 'bad')
  }
}

function doCollectErrata(): void {
  try {
    const children = editions.value.filter((e) => e.basedOn === selectedId.value && e.kind === '勘误')
    const latest = children[children.length - 1]
    if (!latest) throw new Error('尚未出具勘误件')
    const recorded = recordCollection(latest.id, actor.value) ?? latest
    downloadEditionDocument(recorded)
    refreshAfterAction()
    setMessage(`已领取勘误件 ${recorded.id}`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : String(error), 'bad')
  }
}

function doArchive(): void {
  try {
    archiveEdition(selectedId.value, actor.value)
    refreshAfterAction()
    setMessage(`印次 ${selectedId.value} 已转为只可查回，等待替换稿重新确认。`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : String(error), 'bad')
  }
}

function doIssueReissue(): void {
  try {
    const reissue = issueReissue(selectedId.value, actor.value)
    downloadEditionDocument(reissue)
    refreshAfterAction()
    setMessage(`已补领整份 ${reissue.id} 并下载（包含当前全部准印考生题）`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : String(error), 'bad')
  }
}

function doCollectReissue(): void {
  try {
    const children = editions.value.filter((e) => e.basedOn === selectedId.value && e.kind === '补领整份')
    const latest = children[children.length - 1]
    if (!latest) throw new Error('尚未出具补领整份')
    const recorded = recordCollection(latest.id, actor.value) ?? latest
    downloadEditionDocument(recorded)
    refreshAfterAction()
    setMessage(`已领取补领整份 ${recorded.id}`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : String(error), 'bad')
  }
}

function doReissueCurrent(): void {
  try {
    const paper = trial.value.edition?.paper ?? ''
    const edition = issueInitialEdition(paper, actor.value)
    const html = buildCandidateDocument(listProofs(), paper)
    downloadTextFile(candidateFileName(paper), html, 'text/html;charset=utf-8')
    refreshAfterAction()
    setMessage(`已按当前准印决定再出考生校样并登记印次 ${edition.id}`)
  } catch (error) {
    setMessage(error instanceof Error ? error.message : String(error), 'bad')
  }
}

function doDownloadEdition(edition: Edition): void {
  recordCollection(edition.id, actor.value)
  downloadEditionDocument(edition)
  refreshAfterAction()
}

function doDownloadReceipt(edition: Edition): void {
  downloadEditionReceipt(edition)
  setMessage(`回执 ${edition.id} 已下载`)
}

function openView(edition: Edition): void {
  viewing.value = edition
}

function closeView(): void {
  viewing.value = null
}
</script>

<style scoped>
.receipt-desk {
  margin-top: 22px;
  background: #fff;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 18px;
}
.desk-head h3 {
  margin: 0 0 4px;
  font-size: 17px;
  color: #173c32;
}
.muted { color: var(--muted); font-size: 13px; }
.receipt-query { margin: 12px 0; align-items: flex-end; }
.receipt-field { min-width: 220px; flex: 1 1 220px; }
.actor-field { flex: 0 1 160px; min-width: 140px; }
.receipt-field span { display: block; font-size: 12px; color: var(--muted); margin-bottom: 4px; }
.receipt-field input, .receipt-field select {
  width: 100%;
  border: 1px solid #9eafa4;
  border-radius: 6px;
  padding: 8px;
  font: inherit;
}
.trial-banner {
  border: 1px solid var(--border);
  border-left-width: 5px;
  border-radius: 10px;
  padding: 14px 16px;
  margin: 12px 0;
  background: #f8faf8;
}
.tone-ok { border-left-color: #2f7d4f; background: #f1f8f3; }
.tone-warn { border-left-color: #b7791f; background: #fdf6e9; }
.tone-bad { border-left-color: #b42318; background: #fdf2f1; }
.tone-info { border-left-color: #1f6feb; background: #f2f6ff; }
.trial-title { font-weight: 700; font-size: 15px; margin-bottom: 6px; }
.trial-detail { margin: 0 0 8px; font-size: 13px; line-height: 1.7; }
.changed-list { margin: 6px 0 10px; padding-left: 20px; font-size: 13px; line-height: 1.8; }
.ok-text { color: #2f7d4f; font-weight: 700; }
.warn-text { color: #b7791f; font-weight: 700; }
.trial-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.action-message { font-size: 13px; padding: 8px 12px; border-radius: 8px; background: #e6ede7; color: #173c32; }
.action-message[data-tone='bad'] { color: #b42318; background: #fdf2f1; }
.editions-table-wrap { margin-top: 14px; }
.mono { font-family: 'IBM Plex Mono', ui-monospace, monospace; font-size: 12px; white-space: nowrap; }
.nowrap { white-space: nowrap; }
.btn.small { min-height: 32px; padding: 3px 10px; font-size: 12px; margin-right: 4px; }
.state-tag { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; background: #e6ede7; color: #344e40; white-space: nowrap; }
.state-tag[data-state='已出勘误'] { background: #e3edff; color: #1d4ed8; }
.state-tag[data-state='只可查回'] { background: #f3e8d8; color: #8a5a17; }
.state-tag[data-state='已补领整份'] { background: #e2f3e8; color: #1f7a44; }
.modal-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.modal-head h3 { margin: 0; font-size: 17px; }
.receipt-modal { width: min(820px, 100%); }
.snapshot-paper {
  border: 1px dashed var(--border);
  border-radius: 8px;
  padding: 14px 18px;
  background: #fff;
  margin: 10px 0 14px;
  line-height: 1.8;
}
.snapshot-paper h1 { font-size: 20px; margin: 0 0 12px; }
.snapshot-paper h2 { font-size: 16px; margin: 14px 0 6px; }
.snapshot-paper section + section { border-top: 1px solid #eef2ef; padding-top: 8px; }
.event-list { font-size: 12.5px; line-height: 1.9; padding-left: 20px; margin: 6px 0 14px; }
.modal-actions { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
