# Git Assistant

一个吉卜力像素风的 Git 仓库拉取与初始化小工具（Tauri 2 + React）。

[**下载 Windows 版**](https://github.com/asdljl/git-assistant/releases/latest) · [**官网 / 说明页**](https://asdljl.github.io/git-assistant/) · [更新日志](https://github.com/asdljl/git-assistant/releases) · [更多作品](https://asdljl.github.io/)

给「经常要把同一个项目拉到不同机器、还得挨个配 user.name / user.email / 代理」的人用：填地址 → 选目录 → 拉取，然后在历史里给每个项目单独写入本地 Git 配置。

![拉取仓库](./docs/assets/screenshot-pull.png)

## 功能

- **Git 环境门禁**：启动先检测 `git`，没装就只显示引导页并给出官网下载入口，其余功能不开放。
- **仓库拉取**：支持 HTTPS / SSH / scp 语法地址，逐行解析 `--progress` 输出，实时显示百分比、速率与终端日志，随时可取消。
- **代理配置**：维护常用代理（HTTP / HTTPS / SOCKS5 / SOCKS5H），拉取时下拉选择；选中的代理会真正通过 `git -c http.proxy=…` 生效，SSH 仓库自动忽略。
- **Git 身份**：维护常用 `user.name` / `user.email`，可设默认身份，初始化项目时下拉选择或临时手动填写。
- **项目初始化**：向目标仓库写入 `git config --local` 四项（user.name / user.email / http.proxy / https.proxy），带旧值回滚与写入后回读校验。
- **历史记录**：记录拉取过的项目，支持打开目录、查看初始化状态、删除记录。
- **自绘像素标题栏**：无边框窗口，最小化 / 最大化 / 关闭全部自绘，风格统一。

所有配置都落在 `%APPDATA%\com.gitassistant.desktop\`（`history.json` / `proxies.json` / `identities.json`），原子写，不保存任何密码或 Token。

## 下载安装

到 [Releases](../../releases/latest) 下载最新的 Windows 安装包（`.exe`，NSIS）。

系统要求：Windows 10/11（WebView2 运行时，Win11 自带；Win10 若缺失安装包会自动引导），已安装 Git。

## 本地开发

```bash
npm install
npm run tauri dev      # 开发
npm run tauri build    # 打包（需要 Rust 工具链 + NSIS）
```

技术栈：Tauri 2（Rust）、React 19、TypeScript、Vite、Tailwind v4、shadcn/ui、Zustand。

## 目录结构

```
src/                 前端（React + Zustand + 像素风 UI 组件）
src-tauri/src/lib.rs 全部 Rust 命令：检测 Git / 拉取 / 取消 / 历史 / 身份 / 代理 / 初始化
docs/                GitHub Pages 官网（静态页）
docs/git-tool-requirements-plan.md  需求与实现范围
```

## 已知边界

- 仅针对 Windows 打包（`bundle.targets` 走本机已安装的 NSIS）。
- 代理只对 HTTPS 仓库生效；SSH 仓库（`git@…`）不经过 http 代理。
- 删除某个代理后，之前引用它的项目在重开初始化弹窗时会被视为「不设置代理」，不会静默使用旧值。

## 许可

MIT
