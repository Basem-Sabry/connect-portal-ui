import { Component, ViewEncapsulation, input } from '@angular/core';

/**
 * The card shell and cell rhythm every table in the product shares.
 *
 * There were two table systems. The admin console used a card — rounded border, raised
 * surface, divided rows, 20px gutters. Super admin used a bare `border-separate` grid with a
 * `border-b` repeated on every cell and 8px gutters. Same data shape, same product, two
 * different objects.
 *
 * Styles are unencapsulated on purpose and namespaced under `.ui-table`. A table skin has to
 * reach `<th>` and `<td>` that the consumer writes, and projected content keeps the parent's
 * encapsulation attribute, so emulated styles would never land on it. The alternative is
 * repeating six utility classes on every cell in the product, which is the thing being fixed.
 *
 * Put `class="num"` on a cell holding a figure: right-aligned, tabular numerals, so columns of
 * numbers line up on the decimal and digits do not shift width as values change.
 */
@Component({
  selector: 'ui-table',
  encapsulation: ViewEncapsulation.None,
  template: `
    <div class="ui-table overflow-hidden rounded-xl border border-line bg-panel-raised">
      @if (caption()) {
        <div class="flex items-center gap-3 border-b border-line px-4 py-2.5">
          <h2 class="font-display text-title font-semibold text-ink">{{ caption() }}</h2>
          <ng-content select="[table-actions]" />
        </div>
      }
      <div class="overflow-x-auto">
        <table [style.min-width.px]="minWidth()">
          <ng-content />
        </table>
      </div>
    </div>
  `,
  styles: `
    .ui-table table {
      width: 100%;
      text-align: left;
      border-collapse: collapse;
      font-size: var(--text-body);
      line-height: var(--text-body--line-height);
      color: var(--color-ink-soft);
    }
    .ui-table thead {
      background-color: color-mix(in oklab, var(--color-panel) 60%, transparent);
      font-size: var(--text-meta);
      line-height: var(--text-meta--line-height);
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--color-ink-muted);
    }
    .ui-table th {
      text-align: left;
      padding: 0.625rem 1.25rem;
      font-weight: 500;
      white-space: nowrap;
      border-bottom: 1px solid var(--color-line);
    }
    .ui-table td {
      padding: 0.75rem 1.25rem;
      vertical-align: middle;
    }
    .ui-table tbody tr + tr > td {
      border-top: 1px solid var(--color-line);
    }
    .ui-table tbody tr:hover > td {
      background-color: color-mix(in oklab, var(--color-panel) 55%, transparent);
    }
    .ui-table th.num,
    .ui-table td.num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Table {
  /** Optional header strip inside the card. Omit it when the page heading already names the table. */
  readonly caption = input('');

  /** Below this the table scrolls sideways inside the card rather than crushing its columns. */
  readonly minWidth = input(720);
}
