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
      env: { NODE_ENV: 'production', PORT: 5050, TZ: 'Asia/Baku' }, // the race of the day changes at midnight there
      env_public: { HOST: '127.0.0.1' }, // `--env public`: behind Nginx on the same computer, nobody else can connect
      max_memory_restart: '400M',
      time: true,
    },
  ],
};
