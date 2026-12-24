/** PM2 settings: `pm2 start ecosystem.config.cjs`. The .cjs extension is required because the package uses ES modules. */
module.exports = {
  apps: [
    {
      name: 'masaustu-ralli',
      script: 'server/start.js',
      cwd: __dirname,
      // rooms live in memory: a second instance would not see them
      exec_mode: 'fork',
      instances: 1,
      env: { NODE_ENV: 'production', PORT: 5050 },
      max_memory_restart: '400M',
      time: true,
    },
  ],
};
