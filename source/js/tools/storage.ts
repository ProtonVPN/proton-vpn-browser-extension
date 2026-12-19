import {TransactionError} from './TransactionError';
import {delay} from './delay';
import {milliSeconds} from './milliSeconds';
import {isObject} from './isObject';
import {hasOwnKey} from './hasOwnKey';

/** Browser Storage API https://developer.chrome.com/docs/extensions/reference/api/storage */
export enum Storage {
	/** Data is stored locally and cleared when the extension is removed. */
	LOCAL = 'local',
	/** Holds data in memory while an extension is loaded. The storage is cleared if the extension is disabled, reloaded or updated and when the browser restarts. */
	SESSION = 'session',
	/** If syncing is enabled, the data is synced to any Chrome browser that the user is logged into. If disabled, it behaves like **storage.local**. Chrome stores the data locally when the browser is offline and resumes syncing when it's back online. */
	SYNC = 'sync',
	/** Businesses can customize feature default settings using the managed storage */
	MANAGED = 'managed',
}

type CacheKey<T> = Exclude<keyof T, 'time'>;

type CacheValue<T> = T[CacheKey<T>];

const defaultStorage = Storage.LOCAL;

/**
 * Session related data (tokens, credentials, user, etc.) are stored in `Storage.LOCAL` for persistence across tabs and browser restarts.
 */
export const sessionDataStorageType = defaultStorage;

export const storagePrefix = 'bex-';

export type StorageErrorContext = {tags: Record<string, string>};

export type StorageErrorHandler = (
	error: unknown,
	sampleRate: number | undefined,
	context: StorageErrorContext,
) => void;

type StorageOperation = 'get' | 'load' | 'set' | 'delete';

export type StorageItemOptions = {
	/** Expected failures (matched against the error message) not sent to the error handler */
	ignoredErrors?: RegExp[];
};

/** Max errors kept while no handler is registered yet */
const maxPendingStorageErrors = 10;

let storageErrorHandler: StorageErrorHandler | undefined;
const pendingStorageErrors: [unknown, number, StorageErrorContext][] = [];

export const storageConfig = {
	// Measure only 20% of the storage failure for trend analysis
	failureMeasureRatio: 0.2,
	/** Data we cannot fetch again (losing the session signs the user out), failures always reported */
	criticalKeys: ['session'],
	/** Wait before retrying an operation that failed with a transient error */
	retryDelay: 200,
};

export const setStorageErrorHandler = (
	handler: StorageErrorHandler | undefined,
) => {
	storageErrorHandler = handler;

	if (handler) {
		pendingStorageErrors
			.splice(0, pendingStorageErrors.length)
			.forEach(([error, sampleRate, context]) =>
				handler(error, sampleRate, context),
			);
	}
};

const reportStorageError = (
	error: unknown,
	key: string,
	storage: Storage,
	operation: StorageOperation,
	extraTags: Record<string, string> = {},
	{ignoredErrors = []}: StorageItemOptions = {},
) => {
	const message = error instanceof Error ? error.message : String(error);

	if (ignoredErrors.some((pattern) => pattern.test(message))) {
		return;
	}

	const context: StorageErrorContext = {
		tags: {
			storageKey: key,
			storageArea: storage,
			storageOperation: operation,
			...extraTags,
		},
	};

	const sampleRate = storageConfig.criticalKeys.includes(key)
		? 1
		: storageConfig.failureMeasureRatio;

	if (storageErrorHandler) {
		storageErrorHandler(error, sampleRate, context);

		return;
	}

	if (pendingStorageErrors.length < maxPendingStorageErrors) {
		pendingStorageErrors.push([error, sampleRate, context]);
	}
};

/** Web Storage API, undefined where it does not exist (e.g. MV3 service worker) */
const getFallbackStorage = (
	storage: Storage,
): typeof localStorage | undefined => {
	if (storage === Storage.SESSION) {
		return typeof sessionStorage === 'undefined' ? undefined : sessionStorage;
	}

	return typeof localStorage === 'undefined' ? undefined : localStorage;
};

