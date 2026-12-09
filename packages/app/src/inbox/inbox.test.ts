import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/**
 * The stylesheet's geometry comes from the tokens on `.nx`: control heights,
 * radii, type sizes, weights and durations. A rule that writes its own number
 * is how thirteen kinds of button came to have six heights, so that is refused
 * here rather than noticed later.
 */
const css = readFileSync(fileURLToPath(new URL('./inbox.css', import.meta.url)), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

interface Declaration {
  selector: string;
  prop: string;
  value: string;
}

/** Every declaration of every innermost rule; custom properties are the tokens and are left out. */
const declarations: Declaration[] = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(
  ([, selector, body]) =>
    body
      .split(';')
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('--'))
      .map((line) => ({
        selector: selector.trim().replace(/\s+/g, ' '),
        prop: line.slice(0, line.indexOf(':')).trim(),
        value: line
          .slice(line.indexOf(':') + 1)
          .trim()
          .replace(/\s+/g, ' '),
      })),
);

const offenders = (props: string[], allowed: (declaration: Declaration) => boolean) =>
  declarations
    .filter((declaration) => props.includes(declaration.prop) && !allowed(declaration))
    .map(({ selector, prop, value }) => `${selector} { ${prop}: ${value} }`);

describe('inbox stylesheet', () => {
  it('is read', () => {
    expect(declarations.length).toBeGreaterThan(800);
  });

  it('sets type sizes from the scale', () => {
    expect(
      offenders(['font-size'], ({ value }) =>
        /^var\(--nx-(t-[a-z]+|d-[a-z]+|micro)\)$/.test(value),
      ),
    ).toEqual([]);
    expect(
      offenders(
        ['font'],
        ({ value }) =>
          value === 'inherit' ||
          /^(var\(--nx-w-[a-z]+\) )?var\(--nx-(t-[a-z]+|micro)\) \/ [\d.]+(px)? var\(--nx-(sans|mono)\)$/.test(
            value,
          ),
      ),
    ).toEqual([]);
  });

  it('sets weights from the scale', () => {
    expect(
      offenders(
        ['font-weight'],
        ({ value }) => value === '400' || /^var\(--nx-w-[a-z]+\)$/.test(value),
      ),
    ).toEqual([]);
  });

  it('sets radii from the scale, or derives them from it', () => {
    expect(
      offenders(
        ['border-radius'],
        ({ value }) =>
          value
            .replace(/calc\(var\(--nx-r-[a-z-]+\) [+-] (\d+px|var\(--nx-bezel\))\)/g, '')
            .replace(/var\(--nx-[a-z-]+\)/g, '')
            .replace(/999px|50%|inherit|\b0\b/g, '')
            .trim() === '',
      ),
    ).toEqual([]);
  });

  it('times motion from the scale', () => {
    expect(
      offenders(
        ['transition', 'animation', 'transition-duration', 'animation-duration'],
        ({ selector, value }) =>
          // The marching frame loops at its own pace; reduced motion ends everything at once.
          (selector === '.nx-drop rect' && value === 'nx-ants 600ms linear infinite') ||
          !/\d(ms|s)\b/.test(value.replace(/\b0s\b|\b0\.01ms\b/g, '')),
      ),
    ).toEqual([]);
  });

  it('keeps colours in the tokens', () => {
    expect(
      declarations
        .filter(
          ({ prop, value }) => !prop.endsWith('mask-image') && /#[0-9a-f]{3,8}\b/i.test(value),
        )
        .map(({ selector, prop, value }) => `${selector} { ${prop}: ${value} }`),
    ).toEqual([]);
  });

  it('gives no key a size of its own', () => {
    const key =
      /(^|[\s>+~])(\.nx-(btn|quiet|peek|chip|go|opt|icon|act|x|nav|folder|num)|\.nx-seg button)(?![\w-])[^\s>+~]*$/;
    expect(
      declarations
        .filter(
          ({ selector, prop, value }) =>
            ['width', 'height', 'min-height', 'min-width'].includes(prop) &&
            /\dpx/.test(value.replace(/var\([^)]*\)/g, '')) &&
            selector
              .split(/,(?![^()]*\))/)
              .some((part) => !part.includes('::') && key.test(part.trim())),
        )
        .map(({ selector, prop, value }) => `${selector} { ${prop}: ${value} }`),
    ).toEqual([]);
  });
});
