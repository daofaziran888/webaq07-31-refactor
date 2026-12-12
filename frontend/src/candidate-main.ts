import { createApp } from 'vue'

import CandidatePreview from './views/CandidatePreview.vue'
import './styles/global.css'

// 公开考生预览独立入口（candidate.html），不挂载印务工作台侧边栏。
// 与 /candidate 路由使用同一个组件、同一条准印决定与同一套清洗渲染。
createApp(CandidatePreview).mount('#candidate-app')