const withoutPersistentStorage = <T>(
	error: unknown,
	callback: (lastStorage: Record<string, unknown>) => T,
) => {
	const root = (
		typeof window === 'undefined'
			? typeof global === 'undefined'
				? undefined
				: global
			: window
	) as {bexStorage?: Record<string, unknown>} | undefined;

	if (!root) {
		throw error;
	}

	return callback(root.bexStorage || (root.bexStorage = {}));
};

/**
 * With a callback, failures are only visible in runtime.lastError.
 * A returned promise is followed too, for implementations ignoring the callback.
 */
const callStorage = <R = void>(
	call: (callback: (result?: R) => void) => unknown,
) =>
	new Promise<R | undefined>((resolve, reject) => {
		const returned = call((result) => {
			const lastError = chrome.runtime?.lastError;

			if (lastError) {
				reject(new Error(lastError.message));

				return;
			}

			resolve(result);
		});

		if (typeof (returned as Promise<R> | undefined)?.then === 'function') {
			(returned as Promise<R>).then(resolve, reject);
		}
	});

const readArea = (storage: Storage, prefixedKey: string) =>
	callStorage<Record<string, unknown>>((callback) =>
		chrome.storage[storage].get(prefixedKey, callback),
	);

const transientErrors = [
	// Chrome LevelDB, e.g. "IO error: .../LOCK: File currently in use."
	/^IO error:/i,
	// Firefox hides the IndexedDB error behind this message, so we can't tell
	/^An unexpected error occurred/i,
];

const isTransientStorageError = (error: unknown) => {
	const message = error instanceof Error ? error.message : String(error);

	return transientErrors.some((pattern) => pattern.test(message));
};

const retriedErrors = new WeakSet<object>();

/** Retry once after a delay if the error may be transient */
const retryIfTransient = async <R>(
	action: () => Promise<R>,
	onRecovered: (error: unknown) => void,
): Promise<R> => {
	try {
		return await action();
	} catch (error) {
		if (!isTransientStorageError(error)) {
			throw error;
		}

		await delay(storageConfig.retryDelay);

		try {
			const result = await action();
			onRecovered(error);

			return result;
		} catch (retryError) {
			if (isObject(retryError)) {
				retriedErrors.add(retryError);
			}

			throw retryError;
		}
	}
};

const getRetryTags = (error: unknown): Record<string, string> =>
	isObject(error) && retriedErrors.has(error) ? {storageRetry: 'failed'} : {};

const recoveredTags = {storageRetry: 'recovered'};

const fallbackTags = {storageFallback: 'webStorage'};

