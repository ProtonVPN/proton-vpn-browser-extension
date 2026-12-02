export class TransactionError extends Error {
	constructor(key?: string, timeout?: number) {
		super(
			'Already in a transaction' +
				(key ? ` [${key}]` : '') +
				(timeout ? ` after ${timeout} ms` : ''),
		);
	}
}
