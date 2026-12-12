<template>
  <section class="page">
    <header class="page-head">
      <div>
        <h2>印制校样（印务窗口）</h2>
        <p class="page-desc">印务窗口登记校样、核对印制范围并签发考生版。考生预览与实际领件下载共用同一次准印决定。</p>
      </div>
    </header>

    <form class="filter-bar" @submit.prevent="register">
      <label class="filter-item">试卷号<input v-model.trim="draft.paper" required aria-label="试卷号"></label>
      <label class="filter-item">题号<input v-model.trim="draft.number" required aria-label="题号"></label>
      <label class="filter-item">用途
        <select v-model="draft.audience" aria-label="用途"><option>考生</option><option>内部</option></select>
      </label>
      <label class="filter-item proof-body-field">校样正文<textarea v-model="draft.body" required aria-label="校样正文" placeholder="支持 &lt;p&gt;、&lt;em&gt;、&lt;strong&gt;、&lt;ol&gt;、&lt;ul&gt;、&lt;li&gt;；属性会被清洗"></textarea></label>
      <label class="filter-item">内部备注<input v-model="draft.note" aria-label="内部备注"></label>
      <button class="btn primary" type="submit" data-testid="register-proof">登记校样</button>
    </form>
    <p v-if="message" class="page-message" role="status" data-testid="print-message">{{ message }}</p>

    <div class="table-scroll">
      <table class="data-table">
        <thead>
          <tr><th>试卷号</th><th>题号</th><th>用途</th><th>校样预览（原预览）</th><th>内部备注</th><th>状态</th><th>办理</th></tr>
        </thead>
        <tbody>
          <tr v-for="proof in proofs" :key="proof.id" :data-proof-id="proof.id" :data-status="proof.status">
            <td>{{ proof.paper }}</td>
            <td class="nowrap">{{ proof.number }}</td>
            <td>{{ proof.audience }}</td>
            <td><div class="proof-preview" aria-label="校样预览" data-testid="internal-proof-preview" v-html="proofHTML(proof.body)"></div></td>
            <td class="note-cell">{{ proof.note }}</td>
            <td><span class="status-tag" :data-status="proof.status">{{ proof.status }}</span></td>
            <td class="row-actions">
              <button type="button" class="btn small" :data-testid="`approve-${proof.id}`" @click="decide(proof.id, '准印')">准印</button>
              <button type="button" class="btn small" :data-testid="`reject-${proof.id}`" @click="decide(proof.id, '退回')">退回</button>
            </td>
          </tr>
          <tr v-if="!proofs.length"><td colspan="7">暂无校样</td></tr>
        </tbody>
      </table>
    </div>

    <section class="issue-block" aria-label="考生领件实际下载">
      <h3 class="block-title">考生领件 · 实际下载（与考生预览同一准印决定）</h3>
      <form class="filter-bar issue-bar" @submit.prevent="issue">
        <label class="filter-item">签发试卷号
          <select v-model="issuePaper" required aria-label="签发试卷号" data-testid="issue-paper-select">
            <option disabled value="">选择试卷</option>
            <option v-for="paper in papers" :key="paper" :value="paper">{{ paper }}</option>
          </select>
        </label>
        <label class="filter-item">办理班次 / 经办人（可选）
          <input v-model.trim="actor" aria-label="办理班次或经办人" placeholder="如：下一班">
        </label>
        <button class="btn primary" type="submit" :disabled="!available.length" data-testid="download-candidate">下载考生校样</button>
        <a
          class="btn preview-entry"
          :href="candidatePreviewHref"
          target="_blank"
          rel="noopener"
          data-testid="open-candidate-preview"
          :aria-disabled="!issuePaper"
          @click="onOpenPreview"
        >考生预览（公开入口）</a>
        <p aria-live="polite" class="issue-count" data-testid="available-count">{{ available.length }} 题可签发（考生 · 准印）</p>
      </form>
      <p v-if="issueMessage" class="page-message success" role="status" data-testid="issue-message">{{ issueMessage }}</p>
    </section>

    <ReceiptDesk :focus-edition-id="lastIssuedId || undefined" :actor="actor" />
  </section>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { proofHTML } from '@/proof/content'
import { registerProof, markProof, listProofs } from '@/proof/records'
import type { ProofInput, ProofStatus } from '@/proof/records'
import { printableProofs, candidateFileName, buildCandidateDocument } from '@/proof/candidate'
import { downloadTextFile } from '@/proof/printing'
import { issueInitialEdition } from '@/proof/workflow'
import { useProofs } from '@/proof/useProofStore'
import ReceiptDesk from '@/components/proof/ReceiptDesk.vue'

