import { Router } from 'express';
import { q, one } from '../db.js';
import { h, bad } from '../util.js';
const r = Router();
r.get('/categories', h(async (req, res) => res.json(await q('SELECT id,name,slug FROM article_categories ORDER BY id'))));
r.get('/', h(async (req, res) => {
  const { q: kw, category_id, kind } = req.query, page = Math.max(1, +req.query.page || 1), p = [];
  let sql = `SELECT a.id,a.title,a.slug,a.kind,a.excerpt,a.cover_url,a.published_at,c.name category FROM articles a JOIN article_categories c ON c.id=a.category_id WHERE a.status='published'`;
  if (kw?.trim()) { sql += ' AND (MATCH(a.title,a.excerpt,a.content) AGAINST(? IN NATURAL LANGUAGE MODE) OR a.title LIKE ?)'; p.push(kw.trim(), `%${kw.trim()}%`); }
  if (category_id) { sql += ' AND a.category_id=?'; p.push(+category_id); }
  if (kind) { sql += ' AND a.kind=?'; p.push(kind); }
  res.json(await q(sql + ' ORDER BY a.published_at DESC,a.id DESC LIMIT 12 OFFSET ?', [...p, (page - 1) * 12]));
}));
r.get('/:slug', h(async (req, res) => {
  const a = await one(`SELECT a.*,c.name category FROM articles a JOIN article_categories c ON c.id=a.category_id WHERE a.slug=? AND a.status='published'`, [req.params.slug]);
  if (!a) bad('ไม่พบบทความ', 404);
  await q('UPDATE articles SET view_count=view_count+1 WHERE id=?', [a.id]);
  a.media = await q('SELECT id,media_type,url,caption FROM article_media WHERE article_id=? ORDER BY sort_order,id', [a.id]);
  res.json(a);
}));
export default r;
