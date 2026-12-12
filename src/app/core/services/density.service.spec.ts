import { TestBed } from '@angular/core/testing';
import { DensityService } from './density.service';

describe('DensityService', () => {
  const KEY = 'connect.density';

  const make = () => TestBed.configureTestingModule({}).inject(DensityService);

  beforeEach(() => {
    localStorage.removeItem(KEY);
    TestBed.resetTestingModule();
  });

  it('starts comfortable, which is the density the row was designed around', () => {
    expect(make().density()).toBe('comfortable');
  });

  it('persists the choice so it survives the next sign-in', () => {
    make().set('compact');
    expect(localStorage.getItem(KEY)).toBe('compact');

    TestBed.resetTestingModule();
    expect(make().density()).toBe('compact');
  });

  it('toggles between exactly two values', () => {
    const service = make();
    service.toggle();
    expect(service.density()).toBe('compact');
    service.toggle();
    expect(service.density()).toBe('comfortable');
  });

  /**
   * Anything that is not the one value we write is treated as no preference. A stray key from
   * a future density, or a half-written value, must not leave the list at a height the CSS has
   * no class for.
   */
  it('falls back to comfortable when the stored value is not one we wrote', () => {
    localStorage.setItem(KEY, 'cozy');
    expect(make().density()).toBe('comfortable');
  });

  /**
   * Safari in private browsing throws on setItem rather than failing quietly. A display
   * preference is not worth breaking the list over, so the choice has to hold for the session
   * even when it cannot be written.
   */
  it('keeps the choice for the session when storage refuses the write', () => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = () => { throw new DOMException('QuotaExceededError'); };
    try {
      const service = make();
      expect(() => service.set('compact')).not.toThrow();
      expect(service.density()).toBe('compact');
    } finally {
      Storage.prototype.setItem = setItem;
    }
  });
});
