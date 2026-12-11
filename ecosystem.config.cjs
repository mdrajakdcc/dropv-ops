const isWin = process.platform === 'win32';

module.exports = {
  apps: [
    {
      name: 'dropv-ops-web',
      cwd: __dirname,
      script: isWin ? 'npm.cmd' : 'npm',
      args: 'run dev:web',
      interpreter: 'none',
      instances: 1,
      exec_mode: 'fork',
      watch: false,
      autorestart: true,
      max_restarts: 10,
      min_uptime: '10s',
      env: {
        NODE_ENV: 'development',
      },
    },
  ],
};
