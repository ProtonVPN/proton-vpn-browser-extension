'use popup';
import type {Notification} from '../notifications/getNotifications';
import {appendUrlParams} from '../tools/appendUrlParams';
import type {PromotionSurface} from './promotionTelemetry';

const getQueryParams = (url: string) =>
	new URLSearchParams(url.split('#', 1)[0]?.split('?', 2)[1] || '');

const withoutExistingParams = (
	url: string,
	params: Record<string, string | undefined>,
) => {
	const existingParams = getQueryParams(url);

	return Object.fromEntries(
		Object.entries(params).filter(([name]) => !existingParams.has(name)),
	);
};

/**
 * Lets the promotion page know which notification the user came from.
 * The account web reads utm_* parameters into the telemetry campaign,
 * and upsellRef into the upsell_reference dimension of its subscription modal.
 */
export const getPromotionUrl = (
	url: string,
	notification: Pick<Notification, 'Reference'>,
	surface: PromotionSurface,
): string =>
	appendUrlParams(
		url,
		withoutExistingParams(url, {
			'notification-reference': notification.Reference,
			utm_source: 'vpn-browser-extension',
			utm_medium: surface,
			utm_campaign: notification.Reference,
			upsellRef: notification.Reference,
		}),
	);
