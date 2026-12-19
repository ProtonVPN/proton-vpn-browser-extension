import type {ApiError} from '../api/ApiError';
import {isObject} from './isObject';

/**
 * Untranslated message to report to Sentry instead of the message shown
 * to the user, which can be translated.
 */
export type WithReportMessage = {
	reportMessage: string;
	/** Sentry tags to report with the error, never put personal data in it */
	reportTags?: Record<string, string>;
};

/**
 * Attach to an error (usually with a translated message) a message in English
 * to report to Sentry, so the same error is grouped and identified the same
 * way whatever the user language.
 *
 * Variable details go in reportTags rather than in the message, so they can be
 * filtered/counted in Sentry without splitting the error into many issues.
 */
export const withReportMessage = <T extends object>(
	error: T,
	reportMessage: string,
	reportTags?: Record<string, string>,
): T & WithReportMessage =>
	Object.assign(error, {reportMessage}, reportTags ? {reportTags} : {});

/** Sentry tags attached to the error (see withReportMessage) */
export const getReportTags = (
	error: unknown,
): Record<string, string> | undefined => {
	const reportTags =
		isObject(error) && (error as Partial<WithReportMessage>).reportTags;

	return isObject(reportTags)
		? (reportTags as Record<string, string>)
		: undefined;
};

/**
 * Add Sentry tags to the error (existing ones are kept unless overridden),
 * for errors with no need of a reportMessage (e.g. not translated).
 *
 * Errors which are not objects (e.g. strings) can't carry tags and are
 * returned unchanged.
 */
export const withReportTags = <T>(
	error: T,
	tags: Record<string, string>,
): T => {
	if (isObject(error)) {
		try {
			(error as Partial<WithReportMessage>).reportTags = {
				...getReportTags(error),
				...tags,
			};
		} catch {
			// E.g. frozen object: never replace the actual error by this failure
		}
	}

	return error;
};

/**
 * Mark the error as already handled by Sentry reporting (see handleError),
 * so it's not reported again, e.g. by the popup when the background sends it
 * there. The flag is a plain property so it survives messaging (as long as
 * errors are serialized, see serializeError).
 *
 * Errors which are not objects (e.g. strings) can't be marked.
 */
export const markAsReported = <T>(error: T): T => {
	if (isObject(error)) {
		try {
			(error as {reported?: boolean}).reported = true;
		} catch {
			// E.g. frozen object: at worst, it gets reported twice
		}
	}

	return error;
};

/** True if the error was already handled by Sentry reporting */
export const isReported = (error: unknown): boolean =>
	isObject(error) && (error as {reported?: unknown}).reported === true;

/**
 * Message identifying the error in Sentry reports, never translated:
 * - the reportMessage if attached (see withReportMessage)
 * - API code and HTTP status for API errors (API translates their Error field)
 * - else the error message
 */
export const getReportMessage = (error: unknown): string => {
	if (!isObject(error)) {
		return `${error}`;
	}

	const {reportMessage, Code, Error, httpStatus, message} = error as Partial<
		ApiError & WithReportMessage & {message: unknown}
	>;

	if (typeof reportMessage === 'string') {
		return reportMessage;
	}

	if (typeof Code === 'number' && typeof Error === 'string') {
		return `API error ${Code}` + (httpStatus ? ` (HTTP ${httpStatus})` : '');
	}

	if (typeof message === 'string') {
		return message;
	}

	return `${error}`;
};
