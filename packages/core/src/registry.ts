import type { ComponentRegistry, MdxComponentSpec } from "./types.js";

const NAME_RE = /^[A-Z][A-Za-z0-9]*(\.[A-Z][A-Za-z0-9]*)*$/;

export function createComponentRegistry(specs: MdxComponentSpec[] = []): ComponentRegistry {
  const map = new Map<string, MdxComponentSpec>();
  for (const spec of specs) {
    // Lowercase names would collide with HTML intrinsics in MDX.
    if (!NAME_RE.test(spec.name)) throw new Error(`[raasta] Component name "${spec.name}" must be PascalCase`);
    map.set(spec.name, spec);
  }
  return {
    get: (name) => map.get(name),
    has: (name) => map.has(name),
    list: () => [...map.values()],
  };
}
