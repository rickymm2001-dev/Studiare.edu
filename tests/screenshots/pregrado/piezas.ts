// Saca de una pantalla abierta sus piezas sueltas (cajas, textos e imágenes) con su posición en píxeles, para armar
// un PowerPoint editable que copia la pantalla. Solo se usa con CAPTURA_PIEZAS=1 en npm run capturas:pregrado
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

interface Run {
  text: string;
  size: number;
  weight: number;
  color: string;
  alpha: number;
  italic: boolean;
  underline: boolean;
  spacing: number;
  br?: boolean;
}

export interface Piece {
  kind: 'box' | 'text' | 'img';
  x: number;
  y: number;
  w: number;
  h: number;
  group: number;
  fill?: string;
  fillAlpha?: number;
  line?: string;
  lineWidth?: number;
  radius?: number;
  runs?: Run[];
  align?: string;
  lineHeight?: number;
  lines?: number;
  wrap?: boolean;
  valign?: string;
  file?: string;
  label?: string;
}

export async function extractPieces(page: Page, dir: string, name: string): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
  });
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { width: 0, height: 0, items: [] };
    const cache = new Map<string, { hex: string; a: number } | null>();
    const col = (c: string): { hex: string; a: number } | null => {
      if (!c || c === 'transparent') return null;
      const known = cache.get(c);
      if (known !== undefined) return known;
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#000';
      ctx.fillStyle = c;
      ctx.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
      const out =
        a === 0
          ? null
          : {
              hex: [r, g, b]
                .map((v) => v.toString(16).padStart(2, '0'))
                .join('')
                .toUpperCase(),
              a: a / 255,
            };
      cache.set(c, out);
      return out;
    };
    const sx = window.scrollX;
    const sy = window.scrollY;
    interface R {
      x: number;
      y: number;
      w: number;
      h: number;
    }
    const meet = (a: R, b: R): R | null => {
      const x = Math.max(a.x, b.x);
      const y = Math.max(a.y, b.y);
      const r = Math.min(a.x + a.w, b.x + b.w);
      const bt = Math.min(a.y + a.h, b.y + b.h);
      return r - x > 0.5 && bt - y > 0.5 ? { x, y, w: r - x, h: bt - y } : null;
    };
    const groups: unknown[][] = [[]];
    const REPLACED = new Set(['img', 'svg', 'canvas', 'video', 'iframe', 'picture', 'select']);
    const FORM_IMG = new Set(['checkbox', 'radio', 'range', 'color', 'file']);
    const isInline = (el: Element): boolean => {
      const d = getComputedStyle(el).display;
      return d === 'inline' && !REPLACED.has(el.tagName.toLowerCase()) && el.tagName !== 'BR';
    };
    const runOf = (text: string, cs: CSSStyleDeclaration, op: number) => {
      const c = col(cs.color) ?? { hex: '000000', a: 1 };
      let t = text;
      if (cs.textTransform === 'uppercase') t = t.toUpperCase();
      if (cs.textTransform === 'lowercase') t = t.toLowerCase();
      if (cs.textTransform === 'capitalize') t = t.replace(/\b\p{L}/gu, (m) => m.toUpperCase());
      return {
        text: t,
        size: parseFloat(cs.fontSize),
        weight: Number(cs.fontWeight) || 400,
        color: c.hex,
        alpha: c.a * op,
        italic: cs.fontStyle === 'italic',
        underline: cs.textDecorationLine.includes('underline'),
        spacing: parseFloat(cs.letterSpacing) || 0,
      };
    };
    const pushText = (
      group: unknown[],
      nodes: Text[],
      runs: ReturnType<typeof runOf>[],
      host: Element,
      clip: R,
    ) => {
      if (!runs.some((r) => r.text.trim())) return;
      const rects: DOMRect[] = [];
      for (const n of nodes) {
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) if (r.width > 0.5 && r.height > 0.5) rects.push(r);
      }
      if (!rects.length) return;
      const x0 = Math.min(...rects.map((r) => r.left)) + sx;
      const y0 = Math.min(...rects.map((r) => r.top)) + sy;
      const x1 = Math.max(...rects.map((r) => r.right)) + sx;
      const y1 = Math.max(...rects.map((r) => r.bottom)) + sy;
      const box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      if (box.w < 2 || box.h < 2) return;
      const inside = meet(box, clip);
      if (!inside || inside.w * inside.h < box.w * box.h * 0.5) return;
      const cs = getComputedStyle(host);
      const fs = parseFloat(cs.fontSize);
      const lh = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight);
      const tops: number[] = [];
      for (const r of rects)
        if (!tops.some((t) => Math.abs(t - r.top) < fs * 0.5)) tops.push(r.top);
      const lines = tops.length;
      const contentH = rects[0]?.height ?? fs;
      const y = y0 - Math.max(0, (lh - contentH) / 2);
      group.push({
        kind: 'text',
        x: box.x,
        y,
        w: box.w,
        h: Math.max(box.h, lines * lh),
        runs,
        align: cs.textAlign,
        lineHeight: lh,
        lines,
        wrap: lines > 1,
      });
    };
    const collect = (el: Element, op: number, group: unknown[], clip: R) => {
      // Corre el contenido en línea del elemento y lo corta en tramos donde hay un hijo de bloque
      let nodes: Text[] = [];
      let runs: ReturnType<typeof runOf>[] = [];
      const flush = () => {
        pushText(group, nodes, runs, el, clip);
        nodes = [];
        runs = [];
      };
      const visit = (parent: Element, pop: number) => {
        const pcs = getComputedStyle(parent);
        for (const n of parent.childNodes) {
          if (n.nodeType === Node.TEXT_NODE) {
            const raw = (n as Text).data;
            const ws = pcs.whiteSpace;
            const text = ws.startsWith('pre') ? raw : raw.replace(/\s+/g, ' ');
            if (!text) continue;
            if (!text.trim() && !runs.length) continue;
            if (pcs.visibility === 'hidden') continue;
            nodes.push(n as Text);
            runs.push(runOf(text, pcs, pop));
          } else if (n.nodeType === Node.ELEMENT_NODE) {
            const ch = n as Element;
            if (ch.tagName === 'BR') {
              runs.push({ ...runOf('', pcs, pop), br: true } as never);
              continue;
            }
            const ccs = getComputedStyle(ch);
            if (ccs.display === 'none') continue;
            if (isInline(ch)) visit(ch, pop * parseFloat(ccs.opacity));
            else flush();
          }
        }
      };
      visit(el, op);
      flush();
    };
    const walk = (el: Element, clip: R, op: number, group: unknown[]) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none') return;
      const o = op * parseFloat(cs.opacity);
      if (o < 0.05) return;
      const tag = el.tagName.toLowerCase();
      let g = group;
      const z = cs.zIndex;
      if (
        (cs.position === 'fixed' || cs.position === 'absolute') &&
        z !== 'auto' &&
        Number(z) > 0
      ) {
        g = [];
        groups.push(g);
      }
      const r = el.getBoundingClientRect();
      const box = { x: r.left + sx, y: r.top + sy, w: r.width, h: r.height };
      // Lo que vive fuera de la pantalla o recortado a nada (el salto al contenido, textos para lector de pantalla)
      if ((cs.position === 'absolute' || cs.position === 'fixed') && box.y < -0.5) return;
      if (
        cs.getPropertyValue('clip') === 'rect(0px, 0px, 0px, 0px)' ||
        cs.clipPath === 'inset(50%)'
      )
        return;
      // El contenido de un desplegable cerrado no se ve, aunque el navegador le dé lugar
      const parent = el.parentElement;
      if (
        parent?.tagName === 'DETAILS' &&
        !(parent as HTMLDetailsElement).open &&
        el.tagName !== 'SUMMARY'
      )
        return;
      const vis = cs.visibility !== 'hidden';
      const shown = meet(box, clip);
      const inline = isInline(el);
      if (vis && shown) {
        const radius = parseFloat(cs.borderTopLeftRadius) || 0;
        const label =
          (el.getAttribute('aria-label') ?? el.textContent)
            .trim()
            .replace(/\s+/g, ' ')
            .slice(0, 40) || tag;
        const formImg = tag === 'input' && FORM_IMG.has((el as HTMLInputElement).type);
        if (REPLACED.has(tag) || formImg) {
          g.push({ kind: 'img', ...shown, radius, label, keepText: tag === 'select' });
          return;
        }
        const bg = col(cs.backgroundColor);
        const sides = ['Top', 'Right', 'Bottom', 'Left'].map((s) => ({
          w: parseFloat(cs.getPropertyValue(`border-${s.toLowerCase()}-width`)) || 0,
          c: col(cs.getPropertyValue(`border-${s.toLowerCase()}-color`)),
          style: cs.getPropertyValue(`border-${s.toLowerCase()}-style`),
        }));
        const live = sides.map((s) => s.w > 0 && s.c && s.style !== 'none' && s.style !== 'hidden');
        const first = sides[0] ?? { w: 0, c: null, style: 'none' };
        const all =
          live.every(Boolean) && sides.every((s) => s.c?.hex === first.c?.hex && s.w === first.w);
        if (!inline || bg) {
          if (bg || all) {
            g.push({
              kind: 'box',
              ...shown,
              fill: bg?.hex,
              fillAlpha: bg ? bg.a * o : 0,
              line: all ? first.c?.hex : undefined,
              lineWidth: all ? first.w : 0,
              radius,
              label,
            });
          }
          if (!all)
            sides.forEach((s, i) => {
              if (!live[i]) return;
              const piece =
                i === 0
                  ? { x: box.x, y: box.y, w: box.w, h: s.w }
                  : i === 2
                    ? { x: box.x, y: box.y + box.h - s.w, w: box.w, h: s.w }
                    : i === 1
                      ? { x: box.x + box.w - s.w, y: box.y, w: s.w, h: box.h }
                      : { x: box.x, y: box.y, w: s.w, h: box.h };
              const m = meet(piece, clip);
              if (m && s.c)
                g.push({
                  kind: 'box',
                  ...m,
                  fill: s.c.hex,
                  fillAlpha: s.c.a * o,
                  radius: 0,
                  label: 'línea',
                });
            });
        }
        // Las franjas de color que dibuja ::before o ::after con posición absoluta (la barra de arriba de una tarjeta)
        for (const which of ['::before', '::after']) {
          const ps = getComputedStyle(el, which);
          const pbg = col(ps.backgroundColor);
          if (
            ps.content === 'none' ||
            ps.content === 'normal' ||
            !pbg ||
            ps.position !== 'absolute'
          )
            continue;
          const pw = parseFloat(ps.width);
          const ph = parseFloat(ps.height);
          const left = parseFloat(ps.left);
          const top = parseFloat(ps.top);
          if (!(pw > 0 && ph > 0) || Number.isNaN(left) || Number.isNaN(top)) continue;
          const pbox = {
            x: box.x + (parseFloat(cs.borderLeftWidth) || 0) + left,
            y: box.y + (parseFloat(cs.borderTopWidth) || 0) + top,
            w: pw,
            h: ph,
          };
          const m = meet(pbox, clip);
          if (m)
            g.push({
              kind: 'box',
              ...m,
              fill: pbg.hex,
              fillAlpha: pbg.a * o,
              radius: parseFloat(ps.borderTopLeftRadius) || 0,
              label: `franja ${label}`,
            });
        }
        if (cs.backgroundImage !== 'none')
          g.push({ kind: 'img', ...shown, radius, label: `fondo ${label}` });
        if (tag === 'input' || tag === 'textarea') {
          const inp = el as HTMLInputElement;
          const value = inp.value || inp.placeholder;
          if (value) {
            const pcs = inp.value ? cs : getComputedStyle(el, '::placeholder');
            const pl = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
            const pr = parseFloat(cs.paddingRight) + parseFloat(cs.borderRightWidth);
            const pt = parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth);
            const fs = parseFloat(cs.fontSize);
            const lh = cs.lineHeight === 'normal' ? fs * 1.2 : parseFloat(cs.lineHeight);
            const run = runOf(inp.type === 'password' && inp.value ? '••••••••' : value, pcs, o);
            if (!inp.value) run.size = fs;
            g.push({
              kind: 'text',
              x: box.x + pl,
              y: tag === 'textarea' ? box.y + pt : box.y,
              w: box.w - pl - pr,
              h: tag === 'textarea' ? box.h - pt * 2 : box.h,
              runs: [run],
              align: cs.textAlign,
              lineHeight: lh,
              lines: 1,
              wrap: tag === 'textarea',
              valign: tag === 'textarea' ? 'top' : 'middle',
            });
          }
          return;
        }
      }
      let next = clip;
      if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible')
        next = meet(box, clip) ?? { x: 0, y: 0, w: 0, h: 0 };
      if (vis && !inline) collect(el, o, g, next);
      for (const ch of el.children) walk(ch, next, o, g);
    };
    const W = document.documentElement.scrollWidth;
    const H = document.documentElement.scrollHeight;
    const root: unknown[] = [];
    groups[0] = root;
    walk(document.body, { x: 0, y: 0, w: W, h: H }, 1, root);
    const items: unknown[] = [];
    groups.forEach((g, i) => {
      for (const it of g as { kind: string }[])
        if (it.kind !== 'text') items.push({ ...it, group: i });
      for (const it of g as { kind: string }[])
        if (it.kind === 'text') items.push({ ...it, group: i });
    });
    return { width: W, height: H, items };
  });
  mkdirSync(join(dir, name), { recursive: true });
  let n = 0;
  const grab = async (it: Piece): Promise<void> => {
    const file = `img-${String(++n).padStart(3, '0')}.png`;
    try {
      await page.screenshot({
        path: join(dir, name, file),
        fullPage: true,
        clip: { x: it.x, y: it.y, width: Math.max(1, it.w), height: Math.max(1, it.h) },
      });
      it.file = file;
    } catch {
      it.file = undefined;
    }
  };
  // Los menús desplegables se toman con su texto, porque no se pueden rehacer como texto suelto
  for (const it of data.items as (Piece & { keepText?: boolean })[])
    if (it.kind === 'img' && it.keepText) await grab(it);
  // Las imágenes se toman con el texto invisible, porque el texto va aparte como texto editable
  await page.addStyleTag({
    content:
      '*{-webkit-text-fill-color:transparent!important;text-shadow:none!important;caret-color:transparent!important}*::placeholder{color:transparent!important}',
  });
  await page.waitForTimeout(150);
  for (const it of data.items as (Piece & { keepText?: boolean })[])
    if (it.kind === 'img' && !it.keepText) await grab(it);
  writeFileSync(join(dir, name, 'piezas.json'), JSON.stringify(data));
}
