import { describe, expect, it } from 'vitest';

import { CasAuthentication } from '../authentication.js';
import { Service } from '../lib/Service.js';
import {
  getCredentials,
  getLiveTestContext,
  getSkipReason,
  hasCredentials,
} from './utils.js';

const context = await getLiveTestContext();

const TEST_CASES = [
  {
    // No count: the site may add cookies of its own (an antiforgery one), and
    // the sign-in cookie is split into as many chunks as its token needs.
    expectedCookies: ['.AspNetCore.Cookies', '.AspNetCore.CookiesC1'],
    name: 'Anketi',
    service: Service.ANKETI,
  },
  {
    expectedCookieCount: 2,
    expectedCookies: ['JSESSIONID'],
    name: 'CAS',
    service: Service.CAS,
  },
  {
    expectedCookieCount: 2,
    expectedCookies: ['MoodleSession', 'SRVNAME'],
    name: 'Courses',
    service: Service.COURSES,
  },
  {
    expectedCookieCount: 2,
    expectedCookies: [
      '.AspNet.ApplicationCookie',
      '__RequestVerificationToken',
    ],
    name: 'Diplomas',
    service: Service.DIPLOMAS,
  },
  {
    expectedCookieCount: 2,
    expectedCookies: ['MoodleSession', 'SRVNAME'],
    name: 'Old Courses',
    service: Service.OLD_COURSES,
  },
  {
    expectedCookieCount: 1,
    expectedCookies: ['JSESSIONID'],
    name: 'Masters',
    service: Service.MASTERS,
  },
  {
    expectedCookieCount: 1,
    expectedCookies: ['JSESSIONID'],
    name: 'Internships',
    service: Service.INTERNSHIPS,
  },
  {
    expectedCookieCount: 1,
    expectedCookies: ['JSESSIONID'],
    name: 'Consultations',
    service: Service.CONSULTATIONS,
  },
  {
    expectedCookies: ['_gitlab_session'],
    name: 'GitLab',
    service: Service.GITLAB,
  },
  {
    expectedCookieCount: 2,
    expectedCookies: ['.AspNet.OpenIdConnect'],
    name: 'iKnow',
    service: Service.IKNOW,
  },
  {
    expectedCookieCount: 3,
    expectedCookies: ['MoodleSession', 'SRVNAME', 'MOODLEID1_'],
    name: 'Ispiti',
    service: Service.ISPITI,
  },
] as const;

const checkCookiesContainKeys = (
  cookies: Array<{ key: string }>,
  expectedKeys: readonly string[],
): boolean[] => {
  const cookieKeys = new Set(cookies.map((cookie) => cookie.key));
  return expectedKeys.map((key) => cookieKeys.has(key));
};

const checkCookieCount = (
  cookies: unknown[],
  expectedCookieCount: number,
): void => {
  expect(cookies).toHaveLength(expectedCookieCount);
};

describe('Cookies', () => {
  it('should require credentials for integration cookie tests', () => {
    expect(hasCredentials()).toBe(!context.credentialsMissing);
  });

  it.for(TEST_CASES)(
    'should fetch cookie for $name',
    async (testCase, { skip }) => {
      const { expectedCookies, service } = testCase;
      const skipReason = getSkipReason(context, service);

      skip(skipReason !== undefined, skipReason);

      const credentials = getCredentials();

      const auth = new CasAuthentication(credentials);
      await auth.authenticate(service);

      const cookies = await auth.getCookie(service);

      if (service !== Service.GITLAB && 'expectedCookieCount' in testCase) {
        checkCookieCount(cookies, testCase.expectedCookieCount);
      }

      const cookieChecks = checkCookiesContainKeys(cookies, expectedCookies);

      for (const hasExpectedCookie of cookieChecks) {
        expect(hasExpectedCookie).toBeTruthy();
      }
    },
  );
});
