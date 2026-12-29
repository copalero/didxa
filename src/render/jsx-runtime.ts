/**
 * Zero-dependency static TSX -> HTML string runtime.
 * Compiles typed JSX/TSX components directly to escaped static HTML strings
 * with zero client-side JavaScript overhead (ADR-002).
 */

const VOID_ELEMENTS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

export interface SafeHtml {
  readonly __html: string;
}

export type Child =
  | SafeHtml
  | string
  | number
  | boolean
  | null
  | undefined
  | Child[];

export type Component<P = Record<string, unknown>> = (
  props: P & { children?: Child }
) => SafeHtml;

export function raw(html: string): SafeHtml {
  return { __html: html };
}

export function isSafeHtml(value: unknown): value is SafeHtml {
  return (
    typeof value === 'object' &&
    value !== null &&
    '__html' in value &&
    typeof (value as SafeHtml).__html === 'string'
  );
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderChildren(children: Child): string {
  if (children === null || children === undefined || typeof children === 'boolean') {
    return '';
  }
  if (Array.isArray(children)) {
    return children.map(renderChildren).join('');
  }
  if (isSafeHtml(children)) {
    return children.__html;
  }
  return escapeHtml(String(children));
}

function renderAttrs(props: Record<string, unknown> | null): string {
  if (!props) return '';
  let out = '';
  for (const [key, value] of Object.entries(props)) {
    if (key === 'children' || value === undefined || value === null || value === false) {
      continue;
    }
    const attrName =
      key === 'className'
        ? 'class'
        : key === 'htmlFor'
          ? 'for'
          : key === 'charSet'
            ? 'charset'
            : key === 'dateTime'
              ? 'datetime'
              : key;
    if (value === true) {
      out += ` ${attrName}`;
    } else {
      out += ` ${attrName}="${escapeHtml(String(value))}"`;
    }
  }
  return out;
}

export function Fragment(props: { children?: Child }): SafeHtml {
  return raw(renderChildren(props.children));
}

export function h(
  tag: string | Component<any>,
  props: Record<string, unknown> | null,
  ...children: Child[]
): SafeHtml {
  const normalizedChildren: Child =
    children.length === 0 ? undefined : children.length === 1 ? children[0] : children;

  if (typeof tag === 'function') {
    return tag({ ...(props ?? {}), children: normalizedChildren });
  }

  const attrs = renderAttrs(props);
  if (VOID_ELEMENTS.has(tag)) {
    return raw(`<${tag}${attrs}>`);
  }

  const inner = renderChildren(normalizedChildren);
  return raw(`<${tag}${attrs}>${inner}</${tag}>`);
}

export function jsx(
  tag: string | Component<any>,
  props: Record<string, unknown> | null
): SafeHtml {
  if (!props) return h(tag, null);
  const { children, ...rest } = props;
  return h(tag, rest, children as Child);
}

export const jsxs = jsx;

export function renderHtmlDocument(node: SafeHtml): string {
  return `<!DOCTYPE html>\n${node.__html}\n`;
}

export namespace h {
  export namespace JSX {
    export type Element = SafeHtml;
    export interface IntrinsicElements {
      [elemName: string]: Record<string, unknown>;
    }
    export interface ElementChildrenAttribute {
      children: {};
    }
  }
}
