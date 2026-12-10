import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { environment } from '@env/environment';
import { SuperAdminUsersService } from './superadmin-users.service';

describe('SuperAdminUsersService', () => {
  let service: SuperAdminUsersService;
  let http: HttpTestingController;
  const base = `${environment.api}/superadmin/users`;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), SuperAdminUsersService],
    });
    service = TestBed.inject(SuperAdminUsersService);
    http = TestBed.inject(HttpTestingController);
  });

  it('omits the search parameter when the query is blank', () => {
    service.list('  ', 1).subscribe();

    const request = http.expectOne(`${base}?page=1`);
    expect(request.request.params.has('q')).toBe(false);
    request.flush({ users: [], total: 0, page: 1, pageSize: 25 });
  });

  it('sends only the fields given on update', () => {
    service.update(37, { name: 'Renamed' }).subscribe();

    const request = http.expectOne(`${base}/37`);
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ name: 'Renamed' });
    request.flush({ id: 37 });
  });

  /** PUT, because Chatwoot's endpoint is idempotent by user id — one membership, not two. */
  it('sets a membership with PUT rather than POST', () => {
    service.setMembership(37, 2, 'administrator').subscribe();

    const request = http.expectOne(`${base}/37/memberships`);
    expect(request.request.method).toBe('PUT');
    expect(request.request.body).toEqual({ accountId: 2, role: 'administrator' });
    request.flush({ id: 37 });
  });

  it('removes a membership by account id in the path', () => {
    service.removeMembership(37, 2).subscribe();

    const request = http.expectOne(`${base}/37/memberships/2`);
    expect(request.request.method).toBe('DELETE');
    request.flush({ id: 37 });
  });

  it('starts an impersonation through the super admin path', () => {
    service.impersonate(37).subscribe();

    const request = http.expectOne(`${base}/37/impersonate`);
    expect(request.request.method).toBe('POST');
    request.flush({ userId: 37, impersonating: true, role: 'agent', accountId: 1 });
  });
});
