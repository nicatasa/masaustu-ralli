/** Entry point for `npm start` and PM2. */
import { join } from 'node:path';
import { ROOT, startServer } from './index.js';

const port = Number(process.env.PORT) || 5050;
try {
  const app = await startServer(port, join(ROOT, 'data', 'records.json'), process.env.HOST || undefined);
  console.log(`\n  Masaüstü Ralli işləyir\n\n  Bu kompüterdə:  http://localhost:${app.port}`);
  for (const url of app.urls) console.log(`  Dostlar üçün:   ${url}`);
  console.log(app.admin.door() ? '  Admin səhifəsi:  açıqdır' : '  Admin səhifəsi:  bağlıdır (data/admin.txt yoxdur və ya düzgün deyil)');
  console.log('');
  for (const sig of ['SIGINT', 'SIGTERM'])
    process.on(sig, () => {
      for (const store of [...Object.values(app.office), app.hub.guard]) store.flush();
      process.exit(0);
    });
} catch (err) {
  console.error(err.code === 'EADDRINUSE' ? `${port} portu məşğuldur. Başqa port seçin: PORT=5051 npm start` : err);
  process.exit(1);
}
