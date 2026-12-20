export type TouchAction = 'left' | 'right' | 'throttle' | 'brake' | 'drift' | 'boost';

const buttons: [TouchAction, string, string][] = [
  ['left', '◀', 'Steer left'], ['right', '▶', 'Steer right'],
  ['drift', 'DRIFT', 'Handbrake / drift'], ['boost', 'NITRO', 'Nitro boost'],
  ['brake', 'BRAKE', 'Brake / reverse'], ['throttle', 'GAS', 'Accelerate'],
];

export function drivingPad(slot: number) {
  const controls = buttons.map(([action, label, description]) => `<button type="button" data-control="${action}" aria-label="${description}">${label}</button>`);
  return `<div class="touch-controls" data-pad="${slot}" role="group" aria-label="Player ${slot + 1} driving controls"><div class="touch-steering">${controls.slice(0,2).join('')}</div><div class="touch-pedals">${controls.slice(2).join('')}</div></div>`;
}

export class TouchInput {
  private held = new Map<number, HTMLButtonElement>();
  private captures = new Map<number, HTMLButtonElement>();

  constructor(root: HTMLElement) {
    root.querySelectorAll<HTMLButtonElement>('[data-control]').forEach(button => {
      button.addEventListener('pointerdown', event => {
        if (event.button !== 0) return;
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        this.captures.set(event.pointerId,button);
        this.held.set(event.pointerId, button); button.classList.add('pressed');
      });
      // Capture keeps release reliable outside the button. Hit-test separately so a
      // thumb can slide between directions or pedals without releasing the other hand.
      button.addEventListener('pointermove', event => {
        if (this.captures.get(event.pointerId) !== button) return;
        const target = document.elementFromPoint(event.clientX,event.clientY)?.closest<HTMLButtonElement>('[data-control]');
        if (target === this.held.get(event.pointerId)) return;
        this.release(event.pointerId);
        if (target && target.closest('[data-pad]') === button.closest('[data-pad]')) {
          this.held.set(event.pointerId,target); target.classList.add('pressed');
        }
      });
      for (const type of ['pointerup','pointercancel','lostpointercapture'] as const) {
        button.addEventListener(type, event => {
          if (this.captures.get(event.pointerId) !== button) return;
          this.captures.delete(event.pointerId); this.release(event.pointerId);
        });
      }
      button.addEventListener('contextmenu', event => event.preventDefault());
    });
  }

  private release(id: number) {
    const button = this.held.get(id);
    this.held.delete(id);
    if (button && !Array.from(this.held.values()).includes(button)) button.classList.remove('pressed');
  }

  has(slot: number, action: TouchAction) {
    for (const button of this.held.values()) {
      if (button.dataset.control === action && button.closest<HTMLElement>('[data-pad]')?.dataset.pad === String(slot)) return true;
    }
    return false;
  }

  clear() {
    for (const [id,button] of this.captures) if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
    this.captures.clear();
    for (const button of this.held.values()) button.classList.remove('pressed');
    this.held.clear();
  }
}
