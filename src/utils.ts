import * as cheerio from 'cheerio';
import makeFetchCookie from 'fetch-cookie';
import { type Cookie, CookieJar } from 'tough-cookie';

import {
  GITLAB_SESSION_VALIDATION_URL,
  SERVICE_LOGIN_URLS,
  SERVICE_SUCCESS_SELECTORS,
  SERVICE_URLS,
} from './constants.js';
import { type Service, Service as ServiceEnum } from './lib/Service.js';

export const parseCookieHeader = (
  cookieHeader: string,
): Array<{ key: string; value: string }> => {
  if (!cookieHeader) {
    return [];
  }

  return cookieHeader.split('; ').map((cookie) => {
    const [key = '', ...valueParts] = cookie.split('=');

    return { key, value: valueParts.join('=') };
  });
};

export const formatCookieHeader = (
  cookies: ReadonlyArray<{ key: string; value: string }>,
): string => cookies.map(({ key, value }) => `${key}=${value}`).join('; ');

// The global fetch, sending the given User-Agent unless a request sets one;
// the global fetch itself without one. Resolved on every call, so a fetch
// replaced later is the one used.
export const identifiedFetch =
  (userAgent?: string): typeof fetch =>
  async (input, init) => {
    if (userAgent === undefined) {
      return fetch(input, init);
    }

    const headers = new Headers(init?.headers);

    if (!headers.has('user-agent')) {
      headers.set('user-agent', userAgent);
    }

    return fetch(input, { ...init, headers });
  };

// The URL a service's cookies are read under. Always HTTPS, even when the login
// URL is HTTP: a jar withholds Secure cookies from HTTP URLs.
export const getCookieUrl = (service: Service): string =>
  SERVICE_LOGIN_URLS[service].replace('http://', 'https://');

export type CookieValidationResult = {
  redirect?: string;
  status?: number;
  valid: boolean;
};

const GITLAB_VALIDATION_ORIGIN = new URL(GITLAB_SESSION_VALIDATION_URL).origin;

const getSafeGitlabRedirect = (location: null | string) => {
  let safeRedirect: string | undefined;

  if (location) {
    try {
      const redirectUrl = new URL(location, GITLAB_SESSION_VALIDATION_URL);

      if (
        ['http:', 'https:'].includes(redirectUrl.protocol) &&
        redirectUrl.origin === GITLAB_VALIDATION_ORIGIN
      ) {
        const knownPaths = new Set([
          '/-/user_settings/profile',
          '/users/sign_in',
        ]);
        const path = knownPaths.has(redirectUrl.pathname)
          ? redirectUrl.pathname
          : '[redacted path]';

        safeRedirect = `${redirectUrl.origin}${path}`;
      }
    } catch {
      // Ignore malformed redirect locations.
    }
  }

  return safeRedirect;
};

export const getCookieValidationResult = async ({
  cookieJar,
  service,
  userAgent,
}: {
  cookieJar: CookieJar;
  service: Service;
  userAgent?: string | undefined;
}): Promise<CookieValidationResult> => {
  const fetchWithCookies = makeFetchCookie(
    identifiedFetch(userAgent),
    cookieJar,
  );

  if (service === ServiceEnum.GITLAB) {
    const gitlabResponse = await fetchWithCookies(
      GITLAB_SESSION_VALIDATION_URL,
      {
        redirect: 'manual',
      },
    );

    const isValid = gitlabResponse.status === 200;
    const redirect = getSafeGitlabRedirect(
      gitlabResponse.headers.get('location'),
    );

    await gitlabResponse.body?.cancel();

    return redirect === undefined
      ? { status: gitlabResponse.status, valid: isValid }
      : { redirect, status: gitlabResponse.status, valid: isValid };
  }

  const url = SERVICE_URLS[service];
  const userElementSelector = SERVICE_SUCCESS_SELECTORS[service];

  const response = await fetchWithCookies(url);

  const html = await response.text();

  const $ = cheerio.load(html);
  const userElement = $(userElementSelector).first();
  const textContent = userElement.length > 0 ? userElement.text() : undefined;

  switch (textContent) {
    case undefined:
    case 'Најава':
      return { valid: false };

    default:
      return { valid: true };
  }
};

export const getCookieValidity = async ({
  cookieJar,
  service,
  userAgent,
}: {
  cookieJar: CookieJar;
  service: Service;
  userAgent?: string | undefined;
}) => {
  const result = await getCookieValidationResult({
    cookieJar,
    service,
    userAgent,
  });

  return result.valid;
};

export const isCookieValid = async ({
  cookies,
  service,
  userAgent,
}: {
  cookies: Cookie[];
  service: Service;
  userAgent?: string | undefined;
}) => {
  const url = SERVICE_URLS[service];
  const jar = new CookieJar();

  for (const cookie of cookies) {
    await jar.setCookie(cookie, url);
  }

  return getCookieValidity({ cookieJar: jar, service, userAgent });
};

export const isCookieHeaderValid = async ({
  cookieHeader,
  service,
  userAgent,
}: {
  cookieHeader: string;
  service: Service;
  userAgent?: string | undefined;
}) => {
  const url = SERVICE_URLS[service];
  const jar = new CookieJar();

  const cookies = parseCookieHeader(cookieHeader);

  for (const { key, value } of cookies) {
    await jar.setCookie(`${key}=${value}`, url);
  }

  return getCookieValidity({ cookieJar: jar, service, userAgent });
};
