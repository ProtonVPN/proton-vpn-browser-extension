'use background';
import {c} from '../tools/translate';
import {withReportMessage} from './reportMessage';
import {milliSeconds} from '../tools/milliSeconds';
import {getCredentials} from '../account/credentials/getConnectionCredentials';
import {disconnect, reportStaleDisconnection} from '../vpn/state/actions';
import {getCurrentState} from '../vpn/state/bootstrap';
import {isCurrentStateConnected} from '../vpn/state/stateStore';
import {readSession} from '../account/readSession';
import type {ApiError} from '../api/ApiError';

let checkingCredentials = false;
let lastRetry = 0;
let lastTimeout: NodeJS.Timeout | undefined = undefined;

const getMissingCredentialsReason = async (): Promise<
	'noSession' | 'emptyCredentials' | 'noSessionUid'
> => {
	const session = await readSession();

	if (!session) {
		return 'noSession';
	}

	return session.uid ? 'emptyCredentials' : 'noSessionUid';
};

export const retryCredentials = (disconnectOnFailure = false) => {
	if (lastTimeout) {
		return;
	}

	lastTimeout = setTimeout(
		async () => {
			lastTimeout = undefined;

			if (checkingCredentials || !isCurrentStateConnected()) {
				return;
			}

			lastRetry = Date.now();
			checkingCredentials = true;
			const state = getCurrentState();

			try {
				const credentials = await getCredentials();

				if (!credentials) {
					throw withReportMessage(
						new Error(
							c('Error')
								.t`Unable to reach the server, please try to reconnect, or to log out and log in again if the problem persists`,
						),
						'No credentials when retrying the connection',
						{
							reason: await getMissingCredentialsReason().catch(
								() => 'sessionReadFailed',
							),
						},
					);
				}

				if (state === getCurrentState()) {
					await state.connectCurrentServer?.();
				}
			} catch (e) {
				if (!disconnectOnFailure) {
					return;
				}

				if (state !== getCurrentState()) {
					reportStaleDisconnection(e as Error | ApiError);

					return;
				}

				disconnect(e as Error | ApiError);
			} finally {
				checkingCredentials = false;
			}
		},
		Math.max(1, lastRetry + milliSeconds.fromSeconds(20) - Date.now()),
	);
};
