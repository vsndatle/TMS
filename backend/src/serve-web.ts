import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { existsSync } from 'fs';
import { join } from 'path';

/**
 * --serve-web: phục vụ giao diện đã build (frontend/dist) cùng địa chỉ với API, một cổng duy nhất (máy chủ chạy pm2).
 * Mọi đường dẫn của ứng dụng một trang trả index.html, trừ /api và file trong /assets.
 */
export function serveWeb(app: NestExpressApplication, webDir: string) {
  if (!existsSync(join(webDir, 'index.html'))) throw new Error(`Chưa có giao diện đã build ở ${webDir}. Chạy: npm run build`);
  app.useStaticAssets(webDir, { index: false, maxAge: '1h' });
  app.use((req: Request, res: Response, next: NextFunction) => {
    // File code của bản build cũ không còn: trả 404 (không trả index.html thay cho JS)
    if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/assets/')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(join(webDir, 'index.html'));
  });
}
