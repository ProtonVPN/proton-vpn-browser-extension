'use background';
/// <reference types="firefox-webext-browser"/>
import OnRequestDetails = browser.proxy._OnRequestDetails;

const isDnsOverHttpsUrl = (url: string): boolean => {
	try {
		const {pathname, searchParams} = new URL(url);

		// GET lookups carry the query in the dns parameter (RFC 8484),
		// POST lookups can only be recognized by the conventional path
		return searchParams.has('dns') || pathname.endsWith('/dns-query');
	} catch {
		return false;
	}
};

/**
 * True for DNS over HTTPS lookups made by Firefox itself (TRR).
 *
 * The URL can be requested by any page, only the absence of tab and origin,
 * which pages and extensions cannot fake, proves the browser made it.
 * Headers cannot help: Firefox adds the DNS ones after proxy resolution.
 */
export const isBrowserDnsOverHttpsRequest = (
	requestInfo: OnRequestDetails,
): boolean =>
	requestInfo.tabId === -1 &&
	!requestInfo.originUrl &&
	!requestInfo.documentUrl &&
	isDnsOverHttpsUrl(requestInfo.url);
