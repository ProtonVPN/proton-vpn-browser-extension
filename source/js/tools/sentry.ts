import {
	makeFetchTransport,
	getDefaultIntegrations,
	BrowserClient,
	Scope,
	defaultStackParser,
} from '@sentry/browser';
import {getFullAppVersion, hostname, sentryDsn} from '../config';
import {getBrowser} from './getBrowser';
import type {CacheItem, CacheWrappedValue} from './storage';
import {setStorageErrorHandler, storage} from './storage';
import {
	getReportMessage,
	getReportTags,
	isReported,
	markAsReported,
} from './reportMessage';
import {isObject} from './isObject';
import {isInBackground} from '../context/isInBackground';
import type {ApiError} from '../api/ApiError';
import {milliSeconds} from './milliSeconds';
import {unsafeRandom} from './random';
import {CrashReports} from '../vpn/features/CrashReports';
import type {Toggle} from '../vpn/features/Toggle';
import {getBrowserSubType} from './getBrowserSubType';

type FirstFetchParameter = Parameters<typeof fetch>[0];
let scope: Scope | undefined = undefined;

export const crashReportOptOut = storage.item<{value: boolean}>(
	'crash-reports-disabled',
);

const reverseKey = 'crash-reports-enabled';

export const crashReportOptIn: CacheItem<Toggle & CacheWrappedValue<boolean>> =
	{
		key: reverseKey,
		async get(
			defaultValue: CacheWrappedValue<boolean> | undefined = undefined,
			concurrencyDelay = 0,
		): Promise<CacheWrappedValue<boolean> | undefined> {
			const data = (await crashReportOptOut.get(
				defaultValue ? {value: !defaultValue.value} : undefined,
				concurrencyDelay,
			)) as CacheWrappedValue<boolean> | undefined;
			const value = data?.value;

			return typeof value === 'boolean'
				? {
						time: Date.now(),
						...(data || {}),
						value: !value,
					}
				: undefined;
		},
		getOnceNoLongerFetching(
			concurrencyDelay = 5_000,
			defaultValue: CacheWrappedValue<boolean>,
		): Promise<CacheWrappedValue<boolean> | undefined> {
			return this.get(defaultValue, concurrencyDelay) as Promise<
				CacheWrappedValue<boolean> | undefined
			>;
		},
		async load(
			defaultValue: CacheWrappedValue<boolean> | undefined = undefined,
		): Promise<Partial<CacheWrappedValue<boolean>>> {
			try {
				const value = (await crashReportOptOut.load(defaultValue)).value;

				return typeof value === 'boolean' ? {value: !value} : {};
			} catch {
				return {};
			}
		},
		set(value: {value: boolean}): Promise<void> {
			return crashReportOptOut.set({value: !value.value});
		},
		setValue(
			value: boolean,
			extraData: Record<string, unknown> = {},
		): Promise<void> {
			return crashReportOptOut.setValue(!value, extraData);
		},
		remove(): Promise<void> {
			return crashReportOptOut.remove();
		},
		async transaction<
			D extends CacheWrappedValue<boolean> | undefined =
				CacheWrappedValue<boolean> | undefined,
		>(
			callback: (
				value: CacheWrappedValue<boolean> | D,
			) => CacheWrappedValue<boolean> | D | undefined,
			defaultValue: D = undefined as D,
		): Promise<void> {
			return crashReportOptOut.transaction((valueWrap) => {
				const invertedResult = callback({
					time: Date.now(),
					...(valueWrap ?? defaultValue),
					value: !valueWrap?.value,
				});

				return {
					...(invertedResult ?? defaultValue),
					value: !invertedResult?.value,
				};
			});
		},
		async transactionValue<D extends boolean | undefined = boolean | undefined>(
			callback: (value: boolean | D) => boolean | D | undefined,
			defaultValue: D = undefined as D,
		): Promise<void> {
			return crashReportOptOut.transactionValue(
				(value) => !callback(!value),
				!defaultValue,
			);
		},
	};

const isCrashReportEnabled = async () =>
	(await (await CrashReports.create()).getConfig()).value;

