# 候选批次复核页

本页只读取当前厂商设计仓的 `review.json` 批次，不依赖其他仓库的前端 checkout。

```text
node tools/vendor-knowledge/serve-review.mjs --port 5173
node tools/vendor-knowledge/review.mjs --run-dir "RUN" --viewer-port 5173
```

`review.mjs` 将本次批次写入 `viewer/candidate-reviews/<reviewDigest>.json`，并输出可直接打开的 `#candidate-review?batch=...` 链接。页面会先校验批次摘要，再显示芯片信息整表、封装引脚与复用、时钟和原厂证据。系列批次可按料号查看完整模型、选择消费路径并核对各实例门控。单外设批次显示该任务的时钟路径。维护者填写意见后，将生成的确认 JSON 复制回制作会话。

页面是静态 `index.html`、`app.js` 和 `styles.css`，不需要安装前端依赖或构建。
