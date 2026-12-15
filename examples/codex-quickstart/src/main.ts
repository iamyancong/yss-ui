import { createApp } from 'vue';
import App from './App.vue';

// 默认单包消费：不全局 app.use(YSSUI)，不在业务代码里导入样式文件。
// 组件样式由 @yss-ui/components/vite 官方插件按实际组件关联加载。
createApp(App).mount('#app');