const draft = reactive<ProofInput>({ paper: '', number: '', body: '', audience: '考生', note: '' })
const proofs = useProofs()
const message = ref('')
const issueMessage = ref('')
const issuePaper = ref('')
const actor = ref('')
const lastIssuedId = ref('')

const papers = computed(() => Array.from(new Set(proofs.value.map((proof) => proof.paper))))
const available = computed(() => printableProofs(proofs.value, issuePaper.value))
const candidatePreviewHref = computed(() =>
  issuePaper.value ? `candidate.html?paper=${encodeURIComponent(issuePaper.value)}` : 'candidate.html',
)

function register(): void {
  try {
    const proof = registerProof(draft)
    proofs.value = listProofs()
    issuePaper.value = proof.paper
    draft.number = ''
    draft.body = ''
    draft.note = ''
    message.value = `校样已登记：${proof.paper} 第 ${proof.number} 题（待校），原预览中可立即核看。`
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function decide(id: string, status: Exclude<ProofStatus, '待校'>): void {
  try {
    markProof(id, status)
    message.value = `校样已${status}`
  } catch (error) {
    message.value = error instanceof Error ? error.message : String(error)
  }
}

function onOpenPreview(event: MouseEvent): void {
  if (!issuePaper.value) {
    event.preventDefault()
    issueMessage.value = '请先选择要预览的试卷号'
  }
}

function issue(): void {
  const latest = proofs.value
  const selected = printableProofs(latest, issuePaper.value)
  if (!selected.length) {
    issueMessage.value = '当前试卷没有可签发考生校样（仅含用途为考生且已准印的题）'
    return
  }
  try {
    // 同一次准印决定：快照登记印次，下载文档与考生预览共用 candidate 规范管线。
    const edition = issueInitialEdition(issuePaper.value, actor.value)
    lastIssuedId.value = edition.id
    downloadTextFile(
      candidateFileName(issuePaper.value),
      buildCandidateDocument(latest, issuePaper.value),
      'text/html;charset=utf-8',
    )
    issueMessage.value = `已下载考生校样（${selected.length} 题）并登记印次 ${edition.id}；已交出文件保持原样，可在下方回执中凭印次查回。`
  } catch (error) {
    issueMessage.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<style scoped>
.issue-block { margin-top: 18px; }
.block-title { font-size: 15px; color: #173c32; margin: 0 0 4px; }
.proof-body-field { flex: 1 1 320px; min-width: 260px; }
.proof-body-field textarea { width: 100%; min-height: 64px; font: inherit; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px; }
.page-message { font-size: 13px; color: #8a5a17; background: #fdf6e9; border: 1px solid #ecd9b8; border-radius: 8px; padding: 8px 12px; margin: 8px 0; }
.page-message.success { color: #1f7a44; background: #e2f3e8; border-color: #bfe3cd; }
.proof-preview { max-width: 360px; line-height: 1.7; font-size: 13px; }
.proof-preview :deep(p) { margin: 4px 0; }
.proof-preview :deep(h1), .proof-preview :deep(h2), .proof-preview :deep(h3) { font-size: 13px; margin: 4px 0; }
.proof-preview :deep(ol), .proof-preview :deep(ul) { margin: 4px 0; padding-left: 1.4em; }
.note-cell { max-width: 180px; color: var(--muted); font-size: 12px; }
.nowrap { white-space: nowrap; }
.btn.small { min-height: 32px; padding: 3px 10px; font-size: 12px; margin-right: 4px; }
.status-tag { display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 12px; background: #eef1ef; color: #50665e; white-space: nowrap; }
.status-tag[data-status='准印'] { background: #e2f3e8; color: #1f7a44; }
.status-tag[data-status='退回'] { background: #fdf2f1; color: #b42318; }
.status-tag[data-status='待校'] { background: #f3e8d8; color: #8a5a17; }
.issue-bar { align-items: flex-end; }
.preview-entry { display: inline-flex; align-items: center; text-decoration: none; background: #fff; color: #175849; border: 1px solid var(--border); border-radius: 6px; padding: 6px 12px; font-size: 13px; min-height: 40px; }
.preview-entry:hover { border-color: #175849; }
.issue-count { font-size: 12.5px; color: var(--muted); margin: 0; align-self: center; }
</style>
