import { createRouter, createWebHistory } from 'vue-router'

import CandidatePreview from '@/views/CandidatePreview.vue'
import PrintProofs from '@/views/PrintProofs.vue'
import Overview from '@/views/Overview.vue'
import ReceiptDesk from '@/components/proof/ReceiptDesk.vue'
import WorkbenchView from '@/views/WorkbenchView.vue'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: Overview },
    { path: '/print-proofs', name: 'print-proofs', component: PrintProofs },
    {
      path: '/candidate',
      name: 'candidate',
      component: CandidatePreview,
      meta: { bare: true },
    },
    {
      path: '/receipts',
      name: 'receipts',
      component: ReceiptDesk,
      props: (route) => ({ focusEditionId: typeof route.query.edition === 'string' ? route.query.edition : undefined }),
    },
    { path: '/:moduleKey', name: 'module', component: WorkbenchView, props: true },
  ],
})

export default router
