<template>
  <div class="candidate-page">
    <header class="candidate-topbar">
      <div class="brand">
        <span class="brand-mark">考</span>
        <div>
          <h1>考生校样预览</h1>
          <p>预览内容与“下载考生校样”共用同一次准印决定</p>
        </div>
      </div>
      <a class="back-link" href="/">返回印务工作台</a>
    </header>

    <section class="candidate-toolbar" aria-label="考生校样选择">
      <label class="paper-picker">
        <span>试卷号</span>
        <select v-model="paper" aria-label="选择试卷号" data-testid="candidate-paper-select">
          <option value="" disabled>选择试卷</option>
          <option v-for="item in papers" :key="item" :value="item">{{ item }}</option>
        </select>
      </label>
      <div class="toolbar-meta" data-testid="candidate-count">
        当前准印考生题 <strong>{{ items.length }}</strong> 题
      </div>
      <button type="button" class="btn primary download-btn" data-testid="candidate-download" :disabled="!paper || !items.length" @click="download">
        领取考生校样（下载）
      </button>
    </section>

    <p v-if="message" class="candidate-message" role="status" data-testid="candidate-message">{{ message }}</p>

    <main class="candidate-sheet" data-testid="candidate-paper" aria-label="考生校样正文">
      <div v-if="!paper" class="empty">请选择试卷号查看考生校样。</div>
      <div v-else-if="!items.length" class="empty">
        该试卷当前没有“用途为考生且已准印”的题目；待校或退回的题不会出现在考生预览中。
      </div>
      <div v-else class="candidate-body" v-html="bodyHTML"></div>
    </main>

    <footer class="candidate-foot">
      <p>本页为公开考生结果：仅保留题目编号、段落、强调（em、strong）与列表顺序，不含内部备注、状态或任何标记属性。</p>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useProofs } from '@/proof/useProofStore'
import { candidateBodyHTML, buildCandidateItems, buildCandidateDocument, candidateFileName } from '@/proof/candidate'
import { issueInitialEdition } from '@/proof/workflow'
import { downloadTextFile } from '@/proof/printing'
import { listProofs } from '@/proof/records'

const proofs = useProofs()
const initialPaper = new URLSearchParams(window.location.search).get('paper')?.trim() ?? ''
const paper = ref(initialPaper)
const message = ref('')

const papers = computed(() => Array.from(new Set(proofs.value.map((proof) => proof.paper))))
const items = computed(() => (paper.value ? buildCandidateItems(proofs.value, paper.value) : []))
// 每次计算都基于最新记录重新清洗渲染：另一窗口撤回准印后，这里不会借用旧预览。
const bodyHTML = computed(() => (paper.value ? candidateBodyHTML(proofs.value, paper.value) : ''))

function download(): void {
  if (!paper.value) return
  const latest = listProofs()
  if (!buildCandidateItems(latest, paper.value).length) {
    message.value = '当前试卷没有已准印的考生题，不能领取'
    return
  }
  // 与印务窗口主下载同一签发动作：登记印次快照，文件内容取自同一规范管线。
  const edition = issueInitialEdition(paper.value)
  downloadTextFile(candidateFileName(paper.value), buildCandidateDocument(latest, paper.value), 'text/html;charset=utf-8')
  message.value = `已领取考生校样并登记印次 ${edition.id}；预览与下载为同一次准印决定。`
}
</script>

<style scoped>
.candidate-page {
  min-height: 100vh;
  background: #eef2ec;
  padding: 24px clamp(14px, 4vw, 48px) 40px;
  color: #192e27;
  font-family: 'PingFang SC', 'Microsoft YaHei', sans-serif;
}
.candidate-topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  max-width: 900px;
  margin: 0 auto 18px;
  flex-wrap: wrap;
}
.brand { display: flex; align-items: center; gap: 12px; }
.brand-mark {
  width: 44px; height: 44px; border-radius: 12px;
  display: grid; place-items: center;
  background: #173c32; color: #dce9cc; font-size: 22px; font-weight: 700;
}
.candidate-topbar h1 { font-size: 22px; margin: 0; letter-spacing: 0; }
.candidate-topbar p { margin: 2px 0 0; font-size: 12.5px; color: #50665e; }
.back-link { color: #175849; font-size: 13px; text-decoration: none; border: 1px solid #cfdbd5; background: #fff; padding: 8px 12px; border-radius: 8px; }
.candidate-toolbar {
  max-width: 900px; margin: 0 auto 12px;
  background: #fff; border: 1px solid #cfdbd5; border-radius: 12px;
  padding: 12px 16px; display: flex; align-items: flex-end; gap: 14px; flex-wrap: wrap;
}
.paper-picker { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: #50665e; }
.paper-picker select { min-width: 220px; border: 1px solid #9eafa4; border-radius: 6px; padding: 8px; font: inherit; }
.toolbar-meta { font-size: 13px; color: #50665e; padding-bottom: 9px; }
.download-btn { margin-left: auto; }
.candidate-message { max-width: 900px; margin: 0 auto 12px; font-size: 13px; color: #1f7a44; background: #e2f3e8; border: 1px solid #bfe3cd; border-radius: 8px; padding: 9px 12px; }
.candidate-sheet {
  max-width: 900px; margin: 0 auto;
  background: #fff; border: 1px solid #cfdbd5; border-radius: 14px;
  padding: clamp(22px, 4vw, 44px);
  box-shadow: 0 10px 30px rgb(23 60 50 / 8%);
  min-height: 320px;
}
.empty { color: #50665e; font-size: 14px; text-align: center; padding: 60px 0; line-height: 1.8; }
.candidate-body { line-height: 1.9; font-size: 15px; }
.candidate-body :deep(h1) { font-size: 24px; text-align: center; margin: 0 0 22px; letter-spacing: 0; }
.candidate-body :deep(h2) { font-size: 18px; margin: 22px 0 8px; letter-spacing: 0; }
.candidate-body :deep(section + section) { border-top: 1px solid #e7ede8; padding-top: 10px; }
.candidate-body :deep(p) { margin: 8px 0; }
.candidate-body :deep(ol), .candidate-body :deep(ul) { margin: 8px 0; padding-left: 1.6em; }
.candidate-body :deep(li) { margin: 4px 0; }
.candidate-foot { max-width: 900px; margin: 14px auto 0; }
.candidate-foot p { font-size: 12px; color: #6b7f76; line-height: 1.7; }
</style>
