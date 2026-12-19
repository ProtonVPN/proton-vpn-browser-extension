import {unsafeRandomFloat} from './random';

export const setJitterTimeout = <TArgs extends unknown[]>(
	milliSeconds: number,
	jitterMilliSeconds: number,
	callback: (...args: TArgs) => void,
	...args: TArgs
): NodeJS.Timeout => {
	if (jitterMilliSeconds) {
		milliSeconds += Math.round(jitterMilliSeconds * unsafeRandomFloat(-1, 1));
	}

	return setTimeout(callback, milliSeconds, ...args);
};

export const delay = (milliSeconds: number, jitterMilliSeconds = 0) =>
	new Promise<void>((resolve) => {
		setJitterTimeout(milliSeconds, jitterMilliSeconds, resolve);
	});

/**
 * Like delay() but ends based on the wall clock (Date.now()).
 *
 * Timers can be paused while the computer sleeps, so a single long
 * setTimeout() would still have its remaining time to wait after waking up.
 * Waiting by steps of at most maxStep ends at most maxStep after waking up
 * once the end time is reached.
 */
export const wallClockDelay = async (
	milliSeconds: number,
	maxStep = 1_000,
): Promise<void> => {
	const end = Date.now() + milliSeconds;

	for (
		let remaining = milliSeconds;
		remaining > 0;
		remaining = end - Date.now()
	) {
		await delay(Math.min(remaining, maxStep));
	}
};

export const timeoutAfter = <T>(
	promise: Promise<T>,
	maxMilliSeconds: number,
	message?: string,
	errorType: new (message: string) => Error = Error,
) =>
	new Promise<T>((resolve, reject) => {
		let timedOut = false;
		const timeout = setTimeout(() => {
			timedOut = true;
			reject(new errorType(message || 'Timeout'));
		}, maxMilliSeconds);

		promise
			.then((result) => {
				if (!timedOut) {
					resolve(result);
					clearTimeout(timeout);
				}
			})
			.catch(reject);
	});

export const setJitterInterval = <TArgs extends unknown[]>(
	milliSeconds: number,
	jitterMilliSeconds: number,
	callback: (...args: TArgs) => void,
	...args: TArgs
) => {
	let timeout: NodeJS.Timeout | undefined = undefined;

	const run = () => {
		timeout = setJitterTimeout(milliSeconds, jitterMilliSeconds, () => {
			callback(...args);
			run();
		});
	};

	run();

	return {
		clear(): void {
			clearTimeout(timeout);
		},
	};
};
