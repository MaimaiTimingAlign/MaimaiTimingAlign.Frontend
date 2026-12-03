# maimai Timing Align 前端

Vue 3 + TypeScript 单页应用，提供媒体上传、对齐分析、候选位置检查、试听与微调，以及视频导出操作。前端目录独立维护 Git 历史。

## 环境要求

- Bun
- 同时运行的后端 API，默认地址为 `http://localhost:5236`

## 安装与开发

```powershell
bun install --frozen-lockfile
bun run dev
```

Vite 开发服务器会将 `/api` 请求代理到 `http://localhost:5236`。开发配置见 `vite.config.ts`。

## 检查与构建

```powershell
bun run check
bun run build
bun run preview
```

`check` 执行 Vue/TypeScript 类型检查；`build` 检查类型并生成生产构建到 `dist/`；`preview` 用于本地预览构建结果。

## 代码结构

- `src/api/`：后端 API 调用。
- `src/components/`：素材、候选、时间轴、试听和导出界面组件。
- `src/stores/`：Pinia 应用状态。
- `src/types/`：API 类型定义。
- `src/utils/`：时间等通用处理。

API 路由与请求格式见项目根目录 [BACKEND_API.md](../BACKEND_API.md)。
