'use background';
import {isObject} from '../tools/isObject';
import {serializeError} from './errorSerialization';
import {getRegisteredLocaleFromUser} from '../account/user/getRegisteredLocaleFromUser';
import {readSession} from '../account/readSession';
import {getFreshUser} from '../account/user/getUser';
import {getPmUser} from '../account/user/getPmUser';
import {
	connectLogical,
	disconnect,
	getCurrentState,
	logOut,
	reconnectKillSwitchServer,
} from '../state';
import {createSession} from '../account/createSession';
import {isSessionStillUsingRefreshToken} from '../account/refreshTokenFingerprint';
import {
	refreshTokenByFingerprint,
	waitForRefresh,
} from '../account/refreshToken';
import {
	BackgroundAction,
	BackgroundData,
	type BackgroundExtraData,
	type BackgroundMessage,
	PermissionGrant,
	type RefreshTokenData,
	type SessionExpiredData,
	SettingChange,
	StateChange,
} from './MessageType';
import {triggerPromise} from '../tools/triggerPromise';
import {sendForkResponse} from '../tools/openTabs';
import {setupHandleProxyRequest} from '../tools/setupHandleProxyRequest';
import {registerLocale} from '../tools/locale';
import {
	type BroadcastMessage,
	broadcastMessage,
} from '../tools/broadcastMessage';
import {record} from '../log/record';
import {forkSession} from './forkSession';
import type {Logical} from '../vpn/Logical';
import type {Server} from '../vpn/Server';
import type {SplitTunnelingConfig} from '../vpn/ConnectionState';
import {handlePromotionDisplay} from '../promotions/handlePromotionTelemetry';
import {handleOpenPromotion} from '../promotions/handleOpenPromotion';
import type {
	OpenPromotionData,
	PromotionDisplayData,
} from '../promotions/promotionTelemetry';

type LocaleMessage = BroadcastMessage<
	BackgroundData.LOCALE,
	{locale: string | undefined}
>;

const expectSession = async () => {
	if (!(await readSession())?.uid) {
		throw new Error('No session');
	}
};

const getConnectionAttemptTime = (data: unknown): number => {
	const connectionAttemptTime = isObject(data)
		? (
				data as {
					connectionAttemptTime?: number;
				}
			).connectionAttemptTime
		: undefined;

	if (typeof connectionAttemptTime !== 'number') {
		throw new Error('connectionAttemptTime must be a number');
	}

	return connectionAttemptTime;
};

export const routeMessage = async <T extends BackgroundMessage>(message: {
	type: T;
	data: T extends keyof BackgroundExtraData
		? BackgroundExtraData[T] | undefined
		: unknown;
}) => {
	const {type, data} = message;

	switch (type) {
		case BackgroundAction.FORK:
			await sendForkResponse(
				(message as {tabId?: number}).tabId,
				await forkSession(message),
			);
			break;

		case BackgroundData.USER:
			await expectSession();

			return await getFreshUser();

		case BackgroundData.PM_USER: {
			await expectSession();

			const user = await getPmUser(true);
			const locale = getRegisteredLocaleFromUser(user);

			// Background can't receive its own messages, so update it directly
			registerLocale(locale);
			// Then notify the popup (if open)
			broadcastMessage<LocaleMessage>(BackgroundData.LOCALE, {locale});

			return user;
		}

		case StateChange.SIGN_OUT:
			logOut(true);
			await createSession();
			break;

		case StateChange.SWITCH_ACCOUNT:
			logOut(false);
			await createSession();
			break;

		case StateChange.SESSION_EXPIRED:
			// The rejected refresh token was replaced in the meantime:
			// another refresh won the race, the session is valid.
			if (
				!(await isSessionStillUsingRefreshToken(
					(data as SessionExpiredData | undefined)?.refreshTokenFingerprint,
				))
			) {
				break;
			}

			logOut(false);
			await createSession();
			break;

		case BackgroundData.STATE: {
			const stateData = getCurrentState().data;

			// Messaging loses error details (message in Chrome, own properties
			// in Firefox), see deserializeError() in loadConnectionState()
			return stateData.error
				? {...stateData, error: serializeError(stateData.error)}
				: stateData;
		}

		case StateChange.DISCONNECT:
			disconnect();
			break;

		case BackgroundAction.RECONNECT:
			await reconnectKillSwitchServer();
			break;

		case StateChange.CONNECTING:
			getCurrentState().checkConnectingState?.(getConnectionAttemptTime(data));
			break;

		case StateChange.CONNECT:
			await (({logical, server, splitTunneling}) =>
				connectLogical(logical, server, splitTunneling))(
				data as {
					logical: Logical;
					server: Server;
					splitTunneling?: SplitTunnelingConfig;
				},
			);
			break;

		case BackgroundAction.FORGET_ERROR:
			delete getCurrentState().data.error;
			break;

		case BackgroundAction.LOG:
			record(...(data as unknown[]));
			break;

		case BackgroundAction.PROMOTION_DISPLAY:
			triggerPromise(handlePromotionDisplay(data as PromotionDisplayData));
			break;

		case BackgroundAction.OPEN_PROMOTION:
			handleOpenPromotion(data as OpenPromotionData);
			break;

		case BackgroundAction.REFRESH_TOKEN:
			// Tokens are not sent back, the caller reads the stored session
			await refreshTokenByFingerprint(
				(data as RefreshTokenData | undefined)?.refreshTokenFingerprint,
			);
			break;

		case BackgroundAction.WAIT_FOR_REFRESH:
			await waitForRefresh();
			break;

		case PermissionGrant.PROXY:
			setupHandleProxyRequest();
			break;

		case SettingChange.BYPASS_LIST:
			getCurrentState().setOption?.(type, data);
			break;
	}

	return undefined;
};
