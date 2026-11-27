import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';

const router = Router();

router.get('/admin', (_req: Request, res: Response) => {
  const pathsToCheck = [
    path.resolve(process.cwd(), 'src/public/admin-dashboard.html'),
    path.resolve(process.cwd(), 'dist/public/admin-dashboard.html'),
    path.resolve(__dirname, '../public/admin-dashboard.html'),
    path.resolve(__dirname, '../../src/public/admin-dashboard.html'),
  ];

  for (const htmlPath of pathsToCheck) {
    if (fs.existsSync(htmlPath)) {
      return res.sendFile(htmlPath);
    }
  }

  res.status(404).send('Admin dashboard UI file not found.');
});

export default router;
