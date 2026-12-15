import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import { yssUi } from '@yss-ui/components/vite';

// 官方同包 Vite 插件自 @yss-ui/components@1.7.0 起提供，完整验收范围为 Vite 6。
// 插件按语法节点选择组件入口并按需加载组件样式；业务侧不需要导入全量 style.css，
// 也不再需要旧的 YSS 隔离插件 / optimizeDeps.include。
export default defineConfig({
  plugins: [vue(), yssUi()],
});
