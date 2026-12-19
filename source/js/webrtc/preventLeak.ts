import {PreventWebrtcLeak} from '../vpn/features/PreventWebrtcLeak';
import {getBrowser} from '../tools/getBrowser';
import {setWebRTCState} from './setWebRTCState';
import {WebRTCState} from './state';

/**
 * In Firefox, disable_non_proxied_udp only restricts ICE when the document
 * itself went through the proxy, so a page served from the HTTP cache would
 * still leak the real IP. proxy_only forces ICE through the proxy whatever
 * the document origin.
 */
const getProtectedState = () =>
	getBrowser().type === 'firefox'
		? WebRTCState.PROXY_ONLY
		: WebRTCState.DISABLED;

export const preventLeak = async (protectionEnabled?: boolean) => {
	const protectedAgainstWebRtcLeak =
		typeof protectionEnabled === 'boolean'
			? protectionEnabled
			: (await (await PreventWebrtcLeak.create()).getConfig()).value;

	await setWebRTCState(
		protectedAgainstWebRtcLeak ? getProtectedState() : WebRTCState.CLEAR,
	);
};
