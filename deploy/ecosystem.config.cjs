// تشغيل بدون Docker عبر PM2:  pm2 start deploy/ecosystem.config.cjs
module.exports = {
  apps: [{
    name: 'design-notes',
    script: 'node_modules/next/dist/bin/next',
    args: 'start -p 3000',
    env: { NODE_ENV: 'production', DATA_DIR: './data', COOKIE_SECURE: 'true' },
  }],
};
