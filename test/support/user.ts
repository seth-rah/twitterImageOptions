/** What a user does on the page, expressed as the browser events it produces. */

export function hover(element: Element): void {
  element.dispatchEvent(new PointerEvent("pointerover", { bubbles: true, composed: true }));
}

export function click(element: Element, modifiers: Partial<MouseEventInit> = {}): void {
  element.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      composed: true,
      button: 0,
      ...modifiers,
    }),
  );
}

/**
 * A middle-button press and release, as Firefox sends it: unless the page cancels the press,
 * Firefox starts autoscroll and sends no auxclick.
 */
export function middleClick(element: Element): void {
  const send = (type: string) =>
    element.dispatchEvent(
      new MouseEvent(type, { bubbles: true, cancelable: true, composed: true, button: 1 }),
    );
  const autoscroll = send("mousedown");
  send("mouseup");
  if (!autoscroll) send("auxclick");
}

export function rightClick(element: Element): void {
  element.dispatchEvent(
    new MouseEvent("contextmenu", { bubbles: true, cancelable: true, composed: true, button: 2 }),
  );
}

export function press(
  key: string,
  target: Element = document.activeElement ?? document.body,
): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

/** Presses Ctrl+C and returns what the page put on the clipboard, if anything. */
export function copy(target: Element = document.activeElement ?? document.body): string | null {
  const clipboardData = new DataTransfer();
  const event = new ClipboardEvent("copy", { bubbles: true, cancelable: true, clipboardData });
  target.dispatchEvent(event);
  return event.defaultPrevented ? clipboardData.getData("text/plain") : null;
}

export function select(element: Element): void {
  const range = document.createRange();
  range.selectNodeContents(element);
  document.getSelection()?.removeAllRanges();
  document.getSelection()?.addRange(range);
}

export function settle(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export function nextFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
