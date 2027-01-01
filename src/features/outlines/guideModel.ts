// Lo que la guía de apuntes calcula, sin React. Los ejemplos y la práctica pasan por el mismo motor que los apuntes de
// verdad (parseLine y planCards), así la guía nunca promete una tarjeta que el editor no haría
import { clozeHoles, parseCloze, type ClozeNode } from '@/engines/cloze';
import { planCards, parseLine, type CardPlan, type OutlineNode } from '@/engines/outline';
import type { GuideChallenge, GuideLine } from '@/i18n/lanes/outlinesGuide';

/** Líneas con sangría como el árbol de un apunte. Una línea nunca queda más de un nivel abajo de la anterior */
export function guideNodes(lines: readonly GuideLine[]): OutlineNode[] {
  const root: OutlineNode[] = [];
  const open: OutlineNode[] = [];
  lines.forEach((line, index) => {
    const depth = Math.min(line.depth, open.length);
    const node: OutlineNode = { id: `guia-${String(index)}`, text: line.text, children: [] };
    open.length = depth;
    (open[depth - 1]?.children ?? root).push(node);
    open.push(node);
  });
  return root;
}

/** Lo escrito en la práctica. Dos espacios o un tabulador al inicio son un nivel, y un renglón vacío no cuenta */
export function practiceLines(text: string): GuideLine[] {
  return text.split('\n').flatMap((raw) => {
    const trimmed = raw.trim();
    if (trimmed === '') return [];
    const indent = (/^\s*/.exec(raw)?.[0] ?? '').replace(/\t/g, '  ').length;
    return [{ text: trimmed, depth: Math.floor(indent / 2) }];
  });
}

export interface GuideCard {
  id: string;
  front: string;
  back: string;
  tags: readonly string[];
}

/** La pregunta de un hueco. Ese se esconde y los demás se leen, como en Repasar */
function hideHole(nodes: readonly ClozeNode[], ordinal: number): string {
  return nodes
    .map((node) => {
      if (node.kind === 'text') return node.text;
      return node.ordinal === ordinal ? '[…]' : hideHole(node.children, ordinal);
    })
    .join('');
}

/** Las caras de cada tarjeta. La de dos sentidos da dos y la de huecos una por hueco */
function facesOf(plan: CardPlan): GuideCard[] {
  const { draft, nodeId, tags } = plan;
  if (draft.kind === 'cloze') {
    const ordinals = [...new Set(clozeHoles(draft.text).map((hole) => hole.ordinal))];
    return ordinals.map((ordinal) => ({
      id: `${nodeId}-${String(ordinal)}`,
      front: hideHole(parseCloze(draft.text).nodes, ordinal),
      back: clozeHoles(draft.text)
        .filter((hole) => hole.ordinal === ordinal)
        .map((hole) => hole.answer)
        .join(', '),
      tags,
    }));
  }
  const first = { id: nodeId, front: draft.front, back: draft.back, tags };
  return draft.kind === 'basic_reverse'
    ? [first, { id: `${nodeId}-reves`, front: draft.back, back: draft.front, tags }]
    : [first];
}

export function guideCards(nodes: readonly OutlineNode[]): GuideCard[] {
  return planCards(nodes).plans.flatMap(facesOf);
}

/** Cuáles retos cumple lo que está escrito */
export function challengesIn(nodes: readonly OutlineNode[]): GuideChallenge[] {
  const kinds = new Set(planCards(nodes).plans.map((plan) => plan.draft.kind));
  const tagged = (list: readonly OutlineNode[]): boolean =>
    list.some((node) => parseLine(node.text).tags.length > 0 || tagged(node.children));
  return [
    ...(kinds.has('basic') ? (['question'] as const) : []),
    ...(kinds.has('cloze') ? (['cloze'] as const) : []),
    ...(kinds.has('basic_reverse') ? (['both'] as const) : []),
    ...(tagged(nodes) ? (['tag'] as const) : []),
  ];
}
