const SVG = 'http://www.w3.org/2000/svg';

export type MarkerKind = 'point' | 'area';

type Shape = {
  tag: 'rect' | 'path' | 'circle';
  attributes: Record<string, string>;
  /** Paint uses Cutline tokens, so it is set as style rather than attributes. */
  paint: { fill?: string; stroke?: string };
};

const page: Shape[] = [
  {
    tag: 'rect',
    attributes: { x: '2', y: '2', width: '136', height: '52', rx: '5' },
    paint: { fill: 'var(--ac-surface-alt)' },
  },
  {
    tag: 'path',
    attributes: { d: 'M12 15h65M12 26h100M12 37h81', 'stroke-width': '3' },
    paint: { stroke: 'var(--ac-soft-line)' },
  },
];

const markers: Record<MarkerKind, Shape[]> = {
  point: [
    {
      tag: 'path',
      attributes: { d: 'M92 18v22M81 29h22', 'stroke-width': '3' },
      paint: { stroke: 'var(--ac-accent)' },
    },
    {
      tag: 'circle',
      attributes: { cx: '92', cy: '29', r: '4' },
      paint: { fill: 'var(--ac-signal)' },
    },
  ],
  area: [
    {
      tag: 'rect',
      attributes: {
        x: '67',
        y: '19',
        width: '51',
        height: '25',
        rx: '2',
        'stroke-width': '2',
        'stroke-dasharray': '4 3',
      },
      paint: { fill: 'none', stroke: 'var(--ac-accent)' },
    },
    {
      tag: 'path',
      attributes: { d: 'm110 38 10 10m-2-9 2 9-9-2', 'stroke-width': '2' },
      paint: { fill: 'none', stroke: 'var(--ac-ink)' },
    },
  ],
};

/** Decorative Point/Area marker illustration from the accepted Cutline guide. */
export function markerIllustration(kind: MarkerKind): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'marker-illustration');
  svg.setAttribute('viewBox', '0 0 140 56');
  svg.setAttribute('preserveAspectRatio', 'xMinYMid');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  for (const shape of [...page, ...markers[kind]]) {
    const node = document.createElementNS(SVG, shape.tag);
    for (const [name, value] of Object.entries(shape.attributes))
      node.setAttribute(name, value);
    if (shape.paint.fill) node.style.fill = shape.paint.fill;
    if (shape.paint.stroke) node.style.stroke = shape.paint.stroke;
    svg.append(node);
  }
  return svg;
}

/** Replaces every `[data-marker-illustration]` placeholder below `root`. */
export function mountMarkerIllustrations(root: ParentNode): void {
  for (const slot of root.querySelectorAll<HTMLElement>(
    '[data-marker-illustration]',
  )) {
    const kind = slot.dataset.markerIllustration;
    if (kind === 'point' || kind === 'area')
      slot.replaceWith(markerIllustration(kind));
  }
}
