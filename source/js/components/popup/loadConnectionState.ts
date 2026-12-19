'use popup';
import {timeoutAfter} from '../../tools/delay';
import {getInfoFromBackground} from '../../tools/getInfoFromBackground';
import {BackgroundData} from '../../messaging/MessageType';
import {milliSeconds} from '../../tools/milliSeconds';
import {warn} from '../../log/log';
import {deserializeError} from '../../messaging/errorSerialization';
import type {
	ConnectionState,
	ErrorDump,
	ProxyServer,
} from '../../vpn/ConnectionState';
import type {ApiError} from '../../api/ApiError';

export type PopupConnectionState = {
	error?: ApiError | Error | ErrorDump;
	server?: ProxyServer;
	credsTry?: number;
	credsData?: {Username: string; Password: string};
	starting?: boolean;
	blocked?: boolean;
};

export const loadConnectionState = async (): Promise<PopupConnectionState> => {
	try {
		const state: PopupConnectionState = await timeoutAfter(
			getInfoFromBackground(BackgroundData.STATE),
			milliSeconds.fromSeconds(5),
			'Unable to load state',
		);

		// Serialized by the background, see BackgroundData.STATE in messaging.ts
		return state?.error
			? {
					...state,
					error: deserializeError(state.error) as PopupConnectionState['error'],
				}
			: state;
	} catch (error) {
		warn(error, new Error().stack);

		return {error} as ConnectionState['data'];
	}
};
