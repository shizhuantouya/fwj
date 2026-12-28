'use strict';

// Render / 生产环境入口：
// 1) 先把 Turso 里的数据下载到本地 data（Turso 为空则把本地 data 上传上去）；
// 2) 再启动原网站 server.js；
// 3) 运行期间监视 data 目录变化，自动同步回 Turso。

const sync = require('./sync');

async function main() {
  const snapshot = await sync.bootstrap();
  sync.startWatcher();
  require('./server');
  await sync.flush(snapshot);
}

main().catch(err => {
  console.error('[sync] 启动失败：', err && err.stack ? err.stack : err);
  process.exit(1);
});
