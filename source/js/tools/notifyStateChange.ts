import type {ChangeStateMessage} from './broadcastMessage';
import {broadcastMessage} from './broadcastMessage';
import {serializeError} from '../messaging/errorSerialization';

export function notifyStateChange(
	state: ChangeStateMessage['data']['state'],
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	data: any = {},
): void {
	broadcastMessage('changeState', {
		state,
		...data,
		...(data.error ? {error: serializeError(data.error)} : {}),
	});
}
