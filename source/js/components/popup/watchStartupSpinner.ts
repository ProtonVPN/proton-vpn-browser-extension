'use popup';
import {handleError} from '../../tools/sentry';
import {c} from '../../tools/translate';
import {reloadWindow} from '../../tools/reloadWindow';
import {milliSeconds} from '../../tools/milliSeconds';
import type {SpinnerState} from '../startupError';
import {
	getSpinnerState,
	getStartupFailureMessage,
	isSpinning,
	showStartupError,
	spinnerStateAttributes,
} from '../startupError';

/** Delays after which a still-visible start-up spinner is silently reported (timeoutDelay is also reported) */
const reportDelays = [
	milliSeconds.fromSeconds(10),
	milliSeconds.fromSeconds(30),
];

/** Delay after which the start-up is considered failed and an error is shown */
const timeoutDelay = milliSeconds.fromSeconds(60);

export class StartupTimeoutError extends Error {}

/**
 * Watch the start-up spinner (visible by default in popup.html) until it gets
 * hidden for the first time (sign-in view or logged view displayed) or
 * replaced by a start-up error (e.g. from showSigningView).
 */
export const watchStartupSpinner = (spinner: HTMLElement | null) => {
	const timers: ReturnType<typeof setTimeout>[] = [];
	let observer: MutationObserver | undefined;

	const stop = () => {
		timers.forEach(clearTimeout);
		timers.length = 0;
		observer?.disconnect();
		observer = undefined;
	};

	const fail = (message: string) => {
		stop();
		showStartupError(spinner, message, reloadWindow);
	};

	if (spinner && isSpinning(spinner)) {
		observer = new MutationObserver(() => {
			if (!isSpinning(spinner)) {
				stop();
			}
		});
		observer.observe(spinner, {
			attributes: true,
			attributeFilter: spinnerStateAttributes,
		});

		[...reportDelays, timeoutDelay].forEach((delay) => {
			timers.push(
				setTimeout(() => {
					const seconds = delay / 1000;
					handleError(
						new StartupTimeoutError(
							`Popup start-up spinner still visible after ${seconds}s`,
						),
						undefined,
						{tags: {startupDelay: `${seconds}s`}},
					);

					if (delay === timeoutDelay) {
						fail(c('Error').t`Proton VPN is taking too long to start.`);
					}
				}, delay),
			);
		});
	}

	return {
		stop,
		/**
		 * Show the error in place of the spinner if still spinning,
		 * else (e.g. UI already displayed) leave the page untouched.
		 *
		 * @return the spinner state at the time of the failure
		 */
		fail(error: unknown): SpinnerState {
			const state = getSpinnerState(spinner);
			fail(getStartupFailureMessage(error));

			return state;
		},
	};
};
