import express from 'express';
import { fileURLToPath } from 'node:url';

const app = express();
app.get('/health', (_req, res) => res.json({ status: 'ok' }));
app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))));
app.get('/', (_req, res) => res.status(503).send('Run npm run build first, or open the Vite development server on port 5173.'));

const port = Number(process.env.PORT || 3001);
app.listen(port, '0.0.0.0', () => console.log(`Ignition listening on http://0.0.0.0:${port}`));
