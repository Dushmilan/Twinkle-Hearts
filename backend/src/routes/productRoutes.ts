import { Hono } from 'hono';
import { productService } from '../services/productService.js';
import type { Env, Variables } from '../types.js';

type ProdEnv = { Bindings: Env; Variables: Variables };
const router = new Hono<ProdEnv>();

router.get('/', async (c) => {
  const rawPage = parseInt(c.req.query('page') || '1', 10);
  const rawLimit = parseInt(c.req.query('limit') || '20', 10);
  const page = Number.isFinite(rawPage) ? Math.max(1, rawPage) : 1;
  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 20;
  const search = c.req.query('search')?.slice(0, 100);
  const category = c.req.query('category')?.slice(0, 50);

  const result = await productService.listProducts(c.env, {
    page, limit, search, category, activeOnly: true,
  });

  return c.json(result);
});

router.get('/search', async (c) => {
  const q = c.req.query('q')?.slice(0, 100);
  if (!q || q.length < 2) {
    return c.json({ products: [] });
  }

  const products = await productService.searchProducts(c.env, q, 20);
  return c.json({ products });
});

router.get('/:id', async (c) => {
  const product = await productService.getProductById(c.env, c.req.param('id'), true);
  return c.json({ product });
});

export default router;