export const storage = {
	async getItem<T extends object, D extends T | undefined = T | undefined>(
		key: string,
		defaultValue: D = undefined as D,
		storage: Storage = defaultStorage,
		options: StorageItemOptions = {},
	): Promise<T | D> {
		const prefixedKey = storagePrefix + key;

		try {
			return await retryIfTransient(
				async () => {
					const data = await readArea(storage, prefixedKey);

					if (hasOwnKey(data, prefixedKey)) {
						return data[prefixedKey] as T;
					}

					if (storage === Storage.LOCAL && Storage.SESSION in chrome.storage) {
						const fallbackData = await readArea(Storage.SESSION, prefixedKey);

						if (hasOwnKey(fallbackData, prefixedKey)) {
							return fallbackData[prefixedKey] as T;
						}
					}

					return defaultValue;
				},
				(error) => {
					reportStorageError(
						error,
						key,
						storage,
						'get',
						recoveredTags,
						options,
					);
				},
			);
		} catch (firstError) {
			reportStorageError(
				firstError,
				key,
				storage,
				'get',
				getRetryTags(firstError),
				options,
			);

			try {
				const fallbackStorage = getFallbackStorage(storage);

				if (fallbackStorage) {
					const rawItem = fallbackStorage.getItem(prefixedKey);

					if (typeof rawItem === 'string') {
						return JSON.parse(rawItem);
					}

					return defaultValue;
				}
			} catch (secondError) {
				reportStorageError(
					secondError,
					key,
					storage,
					'get',
					fallbackTags,
					options,
				);
			}

			return withoutPersistentStorage(firstError, (lastStorage) =>
				hasOwnKey(lastStorage, key) ? (lastStorage[key] as T) : defaultValue,
			);
		}
	},
	async setItem(
		key: string,
		value: object,
		storage: Storage = defaultStorage,
		options: StorageItemOptions = {},
	): Promise<void> {
		const prefixedKey = storagePrefix + key;

		try {
			await retryIfTransient(
				() =>
					callStorage((callback) =>
						chrome.storage[storage].set({[prefixedKey]: value}, callback),
					),
				(error) => {
					reportStorageError(
						error,
						key,
						storage,
						'set',
						recoveredTags,
						options,
					);
				},
			);
		} catch (firstError) {
			reportStorageError(
				firstError,
				key,
				storage,
				'set',
				getRetryTags(firstError),
				options,
			);

			const rawItem = JSON.stringify(value);

			try {
				const fallbackStorage = getFallbackStorage(storage);

				if (fallbackStorage) {
					fallbackStorage.setItem(prefixedKey, rawItem);

					return;
				}
			} catch (secondError) {
				reportStorageError(
					secondError,
					key,
					storage,
					'set',
					fallbackTags,
					options,
				);
			}

			withoutPersistentStorage(firstError, (lastStorage) => {
				lastStorage[key] = value;
			});
		}
	},
	async removeItem(
		key: string,
		storage: Storage = defaultStorage,
		options: StorageItemOptions = {},
	): Promise<void> {
		const prefixedKey = storagePrefix + key;

		try {
			await retryIfTransient(
				() =>
					callStorage((callback) =>
						chrome.storage[storage].remove(prefixedKey, callback),
					),
				(error) => {
					reportStorageError(
						error,
						key,
						storage,
						'delete',
						recoveredTags,
						options,
					);
				},
			);
		} catch (firstError) {
			reportStorageError(
				firstError,
				key,
				storage,
				'delete',
				getRetryTags(firstError),
				options,
			);

			try {
				const fallbackStorage = getFallbackStorage(storage);

				if (fallbackStorage) {
					fallbackStorage.removeItem(prefixedKey);

					return;
				}
			} catch (secondError) {
				reportStorageError(
					secondError,
					key,
					storage,
					'delete',
					fallbackTags,
					options,
				);
			}

			withoutPersistentStorage(firstError, (lastStorage) => {
				delete lastStorage[key];
			});
		}
	},
	item<
		T extends object,
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		AllowedValue = any,
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		AllowedMetadata extends Record<string, any> = Record<string, any>,
	>(
		key: string,
		storage: Storage = defaultStorage,
		valueKey: string = 'value',
		/** Max time a transaction waits in queue while another one is running on the same item */
		transactionTimeout = milliSeconds.fromSeconds(2),
		options: StorageItemOptions = {},
	) {
		// eslint-disable-next-line @typescript-eslint/no-this-alias
		const self = this;
		let transactionStart: number | undefined = undefined;
		const nextTransactions: {
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			callback: (value: any) => any;
			defaultValue: unknown;
			// eslint-disable-next-line @typescript-eslint/no-explicit-any
			resolve: (value: any) => void;
			reject: (error: unknown) => void;
			timeout: ReturnType<typeof setTimeout>;
		}[] = [];

		return {
			key,
			async get(
				defaultValue: T | undefined = undefined,
				concurrencyDelay = 0,
			): Promise<T | undefined> {
				if (concurrencyDelay > 0) {
					let cache = (await this.get(defaultValue)) as
						(T & Partial<Fetching>) | undefined;

					while (
						typeof cache?.fetching === 'number' &&
						Date.now() - cache.fetching < 5_000
					) {
						await delay(200);
						cache = await this.get(defaultValue);
					}

					return cache;
				}

				return self.getItem<T>(key, defaultValue, storage, options);
			},
			getOnceNoLongerFetching(
				concurrencyDelay = 5_000,
				defaultValue: T | undefined = undefined,
			): Promise<T | undefined> {
				return this.get(defaultValue, concurrencyDelay);
			},
			async load(defaultValue: T | undefined = undefined): Promise<Partial<T>> {
				try {
					const value = await self.getItem<T>(
						key,
						defaultValue,
						storage,
						options,
					);

					return typeof value === 'object' ? value : {};
				} catch (e) {
					// Already reported by getItem()
					// But we'll record it for now with a separate operation name
					// Because here we can have either cache loss (user, list of servers) that are fine
					// (they'll just get re-fetched).
					// Or returning {} for storedSession or storedCredentials which is way worse as it cause silent
					// bugs (respectively logout and disconnection).
					reportStorageError(e, key, storage, 'load', {}, options);

					return {};
				}
			},
			set(value: T): Promise<void> {
				return self.setItem(key, value, storage, options);
			},
			setValue(
				value: AllowedValue,
				extraData: AllowedMetadata = {} as AllowedMetadata,
			): Promise<void> {
				return this.set({
					time: Date.now(),
					[valueKey]: value,
					...extraData,
				} as unknown as T);
			},
			remove(): Promise<void> {
				return self.removeItem(key, storage, options);
			},
			async transaction<D extends T | undefined = T | undefined>(
				callback: (value: T | D) => T | D | undefined,
				defaultValue: D = undefined as D,
				timeout = transactionTimeout,
			): Promise<void> {
				if (transactionStart) {
					if (timeout < 1) {
						throw new TransactionError(key);
					}

					return new Promise((resolve, reject) => {
						const transaction = {
							callback,
							defaultValue,
							resolve,
							reject,
							timeout: setTimeout(() => {
								const index = nextTransactions.indexOf(transaction);

								if (index !== -1) {
									nextTransactions.splice(index, 1);
									reject(new TransactionError(key, timeout));
								}
							}, timeout),
						};
						nextTransactions.push(transaction);
					});
				}

				transactionStart = Date.now();

				try {
					const result = callback(
						await self.getItem<T, D>(key, defaultValue, storage, options),
					);
					await (typeof result === 'undefined'
						? self.removeItem(key, storage, options)
						: self.setItem(key, result, storage, options));
				} finally {
					transactionStart = undefined;
					// If more than one, it will be handled by the inner finally (recursive .transaction())
					const nextTransaction = nextTransactions.shift();

					if (nextTransaction) {
						clearTimeout(nextTransaction.timeout);
						const {resolve, reject} = nextTransaction;
						this.transaction(
							nextTransaction.callback,
							nextTransaction.defaultValue,
							0,
						).then(resolve, reject);
					}
				}
			},
			async transactionValue<
				D extends CacheValue<T> | undefined = CacheValue<T> | undefined,
			>(
				callback: (value: CacheValue<T> | D) => CacheValue<T> | D | undefined,
				defaultValue: D = undefined as D,
				timeout = transactionTimeout,
			): Promise<void> {
				return this.transaction(
					(cache) => {
						const newValue = callback(cache?.[valueKey as CacheKey<T>]);

						if (newValue !== undefined) {
							return {
								...cache,
								[valueKey]: newValue,
								time: Date.now(),
							} as T;
						}

						return undefined;
					},
					defaultValue === undefined
						? undefined
						: ({
								[valueKey]: defaultValue,
								time: Date.now(),
							} as T),
					timeout,
				);
			},
		};
	},
	selfItem<T extends object>(
		key: string,
		storage: Storage = defaultStorage,
		options: StorageItemOptions = {},
	) {
		return this.item<T>(key, storage, key, undefined, options);
	},
};

export type CacheItem<T extends object> = ReturnType<typeof storage.item<T>>;

export type Timed<T> = {time: number} & T;

export type Fetching = {fetching: null | number};

export type CacheWrappedValue<T> = Timed<{value: T}>;
