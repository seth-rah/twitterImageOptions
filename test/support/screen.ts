/** Finds what a user can perceive: elements by role and accessible name, across shadow roots. */

const ROLE_SELECTORS: Record<string, string> = {
  button: 'button, [role="button"]',
  dialog: '[role="dialog"]',
  group: 'fieldset, [role="group"]',
  toolbar: '[role="toolbar"]',
  status: '[role="status"]',
  switch: '[role="switch"]',
  radio: 'input[type="radio"]',
  textbox: 'input[type="text"], textarea',
  img: "img",
  link: 'a[href], [role="link"]',
};

function* roots(root: Document | ShadowRoot = document): Generator<Document | ShadowRoot> {
  yield root;
  for (const element of root.querySelectorAll("*")) {
    if (element.shadowRoot) yield* roots(element.shadowRoot);
  }
}

function isHidden(element: Element): boolean {
  for (let node: Element | null = element; node; ) {
    if (node.hasAttribute("hidden") || node.getAttribute("aria-hidden") === "true") return true;
    node = node.parentElement ?? ((node.getRootNode() as ShadowRoot).host || null);
  }
  return false;
}

function accessibleName(element: Element): string {
  const labelled = element.getAttribute("aria-label");
  if (labelled) return labelled;
  if (element instanceof HTMLImageElement) return element.alt;
  const id = element.getAttribute("id");
  const root = element.getRootNode() as Document | ShadowRoot;
  const label =
    (id && root.querySelector(`label[for="${id}"]`)) || element.closest("label") || null;
  return (label ?? element).textContent?.trim() ?? "";
}

function matches(name: string, expected?: string | RegExp): boolean {
  if (expected === undefined) return true;
  return typeof expected === "string" ? name === expected : expected.test(name);
}

/** Every perceivable element with this role (and name, when given). */
export function queryAllByRole(role: string, name?: string | RegExp): HTMLElement[] {
  const selector = ROLE_SELECTORS[role] ?? `[role="${role}"]`;
  const found: HTMLElement[] = [];
  for (const root of roots()) {
    for (const element of root.querySelectorAll<HTMLElement>(selector)) {
      if (!isHidden(element) && matches(accessibleName(element), name)) found.push(element);
    }
  }
  return found;
}

export function queryByRole(role: string, name?: string | RegExp): HTMLElement | null {
  return queryAllByRole(role, name)[0] ?? null;
}

export function getByRole(role: string, name?: string | RegExp): HTMLElement {
  const element = queryByRole(role, name);
  if (!element) throw new Error(`No visible ${role} named ${String(name ?? "(any)")}`);
  return element;
}

export function within(container: Element) {
  const queryByRole = (role: string, name?: string | RegExp): HTMLElement | null =>
    queryAllByRole(role, name).find(
      (candidate) => container.contains(candidate) || container.shadowRoot?.contains(candidate),
    ) ?? null;
  return {
    queryByRole,
    getByRole(role: string, name?: string | RegExp): HTMLElement {
      const element = queryByRole(role, name);
      if (!element) throw new Error(`No visible ${role} named ${String(name ?? "(any)")} inside`);
      return element;
    },
    text(): string {
      return container.textContent ?? "";
    },
  };
}
