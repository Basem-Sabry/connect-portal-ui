import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { SuperAdminAccountsService } from './superadmin-accounts.service';

describe('SuperAdminAccountsService', () => {
  let service: SuperAdminAccountsService;
  let http: HttpTestingController;
  const base = `${environment.api}/superadmin/accounts`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), SuperAdminAccountsService],
    });
    service = TestBed.inject(SuperAdminAccountsService);
    http = TestBed.inject(HttpTestingController);
  });

  it('omits the search parameter when the query is blank', () => {
    service.list('   ', 1).subscribe();

    // '?q=' would make the gateway filter on an empty string rather than skip the filter.
    const request = http.expectOne(`${base}?page=1`);
    expect(request.request.params.has('q')).toBe(false);
    request.flush({ accounts: [], total: 0, page: 1, pageSize: 25 });
  });

  it('trims the search term before sending it', () => {
    service.list('  acme  ', 2).subscribe();

    const request = http.expectOne((r) => r.url === base && r.params.get('q') === 'acme');
    expect(request.request.params.get('page')).toBe('2');
    request.flush({ accounts: [], total: 0, page: 2, pageSize: 25 });
  });

  it('sends only the fields given, so a PATCH cannot blank the others', () => {
    service.update(7, { name: 'Renamed' }).subscribe();

    const request = http.expectOne(`${base}/7`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ name: 'Renamed' });
    request.flush({ id: 7, name: 'Renamed' });
  });

  it('deletes through the gateway rather than any Chatwoot URL', () => {
    service.remove(7).subscribe();

    const request = http.expectOne(`${base}/7`);
    expect(request.request.method).toBe('DELETE');
    request.flush({ message: 'Deletion queued.' });
  });
});
