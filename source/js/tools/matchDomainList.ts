'use background';
/// <reference types="firefox-webext-browser"/>
import {isHostMatchedByIpMask} from './ip';
import OnRequestDetails = browser.proxy._OnRequestDetails;

/**
 * Turn a domain filter into a RegExp source where "*" is the only wildcard,
 * every other RegExp metacharacter is matched literally.
 */
export const escapeDomain = (domain: string) =>
	domain.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');

const escapedDomainPatterns = new Map<string, RegExp>();

/**
 * Compile a domain filter into a RegExp, caching the result since the same
 * filters are tested on every proxied request.
 */
const getCachedPattern = (
	prefix: string,
	suffix: string,
	domain: string,
): RegExp => {
	const key = prefix + '|' + suffix + '|' + domain;
	let pattern = escapedDomainPatterns.get(key);

	if (!pattern) {
		// The cache is only an optimization and the background context resets
		// it regularly, so a simple full clear keeps it from growing unbounded.
		if (escapedDomainPatterns.size >= 1_000) {
			escapedDomainPatterns.clear();
		}

		pattern = new RegExp(prefix + escapeDomain(domain) + suffix);
		escapedDomainPatterns.set(key, pattern);
	}

	return pattern;
};

/**
 * Return true when the domain of a request matches one of the domainList.
 *
 * For example: a request to foo.bar.com matches the list [*.biz.com, *.bar.com]
 */
export const matchDomainList = (
	domainList: string[],
	requestInfo: OnRequestDetails,
	callHostname: string,
) =>
	domainList.some((domain) => {
		if (domain.startsWith('.')) {
			return getCachedPattern('', '$', domain).test(callHostname);
		}

		if (isHostMatchedByIpMask(callHostname, domain)) {
			return true;
		}

		if (/[*\\/]/.test(domain)) {
			if (domain.includes('/')) {
				return getCachedPattern(
					'^' + (domain.includes('//') ? '([^/]+\\.)?' : ''),
					'',
					domain,
				).test(
					domain.startsWith('://')
						? requestInfo.url.replace(/^[a-z]+(:\/\/)/, '$1')
						: domain.startsWith('//')
							? requestInfo.url.replace(/^[a-z]+:(\/\/)/, '$1')
							: requestInfo.url,
				);
			}

			return getCachedPattern('', '$', domain).test(callHostname);
		}

		return callHostname === domain;
	});