export const getContentTypeHeaders = (
	input: FirstFetchParameter,
): HeadersInit => {
	const url = input.toString();
	/**
	 * The sentry library does not append the content-type header to requests. The documentation states
	 * what routes accept what content-type. Those content-type headers are also expected through our sentry tunnel.
	 */
	if (url.includes('/envelope/')) {
		return {'content-type': 'application/x-sentry-envelope'};
	}

	if (url.includes('/store/')) {
		return {'content-type': 'application/json'};
	}

	return {};
};

const sentryFetch: typeof fetch = (input, init?) =>
	globalThis.fetch(input, {
		...init,
		headers: {
			...init?.headers,
			...getContentTypeHeaders(input),
		},
	});

const makeProtonFetchTransport = (
	options: Parameters<typeof makeFetchTransport>[0],
) => makeFetchTransport(options, sentryFetch);

const getErrorReport = (error: unknown, message: string): Error => {
	if (error instanceof Error) {
		if (error.message === message) {
			return error;
		}

		// Report the untranslated message, keeping the original stack trace
		const report = new Error(
			message,
			error.cause === undefined ? undefined : {cause: error.cause},
		);
		report.name = error.name;

		if (error.stack) {
			report.stack = error.stack.replace(error.message, () => message);
		}

		return report;
	}

	return new Error(message, {cause: error});
};

const lastReport: Record<string, number> = {};

const getSampleRate = (message: string) => {
	if (/Failed to fetch/.test(message)) {
		return 0.03;
	}

	if (/Url already open/.test(message)) {
		return 0.05;
	}

	if (/Could not establish connection/.test(message)) {
		return 0.01;
	}

	if (/NetworkError when attempting to fetch resource/.test(message)) {
		return 0.1;
	}

	if (/Cannot fetch vpn\/v1\/browser\/token/.test(message)) {
		return 0.1;
	}

	if (/Invalid refresh token/.test(message)) {
		return 0.2;
	}

	if (/Network is unreachable/.test(message)) {
		return 0.4;
	}

	return 1;
};

/** Display names for getBrowserSubType() values */
const browserNames: Record<string, string> = {
	brave: 'Brave',
	vivaldi: 'Vivaldi',
	Oculus: 'Oculus',
};

const getBrowserContext = async (): Promise<
	{name: string; version?: string} | undefined
> => {
	try {
		const subType = await getBrowserSubType();

		if (!subType) {
			return undefined;
		}

		const version = (
			typeof navigator === 'object' ? navigator.userAgent : ''
		).match(/Chrome\/([\d.]+)/)?.[1];

		return {
			name: browserNames[subType] ?? subType,
			...(version ? {version} : {}),
		};
	} catch {
		return undefined;
	}
};

const sentryIdItem =
	storage.item<CacheWrappedValue<string>>('sentry-random-id');
let sentryUserId: Promise<string | undefined> | undefined;

/** Random ID, so Sentry can count affected users without identifying them */
const getSentryUserId = (): Promise<string | undefined> => {
	sentryUserId ??= (async () => {
		const storedId = (await sentryIdItem.get())?.value;

		if (storedId) {
			return storedId;
		}

		const id = crypto.randomUUID();
		await sentryIdItem.setValue(id).catch(() => {});

		return id;
	})().catch(() => undefined);

	return sentryUserId;
};

/** "background", or the page name: "popup", "options", "onboarding"... */
export const getExtensionContext = (): string => {
	if (isInBackground()) {
		return 'background';
	}

	return (
		window.location.pathname
			.split('/')
			.pop()
			?.replace(/\.html$/, '') || 'unknown'
	);
};

