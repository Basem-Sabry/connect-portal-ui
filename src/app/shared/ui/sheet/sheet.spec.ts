import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Sheet } from './sheet';

/**
 * The sheet's behaviour, not its looks.
 *
 * All four of these are things a keyboard user loses silently when they regress: focus escaping
 * to the page behind, Escape doing nothing, the page scrolling away under the overlay, and focus
 * landing at the top of the document after dismissal instead of on the control they came from.
 * None of them is visible in a screenshot.
 */
@Component({
  imports: [Sheet],
  template: `
    <button type="button" #trigger id="trigger">Add agent</button>
    @if (open()) {
      <ui-sheet title="Add agent" (dismiss)="open.set(false)">
        <button type="button" id="first">First</button>
        <input id="middle" />
        <button type="button" id="last">Last</button>
      </ui-sheet>
    }
  `,
})
class Host {
  readonly open = signal(false);
}

describe('Sheet', () => {
  let fixture: ComponentFixture<Host>;
  let host: Host;

  const el = (id: string) =>
    fixture.nativeElement.querySelector(`#${id}`) as HTMLElement;
  const tab = (opts: { shift?: boolean } = {}) =>
    document.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Tab', shiftKey: opts.shift ?? false, bubbles: true, cancelable: true,
      }),
    );

  const openSheet = async () => {
    el('trigger').focus();
    host.open.set(true);
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    // The focus assertions need the element to really be in the document.
    document.body.appendChild(fixture.nativeElement);
    await fixture.whenStable();
    fixture.detectChanges();
  });

  afterEach(() => fixture.nativeElement.remove());

  it('moves focus into the sheet when it opens', async () => {
    await openSheet();
    expect(document.activeElement?.id || document.activeElement?.getAttribute('aria-label'))
      .toBeTruthy();
    expect(fixture.nativeElement.querySelector('[role="dialog"]').contains(document.activeElement))
      .toBe(true);
  });

  it('wraps focus from the last control back to the first', async () => {
    await openSheet();
    el('last').focus();
    tab();
    // The first focusable in the panel is its close button, which sits above the projected
    // content: wrapping lands there, not on the first field.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Close');
  });

  it('wraps backwards from the first control to the last', async () => {
    await openSheet();
    tab({ shift: true });
    expect(document.activeElement?.id).toBe('last');
  });

  it('pulls focus back when it has escaped to the page behind', async () => {
    await openSheet();
    el('trigger').focus();
    tab();
    expect(fixture.nativeElement.querySelector('[role="dialog"]').contains(document.activeElement))
      .toBe(true);
  });

  it('dismisses on Escape', async () => {
    await openSheet();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await fixture.whenStable();
    expect(host.open()).toBe(false);
  });

  it('locks the page behind it and gives the scrollbar back on close', async () => {
    const before = document.body.style.overflow;
    await openSheet();
    expect(document.body.style.overflow).toBe('hidden');

    host.open.set(false);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.body.style.overflow).toBe(before);
  });

  it('returns focus to the control it was opened from', async () => {
    await openSheet();
    host.open.set(false);
    await fixture.whenStable();
    fixture.detectChanges();
    expect(document.activeElement?.id).toBe('trigger');
  });
});
