const net = require('node:net');

// 与 Midway Koa 和 config.default.ts 的端口优先级保持一致。
const port = process.env.MIDWAY_HTTP_PORT
  ? Number(process.env.MIDWAY_HTTP_PORT)
  : Number(process.env.PORT) || 8301;

// 先试着绑定端口，避免重复启动时清空正在运行的服务的 dist 目录。
const probe = net.createServer();
probe.once('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${port} 已被占用，已取消启动。请复用现有服务，或先在原终端按 Ctrl+C 停止它。`);
  } else {
    console.error(`无法监听端口 ${port}，已取消启动。原因为 ${error.message}`);
  }
  process.exitCode = 1;
});
probe.listen(port, () => probe.close());
