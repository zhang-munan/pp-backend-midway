const path = require('node:path');
const { spawn } = require('node:child_process');
const dotenv = require('dotenv');

const root = path.resolve(__dirname, '..');

function loadEnvironment(profile = 'local', env = process.env) {
  if (!['local', 'development'].includes(profile)) {
    throw new Error('开发环境仅支持 local 或 development');
  }
  const file = path.join(root, `.env.${profile}`);
  const result = dotenv.config({ path: file, processEnv: env });
  if (result.error) throw new Error(`无法加载 ${file}，请先创建环境变量文件`);
  // dotenv 默认保留命令行/系统已设置的环境变量。
  return file;
}

if (require.main === module) {
  try {
    const file = loadEnvironment(process.argv[2]);
    console.log(`已加载 ${path.basename(file)}`);
    const child = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'dev:server'], {
      cwd: root,
      env: process.env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('error', error => {
      console.error(`开发服务启动失败：${error.message}`);
      process.exitCode = 1;
    });
    child.on('exit', code => { process.exitCode = code ?? 1; });
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = { loadEnvironment };
