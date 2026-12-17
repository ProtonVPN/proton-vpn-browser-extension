import type {Logical} from '../vpn/Logical';
import {getCachedLocation, getLocation} from '../account/getLocation';
import type {IpLocation} from '../account/IpLocation';
import type {User} from '../account/user/User';
import {loadCachedUser} from '../account/user/loadCachedUser';
import {fetchWithUserInfo} from '../account/fetchWithUserInfo';
import {Feature} from '../vpn/Feature';
import {type Choice, getLastChoice} from '../vpn/lastChoice';
import {fetchApi, jsonRequest} from '../api/fetchApi';
import {getPriorityHeaders, RequestPriority} from '../api/RequestPriority';
import {storage} from './storage';
import {telemetryEnabled} from '../config';
import {getBrowser} from './getBrowser';
import {planTierDimensionMapper} from './planTierDimensionMapper';

export const NO_VALUE = 'n/a';

export enum Event {
	VPN_CONNECTION = 'vpn_connection',
	VPN_DISCONNECTION = 'vpn_disconnection',
	UPSELL_DISPLAY = 'upsell_display',
	UPSELL_UPGRADE_ATTEMPT = 'upsell_upgrade_attempt',
	UPSELL_SUCCESS = 'upsell_success',
}

export enum EventOutcome {
	SUCCESS = 'success',
	FAILURE = 'failure',
	ABORTED = 'aborted',
}

export enum MeasurementGroup {
	CONNECTION = 'vpn.any.connection',
	UPSELL = 'vpn.any.upsell',
}

export const telemetryOptIn = storage.item<{value: boolean}>('telemetry');

export const getFeatureNames = (tier: number, features: number): string =>
	[
		tier ? null : 'free',
		features & Feature.TOR ? 'tor' : null,
		features & Feature.P2P ? 'p2p' : null,
		features & Feature.ULTRA ? 'ultra' : null,
		features & Feature.STREAMING ? 'streaming' : null,
	]
		.filter(Boolean)
		.sort()
		.join(',');

const getVpnTrigger = (choice?: Choice) => {
	if (!choice) {
		return NO_VALUE;
	}

	if (choice.trigger) {
		return choice.trigger;
	}

	if (choice.logicalId) {
		return 'server';
	}

	if (choice.city) {
		return 'city';
	}

	if (choice.exitCountry) {
		return 'country';
	}

	return 'quick';
};

type TelemetryDestinations = {
	stats: boolean;
	business: boolean;
};

// Disabled on Firefox for Mozilla Add-ons compliance.
const isTelemetryAllowed = () =>
	telemetryEnabled && getBrowser().type !== 'firefox';

const getTelemetryDestinations = async (
	user: User | undefined,
): Promise<TelemetryDestinations> => {
	if (!isTelemetryAllowed()) {
		return {stats: false, business: false};
	}

	const {value: optIn} = await telemetryOptIn.load();

	return {
		stats: optIn === true,
		business: Boolean(user?.VPN?.BusinessEvents),
	};
};

/**
 * Events can be recorded right after sign-in, before anything
 * has filled the location cache, so it is fetched when missing.
 */
const getTelemetryLocation = async (): Promise<IpLocation | undefined> => {
	const {location} = await getCachedLocation();

	if (location) {
		return location;
	}

	try {
		return await getLocation();
	} catch {
		return undefined;
	}
};

/**
 * Resolves to true when the event has been sent to at least one destination.
 */
export const recordEvent = async (
	group: MeasurementGroup,
	event: Event,
	dimensions: Record<string, string | number> = {},
	logical?: Logical,
): Promise<boolean> => {
	const [{user}, lastChoice] = await Promise.all([
		loadCachedUser(),
		getLastChoice(),
	]);
	const destinations = await getTelemetryDestinations(user);

	if (!destinations.stats && !destinations.business) {
		return false;
	}

	const location = await getTelemetryLocation();
	const formattedDimensions: Record<string, string> = {};
	const rawDimensions: Record<string, unknown> = {
		vpn_trigger: getVpnTrigger(lastChoice),
		...(logical
			? {
					vpn_country: logical.ExitCountry || null,
					server: logical.Name || null,
					server_features: getFeatureNames(logical.Tier, logical.Features),
				}
			: {}),
		user_country: location?.Country || null,
		isp: location?.ISP || null,
		user_tier: planTierDimensionMapper(user?.VPN?.MaxTier),
		...dimensions,
	};

	Object.keys(rawDimensions).forEach((dimensionName) => {
		const value = rawDimensions[dimensionName];
		formattedDimensions[dimensionName] =
			typeof value === 'undefined' || value === null ? NO_VALUE : `${value}`;
	});

	const body = {
		MeasurementGroup: group,
		Event: event,
		Values: {}, // time_to_connection, session_length
		Dimensions: formattedDimensions,
	};
	const calls = [];
	const headers = getPriorityHeaders(RequestPriority.OPTIONAL);

	if (destinations.stats) {
		calls.push(fetchApi('data/v1/stats', jsonRequest('POST', body, headers)));
	}

	if (destinations.business) {
		calls.push(
			fetchWithUserInfo(
				'vpn/v1/business/events',
				jsonRequest('POST', body, headers),
			),
		);
	}

	await Promise.all(calls);

	return true;
};