export const initSentry = (): Scope => {
	if (scope) {
		return scope;
	}

	let sendings: number[] = [];

	const integrations = getDefaultIntegrations({}).filter(
		(defaultIntegration) =>
			![
				'BrowserApiErrors',
				'TryCatch',
				'Breadcrumbs',
				'GlobalHandlers',
			].includes(defaultIntegration.name),
	);

	const client = new BrowserClient({
		dsn: sentryDsn,
		release: getFullAppVersion(),
		// Must match release.dist of SentryReleaseFilesPlugin in webpack.config.ts
		dist: getBrowser().type,
		environment: /\.proton.me$/.test(hostname) ? 'prod' : 'test',
		normalizeDepth: 5,
		transport: makeProtonFetchTransport,
		stackParser: defaultStackParser,
		// do not log calls to console.log, console.error, etc.
		integrations: integrations,
		// Disable client reports. Client reports are used by sentry to retry events that failed to send on visibility change.
		// Unfortunately Sentry does not use the custom transport for those, and thus fails to add the headers the API requires.
		sendClientReports: false,
		async beforeSend(event) {
			const sampleRate = (
				event.exception?.values?.map((exception) =>
					exception.value ? getSampleRate(exception.value) : 1,
				) as number[]
			).reduce((a, b) => Math.min(a, b), 1);

			if (sampleRate < 1 && unsafeRandom() > sampleRate) {
				return null;
			}

			if (!(await isCrashReportEnabled())) {
				return null;
			}

			const now = Date.now();
			const minus10Minutes = now - 10 * 60 * 1000;
			sendings = sendings.filter((time) => time >= minus10Minutes);

			// Maximum 5 errors per 10 minutes
			if (sendings.length >= 5) {
				return null;
			}

			sendings.push(now);

			const id = await getSentryUserId();

			if (id) {
				event.user = {...event.user, id};
			}

			const browser = await getBrowserContext();

			if (browser) {
				event.contexts = {
					...event.contexts,
					browser: {...event.contexts?.['browser'], ...browser},
				};
			}

			return event;
		},
	});

	scope = new Scope();
	scope.setClient(client);
	// Errors thrown in the background are often reported from the popup
	scope.setTag('extensionContext', getExtensionContext());

	client.init();

	return scope;
};

/**
 * API code and HTTP status as tags, so they can be filtered (e.g. all 5xx)
 * while the title only allows full-text search
 */
const getApiTags = (error: unknown): Record<string, string> => {
	if (!isObject(error)) {
		return {};
	}

	const {Code, httpStatus} = error as Partial<ApiError>;

	return {
		...(typeof Code === 'number' ? {apiCode: `${Code}`} : {}),
		...(typeof httpStatus === 'number' ? {httpStatus: `${httpStatus}`} : {}),
	};
};

/** Data attached to the Sentry event, never put personal data or secrets in it */
export type ErrorContext = {
	tags?: Record<string, string>;
	extra?: Record<string, unknown>;
};

export const handleError = (
	error: unknown,
	sampleRate?: number,
	context?: ErrorContext,
) => {
	if (
		!error ||
		// Already handled, e.g. by the background before sending it to the popup
		isReported(error) ||
		(typeof sampleRate !== 'undefined' && unsafeRandom() >= sampleRate)
	) {
		return;
	}

	markAsReported(error);

	const code =
		typeof error === 'object' && 'Code' in error ? error.Code : undefined;

	// Expected business errors (plan restrictions), not bugs
	switch (code) {
		case 86151: // Upsell: browser extension not in the user plan
		case 86110:
		case 86111:
		case 86112:
		case 86113:
		case 86114:
		case 86115:
		case 86300:
			return;
	}

	// Never the translated message, so the same error is identified (grouping,
	// sample rate, de-duplication) the same way whatever the user language
	const message = getReportMessage(error);
	const errorTags = {...getApiTags(error), ...getReportTags(error)};
	const reportTags = Object.keys(errorTags).length ? errorTags : undefined;
	const route = reportTags?.['route'];
	// So a broken storage on a cache item does not hide the same error on the session
	const storageKey = context?.tags?.['storageKey'];
	const reportKey = [message, route, storageKey].filter(Boolean).join(' ');

	const now = Date.now();

	if (now - (lastReport?.[reportKey] || 0) < milliSeconds.fromMinutes(5)) {
		return;
	}

	lastReport[reportKey] = now;

	const captureContext = reportTags
		? {
				...context,
				tags: {...reportTags, ...context?.tags},
				// Same error on different API routes = distinct Sentry issues
				...(route ? {fingerprint: ['{{ default }}', route]} : {}),
			}
		: context;

	initSentry().captureException(
		getErrorReport(error, message),
		captureContext ? {captureContext} : undefined,
	);
};

setStorageErrorHandler(handleError);

export const watchWithSentry = <T>(action: () => T): T => {
	try {
		return action();
	} catch (error) {
		handleError(error);

		throw error;
	}
};

export const watchPromiseWithSentry = async <T>(
	action: () => Promise<T>,
): Promise<T> => {
	try {
		return await action();
	} catch (error) {
		handleError(error);

		throw error;
	}
};
